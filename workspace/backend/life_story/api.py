import csv
import io
import json
import logging
import os
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pymysql.err import Error as DatabaseError

from . import accounts, newsroom, operations, p3_media, schemas
from .content import render_asset
from .db import current_dataset, database
from .facts import FORMULA, LIMITATION, METRIC_COLUMNS, FactInvalid, FactUnavailable, load_facts

app = FastAPI(
    title="Life City Pulse — 우리 동네 생활 관측소",
    version="0.8.0",
    description="Culture Gap 문화시설 지표, 팩트시트, 공개 기사와 로컬 뉴스룸 API.",
    responses={503: {"model": schemas.ErrorDetail, "description": "DB 또는 데이터셋 사용 불가"}},
)
log = logging.getLogger(__name__)
Code = Annotated[str, Query(pattern=r"^\d{2}$", description="두 자리 코드 문자열")]
Year = Annotated[int, Query(ge=1900, le=2200)]
Scope = Literal["library"]
LIBRARY_HISTORY = "public-library-2017-26"


def selected_dataset(scope):
    return LIBRARY_HISTORY if scope == "library" else current_dataset()


FILTER_ERRORS = {422: {"model": schemas.FilterError, "description": "필터 형식 또는 데이터셋 연도 범위 오류"}}
NOT_FOUND = {404: {"model": schemas.ErrorDetail, "description": "현재 데이터 버전에서 대상을 찾을 수 없음"}}
CONFLICT = {409: {"model": schemas.ErrorDetail, "description": "근거나 검수 기록을 다시 확인해야 함"}}


@app.exception_handler(DatabaseError)
def db_error(request, error):
    log.error("MySQL request failed: %s (%s)", request.url.path, type(error).__name__)
    return JSONResponse(status_code=503, content={"detail": "데이터베이스에 연결할 수 없습니다."})


def require_dataset(cursor, scope=None):
    cursor.execute("SELECT version, first_year, last_year, title FROM dataset_version WHERE version=%s",
                   (selected_dataset(scope),))
    row = cursor.fetchone()
    if row is None:
        raise HTTPException(503, "문화시설 데이터 초기 적재가 필요합니다.")
    return row


def filters(cursor, version):
    cursor.execute(
        """SELECT DISTINCT r.code,r.name FROM population_observation p JOIN region r ON r.code=p.region_code
           WHERE p.dataset_version=%s ORDER BY r.code""", (version,))
    regions = cursor.fetchall()
    cursor.execute(
        """SELECT DISTINCT c.code,c.name FROM facility_count f JOIN category c ON c.code=f.category_code
           WHERE f.dataset_version=%s ORDER BY c.code""", (version,))
    categories = cursor.fetchall()
    return {"regions": regions, "categories": categories}


def get_rows(cursor, start_year, end_year, region, category, scope=None):
    dataset = require_dataset(cursor, scope)
    start = start_year if start_year is not None else dataset["first_year"]
    end = end_year if end_year is not None else dataset["last_year"]
    if not dataset["first_year"] <= start <= end <= dataset["last_year"]:
        raise HTTPException(422, f"기간은 {dataset['first_year']}~{dataset['last_year']}년 범위여야 합니다.")

    sql = f"SELECT {METRIC_COLUMNS} FROM culture_metrics WHERE dataset_version=%s AND year BETWEEN %s AND %s"
    params = [dataset["version"], start, end]
    if region:
        sql += " AND region_code=%s"
        params.append(region)
    if category:
        sql += " AND category_code=%s"
        params.append(category)
    cursor.execute(sql + " ORDER BY year,region_code,category_code", params)
    return dataset["version"], cursor.fetchall()


@app.get("/api/health", response_model=schemas.Health, summary="데이터 준비 확인")
def health():
    with database() as cursor:
        require_dataset(cursor)
    return {"status": "ready"}


@app.get("/api/releases/current", response_model=schemas.Release, summary="현재 데이터 버전과 공개 기사 목록")
def release():
    with database() as cursor:
        dataset = require_dataset(cursor)
        cursor.execute(
            """SELECT a.slug, a.title, a.published_at, e.byline, e.written_at,
                      CASE WHEN JSON_TYPE(JSON_EXTRACT(a.manifest, '$.editorial.deck'))='STRING'
                           THEN JSON_UNQUOTE(JSON_EXTRACT(a.manifest, '$.editorial.deck')) END AS summary,
                      JSON_EXTRACT(a.manifest, '$.cover') AS cover
               FROM public_article a LEFT JOIN public_article_editorial e ON e.id=a.id
               WHERE a.dataset_version=%s ORDER BY a.published_at DESC, a.id DESC""",
            (dataset["version"],),
        )
        published = cursor.fetchall()
    for item in published:
        item["cover"] = json.loads(item["cover"]) if item["cover"] else None
    return {"dataset": dataset, "articles": published, "stage": "data-preview"}


@app.get("/api/filters", response_model=schemas.Filters, summary="조회 가능한 시·도와 시설 유형")
def available_filters(scope: Scope | None = None):
    with database() as cursor:
        dataset = require_dataset(cursor, scope)
        return {"dataset": dataset, **filters(cursor, dataset["version"])}


@app.get("/api/metrics", response_model=schemas.Metrics, responses=FILTER_ERRORS, summary="시설 수와 인구 10만 명당 지표")
def metrics(start_year: Year | None = None, end_year: Year | None = None,
            region: Code | None = None, category: Code | None = None, metric: schemas.Metric = "rate",
            scope: Scope | None = None):
    with database() as cursor:
        version, rows = get_rows(cursor, start_year, end_year, region, category, scope)
    return {"version": version, "metric": metric, "rows": rows}


@app.get(
    "/api/exports/metrics.csv",
    summary="같은 필터로 지표 CSV 다운로드",
    response_class=Response,
    responses={
        **FILTER_ERRORS,
        200: {
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
            "headers": {
                "Content-Disposition": {"schema": {"type": "string"}},
                "X-Dataset-Version": {"schema": {"type": "string"}},
                "X-Selected-Metric": {"schema": {"type": "string", "enum": ["rate", "count"]}},
            },
        },
    },
)
def export_csv(start_year: Year | None = None, end_year: Year | None = None,
               region: Code | None = None, category: Code | None = None, metric: schemas.Metric = "rate",
               scope: Scope | None = None):
    with database() as cursor:
        version, rows = get_rows(cursor, start_year, end_year, region, category, scope)
    output = io.StringIO(newline="")
    columns = [field.strip() for field in METRIC_COLUMNS.split(",")]
    writer = csv.DictWriter(output, fieldnames=["dataset_version", *columns])
    writer.writeheader()
    writer.writerows({"dataset_version": version, **r} for r in rows)
    name = "public-library-history.csv" if scope else "culture-gap.csv"
    return Response(output.getvalue().encode("utf-8-sig"), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}"',
                             "X-Dataset-Version": version, "X-Selected-Metric": metric})


@app.get("/api/evidence/{evidence_id}", response_model=schemas.Evidence, responses=NOT_FOUND, summary="분자·분모 및 출처 근거")
def evidence(evidence_id: str, scope: Scope | None = None):
    version = selected_dataset(scope)
    with database() as cursor:
        cursor.execute(
            f"""SELECT {METRIC_COLUMNS},source_locations,facility_filename,population_filename,population_row
                 FROM culture_metrics WHERE dataset_version=%s AND evidence_id=%s""",
            (version, evidence_id))
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(404, "근거를 찾을 수 없습니다.")
        filenames = (row.pop("facility_filename"), row.pop("population_filename"))
        cursor.execute(
            """SELECT filename,publisher,source_url,sha256,collected_at FROM source_file
               WHERE dataset_version=%s AND filename IN (%s,%s) ORDER BY filename""",
            (version, *filenames))
        return {"row": row, "version": version, "sources": cursor.fetchall(),
                "locations": json.loads(row.pop("source_locations")),
                "formula": FORMULA}


@app.get("/api/fact-sheets", response_model=schemas.FactSheet, responses={**NOT_FOUND, **CONFLICT},
         summary="선택한 지표의 검산 결과와 원자료 위치")
def fact_sheet(evidence_id: Annotated[list[schemas.EvidenceId], Query(min_length=1, max_length=8)],
               scope: Scope | None = None):
    with database() as cursor:
        dataset = require_dataset(cursor, scope)
        version = dataset["version"]
        try:
            facts = load_facts(cursor, version, evidence_id)
        except FactUnavailable as error:
            raise HTTPException(404, str(error)) from error
        except FactInvalid as error:
            raise HTTPException(409, str(error)) from error
        names = sorted({fact[key] for fact in facts for key in ("facility_source", "population_source")})
        slots = ",".join(["%s"] * len(names))
        cursor.execute(
            f"""SELECT filename,publisher,source_url,sha256,collected_at FROM source_file
                WHERE dataset_version=%s AND filename IN ({slots}) ORDER BY filename""",
            (version, *names),
        )
        sources = cursor.fetchall()
        if len(sources) != len(names):
            raise HTTPException(409, "일부 원자료 출처를 확인할 수 없습니다.")
    return {"version": version, "facts": facts, "sources": sources, "formula": FORMULA, "limitation": LIMITATION}


def published_article(slug: str):
    with database() as cursor:
        cursor.execute(
            """SELECT id,slug,title,dataset_version,blocks,published_at,manifest
               FROM public_article WHERE slug=%s AND dataset_version=%s""",
            (slug, current_dataset()),
        )
        row = cursor.fetchone()
    if row is None:
        raise HTTPException(404, "공개된 기사가 없습니다.")
    row["blocks"] = json.loads(row["blocks"])
    stored = row.pop("manifest")
    manifest = json.loads(stored) if stored else None
    if manifest is not None and (
        manifest["article_version"], manifest["slug"], manifest["title"], manifest["dataset_version"], manifest["blocks"]
    ) != (row["id"], row["slug"], row["title"], row["dataset_version"], row["blocks"]):
        manifest = None
    return row, manifest


def bound_p3_bundle(article, manifest):
    if manifest is None or article["dataset_version"] != p3_media.DATASET:
        return None
    bundle = p3_media.checked_bundle()
    if bundle is None:
        return None
    with database() as cursor:
        cursor.execute(
            "SELECT 1 FROM public_media_review WHERE article_version_id=%s AND bundle_sha=%s",
            (article["id"], p3_media.BUNDLE_SHA),
        )
        return bundle if cursor.fetchone() else None


@app.get("/api/stories/{slug}", response_model=schemas.Article, responses=NOT_FOUND, summary="현재 공개 기사")
def article(slug: str):
    row, manifest = published_article(slug)
    return {
        **row, "editorial": manifest.get("editorial") if manifest is not None else None,
        "cover": manifest.get("cover") if manifest is not None else None,
        "exports_available": manifest is not None,
        "p3_media_available": bound_p3_bundle(row, manifest) is not None,
    }


@app.get("/api/stories/{slug}/media/{kind}", response_class=FileResponse, summary="승인·발행본의 P3 영상·저널")
def story_media(slug: str, kind: newsroom.MediaKind, article_version: Annotated[int, Query(gt=0)]):
    row, manifest = published_article(slug)
    if row["id"] != article_version or (bundle := bound_p3_bundle(row, manifest)) is None:
        raise HTTPException(404, "이 공개 버전에 검수된 P3 영상·저널이 없습니다.")
    path, media = bundle.locate(kind)
    return FileResponse(path, media_type=media, headers={
        "Cache-Control": "no-cache", "X-Dataset-Version": row["dataset_version"], "X-Article-Version": str(row["id"]),
    })


@app.get(
    "/api/stories/{slug}/exports/{kind}",
    response_class=Response,
    summary="현재 승인·발행된 기사의 파생 원고 다운로드",
    responses={
        **NOT_FOUND,
        **CONFLICT,
        200: {
            "content": {"text/markdown": {"schema": {"type": "string"}}},
            "headers": {
                "Content-Disposition": {"schema": {"type": "string"}},
                "X-Article-Version": {"schema": {"type": "string"}},
                "X-Dataset-Version": {"schema": {"type": "string"}},
            },
        },
    },
)
def article_export(slug: str, kind: schemas.AssetKind, article_version: Annotated[int, Query(gt=0)]):
    row, manifest = published_article(slug)
    if row["id"] != article_version:
        raise HTTPException(404, "요청한 버전은 현재 공개 상태가 아닙니다.")
    if manifest is None:
        raise HTTPException(409, "파생 원고에는 근거 검수가 기록된 발행본이 필요합니다.")
    return Response(
        render_asset(row, manifest, kind),
        media_type="text/markdown",
        headers={
            "Content-Disposition": f'attachment; filename="culture-gap-{row["id"]}-{kind}.md"',
            "X-Article-Version": str(row["id"]),
            "X-Dataset-Version": row["dataset_version"],
        },
    )


app.include_router(newsroom.router)
app.include_router(accounts.router)
app.include_router(operations.router)


# The built single-page client can share the API's localhost origin.
if os.environ.get("LS_SERVE_WEB") == "1":
    frontend = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if not (frontend / "index.html").is_file():
        raise RuntimeError("Build the frontend with npm run build before setting LS_SERVE_WEB=1.")
    def web_frontend():
        return FileResponse(frontend / "index.html", headers={"Cache-Control": "no-cache"})

    for page in ("/newsroom", "/category", "/article", "/investigations", "/data-lab", "/search", "/login", "/signup", "/screens"):
        app.add_api_route(page, web_frontend, include_in_schema=False)

    app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
