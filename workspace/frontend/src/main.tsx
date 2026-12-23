import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, ChartNoAxesColumnIncreasing, CircleHelp, Download, X } from 'lucide-react'
import { Chart, chartNames, type ChartKind } from './charts'
import { get, number, type Article, type ArticleSummary, type Evidence, type FactSheet, type Filters, type Metric, type Releases, type Row } from './data'
import { HomeStoryLab } from './homeStoryLab'
import { Newsroom } from './newsroom'
import { ArticleBody } from './articlePage'
import { CultureMethods, CultureShortcuts, NeighborhoodDirectory } from './cultureSections'
import { PublicFooter, PublicHeader, PublicPage } from './public'
import { articlePath, recordEvent } from './platform'
import { museumPhoto, publishedCover } from './storyImages'
import './styles.css'
import './home.css'

const emptyRows: Row[] = []
const chartKeys = Object.keys(chartNames) as ChartKind[]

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

function HomeCultureCard({ article }: { article: ArticleSummary }) {
  const [failedImage, setFailedImage] = useState<string>()
  const needsDetails = article.summary === undefined || article.cover === undefined
  const details = useApi<Article>(needsDetails ? '/stories/' + encodeURIComponent(article.slug) : null)
  const cover = article.cover === undefined ? details.data?.cover ?? publishedCover(article) : article.cover
  const image = cover?.src && cover.src !== failedImage ? cover : museumPhoto
  const summary = article.summary === undefined ? details.data?.editorial?.deck : article.summary
  const titleId = 'culture-card-' + article.slug

  return <li>
    <a className="home-culture-card" href={articlePath(article.slug)} aria-labelledby={titleId}>
      <figure className="home-culture-image">
        <img src={image.src} alt={image.alt} width={360} height={203} loading="lazy"
          onError={image.src === museumPhoto.src ? undefined : () => setFailedImage(image.src)} />
        {image === museumPhoto && <figcaption>{image.credit}</figcaption>}
      </figure>
      <div className="home-culture-copy">
        <h3 id={titleId}>{article.title}</h3>
        {summary && <p>{summary}</p>}
      </div>
    </a>
  </li>
}

function App() {
  const filters = useApi<Filters>('/filters')
  const releases = useApi<Releases>('/releases/current')
  const [evidence, setEvidence] = useState<string | null>(null)
  const [story, setStory] = useState<string | null>(() => new URLSearchParams(window.location.search).get('article'))
  const [retry, setRetry] = useState(0)
  const publishedStories = releases.data?.articles ?? []
  const latestStories = publishedStories.slice(0, 3)

  useEffect(() => { recordEvent('home_view') }, [])

  function showEvidence(id: string) {
    recordEvent('source_open')
    setEvidence(id)
  }

  return <>
    <PublicHeader path="/" />
    <main id="top" className="home-editorial">
      <div className="home-front" id="culture">
        <HomeStoryLab articles={publishedStories} />
        <section className="home-culture" aria-labelledby="home-culture-title">
          <div className="home-column-heading"><h2 id="home-culture-title" lang="en">Local Culture</h2></div>
          {releases.pending && <p className="home-culture-status" role="status">생활문화 기사를 불러오는 중입니다.</p>}
          {releases.error && <p className="home-culture-status" role="alert">생활문화 기사를 불러오지 못했습니다.</p>}
          {releases.data?.articles.length === 0 && <p className="home-culture-status">발행된 생활문화 기사가 없습니다.</p>}
          {latestStories.length > 0 && <ul className="home-culture-list" role="list">
            {latestStories.map(article => <HomeCultureCard key={article.slug} article={article} />)}
          </ul>}
          <a className="home-section-link" href="/category"><span><strong>생활문화 모아보기</strong></span><ArrowRight size={16} aria-hidden="true" /></a>
          <a className="home-section-link" href="/data-lab?scope=library"><span><strong>공공도서관 10년 추세</strong></span><ArrowRight size={16} aria-hidden="true" /></a>
        </section>
        <div className="home-desk">
          <section aria-labelledby="home-data-title">
            <div className="home-column-heading"><h2 id="home-data-title" lang="en">Data Journalism</h2></div>
            <a className="home-data-card" href="/data-lab">
              <ChartNoAxesColumnIncreasing size={33} strokeWidth={1.45} aria-hidden="true" />
              <p>지역별 공공데이터를 비교하고, 수치의 계산 방법과 원자료를 확인합니다.</p>
              <span>데이터 저널리즘 열기 <ArrowRight size={16} aria-hidden="true" /></span>
            </a>
          </section>
          <section className="home-latest" aria-labelledby="home-latest-title">
            <h2 id="home-latest-title">발행 기사</h2>
            {releases.pending && <p role="status">발행 기사를 불러오는 중입니다.</p>}
            {releases.error && <p className="message" role="alert">발행 기사 목록을 불러오지 못했습니다.</p>}
            {releases.data?.articles.length === 0 && <p>편집 승인을 마친 기사가 이곳에 표시됩니다.</p>}
            {latestStories.length > 0 && <ul>{latestStories.map(article => <li key={article.slug}>
              <a href={articlePath(article.slug)}>{article.title}</a>
            </li>)}</ul>}
          </section>
        </div>
      </div>
      <section className="section home-reading" id="report" aria-labelledby="home-reading-title">
        <div className="home-section-heading"><h2 id="home-reading-title">문화시설 보도의 근거</h2>
          <a href="/article" className="home-text-link">데이터 해설 읽기 <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <CultureShortcuts />
      </section>
      <section className="section" id="explore">
        <div className="section-title home-section-heading"><div><h2>지역별 문화시설 비교</h2>
          <p>기간, 시·도, 시설 유형을 선택해 비교하세요.</p></div>
          <a className="home-text-link" href="/data-lab#data-sources">비교 자료와 출처 <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        {filters.error && <p className="message" role="alert">{filters.error} API와 MySQL을 확인한 뒤 페이지를 새로고침하세요.</p>}
        {filters.pending && <p role="status">분석 자료를 불러오는 중입니다.</p>}
        {filters.data && <Explore key={retry} settings={filters.data} initialRegion="" onEvidence={showEvidence}
          reset={() => setRetry(value => value + 1)} />}
      </section>
      <CultureMethods heading={<div className="section-title home-section-heading"><h2>수치는 어떻게 계산했을까?</h2></div>} />
      <NeighborhoodDirectory heading={<div className="section-title home-section-heading">
        <div><h2>우리 동네 생활 관측소</h2><p>공공데이터로 지역의 생활을 살피는 서비스입니다.</p></div>
      </div>} />
    </main>
    <PublicFooter home />
    {story && <ArticleDialog slug={story} close={() => setStory(null)} onEvidence={showEvidence} />}
    {evidence && <EvidenceDialog id={evidence} close={() => setEvidence(null)} />}
  </>
}

function Explore({ settings, initialRegion, onEvidence, reset, library = false }: {
  settings: Filters; initialRegion: string; onEvidence: (id: string) => void; reset: () => void; library?: boolean
}) {
  const { dataset, regions, categories } = settings
  const [start, setStart] = useState(library ? dataset.first_year : dataset.last_year)
  const [end, setEnd] = useState(dataset.last_year)
  const [region, setRegion] = useState(initialRegion)
  const [category, setCategory] = useState(library ? '01' : '00')
  const [metric, setMetric] = useState<Metric>('rate')
  const [kind, setKind] = useState<ChartKind>(library ? 'line' : 'bar')
  const [page, setPage] = useState(0)
  const [picked, setPicked] = useState<string[]>([])
  const [showFacts, setShowFacts] = useState(false)

  function toggleFact(id: string) {
    setPicked(ids => ids.includes(id) ? ids.filter(item => item !== id) : ids.length < 8 ? [...ids, id] : ids)
  }

  const years = Array.from({ length: dataset.last_year - dataset.first_year + 1 }, (_, i) => i + dataset.first_year)
  const params = new URLSearchParams({ start_year: String(start), end_year: String(end), metric })
  if (library) params.set('scope', 'library')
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
        {chartKeys.filter(key => key !== (library ? 'stack' : 'area')).map(key => <button type="button" key={key} aria-pressed={kind === key} onClick={() => {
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
        {picked.length > 0 && !library && <a className="outline"
          href={'/newsroom?' + new URLSearchParams(picked.map(id => ['evidence_id', id])) + '#/editor/new'}>뉴스룸으로 보내기</a>}
      </div>
    </div>}
    {showFacts && <FactSheetDialog ids={picked} close={() => setShowFacts(false)} library={library} />}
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

function EvidenceDialog({ id, close, library = false }: { id: string; close: () => void; library?: boolean }) {
  const result = useApi<Evidence>('/evidence/' + encodeURIComponent(id) + (library ? '?scope=library' : ''))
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

function FactSheetDialog({ ids, close, library }: { ids: string[]; close: () => void; library: boolean }) {
  const query = new URLSearchParams(ids.map(id => ['evidence_id', id]))
  if (library) query.set('scope', 'library')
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
    {result.error && <p role="alert">{result.error}</p>}
    {result.data && <ArticleBody article={result.data} slug={slug} onEvidence={onEvidence} />}
  </Drawer>
}

function AnalysisPane({ onEvidence, library }: {
  onEvidence: (id: string) => void; library: boolean
}) {
  const result = useApi<Filters>('/filters' + (library ? '?scope=library' : ''))
  const [reset, setReset] = useState(0)
  const desired = new URLSearchParams(window.location.search).get('region')
  const region = reset === 0 && result.data?.regions.some(item => item.code === desired) ? desired ?? '' : ''
  return <>
    {result.pending && <p role="status">비교 데이터를 불러오는 중입니다.</p>}
    {result.error && <p className="message" role="alert">{result.error}</p>}
    {result.data && <Explore key={reset} settings={result.data} initialRegion={region} onEvidence={onEvidence} library={library}
      reset={() => setReset(value => value + 1)} />}
  </>
}

function PlatformPage({ path }: { path: string }) {
  const [evidence, setEvidence] = useState<string | null>(null)
  const newsroom = path === '/newsroom'
  const query = new URLSearchParams(window.location.search)
  const ids = query.getAll('evidence_id')
  const library = path === '/data-lab' && query.get('scope') === 'library'
  function showEvidence(id: string) {
    if (!newsroom) recordEvent('source_open')
    setEvidence(id)
  }
  const analysis = <AnalysisPane onEvidence={showEvidence} library={library} />
  return <>
    {newsroom ? <Newsroom initialFacts={ids} onEvidence={showEvidence} analysis={analysis} /> :
      <PublicPage path={path} onEvidence={showEvidence} analysis={analysis} />}
    {evidence && <EvidenceDialog id={evidence} close={() => setEvidence(null)} library={library} />}
  </>
}

const path = window.location.pathname.replace(/\/$/, '') || '/'
if (path === '/newsroom') document.title = 'AI 뉴스룸 | Life City Pulse'
createRoot(document.getElementById('root')!).render(path === '/' ? <App /> : <PlatformPage path={path} />)
