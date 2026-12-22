"""Operational screens for the local Culture Gap newsroom."""
from datetime import date, datetime
import json
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, StringConstraints

from .accounts import registration_open
from .activity import audit
from .db import current_dataset, database
from .facts import load_facts, statement
from .newsroom import Access, EvidenceIds, require_role
from .storyboard import configuration, storyboard

router = APIRouter(prefix="/api/workspace", tags=["편집 업무 공간"])
WorkKind = Literal["research", "business"]
RunKind = Literal["agent", "quality"]
Event = Literal["home_view", "category_view", "investigation_view", "analysis_view", "article_read", "source_open"]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]


class RunInput(BaseModel):
    evidence_ids: EvidenceIds
    engine: Literal["rules", "openai"] = "rules"


class EventInput(BaseModel):
    event: Event


class WorkInput(BaseModel):
    title: Title
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]


class WorkUpdate(WorkInput):
    state: Literal["open", "done"]


class WorkItem(WorkUpdate):
    id: int
    actor: str
    updated_at: datetime


class Run(BaseModel):
    id: int
    state: Literal["completed", "needs_review"]
    result: dict
    actor: str
    dataset_version: str
    created_at: datetime


class Source(BaseModel):
    filename: str
    publisher: str
    source_url: str
    sha256: str
    collected_at: str


class Observation(BaseModel):
    year: int
    regions: int
    observations: int


class Quality(BaseModel):
    version: str
    first_year: int
    last_year: int
    district_count: int
    category_count: int
    years: list[Observation]
    gaps: list[int]


class Ledger(BaseModel):
    quality: Quality
    sources: list[Source]
    latest: Run | None


class KnowledgeFact(BaseModel):
    evidence_id: str
    year: int
    region: str
    category: str
    facility_count: int
    population: int
    rate: float


class SearchResults(BaseModel):
    facts: list[KnowledgeFact]
    sources: list[Source]


class SettingInput(BaseModel):
    registration_open: bool


class Settings(SettingInput):
    dataset_version: str
    readers: int
    roles: list[str]


class TrafficRow(BaseModel):
    day: date
    event: Event
    total: int


class Usage(BaseModel):
    runs: int
    completed: int
    needs_review: int
    records: list[Run]


class AuditEntry(BaseModel):
    id: int
    actor: str
    action: str
    subject: str
    created_at: datetime


def audit_write(role):
    if role not in {"reporter", "editor"}:
        raise HTTPException(403, "작성자 또는 편집자 역할로 접속하세요.")


def quality(cursor, version):
    cursor.execute("SELECT version,first_year,last_year FROM dataset_version WHERE version=%s", (version,))
    dataset = cursor.fetchone()
    if dataset is None:
        raise HTTPException(503, "문화시설 데이터 초기 적재가 필요합니다.")
    cursor.execute("SELECT COUNT(*) AS count FROM region")
    regions = cursor.fetchone()["count"]
    cursor.execute("SELECT COUNT(*) AS count FROM category")
    categories = cursor.fetchone()["count"]
    cursor.execute(
        """SELECT year,COUNT(DISTINCT region_code) AS regions,COUNT(*) AS observations
           FROM culture_metrics WHERE dataset_version=%s GROUP BY year ORDER BY year""", (version,),
    )
    years = cursor.fetchall()
    complete = {row["year"] for row in years
                if row["regions"] == regions and row["observations"] == regions * categories}
    return {**dataset, "district_count": regions, "category_count": categories, "years": years,
            "gaps": sorted(set(range(dataset["first_year"], dataset["last_year"] + 1)) - complete)}


def run_records(cursor, kind, count=20):
    cursor.execute(
        """SELECT id,state,result,actor,dataset_version,created_at FROM platform_run
           WHERE kind=%s ORDER BY id DESC LIMIT %s""", (kind, count),
    )
    return [{**row, "result": json.loads(row["result"])} for row in cursor.fetchall()]


def save_run(cursor, kind, state, result, role, version):
    cursor.execute(
        """INSERT INTO platform_run (kind,dataset_version,state,result,actor,created_at)
           VALUES (%s,%s,%s,%s,%s,UTC_TIMESTAMP(6))""",
        (kind, version, state, json.dumps(result, ensure_ascii=False), role),
    )
    run_id = cursor.lastrowid
    audit(cursor, role, "run_" + kind, run_id)
    cursor.execute(
        "SELECT id,state,result,actor,dataset_version,created_at FROM platform_run WHERE id=%s", (run_id,),
    )
    row = cursor.fetchone()
    return {**row, "result": result}


@router.get("/ledger", response_model=Ledger, summary="공식 출처 원장과 문화시설 데이터 품질")
def ledger(role: Access):
    version = current_dataset()
    with database(write=True) as cursor:
        summary = quality(cursor, version)
        cursor.execute(
            """SELECT filename,publisher,source_url,sha256,collected_at FROM source_file
               WHERE dataset_version=%s ORDER BY filename""", (version,),
        )
        sources = cursor.fetchall()
        runs = run_records(cursor, "quality", 1)
    return {"quality": summary, "sources": sources, "latest": runs[0] if runs else None}


@router.post("/ledger/validate", status_code=201, response_model=Run, summary="현재 원장 결합 품질 검사 기록")
def validate_ledger(role: Access):
    audit_write(role)
    version = current_dataset()
    with database(write=True) as cursor:
        summary = quality(cursor, version)
        state = "needs_review" if summary["gaps"] else "completed"
        return save_run(cursor, "quality", state, summary, role, version)


@router.get("/agents", response_model=list[Run], summary="근거 분석 작업 이력")
def agents(role: Access):
    with database(write=True) as cursor:
        return run_records(cursor, "agent")


@router.get("/agents/capabilities", summary="뉴스룸 영상 연출안 제공 여부")
def agent_capabilities(role: Access) -> dict[str, bool]:
    return {"openai": all(configuration())}


@router.post("/agents", status_code=201, response_model=Run, summary="근거 분석 및 선택형 AI 영상 연출안 생성")
def run_agent(body: RunInput, role: Access):
    audit_write(role)
    key, model = configuration()
    if body.engine == "openai" and (not key or not model):
        raise HTTPException(503, "서버에 OpenAI API 키와 모델을 설정하세요.")
    if body.engine == "openai" and len(body.evidence_ids) > 3:
        raise HTTPException(422, "60초 연출안은 근거 ID를 최대 3개까지 사용합니다.")
    version = current_dataset()
    with database(write=True) as cursor:
        summary = quality(cursor, version)
        result = {
            "engine": body.engine,
            "evidence_ids": body.evidence_ids,
            "steps": [
                {"name": "취재 범위 설정", "detail": "데이터 버전 " + version},
                {"name": "원자료 결합 점검", "detail": f"{len(summary['years'])}개 연도 · {summary['district_count']}개 시·도"},
            ],
            "statements": [],
            "note": "",
        }
        try:
            if summary["gaps"]:
                raise ValueError("지역·유형 결합을 추가 확인할 연도: " + ", ".join(map(str, summary["gaps"])))
            facts = load_facts(cursor, version, body.evidence_ids)
            result["steps"].extend([
                {"name": "팩트시트 재검산", "detail": f"{len(facts)}개 근거의 산식과 기준일 확인"},
                {"name": "기사 수치 문장 생성", "detail": "규칙 기반으로 생성. 편집자가 원자료를 대조합니다."},
            ])
            result["statements"] = [{"evidence_id": fact["evidence_id"], "text": statement(fact)} for fact in facts]
            state = "completed"
        except ValueError as error:
            result["note"] = str(error)
            state = "needs_review"
    if body.engine == "openai" and state == "completed":
        try:
            result["storyboard"] = storyboard(facts, key, model)
            result["steps"].append({"name": "OpenAI 영상 연출안", "detail": "근거 ID별 화면·이미지 프롬프트 생성"})
        except (OSError, ValueError, TypeError, KeyError):
            result["note"] = "AI 연출안을 받을 수 없습니다. 모델 설정 또는 응답 형식을 확인하세요. 검산 문장은 보존했습니다."
            state = "needs_review"
    with database(write=True) as cursor:
        return save_run(cursor, "agent", state, result, role, version)


@router.get("/knowledge", response_model=SearchResults, summary="근거 ID, 지역, 시설과 공식 출처 검색")
def knowledge(role: Access, q: Annotated[str, Query(min_length=1, max_length=100)]):
    q = q.strip()
    if not q:
        raise HTTPException(422, "검색어를 입력하세요.")
    match = f"%{q}%"
    version = current_dataset()
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT evidence_id,year,region,category,facility_count,population,rate FROM culture_metrics
               WHERE dataset_version=%s AND (evidence_id LIKE %s OR region LIKE %s OR category LIKE %s)
               ORDER BY year DESC,region_code,category_code LIMIT 50""", (version, match, match, match),
        )
        facts = cursor.fetchall()
        cursor.execute(
            """SELECT filename,publisher,source_url,sha256,collected_at FROM source_file
               WHERE dataset_version=%s AND (filename LIKE %s OR publisher LIKE %s)
               ORDER BY filename LIMIT 50""", (version, match, match),
        )
        return {"facts": facts, "sources": cursor.fetchall()}


@router.get("/items/{kind}", response_model=list[WorkItem], summary="취재 질문 또는 사업 가설 목록")
def work_items(kind: WorkKind, role: Access):
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT id,title,note,state,actor,updated_at FROM work_item WHERE kind=%s ORDER BY id DESC LIMIT 100""",
            (kind,),
        )
        return cursor.fetchall()


@router.post("/items/{kind}", status_code=201, response_model=WorkItem, summary="취재 질문 또는 사업 가설 등록")
def new_item(kind: WorkKind, body: WorkInput, role: Access):
    audit_write(role)
    with database(write=True) as cursor:
        cursor.execute(
            """INSERT INTO work_item (kind,title,note,actor,updated_at) VALUES (%s,%s,%s,%s,UTC_TIMESTAMP(6))""",
            (kind, body.title, body.note, role),
        )
        item_id = cursor.lastrowid
        audit(cursor, role, "create_" + kind, item_id)
        cursor.execute("SELECT id,title,note,state,actor,updated_at FROM work_item WHERE id=%s", (item_id,))
        return cursor.fetchone()


@router.put("/items/{kind}/{item_id}", response_model=WorkItem, summary="취재 계획 또는 사업 가설의 내용과 검증 상태 수정")
def update_item(kind: WorkKind, item_id: int, body: WorkUpdate, role: Access):
    audit_write(role)
    with database(write=True) as cursor:
        cursor.execute(
            """UPDATE work_item SET title=%s,note=%s,state=%s,actor=%s,updated_at=UTC_TIMESTAMP(6)
               WHERE id=%s AND kind=%s""", (body.title, body.note, body.state, role, item_id, kind),
        )
        if not cursor.rowcount:
            raise HTTPException(404, "작업 항목을 찾을 수 없습니다.")
        audit(cursor, role, "update_" + kind, item_id)
        cursor.execute("SELECT id,title,note,state,actor,updated_at FROM work_item WHERE id=%s", (item_id,))
        return cursor.fetchone()


@router.post("/activity", status_code=204, summary="사용자 식별자 없이 로컬 활동 횟수 기록")
def log_activity(body: EventInput):
    with database(write=True) as cursor:
        cursor.execute(
            """INSERT INTO daily_activity (day,event,total) VALUES (DATE(UTC_TIMESTAMP() + INTERVAL 9 HOUR),%s,1)
               ON DUPLICATE KEY UPDATE total=total+1""", (body.event,),
        )


@router.get("/marketing", response_model=list[TrafficRow], summary="최근 30일 로컬 활동 합계")
def marketing(role: Access):
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT day,event,total FROM daily_activity
               WHERE day >= DATE(UTC_TIMESTAMP() + INTERVAL 9 HOUR) - INTERVAL 29 DAY
               ORDER BY day DESC,event""",
        )
        return cursor.fetchall()


def get_settings(cursor):
    open_state = registration_open(cursor)
    cursor.execute("SELECT COUNT(*) AS readers FROM reader_account")
    return {"registration_open": open_state, "dataset_version": current_dataset(),
            "readers": cursor.fetchone()["readers"], "roles": ["reporter", "editor", "admin"]}


@router.get("/admin/settings", response_model=Settings, summary="관리자 설정과 로컬 독자 계정 집계")
def settings(role: Access):
    require_role(role, "admin")
    with database(write=True) as cursor:
        return get_settings(cursor)


@router.put("/admin/settings", response_model=Settings, summary="독자 회원가입 활성화 또는 중지")
def update_settings(body: SettingInput, role: Access):
    require_role(role, "admin")
    value = "1" if body.registration_open else "0"
    with database(write=True) as cursor:
        cursor.execute(
            """INSERT INTO platform_setting(name,value) VALUES ('registration_open',%s)
               ON DUPLICATE KEY UPDATE value=%s""", (value, value),
        )
        audit(cursor, role, "registration_setting", "open" if body.registration_open else "closed")
        return get_settings(cursor)


@router.get("/admin/usage", response_model=Usage, summary="로컬 근거 분석 실행 횟수와 결과")
def usage(role: Access):
    require_role(role, "admin")
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT COUNT(*) AS runs,COUNT(IF(state='completed',1,NULL)) AS completed,
                      COUNT(IF(state='needs_review',1,NULL)) AS needs_review
               FROM platform_run WHERE kind='agent'""",
        )
        return {**cursor.fetchone(), "records": run_records(cursor, "agent")}


@router.get("/admin/audit", response_model=list[AuditEntry], summary="편집·데이터 작업과 운영 변경 기록")
def audit_entries(role: Access, before: Annotated[int | None, Query(gt=0)] = None):
    require_role(role, "admin")
    with database(write=True) as cursor:
        cursor.execute(
            """SELECT id,actor,action,subject,created_at FROM platform_audit
               WHERE (%s IS NULL OR id < %s) ORDER BY id DESC LIMIT 50""", (before, before),
        )
        return cursor.fetchall()
