# Life City Pulse — 우리 동네 생활 관측소 | ERD

**LS-PL-006 · v1.3 · 2026-12-22 · Story Lab**

공공데이터 · 지역경제 · 데이터 저널리즘

지역별 기후·교통·생활·물가 등 주요 생활 지표의 변화를 자동으로 분석하고 뉴스로 전달하는 서비스입니다. 첫 시연은 전국 17개 시·도의 문화시설 공급량을 비교하는 Culture Gap입니다.

범위는 Culture Gap 첫 시연의 MySQL 물리 구조다. 테이블 8개와 조회 뷰 2개를 [스키마](../db/001_schema.sql)에 맞췄다. 기존 P3 논리 설계의 확장 항목은 마지막 표에서 구현 범위를 확인할 수 있다.

## 1. 데이터셋과 출처

```mermaid
erDiagram
    direction TB
    dataset_version ||--o{ source_file : includes
    source_file ||--o{ population_observation : documents
    source_file ||--o{ facility_count : documents
    population_observation ||--o{ facility_count : provides_denominator

    dataset_version {
        varchar version PK
        smallint first_year
        smallint last_year
        varchar title
    }
    source_file {
        varchar dataset_version PK, FK
        varchar filename PK
        varchar publisher
        varchar source_url
        char sha256
        varchar collected_at
    }
    population_observation {
        varchar dataset_version PK, FK
        smallint year PK
        char region_code PK, FK
        int population
        date reference_date
        varchar source_filename FK
        int source_row
    }
    facility_count {
        varchar dataset_version PK, FK
        smallint year PK, FK
        char region_code PK, FK
        char category_code PK, FK
        int facility_count
        date reference_date
        varchar source_filename FK
        json source_locations
    }
```

## 2. 지역·분류와 기사

```mermaid
erDiagram
    direction TB
    region ||--o{ population_observation : identifies
    population_observation ||--o{ facility_count : provides_denominator
    category ||--o{ facility_count : classifies
    dataset_version ||--o{ article_version : supports
    article_version ||--o| article_verification : reviewed_as

    region {
        char code PK
        varchar name
    }
    category {
        char code PK
        varchar name
    }
    article_verification {
        bigint article_version_id PK, FK
        json manifest
    }
    article_version {
        bigint id PK
        varchar slug
        varchar dataset_version FK
        varchar title
        varchar author
        json blocks
        enum state
        varchar reviewer
        datetime reviewed_at
        datetime published_at
        varchar current_slug UK
    }
```

### 표 1. 기본키와 외래키

| 테이블 | PK | FK 및 주요 규칙 |
| --- | --- | --- |
| `dataset_version` | `version` | 시작 연도 ≤ 종료 연도 |
| `source_file` | `(dataset_version, filename)` | `dataset_version → dataset_version.version`. 같은 이름의 원본도 버전을 바꿔 추적한다. SHA-256은 출처 식별 필드이며 고유키 제약은 없다. |
| `region` | `code` | 두 자리 시·도 코드. 지역명은 표시용이다. |
| `category` | `code` | 두 자리 시설 코드. `00`은 전체다. |
| `population_observation` | `(dataset_version, year, region_code)` | `region_code → region.code`, `(dataset_version, source_filename) → source_file(dataset_version, filename)`. 인구와 원본 행 번호는 양수다. |
| `facility_count` | `(dataset_version, year, region_code, category_code)` | 처음 세 항목은 `population_observation` 복합키를 참조한다. `category_code → category.code`, `(dataset_version, source_filename) → source_file(dataset_version, filename)`. 출처 위치는 JSON 배열이다. |
| `article_version` | `id` (자동 증가) | `dataset_version → dataset_version.version`. 상태가 `published`인 행의 `current_slug`만 값을 갖는다. 해당 생성 열의 UNIQUE 제약으로 slug별 발행 버전은 최대 하나다. |

### 표 2. 읽기 뷰와 콘텐츠 연결

| 항목 | 동작 |
| --- | --- |
| `culture_metrics` | 분자 `facility_count`와 분모 `population_observation`을 `(dataset_version, year, region_code)`로 결합하고 지역·유형 명칭을 붙인다. 인구 10만 명당 시설 수는 `시설 수 × 100,000 ÷ 주민등록 인구`로 계산해 소수 8자리로 저장 없이 조회한다. |
| 근거 ID | `CUL-{year}-{region_code}-{category_code}`. 예시 `CUL-2026-50-00`. ID 문자열 자체에는 버전이 없으므로 저장·교차 검증 시 `(dataset_version, evidence_id)`를 사용한다. |
| 원자료 위치 | `facility_count.source_locations`에 시트명과 행 범위를 기록한다. 분모는 `population_observation.source_row`를 사용한다. 각 원본의 기관, URL, 해시, 수집 기록은 `source_file`로 찾는다. |
| `public_article` | `article_version` 중 `published` 상태만 반환한다. API가 현재 데이터 버전으로 추가 필터링한다. 공개 읽기 계정에는 원본 기사 버전 테이블 조회 권한을 부여하지 않는다. |
| 기사와 근거 | `article_version.blocks[].evidence_id`를 규칙 기반 초안 생성 시 해당 데이터셋의 `culture_metrics`에서 검증한다. 연결은 애플리케이션 규칙으로 적용하며 `blocks`의 JSON 요소에는 SQL FK가 없다. |

`article_verification`은 `article_version_id`를 기본키와 외래키로 사용하므로 기사 버전마다 검수 스냅샷을 최대 한 건 보관한다. 스냅샷은 기사 제목·문장과 계산 검증을 마친 근거를 기록한다. 과거 공개 버전의 스냅샷은 보존된다.

## 3. 편집 상태와 검수

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> approved: 독립 검수자 승인
    approved --> published: 최신 버전과 데이터 버전 확인
    published --> superseded: 새 승인 버전 발행
```

- [편집 CLI](../backend/life_story/editor.py)는 발행 시 같은 slug의 버전들을 잠근 뒤 최신 승인본과 현재 데이터 버전이 맞는지 검사한다. 발행 직전에 기사·근거를 검수 스냅샷과 대조한다. 기존 공개본의 상태 변경과 새 공개본 발행을 한 트랜잭션에서 처리한다.
- `ck_human_approval`은 상태에 맞는 검수자와 승인·발행시각을 요구한다. 작업자 이름은 로컬 CLI 입력값이다. 서비스 운영에서 사용하는 실제 회원 인증·팀 권한 관리는 확장 설계다.
- 로컬 초기 적재 검수 기준은 출처 10건, 인구 85건, 집계 680건이다. 집계의 단위는 5개 연도 × 17개 시·도 × 8개 유형 코드(전체 포함)다.

## 4. 기존 P3 논리 ERD와 대응

| 논리 설계 영역 | Culture Gap 구현 위치 | 이후 필요한 설계 |
| --- | --- | --- |
| `SOURCE`, `SOURCE_FILE`, `DATASET_INPUT` | `source_file`과 `dataset_version` | 독립 출처 카탈로그·라이선스·원본 저장소와 재사용 원본의 연결 테이블 |
| `FACILITY_OBS`, `POPULATION_OBS`, `METRIC_FACT`, `FACT_SOURCE` | `facility_count`, `population_observation`, `culture_metrics` | 개별 시설 원자료와 품질 로그의 DB 이력·독립 팩트 및 근거 연결 |
| `ARTICLE`, `ARTICLE_VERSION`, `CLAIM_FACT`, `EDITOR_REVIEW`, `RELEASE` | `article_version`, `blocks`, `public_article` | 회원 계정 바인딩, 주장 단위 팩트 매핑, 승인 해시와 발행 매니페스트 |
| `AGENT_RUN`, `MEDIA_ASSET`, `RELEASE_ASSET` | P3 확장 설계 | Agent 실행 이력, 미디어 자산 및 채널별 발행 버전 |

스키마 생성은 [001_schema.sql](../db/001_schema.sql), 공식 집계의 초기 적재는 [002_culture_gap.sql](../db/002_culture_gap.sql), 로컬 역할 부여는 [003_roles.sql](../db/003_roles.sql)을 사용한다.

공공도서관의 `public-library-2017-26` 버전을 같은 테이블에 추가한다. `year`는 총람 기준 연도다. `source_file`에 시설 XLSX 10개와 주민등록 인구 CSV 10개의 원본 위치와 해시를 기록한다. `population_observation` 및 `facility_count`에는 각각 170행이 있으며, 기존 버전과 복합키로 구분한다. 원장 검산용 CSV는 도서관 시설·연도 기준 11,793행과 총람 원자료 행 번호를 제공한다. [007_library_history.sql](../db/007_library_history.sql) · [관측 데이터](../data/public_library_facility_years.csv)

### 뉴스룸 편집 데이터

`article_workspace.article_version_id`는 기사 버전과 1대1로 연결된다. `deck`, `body`, `caption`은 해당 버전의 편집 원고다. `hold_reason`은 검수 보류 사유를, `checked_manifest`, `checked_by`, `checked_at`은 팩트체크 당시 원고와 근거를 기록한다. 보류 시 팩트체크 기록을 초기화하고, 수정 시 새 기사 버전을 만든다. 승인 시점의 스냅샷은 기존 `article_verification`에 유지한다. [004_newsroom.sql](../db/004_newsroom.sql)


`article_cover.article_version_id`는 기사 버전과 1대1로 연결된다. 선택된 대표 이미지의 자산 식별자, 경로, 대체 텍스트, 출처 표기를 `image`에 저장한다. 이미지는 원고·근거와 함께 승인 스냅샷에 포함된다. [008_article_cover.sql](../db/008_article_cover.sql)

### 공개 웹과 운영 데이터

`reader_account`와 `reader_session`은 독자 계정과 만료되는 세션을 연결한다. `work_item`은 취재와 사업 기록을 종류로 구분한다. `platform_run`은 근거 처리와 품질 검사 결과를 데이터 버전과 함께 보관한다. `platform_audit`은 편집·운영 작업의 역할과 대상을 기록한다. `daily_activity`는 날짜와 활동별 합계만 저장한다. [005_platform.sql](../db/005_platform.sql)

### P3 미디어 검수

`article_media_review.article_version_id`는 기사 버전과 1대1로 연결된다. `bundle_sha`는 같은 버전의 영상·PDF·포스터·분석 집계 묶음을 식별한다. 담당 편집자와 검수일을 보관한다. `public_media_review`는 발행본만 조회한다. 원본 미디어는 로컬 패키지에 보관한다. [006_p3_media.sql](../db/006_p3_media.sql)
