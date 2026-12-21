"""Run against a disposable MySQL seeded with 001 + 002 and a test writer."""
import csv
import io
import os
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from life_story.api import app
from life_story.db import database
from life_story.editor import approve, create_draft, publish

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


def test_editor_requires_distinct_human_and_current_version():
    slug = "test-" + uuid4().hex
    try:
        original = create_draft(slug, "문화시설 테스트", "reporter", ["CUL-2026-50-00"])
        assert client.get(f"/api/stories/{slug}").status_code == 404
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
    finally:
        with database(write=True) as cursor:
            cursor.execute("DELETE FROM article_version WHERE slug=%s", (slug,))
