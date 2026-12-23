# Life City Pulse — 우리 동네 생활 관측소

**공공데이터 · 지역경제 · 데이터 저널리즘**

지역별 기후·교통·생활·물가 등 주요 생활 지표의 변화를 자동으로 분석하고 뉴스로 전달하는 서비스입니다. 첫 시연은 전국 17개 시·도의 문화시설 공급량을 비교하는 Culture Gap입니다.

## Culture Gap 실행 가이드

### Windows에서 로컬 서비스 시작

저장소의 `workspace` 폴더에서 실행한다. Python 3.11 이상, Node.js와 MySQL Server 8.0이 필요하다. 최초 설치 시 아래 **실행 위치와 설치**의 의존성 설치 명령을 한 번 실행한다.

~~~powershell
Push-Location .\frontend
npm.cmd run build
Pop-Location
.\.venv\Scripts\python.exe .\scripts\run_local.py
~~~

- [웹 화면](http://127.0.0.1:8000/) · [API 상태](http://127.0.0.1:8000/api/health) · [API 계약](http://127.0.0.1:8000/openapi.json)
- [데이터 저널리즘](http://127.0.0.1:8000/data-lab) · [공공도서관 10개년 추세](http://127.0.0.1:8000/data-lab?scope=library)
- 실행 스크립트는 이 프로젝트 전용 MySQL을 `127.0.0.1:8337`에서 구동한다. 공식 출처 기반 문화시설 데이터를 처음 적재하고 `.local`에 기사와 DB를 보존한다. 기존 MySQL 기본 포트 3306의 데이터베이스는 별도다.
- 뉴스룸 키가 필요하면 새 PowerShell의 같은 폴더에서 `.\.venv\Scripts\python.exe .\scripts\run_local.py --access`를 실행한다. 작성자·편집자·관리자 키는 로컬에서 보관한다. 혼자 설치할 때도 작성과 독립 검수에 서로 다른 역할을 사용한다. 실제 편집에서는 각 담당자에게 해당 역할의 키를 부여한다.
- [AI 뉴스룸](http://127.0.0.1:8000/newsroom)에서 **뉴스룸 대시보드 → 기사 편집 → 팩트체크 → 승인·발행**으로 이동한다. 데이터 저널리즘 화면에서 선택한 근거를 **뉴스룸으로 보내기**로 새 기사에 채울 수 있다.
- 작성자는 제목·부제·본문·차트 캡션과 근거를 저장하고 기사별 대표 이미지를 선택한다. 저장할 때마다 새 버전이 생긴다. 편집자는 원고와 근거의 대조 결과를 기록하거나 사유를 적어 보류한다. 팩트체크가 끝난 최신 버전을 별도로 승인·발행한다. 발행 이후 공개 웹에서 기사와 파생 원고를 연다.
- 터미널에서 Ctrl+C로 중지한다. 포트가 사용 중이면 `--port` 또는 `--mysql-port`를 지정한다. MySQL 설치 경로가 다르면 `--mysqld`로 실행 파일의 절대 경로를 지정한다.
- 이 실행 방식은 한 PC의 로컬 서비스다. 팀의 외부 접속, 개인별 뉴스룸 권한과 TLS 배포는 별도 구성이 필요하다.

## 현재 실행 범위

- 홈의 Story Lab에는 대표 기사, 작성자·작성일, 데이터 해석과 관련 기사 두 편이 표시된다. Local Culture 카드에는 기사별 사진·제목·요약이 표시된다. 스토리랩(`/investigations`)은 문화시설 특집과 지역 비교를 제공하고, 생활문화(`/category`)에서는 발행 기사와 데이터 콘텐츠를 검색하거나 유형으로 거른다.
- 데이터 저널리즘(`/data-lab`)에는 제주·인천 문화시설 비교, 경기 공공도서관 10개년 추이, 제주 문화시설 유형별 구성의 취재 질문이 있다. 각 질문에서 **질문 → 팩트체크 → 분석 → 시각화**로 이동한다. **전체 지역 데이터 탐색**을 열면 시·도, 기간, 유형, 지표를 바꾸고 CSV를 내려받을 수 있다.
- 차트는 지역 비교, 시계열, 유형 구성, 히스토그램, 박스플롯, 산점도, 히트맵, 두 시점 비교와 기간별 영역 차트를 지원한다.
- FastAPI가 MySQL의 집계, 출처·근거, 필터 결과 CSV와 발행 기사를 제공한다. 초기 SQL에는 공식 원자료를 가공한 검토 데이터가 들어 있다.
- 데이터 표에서 최대 8개 수치를 선택해 팩트시트를 열면 분자·분모·기준일·원값·표시값·원자료 위치를 확인할 수 있다.
- 브라우저 뉴스룸 또는 로컬 CLI에서 근거를 바탕으로 초안을 생성하고, 재검산 결과를 검토한 별도 편집자가 승인한다. 발행은 최신 승인본과 승인 시점의 기사·근거가 일치할 때 가능하다.
- 현재 공개된 검수 완료 기사에서 카드뉴스 원고, 60초 영상 구성안, 뉴스레터 초안을 Markdown으로 내려받을 수 있다. 공개 기사는 기본 적재에 포함되지 않는다.
- 나머지 8개 서비스는 화면에 기획 후보로 표시한다. AI Agent 센터에는 선택형 OpenAI 영상 연출안 생성 기능이 있다. RAG·Multi-Agent, 개인별 뉴스룸 권한, 영상 인코딩, 뉴스레터 발송 및 GA4는 후속 범위다.

## 프로젝트 3 데이터 범위와 재현

| 비교 자료 | 전국 17개 시·도 관측 | 관련 산출물 |
| --- | --- | --- |
| 문화시설 7유형 · 2022~2026 | 시설·연도 16,201건, 전체 유형 합계 포함 집계 680행 | 기사·60초 시연 영상·4쪽 저널의 기존 근거 |
| 공공도서관 · 2017~2026 | 시설·연도 11,793건, 지역·연도 집계 170행 | 기간·지역 필터, 차트 8종, CSV, 출처·팩트시트 |

공공도서관 장기 비교는 총람 1월 1일 시설 현황과 직전 12월 말 주민등록 인구를 결합한다. 시설·연도 자료의 한 행은 총람 한 판에 수록된 도서관 한 곳이다. 동일 기관이 다른 연도에 다시 관측될 수 있다. 연도별 검증 합계는 공공도서관 통계의 직전 연말 전국 합계와 일치한다. 공공도서관은 기간 전체에 걸쳐 같은 유형으로 대조할 수 있다. 두 범위의 기사와 데이터 버전을 독립적으로 관리한다. [관측 데이터](data/public_library_facility_years.csv) · [검산표](docs/library_history_validation.csv) · [ERD](docs/LS-PL-006_ERD.md)

재현하려면 `workspace`에서 실행한다. 수집 스크립트는 PowerShell 7을 사용한다. 원본과 수집 목록은 `.local/culture-history`에 보존된다. 공개 CSV는 `year`, `region_code`(두 자리 문자열), `facility_filename`, `source_row`(엑셀의 1번 시작 행 번호)를 포함한다.

~~~powershell
.\.venv\Scripts\python.exe -m pip install "pandas>=2.2,<4" "openpyxl>=3.1,<4"
pwsh -NoProfile -File .\scripts\collect_library_sources.ps1 -RawDirectory .\.local\culture-history
.\.venv\Scripts\python.exe .\scripts\build_library_history.py .\.local\culture-history
~~~

## 프로젝트 3 영상·저널 시연

기존 P3 구현 폴더의 `media`와 `data`를 사용해 로컬 패키지를 준비한다. Windows PowerShell의 `workspace` 폴더에서 실행한다.

~~~powershell
.\.venv\Scripts\python.exe .\scripts\prepare_p3_media.py '기존 P3 구현 폴더의 절대 경로'
~~~

패키지는 `.local/p3-media`에 보관한다. 콘텐츠 스튜디오에서 MP4·PDF를 검토한다. 기사에 제주·인천·경기 근거 `CUL-2026-50-00`, `CUL-2026-28-00`, `CUL-2026-41-00`을 넣고 담당 편집자가 팩트체크와 기사 승인을 한다. **승인·발행** 화면에서 영상·저널 수치, 출처와 AI 표시를 대조한 뒤 **P3 미디어 검수 저장**을 선택한다. 발행 후 기사 화면에서 60초 MP4와 저널 PDF를 열 수 있다. 첫 버전이 수정되면 재검수한다.

AI 연출안을 만들려면 서버에 `OPENAI_API_KEY`와 `LS_OPENAI_MODEL`을 환경변수로 설정하고 다시 시작한다. AI Agent 센터의 **OpenAI 60초 영상 연출안**을 선택해 최대 3개 근거 ID를 입력한다. 실제 요청에는 유형과 근거 ID만 보내고, 내레이션 수치 문장은 서버에서 팩트시트로 작성한다. 생성 결과는 AI 표시가 붙은 검수 전 연출안이며 이미지 프롬프트를 포함한다. 이미지·음성·영상 제작과 실측 길이 조정은 외부 제작 단계다. 담당 편집자의 버전별 승인 후 발행한다.

발표 PC에서 필터 → 팩트시트·CSV → 발행 기사 → MP4 → PDF를 확인한다. 연결 문제가 있을 때는 기존 P3 구현 폴더의 로컬 시연과 검수된 동일 MP4·PDF를 사용한다. [완료 현황과 검수 일정](docs/P3_Completion_Status.md)

## 시제품 화면 목록

홈과 뉴스룸의 **화면 목록** 또는 [22개 화면 바로가기](http://127.0.0.1:8000/screens)에서 공개 웹, 편집 업무 공간, 관리자 화면을 연다.

| 화면 ID | 로컬에서 실행할 수 있는 작업 | 접속 |
| --- | --- | --- |
| UI-01~UI-08 | 홈, 생활문화, 기사·데이터 해설, 스토리랩, 데이터 저널리즘, 제목·지역 검색, 독자 로그인·회원가입 | 공개 웹. 독자 계정은 뉴스룸과 별개 |
| UI-09~UI-14 | 대시보드, 근거 분석 작업 이력, 취재 메모, 공식 원장과 결합 품질, 분석·시각화, 근거·출처 검색 | 뉴스룸 키 |
| UI-15~UI-19 | 버전 편집, 검수·승인·발행, 파생 원고 내보내기, 최근 30일 로컬 활동, 사업 가설 | 뉴스룸 키 |
| UI-20~UI-22 | 독자 회원가입 활성화·중지, 로컬 근거 분석 실행 집계, 감사 기록 | 관리자 키 |

작성자는 초안을 저장하고, 편집자는 팩트체크·보류·승인·발행을 수행한다. 관리자 키는 운영 설정과 기록 조회에 사용한다. 규칙 엔진의 실행 결과와 감사 기록은 MySQL에 저장한다. 콘텐츠 스튜디오에서 원고를 꺼내려면 검수·발행된 기사가 한 편 이상 있어야 한다. 독자 활동은 개인 식별자 없이 로컬에서 횟수만 집계한다.

## 플랫폼 구성도와 코드 대응

| 구성도 층 | 이번 구현 | 확장 연결점 |
| --- | --- | --- |
| 서비스 | Culture Gap 데이터 저널리즘, 적용 범위와 후보 8개 | Culture Planner, Local Story Lab, Life Price, Policy Lens, Fact Lens, Life Flow, Book Pulse, City Pulse |
| Data Intelligence | 기관별 원본 식별, 버전·해시, 지역·연도·유형·인구, MySQL 분석 뷰 | 신규 지표별 원장·관측·정제 파이프라인 |
| AI Multi-Agent | 정형 근거 ID와 규칙 기반 기사 문장 생성, 검수·승인 게이트 | 확정된 fact_id를 LLM·RAG의 입력으로 제공, 출력과 원자료를 교차 검증 |
| Content Innovation | 근거를 연결한 버전별 기사 초안 및 로컬 발행 | 같은 승인 버전에서 카드뉴스·영상·뉴스레터 제작 |
| Business Intelligence | 공개 수치 CSV를 Excel·BI 분석에 연결 | 동의 기반 분석 이벤트와 GA4·Looker Studio |

~~~mermaid
flowchart LR
    S["공식 출처"] --> D["MySQL 원장·지표"]
    D --> A["FastAPI 집계·근거"]
    A --> W["React 데이터 저널리즘"]
    D --> E["뉴스룸 승인·발행"]
    E --> A
~~~

- 구성 기준은 Life Story 기획·설계 발표자료 2페이지다.
- P3 상세 설계의 필터·집계·근거·CSV·기사 조회 설계를 유지하고 동일 출처에서 제공하기 위해 경로에 /api를 붙였다. 뉴스룸 쓰기 API는 역할별 접속 키와 별도 DB 편집 계정을 사용한다. 기존 로컬 CLI도 같은 편집 규칙을 사용한다. 기존 GitHub 소스와의 병합 전에는 경로·테이블 이름 충돌을 확인한다.

## 실행 위치와 설치

Windows 11의 **이 저장소 workspace 폴더**에서 PowerShell을 연다. 검증 환경은 Python 3.12.10, Node.js 24, MySQL 8.0.46이다. 현재 FastAPI와 Uvicorn 고정 버전은 Python 3.11 이상을 요구한다.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
Push-Location .\frontend
npm.cmd ci
Pop-Location
~~~

### 기존 MySQL 사용 시 1단계. 스키마와 데이터 적재

MySQL 서버가 실행 중이어야 한다. Windows 기본 설치 경로가 다르면 아래 클라이언트 경로를 실제 위치로 바꾼다. --roles는 로컬 읽기 계정과 편집 계정을 처음 만들 때만 붙인다. 출력에 나타나는 두 임시 암호를 해당 계정의 로그인에 사용한다.

~~~powershell
$mysql = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'
.\.venv\Scripts\python.exe .\scripts\load_db.py --mysql $mysql --user root --roles
~~~

- db/001_schema.sql은 스키마, FK, 검사 조건, 편집 검수 기록, 분석·공개 기사 뷰를 만든다.
- db/002_culture_gap.sql은 2022~2026년 출처 10건, 인구 관측 85건, 시설 유형 포함 지표 680개를 적재한다. 같은 데이터 버전으로 반복 실행할 수 있다. 승인 기사나 애플리케이션 계정을 건드리지 않는다.
- db/006_p3_media.sql은 기사 버전과 영상·저널의 편집 검수 기록을 연결한다.
- db/007_library_history.sql은 별도 장기 비교 버전, 공식 출처 20건 및 전국 17개 시·도 10개년 집계 170행을 적재한다.
- db/005_platform.sql은 독자 계정·세션, 운영 설정, 취재·사업 기록, 실행 이력, 감사, 활동 집계와 공개 기사 작성 정보를 제공하는 뷰를 설정한다.
- db/008_article_cover.sql은 대표 이미지, 출처와 본문용 그래픽 정보를 기사 버전별로 보관한다.
- db/004_newsroom.sql은 부제·본문·캡션, 팩트체크 기록과 보류 사유의 저장 테이블을 추가한다.
- db/003_roles.sql은 127.0.0.1의 읽기 계정과 CLI 편집 계정에 필요한 권한을 각각 부여한다. 동일 이름의 계정이 있으면 --roles를 빼고 해당 권한을 확인한다.

기존 DB는 같은 적재 명령을 --roles 없이 다시 실행한다. 이어서 DB 관리자 세션에서 003_roles.sql의 신규 GRANT 행과 아래 편집 권한을 부여한다. 자체 편집 계정을 쓰는 경우 동일한 테이블 권한을 해당 계정에 부여한다.

~~~sql
GRANT SELECT,INSERT,UPDATE ON life_story.article_verification TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT,INSERT,UPDATE ON life_story.article_workspace TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT,INSERT ON life_story.article_cover TO 'life_story_editor'@'127.0.0.1';
GRANT SELECT ON life_story.public_article_editorial TO 'life_story_reader'@'127.0.0.1';
~~~

기존 기사는 계속 조회할 수 있다. 과거 승인본을 새로 발행하려면 사람이 다시 검수해 승인 기록을 만든다. 기존 발행 기사에서 파생 원고를 만들려면 새로운 편집 버전을 작성해 검수·발행한다.

### 기존 MySQL 사용 시 2단계. FastAPI와 React 실행

빌드한 화면을 API와 한 포트에서 실행하려면 frontend 폴더에서 npm.cmd run build를 실행하고, 아래 API 실행 직전에 LS_SERVE_WEB=1을 설정한다. 이 방식의 브라우저 주소는 http://127.0.0.1:8000 이다. 화면을 수정하며 작업하는 경우에는 아래의 Vite 개발 서버를 사용한다.

workspace 폴더의 첫 번째 PowerShell에서 API를 실행한다. 암호는 숨겨서 입력하며 명령 기록에 평문으로 쓰지 않는다.

~~~powershell
$env:LS_DB_USER = 'life_story_reader'
$env:LS_DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'MySQL 읽기 계정 암호' -AsSecureString)).Password
.\.venv\Scripts\python.exe -m uvicorn life_story.api:app --app-dir backend --host 127.0.0.1 --port 8000
~~~

두 번째 PowerShell에서도 workspace 폴더를 기준으로 프런트엔드를 실행한다.

~~~powershell
Set-Location .\frontend
npm.cmd run dev
~~~

- 브라우저에서 http://127.0.0.1:5173 을 연다. 홈의 지역별 문화시설 비교에는 2026년 전국 17개 시·도와 3,336곳의 합계가 표시된다.
- 종료연도 2025년, 시작연도 2024년, 서울과 박물관으로 설정하면 데이터 표와 CSV에서 2개 행을 확인할 수 있다.
- API 문서는 http://127.0.0.1:8000/docs 에서 확인한다. 서버는 각각 Ctrl+C로 중지한다.
- MySQL 포트가 기본 3306과 다르면 API 창에서 LS_DB_PORT 환경변수를 설정한다.

웹 뉴스룸을 기존 MySQL과 함께 사용하려면 API 프로세스에 `LS_DB_READ_USER`, `LS_DB_READ_PASSWORD`, `LS_DB_WRITE_USER`, `LS_DB_WRITE_PASSWORD`와 역할별 접속 키 `LS_REPORTER_TOKEN`, `LS_EDITOR_TOKEN`을 설정한다. 관리자 화면은 `LS_ADMIN_TOKEN`을 추가로 설정하면 사용할 수 있다. 키는 각각 24자 이상이며 서로 달라야 한다. 최초 설치 시 만든 MySQL 계정에 읽기와 편집 권한이 이미 부여되어 있다.

## 로컬 뉴스룸 CLI

두 역할의 이름을 사용하고, 승인 전에 수치와 출처를 사람이 확인한다. 동일 기사에 수정 내용이 생기면 새 버전으로 작성한다. 새 버전을 작성해도 종전 발행 버전은 새 버전이 승인·발행되기 전까지 유지된다. 다음 명령의 승인은 내부 시연을 실제로 승인할 때만 실행한다.

~~~powershell
$env:LS_DB_USER = 'life_story_editor'
$env:LS_DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'MySQL 편집 계정 암호' -AsSecureString)).Password
$env:PYTHONPATH = (Resolve-Path .\backend).Path
.\.venv\Scripts\python.exe -m life_story.editor draft --title '우리 지역에는 문화시설이 얼마나 있을까?' --author newsroom-author --evidence CUL-2026-50-00 --evidence CUL-2026-28-00
# 위 명령이 출력한 숫자를 입력한다.
$version = Read-Host '초안 버전 ID'
.\.venv\Scripts\python.exe -m life_story.editor review $version
# JSON의 수치, 기준일, 원자료 위치와 기사 문장을 사람이 확인한 뒤 승인한다.
.\.venv\Scripts\python.exe -m life_story.editor approve $version --reviewer newsroom-reviewer --confirm
.\.venv\Scripts\python.exe -m life_story.editor publish $version
~~~

브라우저의 **방법과 출처**에서 발행 기사를 열면 해당 승인 버전의 원고 3종을 받을 수 있다. 새 버전으로 교체된 경우 최신 기사를 다시 열어 다운로드한다.

CLI의 작성자·검수자 입력은 로컬 작업자에게 신뢰된 환경을 전제로 한다. 팀 운영 전에는 두 역할의 실제 계정 바인딩과 권한 분리를 적용한다. 앱의 읽기 계정은 초안 테이블에 직접 접근하지 않는다.

## API와 데이터 사전

- [MySQL ERD](docs/LS-PL-006_ERD.md) · [API 명세서](docs/LS-PL-007_API_Specification.md) · [OpenAPI JSON](docs/openapi.json)
- 작업 디렉터리에서 `python scripts/export_openapi.py --check`를 실행하면 현재 코드와 스냅샷의 일치 여부를 확인할 수 있다.

| 경로 | 동작 |
| --- | --- |
| GET /api/health | DB 접속과 데이터 버전 준비 확인 |
| GET /api/releases/current | 현재 데이터 버전과 발행 기사 목록. 제목, 요약, 대표 이미지, 작성·발행 정보를 제공 |
| GET /api/newsroom/covers | 뉴스룸 접속 키로 선택 가능한 대표 이미지 목록 조회 |
| GET /api/filters | 연도 범위, 시·도, 유형 목록 |
| GET /api/metrics | start_year, end_year, region, category, metric 필터 |
| GET /api/evidence/{id} | 분자·분모, 기준일, 출처 파일, 시트·행 범위, 해시 |
| GET /api/exports/metrics.csv | 해당 필터의 결과를 UTF-8 BOM CSV로 다운로드 |
| GET /api/stories/{slug} | 현재 발행된 기사와 파생 원고 제공 여부 |
| GET /api/fact-sheets | 선택한 근거 1~8개 검산과 원자료 위치 |
| GET /api/stories/{slug}/exports/{kind} | 해당 공개 기사 버전의 Markdown 원고 |

culture_metrics 뷰는 population_observation의 인구와 facility_count의 시설 수를 데이터 버전·연도·지역으로 연결한다. rate는 시설 수 ÷ 주민등록 인구 × 100,000이다. 전체 합산도 분자·분모를 먼저 합산한 뒤 계산한다. UI는 소수 둘째 자리까지 표시한다. population_observation의 양수 조건으로 0 또는 결측 분모를 적재 단계에서 거부한다. 공표된 주민등록 인구의 포함범위를 적용한다.

출처는 [문화체육관광부 문화기반시설 총람 2026년판](https://www.mcst.go.kr/site/s_policy/dept/deptView.jsp?pSeq=2208)과 [행정안전부 주민등록 인구통계](https://jumin.mois.go.kr/)다. 연도별 공식 원문 링크와 체크섬은 source_file에서 확인할 수 있다. 제공 SQL은 공개 가능한 집계값 및 근거 위치만 담는다. 원본 파일의 연락처와 개별 시설 상세는 포함하지 않았다. AI 생성 예시 이미지에는 해당 표기를 표시한다. 기사와 안내 카드에 사용한 실사진은 아래 출처에서 확인할 수 있다.

| 사진 | 촬영자 및 이용 조건 |
| --- | --- |
| [인천개항장 근대건축전시관](https://commons.wikimedia.org/wiki/File:Incheon_18Bank.jpg) | Boubloub · CC0 1.0 |
| [성남시 중앙도서관](https://commons.wikimedia.org/wiki/File:중앙도서관_(성남시)_건물_전경.jpg) | Bykim2012 · CC0 1.0 |
| [제주돌박물관](https://commons.wikimedia.org/wiki/File:Jeju_Stone_Museum_01.jpg) | Bernard Gagnon · CC0 1.0 |
| [용인중앙도서관](https://commons.wikimedia.org/wiki/File:용인중앙도서관.jpg) | Bykim2012 · CC0 1.0 |
| [광명 충현박물관](https://commons.wikimedia.org/wiki/File:230813_충현박물관.jpg) | Aspere · CC0 1.0 |

시설 수는 공급량 지표다. 문화생활 수준과 실제 접근성을 판단하려면 교통·운영 시간·비용·이용 경험의 별도 검증이 필요하다.

## 재현과 검수

- 기존 Story Lab P3 구현 묶음 ZIP을 받은 뒤 python scripts/build_seed.py <ZIP경로>로 SQL을 재생성한다. 16,201건의 시설·연도 기록과 인구 85건을 결합한 뒤 모든 행을 기존 680개 집계와 대조한다.
- 프런트엔드 빌드는 frontend에서 npm.cmd run build로 실행한다.
- 격리된 MySQL 검수용 DB가 준비된 경우에만 LS_RUN_MYSQL_TESTS=1을 설정한다. 테스트 전용 계정에는 자신이 만든 시험 기사를 삭제할 권한이 필요하다. backend/requirements-dev.txt 설치 후 backend 폴더에서 python -m pytest -q를 실행한다.
- 실제 운영 전 주제·교차 팩트체크 및 편집 승인을 별도로 확인한다.
