import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, BarChart3, BookOpen, CircleHelp, ExternalLink, ListChecks, Search } from 'lucide-react'
import { Chart } from './charts'
import { amount, number, type FactSheet, type Metric, type Row } from './data'
import { articlePath, useLoad } from './platform'
import './dataJournalism.css'

const steps = [
  { id: 'data-question', title: '질문', hint: '무엇을 비교하나요?', icon: CircleHelp },
  { id: 'data-evidence', title: '팩트체크', hint: '수치와 출처 확인', icon: ListChecks },
  { id: 'data-analysis', title: '분석', hint: '차이와 해석 범위', icon: Search },
  { id: 'data-explore', title: '시각화', hint: '그래프로 비교', icon: BarChart3 },
] as const

const questions = [
  {
    id: 'culture-gap', label: '제주와 인천의 문화시설', period: '2026년', library: false,
    title: '문화시설 수가 비슷한데, 인구 대비 공급량은 왜 다를까요?',
    description: '제주와 인천의 시설 총수와 주민등록 인구 10만 명당 시설 수를 나란히 비교합니다.',
    evidence: ['CUL-2026-50-00', 'CUL-2026-28-00'], article: 'culture-gap',
  },
  {
    id: 'library-trend', label: '경기 공공도서관 10개년 추이', period: '2017~2026년', library: true,
    title: '경기 공공도서관은 2017년부터 어떻게 달라졌을까요?',
    description: '10개 연도의 공공도서관 수를 살펴보고, 처음과 마지막 시점의 인구 대비 공급량도 비교합니다.',
    evidence: ['CUL-2017-41-01', 'CUL-2026-41-01'], article: 'gyeonggi-library-trend-2022-2026',
  },
  {
    id: 'jeju-types', label: '제주 문화시설 유형별 구성', period: '2026년', library: false,
    title: '제주에는 어떤 유형의 문화시설이 가장 많을까요?',
    description: '제주 문화기반시설을 일곱 가지 유형으로 나눠 유형별 시설 수와 전체 대비 비중을 확인합니다.',
    evidence: Array.from({ length: 8 }, (_, index) => 'CUL-2026-50-0' + index), article: 'jeju-culture-by-type-2026',
  },
] as const

type Question = typeof questions[number]
type Fact = FactSheet['facts'][number]

const librarySeriesQuery = 'scope=library&region=41&category=01&start_year=2017&end_year=2026'

function questionHref(question: Question, region: string | null) {
  const query = new URLSearchParams()
  if (question.library) query.set('scope', 'library')
  if (question.id !== 'culture-gap') query.set('question', question.id)
  if (region) query.set('region', region)
  return '/data-lab' + (query.size ? '?' + query.toString() : '')
}

function factsPath(question: Question) {
  const query = new URLSearchParams()
  for (const id of question.evidence) query.append('evidence_id', id)
  if (question.library) query.set('scope', 'library')
  return '/fact-sheets?' + query.toString()
}

function StageHeading({ stage, children }: { stage: typeof steps[number]; children?: ReactNode }) {
  const Icon = stage.icon
  return <header className="data-stage-heading">
    <p><Icon size={17} aria-hidden="true" />{stage.title}</p>
    {children}
  </header>
}

function VerifiedFacts({ sheet, question, onEvidence }: {
  sheet: FactSheet; question: Question; onEvidence: (id: string) => void
}) {
  return <>
    <p className="data-formula">{sheet.formula}</p>
    <div className="data-table-scroll" role="region" aria-label="공식 집계와 계산 근거 표" tabIndex={0}>
      <table className="data-fact-table">
        <thead><tr><th scope="col">비교 대상</th><th scope="col">시설 수</th><th scope="col">주민등록 인구</th><th scope="col">10만 명당</th><th scope="col">원자료</th></tr></thead>
        <tbody>{sheet.facts.map(fact => <tr key={fact.evidence_id}>
          <th scope="row">
            {fact.year} {fact.region}{question.id === 'jeju-types' && ' · ' + fact.category}
            <small>시설 {fact.facility_date} · 인구 {fact.population_date}</small>
          </th>
          <td>{number(fact.facility_count)}곳</td><td>{number(fact.population)}명</td><td>{fact.display_rate}곳</td>
          <td><button type="button" className="link-button" aria-label={'원자료 확인 ' + fact.evidence_id}
            onClick={() => onEvidence(fact.evidence_id)}>근거 보기</button></td>
        </tr>)}</tbody>
      </table>
    </div>
  </>
}

function analysisFor(question: Question, facts: Fact[]) {
  const [first, last] = [facts[0], facts.at(-1)]
  if (!first || !last) return null
  if (question.id === 'culture-gap') {
    const difference = Math.abs(first.facility_count - last.facility_count)
    const multiple = Number(last.rate) > 0 ? Number(first.rate) / Number(last.rate) : null
    const rateComparison = multiple === null ? ' 비교 지역의 인구 대비 공급량이 0이어서 배수는 계산할 수 없습니다.'
      : ' 주민등록 인구 규모를 반영하면 ' + first.region + '의 인구 대비 공급량은 ' + last.region + '의 약 ' + number(multiple, 1) + '배입니다.'
    return {
      values: [
        { label: '시설 수 차이', value: number(difference) + '곳' },
        { label: first.region + ' 10만 명당', value: first.display_rate + '곳' },
        { label: last.region + ' 10만 명당', value: last.display_rate + '곳' },
      ],
      explanation: first.region + '와 ' + last.region + '의 시설 총수 차이는 ' + number(difference) + '곳입니다.' + rateComparison,
      caveat: '인구 대비 시설 수는 공급량을 보여줍니다. 주민의 실제 이동 시간, 이용료, 운영 시간은 별도의 자료가 필요합니다.',
    }
  }
  if (question.id === 'library-trend') {
    const delta = last.facility_count - first.facility_count
    return {
      values: [
        { label: first.year + '년 시설 수', value: number(first.facility_count) + '곳' },
        { label: last.year + '년 시설 수', value: number(last.facility_count) + '곳' },
        { label: '두 시점의 차이', value: number(Math.abs(delta)) + '곳' },
      ],
      explanation: '경기 공공도서관은 ' + first.year + '년 ' + number(first.facility_count) + '곳에서 ' +
        last.year + '년 ' + number(last.facility_count) + '곳으로 집계됐습니다. 인구 10만 명당 공급량은 ' +
        first.display_rate + '곳에서 ' + last.display_rate + '곳으로 바뀌었습니다.',
      caveat: '시설 총수의 변화는 신규 개관 건수와 다를 수 있습니다. 시·군별 분포와 이용 여건은 시설별 자료를 함께 봐야 합니다.',
    }
  }
  const leading = facts.slice(1).sort((a, b) => b.facility_count - a.facility_count)[0]
  if (!leading || first.facility_count <= 0) return null
  const share = 100 * leading.facility_count / first.facility_count
  return {
    values: [
      { label: '전체 문화시설', value: number(first.facility_count) + '곳' },
      { label: leading.category + ' 수', value: number(leading.facility_count) + '곳' },
      { label: '전체 대비 비중', value: number(share, 1) + '%' },
    ],
    explanation: '제주 문화기반시설 중 ' + leading.category + '이 가장 많습니다. 전체 ' + number(first.facility_count) +
      '곳의 ' + number(share, 1) + '%를 차지합니다. 유형별 비교는 시설 총수만으로 드러나기 어려운 구성의 차이를 보여줍니다.',
    caveat: '시설 수의 비중은 관람객의 비중과 별개입니다. 실제 이용 규모와 생활권별 이용 여건은 추가 자료가 필요합니다.',
  }
}

function QuestionChart({ question, sheet }: { question: Question; sheet: FactSheet }) {
  const [metric, setMetric] = useState<Metric>(question.id === 'culture-gap' ? 'rate' : 'count')
  const history = useLoad<{ rows: Row[] }>(question.library ? '/metrics?' + librarySeriesQuery : null)
  const byType = question.id === 'jeju-types'
  const heading = question.library ? '경기 공공도서관 연도별 추이'
    : byType ? '제주 문화기반시설 유형별 비교' : '제주·인천 문화시설 비교'
  const bars = (byType ? sheet.facts.slice(1) : sheet.facts).map(fact => ({
    label: byType ? fact.category : fact.region,
    value: metric === 'count' ? fact.facility_count : Number(fact.rate),
  }))
  if (byType) bars.sort((a, b) => b.value - a.value)
  const max = Math.max(1, ...bars.map(bar => bar.value))
  return <figure className="data-question-chart" aria-labelledby="data-chart-title">
    <div className="data-chart-heading">
      <div><h3 id="data-chart-title">{heading}</h3><p>{question.period} · {metric === 'count' ? '시설 수(곳)' : '주민등록 인구 10만 명당 시설 수(곳)'}</p></div>
      <div className="data-metric-picker" role="group" aria-label="그래프 지표">
        <button type="button" aria-pressed={metric === 'count'} onClick={() => setMetric('count')}>시설 수</button>
        <button type="button" aria-pressed={metric === 'rate'} onClick={() => setMetric('rate')}>10만 명당</button>
      </div>
    </div>
    {question.library ? <>
      {history.loading && <p role="status">연도별 자료를 불러오는 중입니다.</p>}
      {history.error && <p className="message" role="alert">연도별 자료를 불러오지 못했습니다.</p>}
      {history.data && <>
        <Chart rows={history.data.rows} kind="line" metric={metric} />
        <details className="data-chart-values">
          <summary>연도별 수치 보기</summary>
          <ul>{history.data.rows.map(row => <li key={row.evidence_id}>{row.year}년 · {number(amount(row, metric), metric === 'rate' ? 2 : 0)}곳</li>)}</ul>
        </details>
      </>}
    </> : <ul className="data-chart-bars" role="list">
      {bars.map(bar => <li key={bar.label}>
        <span>{bar.label}</span><span className="data-bar-track" aria-hidden="true"><span style={{ width: (100 * bar.value / max) + '%' }} /></span>
        <strong>{number(bar.value, metric === 'rate' ? 2 : 0)}곳</strong>
      </li>)}
    </ul>}
    <figcaption>문화체육관광부 시설 집계 · 행정안전부 주민등록 인구. 기준일과 계산 근거는 팩트체크에서 확인할 수 있습니다.</figcaption>
  </figure>
}

export function DataJournalism({ analysis, library, region, topic, onEvidence }: {
  analysis: ReactNode; library: boolean; region: string | null; topic: string | null; onEvidence: (id: string) => void
}) {
  const question = library ? questions[1] : questions.find(item => !item.library && item.id === topic) ?? questions[0]
  const result = useLoad<FactSheet>(factsPath(question))
  const findings = result.data ? analysisFor(question, result.data.facts) : null
  const initialExplore = Boolean(region || window.location.hash === '#data-all-regions')
  return <div className="data-journalism">
    <header className="data-lab-heading">
      <h1>데이터 저널리즘</h1>
      <p>생활문화 데이터에서 출발해 숫자의 근거와 의미를 살펴봅니다.</p>
    </header>
    <div className="data-workbench">
      <aside className="data-topic-panel">
        <nav aria-label="취재 질문 선택">
          <h2>취재 질문</h2>
          <ul>{questions.map(item => <li key={item.id}>
            <a href={questionHref(item, region)} aria-current={question.id === item.id ? 'page' : undefined}>
              <span><strong>{item.label}</strong><small>{item.period}</small></span>
              <ArrowRight size={15} aria-hidden="true" />
            </a>
          </li>)}</ul>
        </nav>
      </aside>
      <div className="data-workbench-content">
        <section className="data-question-panel" id="data-question" aria-labelledby="data-question-title">
          <StageHeading stage={steps[0]} />
          <h2 id="data-question-title">{question.title}</h2>
          <p className="data-question-description">{question.description}</p>
          <nav className="data-route" aria-label="취재 흐름">
            <ul>{steps.map(({ id, title, hint, icon: Icon }) => <li key={id}>
              <a href={'#' + id}><Icon size={20} aria-hidden="true" />
                <span><strong>{title}</strong><small>{hint}</small></span><ArrowDown size={14} aria-hidden="true" />
              </a>
            </li>)}</ul>
          </nav>
        </section>
        <section className="data-stage" id="data-evidence" aria-labelledby="data-evidence-title">
          <StageHeading stage={steps[1]}><h2 id="data-evidence-title">수치와 원자료 대조</h2></StageHeading>
          {result.loading && <p role="status">공식 집계를 불러오는 중입니다.</p>}
          {result.error && <p className="message" role="alert">팩트시트를 불러오지 못했습니다. {result.error}</p>}
          {result.data && <VerifiedFacts sheet={result.data} question={question} onEvidence={onEvidence} />}
          <div className="data-fact-sources" id="data-sources">
            <h3>원자료 출처</h3>
            {result.data && <ul className="source-links">{result.data.sources.map(source => <li key={source.filename}>
              <a href={source.source_url}>{source.publisher} · {source.filename} <ExternalLink size={13} aria-hidden="true" /></a>
            </li>)}</ul>}
          </div>
        </section>
        <section className="data-stage" id="data-analysis" aria-labelledby="data-analysis-title">
          <StageHeading stage={steps[2]}><h2 id="data-analysis-title">수치에서 읽을 수 있는 것</h2></StageHeading>
          {findings ? <>
            <dl className="data-findings">{findings.values.map(point => <div key={point.label}><dt>{point.label}</dt><dd>{point.value}</dd></div>)}</dl>
            <p className="data-analysis-copy">{findings.explanation}</p>
            <div className="data-limits" id="data-limits"><h3>해석의 범위</h3><p>{findings.caveat}</p></div>
          </> : <p className="data-analysis-copy">{result.error ? '근거 수치가 확인되면 분석을 표시합니다.' : '집계 결과를 확인하는 중입니다.'}</p>}
          <a className="data-article-link" href={articlePath(question.article)}><BookOpen size={16} aria-hidden="true" />{question.library ? '경기 공공도서관 5년 기사 읽기' : '관련 기사 읽기'}<ArrowRight size={16} aria-hidden="true" /></a>
        </section>
        <section className="data-stage" id="data-explore" aria-labelledby="data-explore-title">
          <StageHeading stage={steps[3]}><h2 id="data-explore-title">그래프로 차이 확인</h2></StageHeading>
          {result.data && <QuestionChart key={question.id} question={question} sheet={result.data} />}
          {!result.data && <p className="data-analysis-copy">{result.error ? '근거 자료를 확인할 수 없어 그래프를 표시하지 않습니다.' : '그래프에 표시할 자료를 불러오는 중입니다.'}</p>}
          <details className="data-full-explorer" id="data-all-regions" open={initialExplore || undefined}>
            <summary>전체 지역 데이터 탐색</summary>
            <div className="data-explorer-body">
              <nav className="data-dataset-picker" aria-label="전체 비교 자료 선택">
                <a href={questionHref(questions[0], region) + '#data-all-regions'} aria-current={!library ? 'page' : undefined}>문화시설 7유형 · 2022~2026</a>
                <a href={questionHref(questions[1], region) + '#data-all-regions'} aria-current={library ? 'page' : undefined}>공공도서관 · 2017~2026</a>
              </nav>
              {analysis}
            </div>
          </details>
        </section>
      </div>
    </div>
  </div>
}
