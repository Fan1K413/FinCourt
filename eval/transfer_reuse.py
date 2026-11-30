"""Verify the released equity-transfer shape against a separate public disclosure."""

import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend" / "src"))

from fincourt.database import ROOT, Settings, migrate  # noqa: E402
from fincourt.demo import demo_content  # noqa: E402
from fincourt.documents import DomainError, import_document  # noqa: E402
from fincourt.dossier import DossierInput, DossierRunInput, create_dossier  # noqa: E402
from fincourt.dossier_execution import run_fixture  # noqa: E402
from fincourt.knowledge import approve_patch, publish_patch, validate_patch  # noqa: E402
from fincourt.lithium import import_stage  # noqa: E402
from fincourt.transfers import (  # noqa: E402
    Reference,
    TransferCase,
    project_transfer,
    release_supports_transfer,
)

SOURCE = {
    "sha256": "90b6ec48b890e5e5e2ab7fcc6270019ddcf5c3f698fd73adbebdc663419d2ced",
    "metadata": {
        "id": "cninfo-1223265980",
        "title": "经纬股份购买股权暨关联交易的保荐机构核查意见",
        "subject": "301390",
        "source_kind": "REAL",
        "source_url": "https://static.cninfo.com.cn/finalpage/2025-04-25/1223265980.PDF",
        "source_cluster": "cninfo-1223265980",
        "disclosure_type": "AGREEMENT",
        "published_date": "2025-04-25",
    },
}


def main():
    (ROOT / "var").mkdir(exist_ok=True)
    with TemporaryDirectory(dir=ROOT / "var", prefix="transfer-eval-") as work:
        path = Path(work)
        settings = Settings(f"sqlite:///{(path / 'eval.db').as_posix()}", path / "storage")
        engine = settings.engine()
        try:
            migrate(settings, engine)
            import_stage(engine, settings.storage_dir, "termination")
            with engine.begin() as connection:
                dossier = create_dossier(
                    connection, DossierInput(portfolio_id="materials", rationale="验证知识复用")
                )
            answer = run_fixture(
                engine,
                settings,
                dossier["id"],
                DossierRunInput(kind="question", question="约定转让款是否已经到账？"),
            )
            patch_id = answer["result"]["patch_id"]
            source_content = demo_content(SOURCE, download=True)
            with engine.begin() as connection:
                validated = validate_patch(connection, patch_id, settings.storage_dir)
                assert validated["status"] == "READY_FOR_REVIEW", validated
                approve_patch(connection, patch_id, "offline-evaluator")
                published = publish_patch(connection, patch_id, "offline-evaluator")
                release_id = published["published_release"]
                baseline_support = release_supports_transfer(connection, answer["release_id"])
                published_support = release_supports_transfer(connection, release_id)
                assert not baseline_support and published_support
                doc = import_document(
                    connection, settings.storage_dir, SOURCE["metadata"], *source_content
                )
                version = doc["parses"][0]["version"]

                def cite(page, quote):
                    return Reference(document_id=doc["id"], version=version, page=page, quote=quote)

                case = TransferCase.model_validate(
                    {
                        "amount": {"value": "819.52", "unit": "wan_yuan", "currency": "CNY"},
                        "amount_reference": cite(3, "股权转让对价总额为人民币 819.52万元"),
                        "closing_reference": cite(4, "办理完毕工商变更程序之日为“交割日”"),
                        "payment_reference": cite(
                            4,
                            "方应在目标公司就本次股权转让办理完毕工商变更程序之日起的 30 日内，向转\n"
                            "让方收款账户一次性支付股权转让价款人民币 819.52 万元",
                        ),
                    }
                )
                result = project_transfer(connection, settings.storage_dir, case)
                assert result["consideration"]["amount"]["value"] == "819.52"
                assert result["closing"]["status"] == result["payment"]["status"] == "UNVERIFIED"
                wrong_amount = case.amount.model_copy(update={"value": "819.53"})
                try:
                    project_transfer(
                        connection,
                        settings.storage_dir,
                        case.model_copy(update={"amount": wrong_amount}),
                    )
                except DomainError as error:
                    assert error.code == "TRANSFER_CONSIDERATION"
                else:
                    raise AssertionError("The independent filing accepted a different amount")
                print(
                    json.dumps(
                        {
                            "knowledge_release": release_id,
                            "baseline_release": answer["release_id"],
                            "document": {
                                "id": doc["id"],
                                "title": doc["title"],
                                "source_url": doc["source_url"],
                                "sha256": doc["sha256"],
                            },
                            "citation_method": "manually labeled source spans",
                            "baseline_fields": [],
                            "published_fields": ["consideration", "closing", "payment"],
                            "unverified_completion": ["closing", "payment"],
                            "rejected_variant": "TRANSFER_CONSIDERATION",
                            "result": result,
                        },
                        ensure_ascii=False,
                        indent=2,
                    )
                )
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()
