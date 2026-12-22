import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, ChartNoAxesColumnIncreasing, ChevronRight, CircleDot, CircleHelp, Columns3, Download, ExternalLink, List, Search, X } from 'lucide-react'
import { Chart, chartNames, type ChartKind } from './charts'
import { get, number, type Article, type Evidence, type FactSheet, type Filters, type Metric, type Option, type Releases, type Row } from './data'
import { Newsroom } from './newsroom'
import './styles.css'

const emptyRows: Row[] = []
const chartKeys = Object.keys(chartNames) as ChartKind[]
const shortcuts = [
  { target: '#explore', icon: Columns3, label: '지역별 데이터', detail: '17개 시·도 비교·정렬' },
  { target: '#method', icon: List, label: '출처와 계산 방법', detail: '원자료 확인 항목과 산식' },
  { target: '#limits', icon: CircleDot, label: '데이터의 한계', detail: '이동시간·교통 등 추가 확인 항목' },
]

function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>()
  useEffect(() => {
    if (!path) return
    const request = new AbortController()
    get<T>(path, request.signal).then(data => setState({ path, data })).catch(error => {
      if (!request.signal.aborted) setState({ path, error: String(error.message) })
    })
    return () => request.abort()
  }, [path])
  const result = state?.path === path ? state : undefined
  return { data: result?.data, error: result?.error, pending: path !== null && !result }
}

const services = [
  ['Culture Gap', '문화 격차'], ['Culture Planner', '문화생활'], ['Local Story Lab', '지역 이야기'],
  ['Life Price', '생활물가'], ['Policy Lens', '생활정책'], ['Fact Lens', '근거 검증'],
  ['Life Flow', '도시 이동'], ['Book Pulse', '독서문화'], ['City Pulse', '지역 변화'],
]

function App() {
  const filters = useApi<Filters>('/filters')
  const releases = useApi<Releases>('/releases/current')
  const [evidence, setEvidence] = useState<string | null>(null)
  const [story, setStory] = useState<string | null>(() => new URLSearchParams(window.location.search).get('article'))
  const [retry, setRetry] = useState(0)
  const [searchRegion, setSearchRegion] = useState('')
  const [headerDialog, setHeaderDialog] = useState<'search' | null>(null)
  const featured = releases.data?.articles.find(article => article.slug === 'culture-gap')

  function chooseRegion(code: string) {
    setHeaderDialog(null)
    setSearchRegion(code)
    setRetry(value => value + 1)
  }

  return <>
    <header className="topbar">
      <a className="wordmark" href="#top">
        <ChartNoAxesColumnIncreasing className="wordmark-icon" size={28} aria-hidden="true" />
        <span>Life City Pulse<span className="wordmark-dot">.</span></span>
      </a>
      <nav className="public-nav" aria-label="주 메뉴">
        <a href="#top" aria-current="page">홈</a>
        <a href="#report">탐사보도</a>
        <a href="#culture">생활문화</a>
        <a href="#explore">데이터랩</a>
      </nav>
      <div className="mast-actions">
        <button className="mast-button icon-button" type="button" aria-label="검색" aria-haspopup="dialog" onClick={() => setHeaderDialog('search')}><Search size={18} aria-hidden="true" /></button>
        <a className="mast-button" href="/newsroom">AI 뉴스룸</a>
      </div>
    </header>
    <main id="top">
      <div className="home-bar" id="culture">
        <nav aria-label="현재 위치"><a href="#report">탐사보도</a><span aria-hidden="true">/</span><a href="#culture">생활문화</a></nav>
        <span>문화시설 데이터</span>
      </div>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-content">
          <h1 id="hero-title">우리 지역에는<br />문화시설이<br /><em>얼마나 있을까?</em></h1>
          <p className="intro">전국 17개 시·도, 같은 기준으로 살펴본 문화시설 공급. 인구 10만 명당 몇 곳인지 우리 지역의 값을 비교해 보세요.</p>
          <div className="hero-actions">
            {featured ? <button type="button" className="hero-button primary" onClick={() => setStory(featured.slug)}>기사 읽기</button> :
              <a className="hero-button primary" href="#report">기사 읽기</a>}
            <a className="hero-button secondary" href="#explore">지역 비교</a>
          </div>
          <p className="hero-note">전국 17개 시·도 · 생활문화 데이터</p>
        </div>
        <figure className="hero-image">
          <img src="/culture-library.jpg" width="1320" height="880" alt="은행나무 옆에 자리한 지역 공공도서관 예시" />
          <figcaption>AI 생성 이미지 · 문화시설 예시</figcaption>
        </figure>
      </section>
      <nav className="quick-links" aria-label="대표 기사 탐색">
        {shortcuts.map(({ target, icon: Icon, label, detail }) => <a key={target} href={target}>
          <span className="quick-icon"><Icon size={16} aria-hidden="true" /></span>
          <span><strong>{label}</strong><small>{detail}</small></span>
          <ChevronRight className="quick-arrow" size={14} aria-hidden="true" />
        </a>)}
      </nav>
      <section className="section" id="report">
        <div className="section-title"><p className="eyebrow">탐사보도 · 생활문화</p><h2>문화시설 공급량을 어떻게 비교했을까?</h2></div>
        <p className="report-intro">지역마다 인구가 달라 시설 수만으로는 비교하기 어렵습니다. Culture Gap은 같은 인구 기준으로 전국 17개 시·도를 비교하고, 각 수치의 산식과 공식 출처를 함께 보여줍니다.</p>
        {releases.pending && <p role="status">발행 기사를 불러오는 중입니다.</p>}
        {releases.error && <p className="message" role="alert">{releases.error}</p>}
        {releases.data?.articles.length === 0 && <p className="report-intro">발행된 기사는 편집 승인 후 이곳에 표시됩니다.</p>}
        {!!releases.data?.articles.length && <div className="published"><h3>발행 기사</h3>
          <ul className="entry-list">{releases.data.articles.map(article => <li key={article.slug}>
            <button className="link-button" type="button" onClick={() => setStory(article.slug)}>{article.title} <ArrowRight size={15} aria-hidden="true" /></button>
          </li>)}</ul>
        </div>}
      </section>
      <section className="section" id="explore">
        <div className="section-title"><p className="eyebrow">Culture Gap</p><h2>지역별 문화시설 비교</h2>
          <p>기간, 시·도, 시설 유형을 선택해 비교하세요. 데이터는 검토용이며 정식 기사 발행은 편집 승인 후 진행합니다.</p>
        </div>
        {filters.error && <p className="message" role="alert">{filters.error} API와 MySQL을 확인한 뒤 페이지를 새로고침하세요.</p>}
        {filters.pending && <p role="status">분석 자료를 불러오는 중입니다.</p>}
        {filters.data && <Explore key={retry} settings={filters.data} initialRegion={searchRegion} onEvidence={setEvidence}
          reset={() => chooseRegion('')} />}
      </section>
      <section className="section method" id="method">
        <div className="section-title"><p className="eyebrow">방법과 출처</p><h2>수치는 어떻게 계산했을까?</h2></div>
        <div className="method-grid">
          <article><h3>같은 기준으로 비교</h3><p>각 연도 1월 1일 문화시설을 직전 12월 말 주민등록 인구와 연결했습니다. 주민등록 인구에는 외국인이 포함되지 않습니다.</p><p className="formula">문화시설 수 ÷ 주민등록 인구 × 100,000</p></article>
          <article id="limits"><h3>해석의 범위</h3><p>이 지표는 인구 대비 시설 공급량입니다. 교통·운영시간·비용·이용 경험을 알아보려면 별도 자료와 취재가 필요합니다.</p>
            <ul className="source-links">
              <li><a href="https://www.mcst.go.kr/site/s_policy/dept/deptView.jsp?pSeq=2208">문화체육관광부 문화기반시설 총람 <ExternalLink size={13} aria-hidden="true" /></a></li>
              <li><a href="https://jumin.mois.go.kr/">행정안전부 주민등록 인구통계 <ExternalLink size={13} aria-hidden="true" /></a></li>
            </ul></article>
        </div>
      </section>
      <section className="section" id="platform">
        <div className="section-title">
          <p className="eyebrow">공공데이터 · 지역경제 · 데이터 저널리즘</p>
          <h2>우리 동네 생활 관측소</h2>
          <p>지역별 기후·교통·생활·물가 등 주요 생활 지표의 변화를 자동으로 분석해 뉴스로 전달하는 것을 목표로 합니다. Culture Gap에서 전국 17개 시·도의 문화시설 공급량을 비교할 수 있습니다.</p>
        </div>
        <div className="service-grid">{services.map(([name, description], index) =>
          <article className={index === 0 ? 'service live' : 'service'} key={name}>
            <div><h3>{name}</h3><p>{description}</p></div>
            {index === 0 ? <a href="#explore">데이터랩 열기 <ArrowRight size={14} /></a> :
              <small>{index >= 6 ? '신규 제안' : '서비스 후보'}</small>}
          </article>)}
        </div>
      </section>
    </main>
    <footer><span>Life City Pulse / Story Lab</span><span>공공데이터 · 지역경제 · 데이터 저널리즘</span></footer>
    {headerDialog === 'search' && <SearchDialog releases={releases.data} regions={filters.data?.regions ?? []}
      onRegion={chooseRegion} onStory={slug => { setHeaderDialog(null); setStory(slug) }} close={() => setHeaderDialog(null)} />}
    {story && <ArticleDialog slug={story} close={() => setStory(null)} onEvidence={setEvidence} />}
    {evidence && <EvidenceDialog id={evidence} close={() => setEvidence(null)} />}
  </>
}

function Explore({ settings, initialRegion, onEvidence, reset }: {
  settings: Filters; initialRegion: string; onEvidence: (id: string) => void; reset: () => void
}) {
  const { dataset, regions, categories } = settings
  const [start, setStart] = useState(dataset.last_year)
  const [end, setEnd] = useState(dataset.last_year)
  const [region, setRegion] = useState(initialRegion)
  const [category, setCategory] = useState('00')
  const [metric, setMetric] = useState<Metric>('rate')
  const [kind, setKind] = useState<ChartKind>('bar')
  const [page, setPage] = useState(0)
  const [picked, setPicked] = useState<string[]>([])
  const [showFacts, setShowFacts] = useState(false)

  function toggleFact(id: string) {
    setPicked(ids => ids.includes(id) ? ids.filter(item => item !== id) : ids.length < 8 ? [...ids, id] : ids)
  }

  const years = Array.from({ length: dataset.last_year - dataset.first_year + 1 }, (_, i) => i + dataset.first_year)
  const params = new URLSearchParams({ start_year: String(start), end_year: String(end), metric })
  if (region) params.set('region', region)
  if (kind !== 'stack') params.set('category', category)
  const { data, error, pending } = useApi<{ rows: Row[]; version: string }>('/metrics?' + params.toString())
  const rows = data?.rows ?? emptyRows
  const pageSize = 12
  const latest = rows.filter(row => row.year === end && row.category_code === (kind === 'stack' ? '00' : category))
  const population = latest.reduce((sum, row) => sum + row.population, 0)
  const total = latest.reduce((sum, row) => sum + row.facility_count, 0)
  const label = regions.find(item => item.code === region)?.name ?? '전국'
  const period = start === end ? String(end) : start + '–' + end
  const unit = metric === 'rate' ? '인구 10만 명당 시설 수' : '시설 수'
  const singleYearKind = kind === 'bar' || kind === 'stack' || kind === 'hist' || kind === 'scatter'

  return <>
    <div className="filters" aria-label="비교 조건">
      <label>시작 연도 <select value={start} onChange={e => { const y = Number(e.target.value); setStart(y); setEnd(Math.max(y, end)); setPage(0) }}>{years.map(y => <option key={y}>{y}</option>)}</select></label>
      <label>종료 연도 <select value={end} onChange={e => { const y = Number(e.target.value); setEnd(y); setStart(Math.min(y, start)); setPage(0) }}>{years.map(y => <option key={y}>{y}</option>)}</select></label>
      <label>시·도 <select value={region} onChange={e => { setRegion(e.target.value); setPage(0) }}><option value="">전국</option>{regions.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
      <label>시설 유형 <select value={kind === 'stack' ? '00' : category} disabled={kind === 'stack'} onChange={e => { setCategory(e.target.value); setPage(0) }}>{categories.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
      <label>지표 <select value={metric} onChange={e => { setMetric(e.target.value as Metric); setPage(0) }}><option value="rate">인구 10만 명당</option><option value="count">시설 수</option></select></label>
      <button type="button" className="ghost" onClick={reset}>초기화</button>
    </div>
    <div className="chart-card">
      <div className="chart-top"><div><h3>{label} {unit}</h3><p>{singleYearKind ? end : period}년 {kind === 'stack' ? '· 유형 7종 구성' : ''} · 단위 곳</p></div>
        {data && <a className="outline" href={'/api/exports/metrics.csv?' + params.toString()}><Download size={16} aria-hidden="true" /> CSV</a>}</div>
      <div className="chart-controls" role="group" aria-label="차트 종류">
        {chartKeys.map(key => <button type="button" key={key} aria-pressed={kind === key} onClick={() => {
          setKind(key); setPage(0)
          if (key === 'change' && start === end) setStart(end === dataset.first_year ? end : end - 1)
          if (key === 'change' && start === end && end === dataset.first_year) setEnd(end + 1)
        }}>{chartNames[key]}</button>)}
      </div>
      {pending ? <p className="chart-empty" role="status">선택 조건을 불러오는 중입니다.</p> :
        error ? <p className="message" role="alert">{error}</p> :
          <Chart rows={rows} metric={metric} kind={kind} />}
      <div className="chart-note"><CircleHelp size={16} aria-hidden="true" />
        {data && population > 0 ? <span>{end}년 {label} 합산 {number(total)}곳 · 10만 명당 {number(total * 100000 / population, 2)}곳</span> :
          <span>출처는 아래 표에서 각 수치의 근거를 확인할 수 있습니다.</span>}
      </div>
    </div>
    {(!!rows.length || !!picked.length) && <div className="fact-toolbar">
      <div><strong>팩트시트</strong><p>표에서 수치를 최대 8개 선택해 산식과 출처를 확인하세요.</p></div>
      <div className="fact-actions">
        <span className="quiet" role="status">{picked.length} / 8개 선택</span>
        <button className="ghost" type="button" disabled={!picked.length} onClick={() => setPicked([])}>선택 해제</button>
        <button className="ghost" type="button" disabled={!picked.length} onClick={() => setShowFacts(true)}>팩트시트 보기</button>
        {picked.length > 0 && <a className="outline"
          href={'/newsroom?' + new URLSearchParams(picked.map(id => ['evidence_id', id])) + '#/editor/new'}>뉴스룸으로 보내기</a>}
      </div>
    </div>}
    {showFacts && <FactSheetDialog ids={picked} close={() => setShowFacts(false)} />}
    {!!rows.length && <div className="table-card">
      <div className="table-heading"><h3>데이터와 출처</h3><span>{rows.length}개 관측 · 버전 {data?.version}</span></div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="문화시설 데이터 표">
        <table><thead><tr><th scope="col">연도</th><th scope="col">시·도</th><th scope="col">유형</th><th scope="col">시설 수</th><th scope="col">인구 10만 명당</th><th scope="col">출처</th><th scope="col">팩트시트</th></tr></thead>
          <tbody>{rows.slice(page * pageSize, (page + 1) * pageSize).map(row => <tr key={row.evidence_id}>
            <td>{row.year}</td><td>{row.region}</td><td>{row.category}</td><td>{number(row.facility_count)}</td><td>{number(row.rate, 2)}</td>
            <td><button className="link-button" type="button" onClick={() => onEvidence(row.evidence_id)} aria-label={row.year+'년 '+row.region+' '+row.category+' 근거 보기'}>근거 보기</button></td>
            <td><input type="checkbox" checked={picked.includes(row.evidence_id)}
              disabled={picked.length >= 8 && !picked.includes(row.evidence_id)}
              onChange={() => toggleFact(row.evidence_id)}
              aria-label={row.year + '년 ' + row.region + ' ' + row.category + ' 팩트시트에 추가'} /></td>
          </tr>)}</tbody>
        </table>
      </div>
      {rows.length > pageSize && <div className="pagination"><button type="button" className="ghost" disabled={!page} onClick={() => setPage(page - 1)}>이전</button>
        <span>{page + 1} / {Math.ceil(rows.length / pageSize)}</span><button type="button" className="ghost" disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPage(page + 1)}>다음</button></div>}
    </div>}
  </>
}

function Drawer({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); close() }}>
    <div className="dialog-head"><h2>{title}</h2><button type="button" onClick={close} aria-label="닫기"><X size={22} /></button></div>
    {children}
  </dialog>
}

function SearchDialog({ releases, regions, onRegion, onStory, close }: {
  releases?: Releases; regions: Option[]; onRegion: (code: string) => void; onStory: (slug: string) => void; close: () => void
}) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const articles = term ? (releases?.articles ?? []).filter(article => article.title.toLowerCase().includes(term)) : []
  const matches = term ? regions.filter(region => region.name.toLowerCase().includes(term)) : []
  return <Drawer title="검색" close={close}>
    <label className="search-label">시·도 또는 발행 기사 제목
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} autoFocus />
    </label>
    {term && !matches.length && !articles.length && <p role="status">일치하는 지역이나 발행 기사가 없습니다.</p>}
    {!!matches.length && <ul className="entry-list">{matches.map(region => <li key={region.code}>
      <a className="link-button" href="#explore" onClick={() => onRegion(region.code)}>{region.name} 데이터</a>
    </li>)}</ul>}
    {!!articles.length && <ul className="entry-list">{articles.map(article => <li key={article.slug}>
      <button className="link-button" type="button" onClick={() => onStory(article.slug)}>{article.title}</button>
    </li>)}</ul>}
  </Drawer>
}

function EvidenceDialog({ id, close }: { id: string; close: () => void }) {
  const result = useApi<Evidence>('/evidence/' + encodeURIComponent(id))
  const data = result.data
  return <Drawer title="수치의 출처와 근거" close={close}>
    {result.pending && <p role="status">근거를 불러오는 중입니다.</p>}
    {result.error && <p role="alert">{result.error}</p>}
    {data && <>
      <p className="eyebrow">{data.row.year}년 · {data.row.region} · {data.row.category}</p>
      <p className="formula">{number(data.row.facility_count)} ÷ {number(data.row.population)} × 100,000 = {number(data.row.rate, 2)}곳</p>
      <p>시설 기준일 {data.row.facility_date} / 인구 기준일 {data.row.population_date}</p>
      <dl className="source-detail">{data.sources.map(source => <Fragment key={source.filename}>
        <dt>{source.publisher}</dt><dd><a href={source.source_url}>{source.filename}</a></dd></Fragment>)}</dl>
      <details><summary>원자료 위치</summary><p>인구 CSV {data.row.population_row}행</p>
        {data.locations.map(location => <p key={location.sheet}>{location.sheet} 시트 / {location.rows.map(([a, b]) => a === b ? a : a + '–' + b).join(', ')}</p>)}
      </details>
      <p className="quiet">근거 ID {id} · 자료 버전 {data.version}</p>
    </>}
  </Drawer>
}

function FactSheetDialog({ ids, close }: { ids: string[]; close: () => void }) {
  const query = new URLSearchParams(ids.map(id => ['evidence_id', id]))
  const result = useApi<FactSheet>('/fact-sheets?' + query.toString())
  const sheet = result.data
  return <Drawer title="선택한 수치의 팩트시트" close={close}>
    {result.pending && <p role="status">수치와 출처를 대조하고 있습니다.</p>}
    {result.error && <p role="alert">{result.error}</p>}
    {sheet && <>
      <p className="quiet">데이터 버전 {sheet.version}</p>
      <p>{sheet.formula}</p>
      {sheet.facts.map(fact => <section className="fact-item" key={fact.evidence_id}>
        <h3>{fact.year}년 {fact.region} · {fact.category}</h3>
        <p className="formula">{number(fact.facility_count)} ÷ {number(fact.population)} × 100,000 = {fact.display_rate}곳</p>
        <p>시설 기준일 {fact.facility_date} / 인구 기준일 {fact.population_date}</p>
        <p className="quiet">근거 ID {fact.evidence_id} · 원값 {fact.rate}</p>
        <details>
          <summary>원자료 위치</summary>
          <p>시설 원본 {fact.facility_source}</p>
          {fact.locations.map(location => <p key={location.sheet}>
            {location.sheet} 시트 · {location.rows.map(([start, end]) => start === end ? start : start + '–' + end).join(', ')}행
          </p>)}
          <p>인구 원본 {fact.population_source} · {fact.population_row}행</p>
        </details>
      </section>)}
      <h3>공식 출처</h3>
      <ul className="source-links">
        {sheet.sources.map(source => <li key={source.filename}>
          <a href={source.source_url}>{source.publisher} · {source.filename}</a>
        </li>)}
      </ul>
      <p className="fact-note">{sheet.limitation}</p>
    </>}
  </Drawer>
}

function ArticleDialog({ slug, close, onEvidence }: { slug: string; close: () => void; onEvidence: (id: string) => void }) {
  const result = useApi<Article>('/stories/' + encodeURIComponent(slug))
  function closeArticle() {
    const url = new URL(window.location.href)
    if (url.searchParams.has('article')) {
      url.searchParams.delete('article')
      window.history.replaceState(null, '', url)
    }
    close()
  }
  return <Drawer title={result.data?.title ?? '발행 기사'} close={closeArticle}>
    {result.pending && <p role="status">기사를 불러오는 중입니다.</p>}
    {result.data?.editorial && <>
      {result.data.editorial.deck && <p className="article-deck">{result.data.editorial.deck}</p>}
      {result.data.editorial.body && <p className="article-copy">{result.data.editorial.body}</p>}
      {result.data.editorial.caption && <p className="article-caption">{result.data.editorial.caption}</p>}
    </>}
    {result.error && <p role="alert">{result.error}</p>}
    {result.data?.blocks.map((block, index) => <p key={index}>{block.text} <button className="link-button" type="button" onClick={() => onEvidence(block.evidence_id)}>근거 보기</button></p>)}
    {result.data?.exports_available && <div className="article-exports">
      <h3>승인 기사 활용</h3>
      <div className="fact-actions">
        {([['card', '카드뉴스 원고'], ['video-script', '60초 영상 구성안'], ['newsletter', '뉴스레터 초안']] as const).map(([kind, name]) =>
          <a className="outline" key={kind}
            href={'/api/stories/' + encodeURIComponent(slug) + '/exports/' + kind + '?article_version=' + result.data?.id}>{name}</a>)}
      </div>
    </div>}
  </Drawer>
}

function NewsroomPage() {
  const [evidence, setEvidence] = useState<string | null>(null)
  const ids = new URLSearchParams(window.location.search).getAll('evidence_id')
  return <>
    <Newsroom initialFacts={ids} onEvidence={setEvidence} />
    {evidence && <EvidenceDialog id={evidence} close={() => setEvidence(null)} />}
  </>
}

const isNewsroom = window.location.pathname.replace(/\/$/, '') === '/newsroom'
if (isNewsroom) document.title = 'AI 뉴스룸 | Life City Pulse'
createRoot(document.getElementById('root')!).render(isNewsroom ? <NewsroomPage /> : <App />)
