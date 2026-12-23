from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints, WithJsonSchema


Metric = Literal["rate", "count"]
AssetKind = Literal["card", "video-script", "newsletter"]
EvidenceId = Annotated[str, StringConstraints(pattern=r"^CUL-[0-9]{4}-[0-9]{2}-[0-9]{2}$")]


class Dataset(BaseModel):
    version: str
    first_year: int
    last_year: int
    title: str


class Health(BaseModel):
    status: Literal["ready"]


class ArticleTitle(BaseModel):
    slug: str
    title: str


CoverKey = Annotated[str, StringConstraints(max_length=80, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]


class PhotoAttribution(BaseModel):
    author: str
    source_url: str
    license_name: str
    license_url: str


class ArticleImage(BaseModel):
    key: CoverKey
    src: str
    alt: str
    credit: str
    kind: Literal["illustration", "chart", "photo"] = "illustration"
    attribution: PhotoAttribution | None = None


class ArticleCover(ArticleImage):
    chart: ArticleImage | None = None


class ArticleSummary(ArticleTitle):
    summary: str | None
    published_at: datetime | None
    byline: str | None = None
    written_at: datetime | None = None
    cover: ArticleImage | None = None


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


class FactRecord(BaseModel):
    evidence_id: EvidenceId
    year: int
    region: str
    category: str
    facility_count: int
    population: int
    rate: str
    display_rate: str
    facility_date: date
    population_date: date
    facility_source: str
    population_source: str
    population_row: int
    locations: list[SourceLocation]


class FactSheet(BaseModel):
    version: str
    facts: list[FactRecord]
    sources: list[SourceFile]
    formula: str
    limitation: str


class ArticleBlock(BaseModel):
    evidence_id: str
    text: str


class EditorialCopy(BaseModel):
    deck: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    body: Annotated[str, StringConstraints(strip_whitespace=True, max_length=12000)] = ""
    caption: Annotated[str, StringConstraints(strip_whitespace=True, max_length=240)] = ""


class Article(ArticleTitle):
    id: int
    dataset_version: str
    blocks: list[ArticleBlock]
    editorial: EditorialCopy | None = None
    cover: ArticleCover | None = None
    exports_available: bool
    p3_media_available: bool = False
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
