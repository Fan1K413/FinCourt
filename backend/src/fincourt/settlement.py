import csv
import io
import os
import re
import shutil
import struct
import subprocess
from datetime import date
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated, Literal

from pydantic import Field
from sqlalchemy import select

from . import schema_v1 as db
from .database import ROOT
from .documents import DomainError, annotate_page, digest, get_page, import_document, sha256
from .models import Identifier, Input
from .schema_v8 import dossier_asset
from .transfers import quoted_consideration

FIELDS = ("announcement_id", "transaction_id", "amount_cny", "event_date", "status")
HEADINGS = {field.replace("_", " "): field for field in FIELDS}
MAX_ASSET_BYTES = 4 * 1024 * 1024
PNG_HEADER = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"


class SettlementEntry(Input):
    announcement_id: Identifier
    transaction_id: Identifier
    amount_cny: Annotated[Decimal, Field(gt=0, max_digits=20, decimal_places=2)]
    event_date: Annotated[date, Field(lt=date.max)]
    status: Literal["INITIATED", "CREDITED"]


def read_scan(data: bytes) -> str:
    if not data.startswith(PNG_HEADER) or len(data) < 33:
        raise DomainError("DOSSIER_SCAN_FORMAT", "请上传 PNG 扫描图片")
    width, height = struct.unpack_from(">II", data, 16)
    if not 0 < width <= 4096 or not 0 < height <= 4096:
        raise DomainError("DOSSIER_SCAN_FORMAT", "扫描图片宽高须在 4096 像素以内")
    tesseract = shutil.which("tesseract")
    if not tesseract and os.name != "nt":
        raise DomainError("DOSSIER_OCR_UNAVAILABLE", "当前环境缺少 Tesseract 文字识别引擎", 503)
    with TemporaryDirectory(prefix="fincourt-scan-") as temp:
        path = Path(temp, "scan.png")
        path.write_bytes(data)
        if tesseract:
            command = [tesseract, str(path), "stdout", "-l", "eng", "--psm", "6"]
        else:
            command = [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-File",
                str(ROOT / "deploy" / "read-image-text.ps1"),
                str(path),
            ]
        try:
            output = subprocess.run(
                command, check=True, capture_output=True, encoding="utf-8", timeout=15
            ).stdout.strip()
        except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            raise DomainError(
                "DOSSIER_OCR_FAILED", "扫描件识别失败，请检查图片或 OCR 环境"
            ) from error
    if not output:
        raise DomainError("DOSSIER_OCR_EMPTY", "扫描图片没有可识别文字")
    return output


def parse_asset(data: bytes, modality: str):
    if not 0 < len(data) <= MAX_ASSET_BYTES:
        raise DomainError("DOSSIER_ASSET_SIZE", "补充凭证大小须在 4 MiB 以内")
    try:
        if modality == "ledger":
            reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")), strict=True)
            if tuple(reader.fieldnames or ()) != FIELDS:
                raise ValueError("Incorrect columns")
            rows = []
            for row in reader:
                if len(rows) == 100:
                    raise ValueError("Too many rows")
                entry = SettlementEntry.model_validate(row)
                if entry.status != "INITIATED":
                    raise ValueError("Incorrect ledger status")
                rows.append(entry)
            if not rows:
                raise ValueError("Empty ledger")
            quotes = [
                f"{index} | " + " | ".join(entry.model_dump(mode="json").values())
                for index, entry in enumerate(rows, start=2)
            ]
            return (
                "text/csv",
                "ledger-csv-v1",
                "\n".join(["行号 | " + " | ".join(FIELDS), *quotes]),
                rows,
                quotes,
            )

        text = read_scan(data)
        values = {}
        for line in text.splitlines():
            label, separator, value = line.partition(":")
            field = HEADINGS.get(" ".join(label.lower().split()))
            if separator and field:
                if field in values:
                    raise ValueError("Repeated receipt field")
                value = re.sub(r"\s+", "", value)
                if field == "amount_cny" and re.fullmatch(
                    r"\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?", value
                ):
                    value = value.replace(",", "")
                values[field] = value
        entry = SettlementEntry.model_validate(values)
        if entry.status != "CREDITED":
            raise ValueError("Incorrect receipt status")
        return "image/png", "receipt-ocr-v1", text, [entry], [text]
    except (ValueError, csv.Error) as error:
        raise DomainError(
            "DOSSIER_ASSET_FORMAT", "凭证字段、日期、金额或状态不符合补证格式"
        ) from error


def attach_asset(connection, storage, dossier_id, modality, parsed, data, consideration, signed_at):
    media_type, version, page, entries, quotes = parsed
    document_id = digest([dossier_id, modality, sha256(data)])
    existing = connection.scalar(
        select(dossier_asset.c.document_id).where(dossier_asset.c.document_id == document_id)
    )
    if existing:
        return next(
            item for item in dossier_assets(connection, dossier_id) if item["id"] == existing
        )
    source_id = consideration["document_id"]
    if not any(
        row.announcement_id.lower() == source_id.lower() and row.event_date >= signed_at
        for row in entries
    ):
        raise DomainError("DOSSIER_ASSET_REFERENCE", "凭证未关联当前案卷的转让公告或日期早于公告")
    title = "模拟付款流水" if modality == "ledger" else "模拟到账扫描件"
    import_document(
        connection,
        storage,
        {
            "id": document_id,
            "title": title,
            "subject": "SIMULATED-PAYMENT",
            "source_kind": "SIMULATED",
            "disclosure_type": "UPDATE",
            "published_date": max(entry.event_date for entry in entries),
        },
        data,
        media_type,
        extracted_pages=(version, [page]),
    )
    connection.execute(
        dossier_asset.insert().values(
            document_id=document_id,
            dossier_id=dossier_id,
            modality=modality,
            entries=[
                {
                    **entry.model_dump(mode="json"),
                    "row": index + 2 if modality == "ledger" else None,
                    "citation": annotate_page(document_id, version, 1, page, quote),
                }
                for index, (entry, quote) in enumerate(zip(entries, quotes))
            ],
        )
    )
    return next(
        item for item in dossier_assets(connection, dossier_id) if item["id"] == document_id
    )


def dossier_assets(connection, dossier_id):
    return [
        dict(row)
        for row in connection.execute(
            select(
                db.document.c.id, db.document.c.title, db.document.c.published_date, dossier_asset
            )
            .join(dossier_asset, db.document.c.id == dossier_asset.c.document_id)
            .where(dossier_asset.c.dossier_id == dossier_id)
            .order_by(db.document.c.published_date, db.document.c.id)
        ).mappings()
    ]


def check_settlement(assets, consideration, cutoff, published_date):
    expected_amount, _, _ = quoted_consideration(consideration["text"]).normalized()
    matching = {"ledger": [], "receipt": []}
    for asset in assets:
        for entry in asset["entries"]:
            if (
                entry["announcement_id"].lower() == consideration["document_id"].lower()
                and published_date <= entry["event_date"] <= cutoff
                and Decimal(entry["amount_cny"]) == expected_amount
            ):
                matching[asset["modality"]].append({**entry, "modality": asset["modality"]})
    for ledger in matching["ledger"]:
        for receipt in matching["receipt"]:
            if (
                ledger["transaction_id"] == receipt["transaction_id"]
                and ledger["event_date"] <= receipt["event_date"]
            ):
                return {"status": "CREDITED", "evidence": [ledger, receipt]}
    partial = [*matching["ledger"][:1], *matching["receipt"][:1]]
    return {"status": "UNVERIFIED", "evidence": partial} if partial else None


def verify_settlement_citation(connection, storage, citation):
    stored = connection.scalar(
        select(db.document.c.sha256).where(db.document.c.id == citation["document_id"])
    )
    if not stored:
        raise DomainError("STORAGE_INTEGRITY", "补充凭证未入库")
    path = storage / stored
    if not path.is_file() or sha256(path.read_bytes()) != stored:
        raise DomainError("STORAGE_INTEGRITY", "补充凭证原件缺失或哈希不一致")
    page = get_page(
        connection, citation["document_id"], citation["page"], citation["parse_version"]
    )
    if sha256(page["text"]) != page["sha256"] or citation != annotate_page(
        citation["document_id"],
        citation["parse_version"],
        citation["page"],
        page["text"],
        citation["text"],
    ):
        raise DomainError("INVALID_CITATION", "补充凭证的引文与解析文本不一致")
