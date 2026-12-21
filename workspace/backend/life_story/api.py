import csv
import io
import json
import logging
import os
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pymysql.err import Error as DatabaseError

from . import schemas
from .db import current_dataset, database

app = FastAPI(
    title="Life City Pulse — 우리 동네 생활 관측소",
    version="0.1.0",
    description="Culture Gap의 지역별 문화시설 지표, 근거, 발행 기사 조회 API.",
    responses={503: {"model": schemas.ErrorDetail, "description": "DB 또는 데이터셋 사용 불가"}},
)
log = logging.getLogger(__name__)
Code = Annotated[str, Query(pattern=r"^\d{2}$", description="두 자리 코드 문자열")]
Year = Annotated[int, Query(ge=1900, le=2200)]
FILTER_ERRORS = {422: {"model": schemas.FilterError, "description": "필터 형식 또는 데이터셋 연도 범위 오류"}}
NOT_FOUND = {404: {"model": schemas.ErrorDetail, "description": "현재 데이터 버전에서 대상을 찾을 수 없음"}}
METRIC_COLUMNS = """evidence_id, year, region_code, region, category_code, category,
facility_count, population, rate, facility_date, population_date"""


@app.exception_handler(DatabaseError)
def db_error(request, error):
    log.error("MySQL request failed: %s (%s)", request.url.path, type(error).__name__)
    return JSONResponse(status_code=503, content={"detail": "데이터베이스에 연결할 수 없습니다."})


def require_dataset(cursor):
    cursor.execute("SELECT version, first_year, last_year, title FROM dataset_version WHERE version=%s",
                   (current_dataset(),))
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


def get_rows(cursor, start_year, end_year, region, category):
    dataset = require_dataset(cursor)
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
        cursor.execute("SELECT slug, title FROM public_article WHERE dataset_version=%s",
                       (dataset["version"],))
        published = cursor.fetchall()
    return {"dataset": dataset, "articles": published, "stage": "data-preview"}


@app.get("/api/filters", response_model=schemas.Filters, summary="조회 가능한 시·도와 시설 유형")
def available_filters():
    with database() as cursor:
        dataset = require_dataset(cursor)
        return {"dataset": dataset, **filters(cursor, dataset["version"])}


@app.get("/api/metrics", response_model=schemas.Metrics, responses=FILTER_ERRORS, summary="시설 수와 인구 10만 명당 지표")
def metrics(start_year: Year | None = None, end_year: Year | None = None,
            region: Code | None = None, category: Code | None = None, metric: schemas.Metric = "rate"):
    with database() as cursor:
        version, rows = get_rows(cursor, start_year, end_year, region, category)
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
               region: Code | None = None, category: Code | None = None, metric: schemas.Metric = "rate"):
    with database() as cursor:
        version, rows = get_rows(cursor, start_year, end_year, region, category)
    output = io.StringIO(newline="")
    columns = [field.strip() for field in METRIC_COLUMNS.split(",")]
    writer = csv.DictWriter(output, fieldnames=["dataset_version", *columns])
    writer.writeheader()
    writer.writerows({"dataset_version": version, **r} for r in rows)
    return Response(output.getvalue().encode("utf-8-sig"), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="culture-gap.csv"',
                             "X-Dataset-Version": version, "X-Selected-Metric": metric})


@app.get("/api/evidence/{evidence_id}", response_model=schemas.Evidence, responses=NOT_FOUND, summary="분자·분모 및 출처 근거")
def evidence(evidence_id: str):
    with database() as cursor:
        cursor.execute(
            f"""SELECT {METRIC_COLUMNS},source_locations,facility_filename,population_filename,population_row
                 FROM culture_metrics WHERE dataset_version=%s AND evidence_id=%s""",
            (current_dataset(), evidence_id))
        row = cursor.fetchone()
        if row is None:
            raise HTTPException(404, "근거를 찾을 수 없습니다.")
        filenames = (row.pop("facility_filename"), row.pop("population_filename"))
        cursor.execute(
            """SELECT filename,publisher,source_url,sha256,collected_at FROM source_file
               WHERE dataset_version=%s AND filename IN (%s,%s) ORDER BY filename""",
            (current_dataset(), *filenames))
        return {"row": row, "version": current_dataset(), "sources": cursor.fetchall(),
                "locations": json.loads(row.pop("source_locations")),
                "formula": "문화시설 수 ÷ 주민등록 인구 × 100,000"}


@app.get("/api/stories/{slug}", response_model=schemas.Article, responses=NOT_FOUND, summary="현재 공개 기사")
def article(slug: str):
    with database() as cursor:
        cursor.execute(
            """SELECT id,slug,title,dataset_version,blocks,published_at FROM public_article
               WHERE slug=%s AND dataset_version=%s""", (slug, current_dataset()))
        row = cursor.fetchone()
    if row is None:
        raise HTTPException(404, "공개된 기사가 없습니다.")
    row["blocks"] = json.loads(row["blocks"])
    return row

# The built single-page client can share the API's localhost origin.
if os.environ.get("LS_SERVE_WEB") == "1":
    frontend = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if not (frontend / "index.html").is_file():
        raise RuntimeError("Build the frontend with npm run build before setting LS_SERVE_WEB=1.")
    app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
