# Life City Pulse — 우리 동네 생활 관측소 | API 명세서

**LS-PL-007 · v1.8 · 2026-12-22 · Story Lab**

공공데이터 · 지역경제 · 데이터 저널리즘

지역별 기후·교통·생활·물가 등 주요 생활 지표의 변화를 자동으로 분석하고 뉴스로 전달하는 서비스입니다. 첫 시연은 전국 17개 시·도의 문화시설 공급량을 비교하는 Culture Gap입니다.

API 런타임 버전은 `0.8.0`이며 기본 주소는 `http://127.0.0.1:8000`이다. `/docs`에서 Swagger UI를, `/openapi.json`에서 실행 중인 계약을 확인한다. 저장소의 [OpenAPI JSON](openapi.json)은 [FastAPI 앱](../backend/life_story/api.py)에서 생성한 스냅샷이다.

## 1. 요청 공통 규칙

- 현재 데이터는 `LS_DATASET_VERSION` 환경변수로 선택한다. 기본값 `721f0d724030`은 2022~2026년 시연 데이터다.
- 지표·CSV·필터·근거·팩트시트 조회에 `scope=library`를 지정하면 `public-library-2017-26`을 사용한다. 이 범위의 시설 코드는 `01`이며 전국 17개 시·도 2017~2026년 자료를 조회한다. 근거 ID는 데이터 버전과 함께 사용한다. 기사 발행과 P3 미디어 조회는 현재 시연 데이터 기준이다.
- 표의 조회 API는 브라우저 로그인 없이 호출할 수 있는 읽기 경로다. 쓰기는 [로컬 CLI](../backend/life_story/editor.py)에서 전용 MySQL 계정으로 실행한다.
- 성공 본문은 CSV를 제외하고 JSON이다. 지역·시설 코드는 선행 0을 보존하는 문자열이다. 날짜는 `YYYY-MM-DD`, 기사 `published_at`은 UTC에 기록된 타임스탬프를 오프셋 표기 없이 반환한다.

### 표 1. 공개 조회 목록

| P3 설계 ID | GET 경로 | 성공 응답 | 주된 오류 |
| --- | --- | --- | --- |
| P08 | `/api/health` | `200` `{status: 'ready'}`. DB 접속과 데이터 버전 등록을 확인한다. | `503` |
| P01 | `/api/releases/current` | `200` `dataset`, `articles[]`의 `slug`·`title`·`summary`·`published_at`, `stage='data-preview'`. 최신 발행순으로 반환하며 승인본에 부제가 없으면 `summary`는 `null`이다. `byline`은 공개용 편집팀 이름이며 내부 계정 식별자는 제공하지 않는다. `written_at`은 해당 데이터 버전에서 발행된 원고의 최초 작성 또는 개정 기록 시각(UTC)이다. 작성 기록이 없으면 `null`이다. 공개 기사 0건이면 빈 배열이다. | `503` |
| P02 | `/api/filters` | `200` `dataset`, `regions[]`, `categories[]`. 각 선택 항목은 `code`, `name`이며 코드 순으로 반환한다. | `503` |
| P03 | `/api/metrics` | `200` `version`, `metric`, `rows[]`. 유효한 코드 조합에 해당 행이 없으면 빈 배열이다. | `422`, `503` |
| P04 | `/api/evidence/{evidence_id}` | `200` `row`, `version`, `sources[]`, `locations[]`, `formula`. 근거는 현재 버전에서 조회한다. | `404`, `503` |
| P05 | `/api/exports/metrics.csv` | `200` `text/csv` UTF-8 BOM. 데이터가 0행이면 헤더만 반환한다. | `422`, `503` |
| P06 | `/api/stories/{slug}` | `200` `id`, `slug`, `title`, `dataset_version`, `blocks[]`, `published_at`, `exports_available`. 현재 공개된 기사만 조회한다. | `404`, `503` |
| FACT-001·002 | `/api/fact-sheets` | `200` `version`, `facts[]`, `sources[]`, `formula`, `limitation`. | `404`, `409`, `422`, `503` |
| CON-001·002·004 | `/api/stories/{slug}/exports/{kind}` | `200` `text/markdown` 다운로드. | `404`, `409`, `422`, `503` |

`dataset`은 `version`, `first_year`, `last_year`, `title`을 포함한다. `503`은 연결 오류와 선택된 데이터셋을 조회할 수 없는 상태에 사용한다. 근거와 기사 조회는 현재 버전에서 일치하는 행이 없으면 `404`다.

### 표 2. 지표·CSV 공통 쿼리

| 키 | 형식 | 기본값과 적용 |
| --- | --- | --- |
| `start_year` | 정수 | 선택. 현재 데이터셋의 첫해. |
| `end_year` | 정수 | 선택. 현재 데이터셋의 마지막 해. |
| `region` | 두 자리 숫자 문자열 | 생략 시 지역 전체. `11`은 서울, `50`은 제주다. |
| `category` | 두 자리 숫자 문자열 | 생략 시 유형 전체. `00`은 전체 시설, `02`는 박물관이다. |
| `metric` | `rate` 또는 `count` | 기본 `rate`. 어떤 값을 선택해도 행에는 두 수치가 모두 들어간다. JSON의 `metric`과 CSV의 `X-Selected-Metric`에 선택을 기록한다. |

시작·종료 연도는 현재 데이터셋 범위 안에 있고 시작 연도가 종료 연도보다 늦을 수 없다. `rows`와 CSV는 `year`, `region_code`, `category_code` 순으로 정렬된다. 유형 `00`은 다른 세부 유형을 합산한 값이다. 다른 유형과 `00`을 함께 더하면 중복 합산된다.

## 2. 지표·근거·CSV 응답 상세

### 표 3. `rows[]` 필드

| 필드 | 타입 | 의미 |
| --- | --- | --- |
| `evidence_id` | 문자열 | 연도·지역·유형의 근거 식별자 |
| `year`, `facility_count`, `population` | 정수 | 총람 연도, 시설 수(곳), 주민등록 인구(명) |
| `region_code`, `region`, `category_code`, `category` | 문자열 | 시·도와 시설 유형의 코드 및 표시명 |
| `rate` | JSON 숫자 | 시설 수 ÷ 인구 × 100,000. DB는 소수 8자리로 계산하며 앱 표시는 소수 둘째 자리까지다. |
| `facility_date`, `population_date` | 날짜 문자열 | 시설 수와 주민등록 인구의 각 기준일 |

- 근거 응답의 `row`에는 집계 행과 `population_row`가 포함된다. `locations[]`는 `{sheet, rows}` 형식이고 `rows`의 각 원소는 `[시작 행, 종료 행]`이다. `sources[]`에는 `filename`, `publisher`, `source_url`, `sha256`, `collected_at`이 들어간다.
- 기사 `blocks[]`는 `{evidence_id, text}` 형식이다. 새로운 초안이나 승인 대기본은 조회되지 않는다. 기사 수치는 연결된 근거 ID로 검산한다.
- CSV 다운로드 이름은 `culture-gap.csv`다. 응답 헤더는 `Content-Disposition`, `X-Dataset-Version`, `X-Selected-Metric`을 제공한다.

```text
dataset_version,evidence_id,year,region_code,region,category_code,category,facility_count,population,rate,facility_date,population_date
```

### 팩트시트와 승인 기사 원고

- 팩트시트 쿼리는 `evidence_id`를 1~8개 반복한다. 중복 ID는 한 번만 반환하며 입력 순서를 유지한다. 각 행에 수치, 기준일, 정확도 8자리의 `rate`, 화면 표시 2자리의 `display_rate`, 시설 파일·시트·행 범위와 인구 파일·행을 반환한다. 출처 목록과 산식은 공통이다. 건수가 0인 시설 행은 시트 행 범위 없이 출처 파일로 추적할 수 있다.
- 팩트시트는 현재 데이터 버전에서 한 건이라도 알 수 없는 ID가 있으면 404, 재계산 결과·기준일·출처 중 검수할 수 없는 항목이 있으면 409를 반환한다. 일부 성공 응답으로 누락을 숨기지 않는다.
- 파생 원고 `kind`는 `card`, `video-script`, `newsletter`다. 기사 조회에 나온 `id`를 `article_version` 쿼리로 지정한다. 발행이 교체된 버전은 404, 과거 승인 스냅샷이 없는 공개 기사는 409다. `X-Article-Version`과 `X-Dataset-Version` 헤더가 원본 버전을 식별한다.
- 원고는 검수된 수치·근거 ID와 해석 범위를 포함한다. 로컬 기사 흐름은 초안 생성 → 사람이 근거 검토 → 승인 → 발행이다.

## 3. 실행 예시와 오류 확인

```powershell
$api = 'http://127.0.0.1:8000/api'
Invoke-RestMethod "$api/health"
$query = 'start_year=2024&end_year=2025&region=11&category=02&metric=count'
(Invoke-RestMethod "$api/metrics?$query").rows
Invoke-WebRequest "$api/exports/metrics.csv?$query" -OutFile 'culture-gap.csv'
(Invoke-RestMethod "$api/evidence/CUL-2026-50-00").row
(Invoke-RestMethod "$api/fact-sheets?evidence_id=CUL-2026-50-00&evidence_id=CUL-2026-28-00").facts
```

정상 검수 기준은 서울 박물관 JSON·CSV에 같은 2행, 제주 전체 시설 근거에 시설 135곳과 주민등록 인구 664,792명이다. 제주 비교 지표는 화면에서 20.31곳으로 표시된다. 공급량으로 실제 문화 접근성을 판단하려면 이동시간·운영시간·이용료 등 추가 자료가 필요하다.

| 상황 | 응답 확인 |
| --- | --- |
| `start_year=2026&end_year=2024` | `422`. `detail`에 기간 안내 문자열이 포함된다. |
| `metric=other` 또는 `region=서울` | `422`. `detail[]`에 FastAPI가 입력 위치 `loc`, 설명 `msg`, 분류 `type`을 제공한다. |
| 존재하지 않는 근거 또는 미발행 기사 | `404`. `detail`에 조회 실패 안내 문자열이 포함된다. |
| DB 접속 또는 데이터 초기 적재 문제 | `503`. `detail`에 연결·적재 안내 문자열이 포함된다. |

## 4. P3 계약과의 차이 및 운영 전 확인

| 기존 계획 | 현행 검증 범위 |
| --- | --- |
| P01~P06의 승인 스냅샷 `release_id` 매개변수 | `LS_DATASET_VERSION` 기반 조회이며 `release_id`는 받지 않는다. P01은 검토 데이터와 발행 기사 목록을 반환한다. |
| P07 승인 자산 `GET /assets/{asset_id}` | 확장 범위. 영상·PDF·자막을 발행 스냅샷으로 묶는 조회 API가 필요하다. |
| E01·E02 AI 실행 및 상태 | 확장 범위. OpenAI·RAG·Agent와 사용량 계측은 현재 API 바깥이다. |
| E03·E04·E05 뉴스룸 초안·승인·발행 | 로컬 `draft`, `review`, `approve`, `publish` 명령으로 실행한다. 운영용 인증·보류 판정·승인 해시·멱등키가 포함된 HTTP 계약은 후속 작업이다. |

라우트나 모델을 변경하면 `workspace` 폴더에서 `python scripts/export_openapi.py`로 스냅샷을 갱신한다. `python scripts/export_openapi.py --check`는 저장한 명세를 현재 앱에서 생성한 결과와 대조한다.


## 로컬 뉴스룸 API

이 API는 `Authorization: Bearer <접속 키>` 헤더를 사용한다. 역할은 서버 설정의 키에 연결되고, 작성자 ID나 검수자 ID는 요청 본문에서 받지 않는다. 읽기 API와 뉴스룸에 별도 DB 계정을 적용할 수 있다.

| 메서드 및 경로 | 접근 역할 | 동작 |
| --- | --- | --- |
| GET `/api/newsroom/session` | 작성자·편집자 | 접속 키와 역할 확인 |
| GET `/api/newsroom/dashboard` | 작성자·편집자 | 기사 수, 서비스 지역 수, 최신 작업 기사와 최근 기사 상태 |
| GET `/api/newsroom/versions` | 작성자·편집자 | 최근 50개 버전과 이전 목록 커서 반환. state로 필터 |
| POST `/api/newsroom/versions` | 작성자 | `slug`, `title`, `evidence_ids`, `editorial`, 선택 항목 `cover_key`로 새 초안 저장, 201 |
| GET `/api/newsroom/versions/{version_id}` | 작성자·편집자 | 근거 재검산, 기사 문장과 상태 조회 |
| POST `/api/newsroom/versions/{version_id}/revisions` | 작성자 | 최신 버전에서 수정된 제목·근거·편집 원고를 별도 버전으로 생성, 201 |
| POST `/api/newsroom/versions/{version_id}/factcheck` | 편집자 | `checked_evidence_ids`와 `copy_checked`로 팩트체크 기록, 204 |
| POST·DELETE `/api/newsroom/versions/{version_id}/hold` | 편집자 | `reason`을 기록해 검수 보류 또는 보류 해제, 204 |
| POST `/api/newsroom/versions/{version_id}/approve` | 편집자 | 팩트체크가 저장된 최신본 승인, 204 |
| POST `/api/newsroom/versions/{version_id}/publish` | 편집자 | 승인본의 수치와 저장된 검수 기록을 재대조해 공개, 204 |

키가 없거나 일치하지 않으면 401, 역할이 맞지 않으면 403을 반환한다. 최신 버전이나 승인 조건을 충족할 수 없는 상태에는 409를 반환한다. 공개 기사 조회에는 발행 상태의 버전만 포함된다.

`editorial`은 `deck`, `body`, `caption`을 받는다. 초안 및 개정판은 `GET /api/newsroom/covers`에서 조회한 대표 이미지의 `key`를 선택 항목 `cover_key`로 보낸다. 뉴스룸 검토와 공개 기사 상세의 `cover`에는 `key`, `src`, `alt`, `credit`, `kind`(예시 이미지 또는 데이터 그래픽)이 제공된다. 사진에는 촬영자, 원본 출처, 라이선스 링크를 담은 `attribution`이 제공된다. 대표 사진과 함께 저장한 보도 그래픽은 기사 상세의 `cover.chart`로 제공된다. 공개 기사 목록은 대표 이미지를 `cover`에 제공한다. 이미지가 없으면 `null`이다. 공개 기사에는 승인 당시의 원고와 이미지 출처가 제공된다. 원고나 대표 이미지가 있는 버전은 팩트체크 때 `copy_checked` 확인이 필요하다.


## 독자 계정과 업무 공간 API

| 경로 | 동작 | 권한 |
| --- | --- | --- |
| `/api/account/signup` · `/login` · `/logout` · `/session` | 로컬 계정 등록, 로그인·로그아웃, 로그인 상태 조회. 로그인은 HttpOnly 세션 쿠키를 반환한다. | 독자 |
| `/api/workspace/agents` | 근거 ID를 검산하고 규칙 기반 기사 문장과 실행 단계를 저장한다. `POST`의 `engine`은 기본 `rules`이며 `openai`를 선택하면 최대 3개 근거의 영상 연출안을 요청한다. 응답의 `result.storyboard`는 검수 전 결과다. 미설정 시 `503`, 공급자 응답 오류 시 `needs_review` 작업을 기록한다. | 쓰기 작성자·편집자 |
| `/api/workspace/agents/capabilities` | `GET`으로 `{openai: boolean}`을 반환한다. 서버 환경에서 키와 모델을 설정했는지 확인하며 설정값은 응답에 표시하지 않는다. | 뉴스룸 로그인 |
| `/api/workspace/ledger` · `/ledger/validate` | 공식 자료 원장과 결합 상태 조회, 결합 품질 검사 기록. | 쓰기 작성자·편집자 |
| `/api/workspace/items/{kind}` · `/items/{kind}/{item_id}` | 취재·사업 항목 등록, 조회, 수정. | 쓰기 작성자·편집자 |
| `/api/workspace/knowledge?q=...` | 근거 ID, 지역·유형, 공식 출처 텍스트 검색. | 뉴스룸 |
| `/api/workspace/activity` · `/marketing` | 로컬 활동 한 건 집계, 최근 30일 조회. | 기록은 공개 웹, 조회는 뉴스룸 |
| `/api/workspace/admin/settings` · `/usage` · `/audit` | 회원가입 설정, 실행 수, 편집·운영 감사 기록 조회. | 관리자 |

등록 아이디는 영문 소문자·숫자·밑줄 3~32자이며 비밀번호는 10자 이상이다. 로그인 세션은 8시간 유지된다. 로컬 실행에서 발급되는 뉴스룸 키는 독자 세션과 독립적으로 관리한다.

## P3 영상·뉴스저널

| 경로 | 권한 및 검증 |
| --- | --- |
| GET `/api/newsroom/p3-media` · `/api/newsroom/p3-media/{kind}` | 뉴스룸 키로 검토 파일 상태 조회 및 영상·저널 미리보기. |
| POST `/api/newsroom/versions/{version_id}/p3-media` | 편집자만 가능. 최신 기사 승인본과 같은 데이터 버전, 세 근거 ID, 집계 680행 대조, 사람 확인 `checked: true`를 요구한다. |
| GET `/api/stories/{slug}/media/{kind}?article_version=...` | 해당 기사 버전이 발행되고 해당 미디어의 검수 지문이 일치할 때만 제공. `video`, `journal`, `poster` 중 선택. |
