"""Run against a disposable MySQL seeded with 001 + 002 and a test writer."""
import csv
import io
import os
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from life_story.api import app
from life_story.db import database
from life_story.editor import approve, create_draft, publish, review

pytestmark = pytest.mark.skipif(os.getenv("LS_RUN_MYSQL_TESTS") != "1",
                                  reason="Requires an isolated seeded MySQL test database")
client = TestClient(app)


def test_all_facts_are_available():
    assert client.get("/api/health").json() == {"status": "ready"}
    filters = client.get("/api/filters").json()
    assert len(filters["regions"]) == 17
    assert len(filters["categories"]) == 8
    response = client.get("/api/metrics")
    assert response.status_code == 200
    assert len(response.json()["rows"]) == 680


def test_metric_and_source_reproduce_jeju():
    response = client.get("/api/evidence/CUL-2026-50-00")
    found = response.json()
    assert response.status_code == 200
    assert (found["row"]["facility_count"], found["row"]["population"]) == (135, 664792)
    assert isinstance(found["row"]["rate"], float)
    assert round(found["row"]["rate"], 2) == 20.31
    assert len(found["sources"]) == 2
    assert all(source["collected_at"] for source in found["sources"])
    assert found["row"]["facility_date"] == "2026-01-01"
    assert found["row"]["population_date"] == "2025-12-31"
    assert found["locations"]
    assert client.get("/api/evidence/missing").status_code == 404


def test_filter_and_csv_match():
    params = {"start_year": 2024, "end_year": 2025, "region": "11", "category": "02"}
    rows = client.get("/api/metrics", params=params).json()["rows"]
    export = client.get("/api/exports/metrics.csv", params=params)
    assert export.headers["content-type"].startswith("text/csv")
    assert export.headers["x-selected-metric"] == "rate"
    extracted = list(csv.DictReader(io.StringIO(export.content.decode("utf-8-sig"))))
    assert len(rows) == len(extracted) == 2
    assert [row["evidence_id"] for row in rows] == [row["evidence_id"] for row in extracted]
    assert [row["facility_count"] for row in rows] == [int(row["facility_count"]) for row in extracted]


@pytest.mark.parametrize("params", [{"start_year": 2026, "end_year": 2024},
                                      {"start_year": 2020}, {"region": "서울"}, {"metric": "other"}])
def test_invalid_filters_are_rejected(params):
    assert client.get("/api/metrics", params=params).status_code == 422


def test_fact_sheet_verified_rates_and_provenance():
    seoul = "CUL-2025-11-02"
    jeju = "CUL-2026-50-00"
    response = client.get("/api/fact-sheets", params=[("evidence_id", jeju), ("evidence_id", seoul),
                                                    ("evidence_id", jeju)])
    assert response.status_code == 200
    sheet = response.json()
    assert [fact["evidence_id"] for fact in sheet["facts"]] == [jeju, seoul]
    fact = sheet["facts"][0]
    assert (fact["facility_count"], fact["population"], fact["display_rate"]) == (135, 664792, "20.31")
    assert (fact["facility_date"], fact["population_date"]) == ("2026-01-01", "2025-12-31")
    assert "이용 수준" in sheet["limitation"]
    assert fact["locations"] and fact["population_row"] > 0
    assert {fact["facility_source"], fact["population_source"]} <= {row["filename"] for row in sheet["sources"]}
    assert client.get("/api/fact-sheets").status_code == 422
    assert client.get("/api/fact-sheets", params={"evidence_id": ["CUL-2026-50-00"] * 9}).status_code == 422
    assert client.get("/api/fact-sheets", params={"evidence_id": "bad-id"}).status_code == 422
    assert client.get("/api/fact-sheets", params={"evidence_id": "CUL-2026-99-00"}).status_code == 404


def test_zero_facility_observation_can_be_checked():
    with database() as cursor:
        cursor.execute("SELECT evidence_id FROM culture_metrics WHERE facility_count=0 LIMIT 1")
        sample = cursor.fetchone()
    assert sample
    response = client.get("/api/fact-sheets", params=sample)
    assert response.status_code == 200
    assert response.json()["facts"][0]["display_rate"] == "0.00"


def test_editor_requires_distinct_human_and_current_version():
    slug = "test-" + uuid4().hex
    try:
        original = create_draft(slug, "문화시설 테스트", "reporter", ["CUL-2026-50-00"])
        path = f"/api/stories/{slug}/exports"
        assert client.get(f"/api/stories/{slug}").status_code == 404
        assert client.get(f"{path}/card", params={"article_version": original}).status_code == 404
        assert review(original)["facts"][0]["display_rate"] == "20.31"
        with pytest.raises(ValueError):
            publish(original)
        with pytest.raises(ValueError):
            approve(original, " REPORTER ")
        approve(original, "editor")
        latest = create_draft(slug, "문화시설 테스트 2", "reporter", ["CUL-2026-50-00"])
        with pytest.raises(ValueError):
            publish(original)
        approve(latest, "editor")
        publish(latest)
        article = client.get(f"/api/stories/{slug}")
        assert article.status_code == 200
        assert article.json()["published_at"]
        assert article.json()["exports_available"] is True
        for kind, heading in [("card", "카드뉴스"), ("video-script", "60초 영상"), ("newsletter", "뉴스레터")]:
            export = client.get(f"{path}/{kind}", params={"article_version": latest})
            assert export.status_code == 200
            assert export.headers["content-type"].startswith("text/markdown")
            assert export.headers["x-article-version"] == str(latest)
            assert export.headers["x-dataset-version"] == article.json()["dataset_version"]
            assert heading in export.text
            assert "20.31곳" in export.text and "CUL-2026-50-00" in export.text
        release = client.get("/api/releases/current").json()
        assert {"slug": slug, "title": "문화시설 테스트 2"} in release["articles"]
        assert release["stage"] == "data-preview"
        blocks = article.json()["blocks"]
        assert "20.31" in blocks[0]["text"]
        new = create_draft(slug, "문화시설 테스트 3", "reporter", ["CUL-2026-50-00"])
        assert client.get(f"/api/stories/{slug}").json()["id"] == latest
        approve(new, "editor")
        publish(new)
        assert client.get(f"/api/stories/{slug}").json()["id"] == new
        assert client.get(f"{path}/card", params={"article_version": latest}).status_code == 404
    finally:
        with database(write=True) as cursor:
            cursor.execute("DELETE FROM article_version WHERE slug=%s", (slug,))

def test_approval_blocks_changed_title_and_unverified_text():
    slug = "test-" + uuid4().hex
    try:
        draft = create_draft(slug, "검수 대상", "reporter", ["CUL-2026-50-00"])
        approve(draft, "editor")
        with database(write=True) as cursor:
            cursor.execute("UPDATE article_version SET title=%s WHERE id=%s", ("승인 후 수정", draft))
        with pytest.raises(ValueError, match="승인 시점"):
            publish(draft)
        assert client.get(f"/api/stories/{slug}").status_code == 404
        with database(write=True) as cursor:
            cursor.execute(
                "UPDATE article_version SET blocks=JSON_SET(blocks, '$[0].text', %s) WHERE id=%s",
                ("근거 자료와 불일치하는 문장", draft),
            )
        with pytest.raises(ValueError, match="일치하지"):
            approve(draft, "editor")
    finally:
        with database(write=True) as cursor:
            cursor.execute("DELETE FROM article_version WHERE slug=%s", (slug,))
