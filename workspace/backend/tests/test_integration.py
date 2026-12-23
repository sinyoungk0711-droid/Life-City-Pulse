"""Run against a disposable MySQL seeded with 001 + 002 and a test writer."""
import csv
import io
import json
import os
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from life_story.api import app
from life_story.db import database
from life_story.editor import approve, create_draft, publish, review
from life_story import storyboard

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


def test_ten_year_library_scope_preserves_the_editorial_dataset():
    params = {"scope": "library"}
    filters = client.get("/api/filters", params=params).json()
    assert (filters["dataset"]["first_year"], filters["dataset"]["last_year"]) == (2017, 2026)
    assert len(filters["regions"]) == 17
    assert [category["code"] for category in filters["categories"]] == ["01"]
    data = client.get("/api/metrics", params=params).json()
    assert data["version"] == "public-library-2017-26"
    assert len(data["rows"]) == 170
    assert sum(row["facility_count"] for row in data["rows"]) == 11793
    assert {row["year"] for row in data["rows"]} == set(range(2017, 2027))

    params.update(start_year=2017, end_year=2020, region="11", category="01")
    matching = client.get("/api/metrics", params=params).json()["rows"]
    assert len(matching) == 4
    response = client.get("/api/exports/metrics.csv", params=params)
    csv_rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert response.headers["x-dataset-version"] == data["version"]
    assert [row["evidence_id"] for row in csv_rows] == [row["evidence_id"] for row in matching]

    identifier = matching[0]["evidence_id"]
    assert client.get(f"/api/evidence/{identifier}").status_code == 404
    evidence = client.get(f"/api/evidence/{identifier}", params={"scope": "library"}).json()
    assert evidence["version"] == data["version"]
    assert len(evidence["sources"]) == 2
    sheet = client.get("/api/fact-sheets", params={"scope": "library", "evidence_id": identifier}).json()
    assert sheet["facts"][0]["facility_date"] == "2017-01-01"
    assert sheet["facts"][0]["population_date"] == "2016-12-31"
    assert client.get("/api/metrics", params={"scope": "unknown"}).status_code == 422
    assert client.get("/api/releases/current").json()["dataset"]["version"] != data["version"]


@pytest.mark.parametrize("direction", ["시설 분포 그래프를 확대", "확인되지 않은 수치 99곳"])
def test_openai_storyboard_only_uses_checked_narration(monkeypatch, direction):
    path = "/api/workspace/agents"
    identifier = "CUL-2026-50-00"
    headers = {"Authorization": "Bearer " + os.environ["LS_REPORTER_TOKEN"]}
    body = {"evidence_ids": [identifier], "engine": "openai"}
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    assert client.post(path, json=body).status_code == 401
    assert client.get(path + "/capabilities", headers=headers).json() == {"openai": False}
    assert client.post(path, json=body, headers=headers).status_code == 503

    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("LS_OPENAI_MODEL", "test-model")

    def fake_response(request, *, timeout):
        payload = json.loads(request.data)
        assert timeout == 35 and payload["store"] is False
        assert payload["model"] == "test-model" and request.full_url.endswith("/v1/responses")
        assert json.loads(payload["input"])[0]["id"] == identifier
        generated = {identifier: {"visual": direction, "image_prompt": "도서관을 상징하는 그림"}}
        result = {"status": "completed", "output": [{"type": "message", "content": [
            {"type": "output_text", "text": json.dumps(generated)}]}]}
        return io.BytesIO(json.dumps(result).encode("utf-8"))

    monkeypatch.setattr(storyboard, "urlopen", fake_response)
    assert client.get(path + "/capabilities", headers=headers).json() == {"openai": True}
    response = client.post(path, json=body, headers=headers)
    assert response.status_code == 201
    run = response.json()
    if direction.endswith("99곳"):
        assert run["state"] == "needs_review" and "storyboard" not in run["result"]
    else:
        plan = run["result"]["storyboard"]
        assert run["state"] == "completed" and plan["scenes"][-1]["end"] == 60
        scene = plan["scenes"][1]
        assert scene["evidence_id"] == identifier
        assert "135곳" in scene["narration"] and "20.31곳" in scene["narration"]
    assert client.get("/api/stories/culture-gap").status_code == 404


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
        summary = next(item for item in release["articles"] if item["slug"] == slug)
        assert summary["title"] == "문화시설 테스트 2"
        assert summary["summary"] is None
        assert summary["published_at"] == article.json()["published_at"]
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

def test_newsroom_authentication_and_web_publication(monkeypatch):
    reporter = "test-reporter-key-for-isolated-database"
    editor = "test-editor-key-for-isolated-database"
    monkeypatch.setenv("LS_REPORTER_TOKEN", reporter)
    monkeypatch.setenv("LS_EDITOR_TOKEN", editor)
    expected = {"Authorization": f"Bearer {reporter}"}
    review_key = {"Authorization": f"Bearer {editor}"}
    path = "/api/newsroom/versions"
    slug = "test-newsroom-" + uuid4().hex
    ids = ["CUL-2026-50-00", "CUL-2026-11-00"]
    payload = {"slug": slug, "title": "분리된 뉴스룸 검수 테스트", "evidence_ids": ids}
    try:
        assert client.get(path).status_code == 401
        assert client.post(path, headers=review_key, json=payload).status_code == 403
        session = client.get("/api/newsroom/session", headers=expected)
        assert session.json() == {"role": "reporter"}
        assert session.headers["cache-control"] == "no-store"
        draft = client.post(path, headers=expected, json=payload)
        assert draft.status_code == 201
        article_id = draft.json()["id"]
        detail = f"{path}/{article_id}"
        assert client.get(detail).status_code == 401
        assert client.get(f"/api/stories/{slug}").status_code == 404
        version = client.get(detail, headers=review_key).json()
        assert version["author"] == "reporter"
        dashboard = client.get("/api/newsroom/dashboard", headers=review_key).json()
        assert dashboard["region_count"] == 17
        assert dashboard["article_count"] >= 1
        assert dashboard["active"]["id"] == article_id
        assert dashboard["active"]["evidence_count"] == len(ids)
        assert [fact["evidence_id"] for fact in version["facts"]] == ids
        assert client.get(path, headers=review_key).json()["rows"][0]["id"] == article_id
        assert client.post(f"{detail}/publish", headers=review_key).status_code == 409
        approval = {"checked_evidence_ids": ids}
        assert client.post(f"{detail}/approve", headers=expected, json=approval).status_code == 403
        assert client.post(f"{detail}/approve", headers=review_key, json={"checked_evidence_ids": ids[:1]}).status_code == 409
        assert client.post(f"{detail}/approve", headers=review_key, json=approval).status_code == 204
        assert client.get(detail, headers=expected).json()["reviewer"] == "editor"
        assert client.get(f"/api/stories/{slug}").status_code == 404
        assert client.post(f"{detail}/publish", headers=expected).status_code == 403
        assert client.post(f"{detail}/publish", headers=review_key).status_code == 204
        assert client.get(f"/api/stories/{slug}").json()["id"] == article_id
    finally:
        with database(write=True) as cursor:
            cursor.execute("DELETE FROM article_version WHERE slug=%s", (slug,))



def test_versioned_editorial_copy_factcheck_hold_and_release(monkeypatch):
    reporter = {"Authorization": "Bearer test-reporter-key-for-content-review"}
    editor = {"Authorization": "Bearer test-editor-key-for-content-review"}
    monkeypatch.setenv("LS_REPORTER_TOKEN", reporter["Authorization"].split()[-1])
    monkeypatch.setenv("LS_EDITOR_TOKEN", editor["Authorization"].split()[-1])
    prefix = "/api/newsroom/versions"
    slug = "test-editorial-" + uuid4().hex
    payload = {
        "slug": slug, "title": "검수 흐름", "evidence_ids": ["CUL-2026-50-00"], "cover_key": "culture-library",
        "editorial": {"deck": "지역별 시설 공급량", "body": "시설 수와 이용 수준을 함께 점검합니다.", "caption": "분모는 주민등록 인구"},
    }
    checks = {"checked_evidence_ids": payload["evidence_ids"], "copy_checked": True}
    try:
        draft = client.post(prefix, headers=reporter, json=payload)
        assert draft.status_code == 201
        first = f"{prefix}/{draft.json()['id']}"
        reviewed = client.get(first, headers=editor).json()
        assert reviewed["editorial"] == payload["editorial"]
        cover = reviewed["cover"]
        assert cover["key"] == "culture-library"
        assert cover["src"] == "/culture-library.jpg"
        assert cover["alt"] and "AI 생성" in cover["credit"]
        assert cover["kind"] == "illustration"
        assert client.get("/api/newsroom/covers").status_code == 401
        covers = client.get("/api/newsroom/covers", headers=reporter).json()
        chart = next(image for image in covers if image["key"] == "jeju-culture-by-type-2026")
        assert chart["kind"] == "chart" and chart["src"].endswith(".png")
        photo = next(image for image in covers if image["key"] == "jeju-stone-museum")
        assert photo["kind"] == "photo"
        assert photo["attribution"]["license_name"] == "CC0 1.0"
        assert photo["chart"]["key"] == chart["key"]
        assert client.get(f"/api/stories/{slug}").status_code == 404
        assert client.post(prefix, headers=reporter, json={**payload, "cover_key": "unregistered"}).status_code == 422
        assert client.post(first + "/approve", headers=editor).status_code == 409
        assert client.post(first + "/factcheck", headers=editor, json={**checks, "copy_checked": False}).status_code == 409
        assert client.post(first + "/hold", headers=editor, json={"reason": "인구 기준일 재확인"}).status_code == 204
        held = client.get(prefix, headers=editor, params={"state": "held"}).json()
        assert held["rows"][0]["hold_reason"] == "인구 기준일 재확인"
        assert client.post(first + "/factcheck", headers=editor, json=checks).status_code == 409
        assert client.delete(first + "/hold", headers=editor).status_code == 204
        assert client.post(first + "/factcheck", headers=editor, json=checks).status_code == 204
        assert client.get(first, headers=editor).json()["factcheck_complete"]
        assert client.post(first + "/approve", headers=editor).status_code == 204
        assert client.post(first + "/publish", headers=editor).status_code == 204
        assert client.get(f"/api/stories/{slug}").json()["editorial"] == payload["editorial"]
        assert client.get(f"/api/stories/{slug}").json()["cover"] == cover
        summaries = client.get("/api/releases/current").json()["articles"]
        summary = next(item for item in summaries if item["slug"] == slug)
        assert summary["summary"] == payload["editorial"]["deck"]
        assert summary["byline"] == "Story Lab 편집팀"
        assert "author" not in summary
        assert summary["written_at"] and summary["written_at"] <= summary["published_at"]

        changed = {**payload, "cover_key": photo["key"],
                   "editorial": {**payload["editorial"], "body": "새 버전에만 저장된 기사 본문입니다."}}
        revision = client.post(first + "/revisions", headers=reporter, json=changed)
        assert revision.status_code == 201
        second = f"{prefix}/{revision.json()['id']}"
        assert not client.get(second, headers=editor).json()["factcheck_complete"]
        assert not client.get(first, headers=editor).json()["is_latest"]
        assert client.post(first + "/revisions", headers=reporter, json=changed).status_code == 409
        assert client.get(f"/api/stories/{slug}").json()["editorial"] == payload["editorial"]
        assert client.post(second + "/factcheck", headers=editor, json=checks).status_code == 204
        assert client.post(second + "/approve", headers=editor).status_code == 204
        assert client.post(second + "/publish", headers=editor).status_code == 204
        assert client.get(f"/api/stories/{slug}").json()["editorial"] == changed["editorial"]
        assert client.get(f"/api/stories/{slug}").json()["cover"] == photo
        summaries = client.get("/api/releases/current").json()["articles"]
        revised_summary = next(item for item in summaries if item["slug"] == slug)
        assert revised_summary["written_at"] == summary["written_at"]
        assert revised_summary["cover"] == {key: value for key, value in photo.items() if key != "chart"}
    finally:
        with database(write=True) as cursor:
            cursor.execute("DELETE FROM article_version WHERE slug=%s", (slug,))



def test_reader_session_and_admin_registration_control(monkeypatch):
    key = "local-test-admin-credentials-only"
    monkeypatch.setenv("LS_REPORTER_TOKEN", "local-test-reporter-credentials-only")
    monkeypatch.setenv("LS_EDITOR_TOKEN", "local-test-editor-credentials-only")
    monkeypatch.setenv("LS_ADMIN_TOKEN", key)
    username = "qa_" + uuid4().hex[:12]
    signup = {"username": username, "password": "a-local-test-password-2026", "display_name": "검수용 독자"}
    auth = {"Authorization": "Bearer " + key}
    settings = "/api/workspace/admin/settings"
    with TestClient(app) as reader:
        assert reader.get("/api/account/session").json() is None
        assert reader.put(settings, json={"registration_open": False}).status_code == 401
        try:
            assert reader.put(settings, headers=auth, json={"registration_open": False}).status_code == 200
            assert reader.post("/api/account/signup", json=signup).status_code == 403
            assert reader.put(settings, headers=auth, json={"registration_open": True}).status_code == 200
            created = reader.post("/api/account/signup", json=signup)
            assert created.status_code == 201
            assert created.json() == {"username": username, "display_name": "검수용 독자"}
            assert reader.post("/api/account/signup", json=signup).status_code == 409
            assert reader.post("/api/account/login", json={"username": username, "password": "wrong-passw0rd"}).status_code == 401
            login = reader.post("/api/account/login", json=signup)
            assert login.status_code == 200
            assert "HttpOnly" in login.headers["set-cookie"]
            assert reader.get("/api/account/session").json() == created.json()
            assert reader.get("/api/workspace/admin/audit").status_code == 401
            assert reader.post("/api/account/logout").status_code == 204
            assert reader.get("/api/account/session").json() is None
        finally:
            with database(write=True) as cursor:
                cursor.execute("DELETE FROM reader_account WHERE username=%s", (username,))


def test_platform_operations_persist_and_respect_roles(monkeypatch):
    tokens = {role: "test-platform-" + role + "-credentials-2026" for role in ("admin", "reporter", "editor")}
    for role, token in tokens.items():
        monkeypatch.setenv("LS_" + role.upper() + "_TOKEN", token)
    reporter = {"Authorization": "Bearer " + tokens["reporter"]}
    admin = {"Authorization": "Bearer " + tokens["admin"]}
    base = "/api/workspace"

    ledger = client.get(base + "/ledger", headers=reporter)
    assert ledger.status_code == 200
    assert len(ledger.json()["sources"]) == 10
    assert sum(row["observations"] for row in ledger.json()["quality"]["years"]) == 680
    assert client.post(base + "/ledger/validate", headers=reporter).json()["state"] == "completed"

    checked = {"evidence_ids": ["CUL-2026-50-00"]}
    run = client.post(base + "/agents", headers=reporter, json=checked)
    assert run.status_code == 201 and run.json()["state"] == "completed"
    assert "20.31곳" in run.json()["result"]["statements"][0]["text"]
    missing = client.post(base + "/agents", headers=reporter, json={"evidence_ids": ["CUL-2026-99-00"]})
    assert missing.status_code == 201 and missing.json()["state"] == "needs_review"
    assert client.get(base + "/agents", headers=reporter).json()[0]["id"] == missing.json()["id"]
    assert client.get(base + "/admin/usage", headers=reporter).status_code == 403
    usage = client.get(base + "/admin/usage", headers=admin).json()
    assert usage["runs"] >= 2 and usage["needs_review"] >= 1

    knowledge = client.get(base + "/knowledge", headers=reporter, params={"q": "CUL-2026-50-00"}).json()
    assert knowledge["facts"][0]["region"] == "제주"
    for kind in ("research", "business"):
        path = base + "/items/" + kind
        payload = {"title": "검수 주제", "note": "공식 근거와 수치를 확인합니다."}
        created = client.post(path, headers=reporter, json=payload)
        assert created.status_code == 201
        item_id = created.json()["id"]
        updated = client.put(f"{path}/{item_id}", headers=reporter, json={**payload, "state": "done"})
        assert updated.status_code == 200
        assert client.get(path, headers=reporter).json()[0]["state"] == "done"
    assert client.post(base + "/activity", json={"event": "article_read"}).status_code == 204
    assert any(row["event"] == "article_read" and row["total"] >= 1
               for row in client.get(base + "/marketing", headers=reporter).json())
    assert any(entry["action"] == "run_agent" and entry["subject"] == str(run.json()["id"])
               for entry in client.get(base + "/admin/audit", headers=admin).json())



def test_p3_video_and_journal_require_review_and_the_matching_published_version(monkeypatch):
    from life_story.p3_media import checked_bundle
    if checked_bundle() is None:
        pytest.skip("Prepare the existing P3 video/journal package before the media acceptance test")

    reporter_key = "p3-qa-reporter-roles-only-2026"
    editor_key = "p3-qa-editor-roles-only-2026"
    monkeypatch.setenv("LS_REPORTER_TOKEN", reporter_key)
    monkeypatch.setenv("LS_EDITOR_TOKEN", editor_key)
    reporter = {"Authorization": "Bearer " + reporter_key}
    editor = {"Authorization": "Bearer " + editor_key}
    slug = "test-p3-" + uuid4().hex
    base = "/api/newsroom/versions"
    ids = ["CUL-2026-50-00", "CUL-2026-28-00", "CUL-2026-41-00"]
    story = f"/api/stories/{slug}"
    try:
        draft = client.post(base, headers=reporter, json={"slug": slug, "title": "P3 미디어 검수", "evidence_ids": ids})
        assert draft.status_code == 201
        version = draft.json()["id"]
        route = f"{base}/{version}"
        params = {"article_version": version}
        assert client.get("/api/newsroom/p3-media/video").status_code == 401
        assert client.get("/api/newsroom/p3-media/video", headers={**editor, "Range": "bytes=0-19"}).status_code == 206
        assert client.post(f"{route}/p3-media", headers=editor, json={"checked": True}).status_code == 409
        assert client.post(f"{route}/factcheck", headers=editor, json={"checked_evidence_ids": ids}).status_code == 204
        assert client.post(f"{route}/approve", headers=editor).status_code == 204
        assert client.post(f"{route}/p3-media", headers=reporter, json={"checked": True}).status_code == 403
        assert client.post(f"{route}/p3-media", headers=editor, json={"checked": False}).status_code == 422
        media_review = client.post(f"{route}/p3-media", headers=editor, json={"checked": True})
        assert media_review.status_code == 204, media_review.json()
        assert client.get(f"{story}/media/video", params=params).status_code == 404
        assert client.post(f"{route}/publish", headers=editor).status_code == 204
        assert client.get(story).json()["p3_media_available"]
        mp4 = client.get(f"{story}/media/video", params=params, headers={"Range": "bytes=0-21"})
        assert mp4.status_code == 206 and b"ftyp" in mp4.content
        pdf = client.get(f"{story}/media/journal", params=params)
        assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF-")
        second = client.post(f"{route}/revisions", headers=reporter, json={
            "slug": slug, "title": "새 P3 편집본", "evidence_ids": ids,
        })
        next_id = second.json()["id"]
        next_route = f"{base}/{next_id}"
        assert client.post(f"{next_route}/factcheck", headers=editor, json={"checked_evidence_ids": ids}).status_code == 204
        assert client.post(f"{next_route}/approve", headers=editor).status_code == 204
        assert client.post(f"{next_route}/publish", headers=editor).status_code == 204
        assert not client.get(story).json()["p3_media_available"]
        assert client.get(f"{story}/media/journal", params=params).status_code == 404
    finally:
        with database(write=True) as cursor:
            cursor.execute("DELETE FROM article_version WHERE slug=%s", (slug,))
