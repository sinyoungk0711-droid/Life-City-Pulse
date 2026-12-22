"""Authenticated local workflow for creating, verifying and publishing stored articles."""
from datetime import datetime
import os
from secrets import compare_digest
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, StringConstraints

from . import editor
from .schemas import ArticleBlock, EditorialCopy, EvidenceId, FactRecord


Role = Literal["reporter", "editor"]
State = Literal["draft", "approved", "published", "superseded"]
VersionId = Annotated[int, Path(gt=0)]
EvidenceIds = Annotated[list[EvidenceId], Field(min_length=1, max_length=8)]
Slug = Annotated[str, StringConstraints(max_length=80, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]
bearer = HTTPBearer(auto_error=False, scheme_name="NewsroomAccessKey")
router = APIRouter(prefix="/api/newsroom", tags=["로컬 뉴스룸"])


class Session(BaseModel):
    role: Role


class DraftInput(BaseModel):
    slug: Slug
    title: Title
    evidence_ids: EvidenceIds
    editorial: EditorialCopy = Field(default_factory=EditorialCopy)


class ApprovalInput(BaseModel):
    checked_evidence_ids: EvidenceIds


class FactcheckInput(ApprovalInput):
    copy_checked: bool = False


class HoldInput(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class VersionCreated(BaseModel):
    id: int


class VersionSummary(BaseModel):
    id: int
    slug: str
    title: str
    dataset_version: str
    author: str
    state: State
    reviewer: str | None
    reviewed_at: datetime | None
    published_at: datetime | None
    hold_reason: str | None
    checked_at: datetime | None
    is_latest: bool


class Activity(BaseModel):
    id: int
    title: str
    state: State
    hold_reason: str | None
    checked_at: datetime | None
    reviewed_at: datetime | None
    published_at: datetime | None


class ActiveArticle(Activity):
    slug: str
    author: str
    reviewer: str | None
    evidence_count: int


class Dashboard(BaseModel):
    region_count: int
    article_count: int
    active: ActiveArticle | None
    recent: list[Activity]


class VersionList(BaseModel):
    rows: list[VersionSummary]
    next_before: int | None


class Review(BaseModel):
    article_version: int
    slug: str
    title: str
    dataset_version: str
    author: str
    state: State
    reviewer: str | None
    reviewed_at: datetime | None
    published_at: datetime | None
    blocks: list[ArticleBlock]
    facts: list[FactRecord]
    editorial: EditorialCopy | None = None
    hold_reason: str | None
    checked_by: str | None
    checked_at: datetime | None
    factcheck_complete: bool
    is_latest: bool


def access_role(
    response: Response,
    auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> Role:
    response.headers["Cache-Control"] = "no-store"
    reporter = os.environ.get("LS_REPORTER_TOKEN", "")
    verifier = os.environ.get("LS_EDITOR_TOKEN", "")
    if min(len(reporter), len(verifier)) < 24 or reporter == verifier:
        raise HTTPException(503, "로컬 뉴스룸 접속 키를 먼저 설정하세요.")
    if auth is not None:
        token = auth.credentials.encode("utf-8")
        if compare_digest(token, reporter.encode("utf-8")):
            return "reporter"
        if compare_digest(token, verifier.encode("utf-8")):
            return "editor"
    raise HTTPException(401, "뉴스룸 접속 키를 확인하세요.", headers={"WWW-Authenticate": "Bearer"})


Access = Annotated[Role, Depends(access_role)]


def require_role(actual: Role, expected: Role):
    if actual != expected:
        raise HTTPException(403, "이 작업을 수행할 수 있는 역할로 접속하세요.")


@router.get("/session", summary="뉴스룸 접속 역할 확인")
def session(role: Access) -> Session:
    return Session(role=role)


@router.get("/dashboard", response_model=Dashboard, summary="뉴스룸 요약과 최근 기사 활동")
def dashboard(role: Access):
    return editor.dashboard()


@router.get("/versions", response_model=VersionList, summary="뉴스룸 기사 버전 목록")
def list_versions(
    role: Access, before: Annotated[int | None, Query(gt=0)] = None, state: State | Literal["held"] | None = None,
):
    return editor.versions(before, state)


@router.post("/versions", status_code=201, summary="팩트시트 근거를 연결한 기사 초안 저장")
def new_draft(body: DraftInput, role: Access) -> VersionCreated:
    require_role(role, "reporter")
    try:
        return VersionCreated(id=editor.create_draft(
            body.slug, body.title, role, body.evidence_ids, editorial=body.editorial.model_dump(),
        ))
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@router.post("/versions/{version_id}/revisions", status_code=201, summary="최신 기사에서 새 개정판 작성")
def revise(version_id: VersionId, body: DraftInput, role: Access) -> VersionCreated:
    require_role(role, "reporter")
    try:
        return VersionCreated(id=editor.create_draft(
            body.slug, body.title, role, body.evidence_ids, editorial=body.editorial.model_dump(), base_version=version_id,
        ))
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.get("/versions/{version_id}", response_model=Review, summary="기사 문장과 근거 검산")
def review_version(version_id: VersionId, role: Access):
    try:
        return editor.review(version_id)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.post("/versions/{version_id}/factcheck", status_code=204, summary="팩트체크 및 편집 원고 대조 기록")
def check_version(version_id: VersionId, body: FactcheckInput, role: Access):
    require_role(role, "editor")
    try:
        editor.factcheck(version_id, role, body.checked_evidence_ids, body.copy_checked)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.post("/versions/{version_id}/hold", status_code=204, summary="사유를 기록해 검수 보류")
def hold_version(version_id: VersionId, body: HoldInput, role: Access):
    require_role(role, "editor")
    try:
        editor.set_hold(version_id, body.reason)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.delete("/versions/{version_id}/hold", status_code=204, summary="검수 보류 해제")
def release_hold(version_id: VersionId, role: Access):
    require_role(role, "editor")
    try:
        editor.set_hold(version_id, None)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.post("/versions/{version_id}/approve", status_code=204, summary="현재 확인된 버전의 편집 승인")
def approve_version(version_id: VersionId, role: Access, body: ApprovalInput | None = None):
    require_role(role, "editor")
    try:
        editor.approve(
            version_id, role, checked_evidence_ids=body.checked_evidence_ids if body else None,
            require_factcheck=body is None,
        )
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.post("/versions/{version_id}/publish", status_code=204, summary="현재 승인본 공개")
def publish_version(version_id: VersionId, role: Access):
    require_role(role, "editor")
    try:
        editor.publish(version_id)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error
