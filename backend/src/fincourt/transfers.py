import re
from typing import Annotated, Literal

from pydantic import Field, model_validator
from sqlalchemy import select

from . import schema_v1 as db
from .documents import DomainError, annotate_page, get_document, get_page, sha256
from .models import Amount, Identifier, Input

TRANSFER = "equity_transfer"
FIELDS = ("consideration", "closing", "payment")
MONEY = re.compile(
    r"(?<![\d.,])([0-9]{1,24}|[0-9]{1,3}(?:,[0-9]{3}){1,7})(\.[0-9]{1,12})?\s*(亿元|万元|元)"
)
UNITS = {"元": "yuan", "万元": "wan_yuan", "亿元": "yi_yuan"}


class Reference(Input):
    document_id: Identifier
    version: Annotated[str, Field(min_length=1, max_length=64)]
    page: Annotated[int, Field(ge=1, le=300)]
    quote: Annotated[str, Field(min_length=3, max_length=120)]


class TransferAddition(Input):
    op: Literal["ADD_TYPE"]
    id: Literal["equity_transfer"]
    definition: Annotated[str, Field(min_length=10, max_length=500)]
    fields: Annotated[
        list[Literal["consideration", "closing", "payment"]], Field(min_length=3, max_length=3)
    ]

    @model_validator(mode="after")
    def unique_fields(self):
        if set(self.fields) != set(FIELDS):
            raise ValueError("股权转让需分别记录对价、交割和支付")
        return self


class TransferCase(Input):
    amount: Amount
    amount_reference: Reference
    closing_reference: Reference
    payment_reference: Reference

    @model_validator(mode="after")
    def one_agreement(self):
        refs = (self.amount_reference, self.closing_reference, self.payment_reference)
        if len({(ref.document_id, ref.version) for ref in refs}) != 1:
            raise ValueError("交易条款须来自同一份协议公告的同一解析版本")
        if self.amount.currency != "CNY" or self.amount.normalized()[0] <= 0:
            raise ValueError("交易对价须为人民币正值")
        return self


class TransferPatch(Input):
    base_release: Identifier
    scope: Literal["EQUITY_TRANSFER"]
    gap: Annotated[str, Field(min_length=10, max_length=600)]
    migration: Annotated[str, Field(min_length=10, max_length=600)]
    operations: Annotated[list[TransferAddition], Field(min_length=1, max_length=1)]
    example: TransferCase


def verified_spans(connection, storage, references):
    source = get_document(connection, references[0].document_id)
    path = storage / source["sha256"]
    if not path.is_file() or sha256(path.read_bytes()) != source["sha256"]:
        raise DomainError("STORAGE_INTEGRITY", "协议原文件缺失或哈希不一致")
    spans = []
    for ref in references:
        page = get_page(connection, ref.document_id, ref.page, ref.version)
        if sha256(page["text"]) != page["sha256"]:
            raise DomainError("INVALID_CITATION", "协议解析页校验失败")
        spans.append(annotate_page(ref.document_id, ref.version, ref.page, page["text"], ref.quote))
    return spans


def quoted_amounts(text: str) -> list[Amount]:
    return [
        Amount(value=value.replace(",", "") + fraction, unit=UNITS[unit], currency="CNY")
        for value, fraction, unit in MONEY.findall(re.sub(r"\s+", "", text))
    ]


def quoted_consideration(quote: str) -> Amount:
    text = re.sub(r"\s+", "", quote)
    amounts = quoted_amounts(text)
    if len(amounts) != 1 or not re.search(r"(?:股权)?转让(?:对价|价款|价格|总价)", text):
        raise DomainError("TRANSFER_CONSIDERATION", "引文未匹配股权转让约定对价")
    return amounts[0]


def release_supports_transfer(connection, release_id: str) -> bool:
    manifest = connection.scalar(select(db.release.c.manifest).where(db.release.c.id == release_id))
    return TRANSFER in manifest.get("concepts", {})


def project_transfer(connection, storage, case: TransferCase):
    spans = verified_spans(
        connection, storage, (case.amount_reference, case.closing_reference, case.payment_reference)
    )
    amount = quoted_consideration(spans[0]["text"])
    closing, payment = (re.sub(r"\s+", "", span["text"]) for span in spans[1:])
    if case.amount.normalized() != amount.normalized():
        raise DomainError("TRANSFER_CONSIDERATION", "引文未匹配股权转让约定对价")
    if "交割" not in closing or not re.search(r"变更登记|过户登记|工商变更程序", closing):
        raise DomainError("TRANSFER_CLOSING", "引文未匹配交割登记条件")
    if not re.search(r"应(?:在|于|当)|之日起|之日后|工作日内|日内|前", payment) or not re.search(
        r"支付|划付", payment
    ):
        raise DomainError("TRANSFER_PAYMENT", "引文未匹配约定的付款条件")
    return {
        "concept": TRANSFER,
        "consideration": {"amount": amount.model_dump(mode="json"), "status": "AGREED"},
        "closing": {"status": "UNVERIFIED", "needed": "股权工商变更登记或过户完成凭证"},
        "payment": {"status": "UNVERIFIED", "needed": "收款凭证、银行回单或明确的到账披露"},
        "citations": spans,
    }
