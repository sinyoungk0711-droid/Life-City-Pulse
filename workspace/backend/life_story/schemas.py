from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, WithJsonSchema


Metric = Literal["rate", "count"]


class Dataset(BaseModel):
    version: str
    first_year: int
    last_year: int
    title: str


class Health(BaseModel):
    status: Literal["ready"]


class ArticleSummary(BaseModel):
    slug: str
    title: str


class Release(BaseModel):
    dataset: Dataset
    articles: list[ArticleSummary]
    stage: Literal["data-preview"]


class FilterOption(BaseModel):
    code: str
    name: str


class Filters(BaseModel):
    dataset: Dataset
    regions: list[FilterOption]
    categories: list[FilterOption]


class MetricRow(BaseModel):
    evidence_id: str
    year: int
    region_code: str
    region: str
    category_code: str
    category: str
    facility_count: int
    population: int
    rate: float
    facility_date: date
    population_date: date


class Metrics(BaseModel):
    version: str
    metric: Metric
    rows: list[MetricRow]


class EvidenceRow(MetricRow):
    population_row: int


class SourceFile(BaseModel):
    filename: str
    publisher: str
    source_url: str
    sha256: str
    collected_at: str


class SourceLocation(BaseModel):
    sheet: str
    rows: list[tuple[int, int]]


class Evidence(BaseModel):
    row: EvidenceRow
    version: str
    sources: list[SourceFile]
    locations: list[SourceLocation]
    formula: str


class ArticleBlock(BaseModel):
    evidence_id: str
    text: str


class Article(ArticleSummary):
    id: int
    dataset_version: str
    blocks: list[ArticleBlock]
    published_at: Annotated[datetime, WithJsonSchema({
        "type": "string",
        "description": "UTC timestamp from MySQL DATETIME, without an offset suffix.",
        "examples": ["2026-12-21T06:00:00.123456"],
    })]


class ErrorDetail(BaseModel):
    detail: str


class ValidationIssue(BaseModel):
    loc: list[str | int]
    msg: str
    type: str


class FilterError(BaseModel):
    detail: str | list[ValidationIssue]
