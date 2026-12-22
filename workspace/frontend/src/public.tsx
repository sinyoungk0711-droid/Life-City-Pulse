import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, ChartNoAxesColumnIncreasing, Search } from 'lucide-react'
import { type Article, type Filters, type Releases } from './data'
import { articlePath, platformRequest, recordEvent, useLoad, type Event } from './platform'
import { ScreenIndex, ScreenList } from './screens'
import { PublishedP3Media } from './p3Media'
import './platform.css'

type Reader = { username: string; display_name: string }
const headingByPath: Record<string, string> = {
  '/category': '카테고리', '/article': '기사 상세', '/investigations': '탐사보도', '/data-lab': 'Data Lab',
  '/search': '검색', '/login': '로그인', '/signup': '회원가입', '/screens': '화면 목록',
}
const nav = [
  ['/', '홈'], ['/investigations', '탐사보도'], ['/category', '생활문화'], ['/data-lab', '데이터랩'],
] as const

export function PublicHeader({ path }: { path: string }) {
  const [indexOpen, setIndexOpen] = useState(false)
  const reader = useLoad<Reader | null>('/account/session')
  return <>
    <header className="topbar">
      <a className="wordmark" href="/">
        <ChartNoAxesColumnIncreasing className="wordmark-icon" size={28} aria-hidden="true" />
        <span>Life City Pulse<span className="wordmark-dot">.</span></span>
      </a>
      <nav className="public-nav" aria-label="주 메뉴">{nav.map(([url, title]) => <a href={url} key={url}
        aria-current={url === path ? 'page' : undefined}>{title}</a>)}</nav>
      <div className="mast-actions">
        <a className="mast-button icon-button" href="/search" aria-label="검색"><Search size={17} aria-hidden="true" /></a>
        <button className="mast-button screen-trigger" type="button" aria-haspopup="dialog" onClick={() => setIndexOpen(true)}>화면 목록</button>
        <a className="mast-button" href="/login">{reader.data ? '내 계정' : '로그인'}</a>
        <a className="mast-button" href="/newsroom">AI 뉴스룸</a>
      </div>
    </header>
    {indexOpen && <ScreenIndex close={() => setIndexOpen(false)} />}
  </>
}

export function PublicFooter() {
  return <footer><span>Life City Pulse / Story Lab</span><span>공공데이터 · 지역경제 · 데이터 저널리즘</span></footer>
}

export function RemoteState({ loading, error }: { loading: boolean; error?: string }) {
  return <>
    {loading && <p role="status">불러오는 중입니다.</p>}
    {error && <p className="message" role="alert">{error}</p>}
  </>
}

function EventView({ event }: { event: Event }) {
  useEffect(() => { recordEvent(event) }, [event])
  return null
}

export function PublicPage({ path, analysis, onEvidence }: {
  path: string; analysis: ReactNode; onEvidence: (id: string) => void
}) {
  const title = headingByPath[path]
  const query = new URLSearchParams(window.location.search)
  useEffect(() => { document.title = title + ' | Life City Pulse' }, [title])
  return <>
    <PublicHeader path={path} />
    <main className="public-page">
      <div className="public-page-heading"><p className="eyebrow">Life City Pulse</p><h1>{title}</h1></div>
      {path === '/category' && <><EventView event="category_view" /><Category /></>}
      {path === '/article' && <ArticlePage slug={query.get('slug')} onEvidence={onEvidence} />}
      {path === '/investigations' && <><EventView event="investigation_view" /><Investigations /></>}
      {path === '/data-lab' && <><EventView event="analysis_view" />{analysis}</>}
      {path === '/search' && <SearchPage initial={query.get('q') ?? ''} />}
      {(path === '/login' || path === '/signup') && <ReaderForm signup={path === '/signup'} />}
      {path === '/screens' && <ScreenList />}
    </main>
    <PublicFooter />
  </>
}

function ArticleList({ articles }: { articles: NonNullable<Releases['articles']> }) {
  return <ul className="entry-list public-entries">{articles.map(article => <li key={article.slug}>
    <a href={articlePath(article.slug)}>{article.title}<ArrowRight size={15} aria-hidden="true" /></a>
  </li>)}</ul>
}

function Category() {
  const [category, setCategory] = useState('생활문화')
  const result = useLoad<Releases>('/releases/current')
  return <>
    <nav className="chart-controls" aria-label="콘텐츠 주제">
      {['생활문화', '지역경제', '기후', '교통', '지역정책'].map(item => <button type="button" key={item}
        aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}
    </nav>
    {category === '생활문화' ? <div className="public-panels">
      <section className="work-card work-preview"><h2>문화시설 공급량</h2><p>전국 17개 시·도의 문화시설을 같은 인구 기준으로 비교합니다.</p>
        <a href="/article">데이터 해설 읽기</a><a href="/data-lab">시·도별 자료 살펴보기</a>
      </section>
      <section className="work-card work-preview"><h2>발행 기사</h2><RemoteState {...result} />
        {result.data?.articles.length ? <ArticleList articles={result.data.articles} /> :
          result.data && <p>편집 승인을 마친 기사가 이곳에 표시됩니다.</p>}
      </section>
    </div> : <section className="work-card"><h2>{category}</h2><p>현재 발행된 {category} 기사가 없습니다.</p></section>}
  </>
}

function Investigations() {
  const result = useLoad<Releases>('/releases/current')
  return <div className="public-panels">
    <section className="work-card work-preview">
      <h2>우리 지역에는 문화시설이 얼마나 있을까?</h2>
      <p>시·도별 문화시설 공급량을 비교하고 시설 수와 인구의 기준일, 출처, 자료의 한계를 공개합니다.</p>
      <a className="outline work-start" href="/article">탐사 주제 읽기</a>
      <a href="/data-lab">비교 데이터 열기</a>
    </section>
    <section className="work-card work-preview"><h2>공개 탐사 기사</h2><RemoteState {...result} />
      {result.data?.articles.length ? <ArticleList articles={result.data.articles} /> :
        result.data && <p>편집 승인을 마친 탐사 기사가 이곳에 표시됩니다.</p>}
    </section>
  </div>
}

export function ArticleBody({ article, slug, onEvidence }: { article: Article; slug: string; onEvidence: (id: string) => void }) {
  return <>
    {article.editorial?.deck && <p className="article-deck">{article.editorial.deck}</p>}
    {article.editorial?.body && <p className="article-copy">{article.editorial.body}</p>}
    {article.editorial?.caption && <p className="article-caption">{article.editorial.caption}</p>}
    {article.blocks.map(block => <div className="work-fact" key={block.evidence_id}>
      <p>{block.text}</p>
      <button type="button" className="link-button" onClick={() => onEvidence(block.evidence_id)}>근거 보기 · {block.evidence_id}</button>
    </div>)}
    {article.p3_media_available && <PublishedP3Media slug={slug} version={article.id} />}
    {article.exports_available && <section className="work-preview">
      <h3>승인 기사 활용</h3><div className="work-actions">
        {[['card', '카드뉴스 원고'], ['video-script', '60초 영상 구성안'], ['newsletter', '뉴스레터 초안']].map(([kind, label]) =>
          <a className="outline" key={kind} href={'/api/stories/' + encodeURIComponent(slug) + '/exports/' + kind + '?article_version=' + article.id}>{label}</a>)}
      </div>
    </section>}
  </>
}

function ArticlePage({ slug, onEvidence }: { slug: string | null; onEvidence: (id: string) => void }) {
  const result = useLoad<Article>(slug ? '/stories/' + encodeURIComponent(slug) : null)
  const releases = useLoad<Releases>(slug ? null : '/releases/current')
  if (slug) return <div className="public-reading">
    <RemoteState {...result} />
    {result.data && <article className="work-card work-preview">
      <EventView event="article_read" />
      <h2>{result.data.title}</h2>
      <ArticleBody article={result.data} slug={slug} onEvidence={onEvidence} />
    </article>}
    <a href="/investigations">탐사보도 목록</a>
  </div>
  return <div className="public-reading">
    <EventView event="article_read" />
    <article className="work-card work-preview">
      <p className="eyebrow">Culture Gap · 데이터 해설</p>
      <h2>우리 지역에는 문화시설이 얼마나 있을까?</h2>
      <p>같은 인구 규모를 기준으로 전국 17개 시·도의 문화시설 공급량을 비교했습니다. 각 연도 1월 1일의 시설 수를 직전 12월 말 주민등록 인구로 나눠 인구 10만 명당 시설 수를 구합니다.</p>
      <p>이 수치는 시설의 공급량을 보여줍니다. 운영시간, 이동시간, 비용, 이용 경험은 추가 취재가 필요합니다.</p>
      <a href="/data-lab">산식과 지역별 근거 보기</a>
    </article>
    <section className="work-card"><h2>발행 기사</h2><RemoteState {...releases} />
      {releases.data?.articles.length ? <ArticleList articles={releases.data.articles} /> :
        releases.data && <p>편집 승인을 마친 기사가 이곳에 표시됩니다.</p>}
    </section>
  </div>
}

function SearchPage({ initial }: { initial: string }) {
  const releases = useLoad<Releases>('/releases/current')
  const filters = useLoad<Filters>('/filters')
  const [input, setInput] = useState(initial)
  const [query, setQuery] = useState(initial.trim())
  const keyword = query.toLowerCase()
  const matches = query ? releases.data?.articles.filter(article => article.title.toLowerCase().includes(keyword)) ?? [] : []
  const regions = query ? filters.data?.regions.filter(region => region.name.includes(query)) ?? [] : []
  const subject = Boolean(keyword && ['culture gap', '문화시설', '문화 격차', '문화시설 공급량', '생활문화']
    .some(term => term.includes(keyword)))
  return <div className="public-reading">
    <form className="work-card public-search" onSubmit={event => { event.preventDefault(); setQuery(input.trim()) }}>
      <label>검색어<input type="search" required maxLength={100} value={input} onChange={event => setInput(event.target.value)} /></label>
      <button className="hero-button primary">검색</button>
    </form>
    <RemoteState loading={releases.loading || filters.loading} error={releases.error ?? filters.error} />
    {query && <section className="work-card work-preview">
      <h2>‘{query}’ 검색 결과</h2>
      {subject && <a href="/article">우리 지역에는 문화시설이 얼마나 있을까?</a>}
      {!!matches.length && <ArticleList articles={matches} />}
      {regions.map(region => <a key={region.code} href={'/data-lab?region=' + region.code}>{region.name} 데이터 보기</a>)}
      {!subject && !matches.length && !regions.length && !releases.loading && !filters.loading && <p>검색 결과가 없습니다.</p>}
    </section>}
  </div>
}

function ReaderForm({ signup }: { signup: boolean }) {
  const [username, setUsername] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const result = useLoad<Reader | null>(signup ? null : '/account/session', undefined, revision)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await platformRequest<Reader>(signup ? '/account/signup' : '/account/login', { method: 'POST',
        body: signup ? { username, password, display_name: name } : { username, password } })
      setPassword('')
      if (signup) window.location.assign('/login?registered=1')
      else setRevision(value => value + 1)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '계정 요청을 처리할 수 없습니다.')
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setError('')
    setBusy(true)
    try {
      await platformRequest<void>('/account/logout', { method: 'POST' })
      setRevision(value => value + 1)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '로그아웃할 수 없습니다.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="public-reading">
    <RemoteState {...result} />
    {!signup && !result.data && new URLSearchParams(window.location.search).has('registered') &&
      <p className="work-notice" role="status">독자 계정을 만들었습니다. 로그인하세요.</p>}
    {error && <p className="message" role="alert">{error}</p>}
    {result.data ? <section className="work-card work-preview">
      <h2>{result.data.display_name}님</h2><p>독자 계정 {result.data.username}</p>
      <div className="work-actions"><button className="ghost" type="button" disabled={busy} onClick={() => void logout()}>로그아웃</button>
        <a href="/category">생활문화 보기</a></div>
    </section> : !result.loading && <form className="work-card work-form work-login" onSubmit={submit}>
      {signup && <label>표시 이름<input required maxLength={60} value={name} onChange={event => setName(event.target.value)} /></label>}
      <label>아이디<input required maxLength={32} minLength={3} pattern="[a-z0-9_]{3,32}" autoComplete="username"
        value={username} onChange={event => setUsername(event.target.value)} /></label>
      <label>비밀번호<input required type="password" minLength={10} maxLength={128}
        autoComplete={signup ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} /></label>
      {signup && <p className="quiet">아이디는 영문 소문자·숫자·밑줄 3~32자, 비밀번호는 10자 이상입니다.</p>}
      <div className="work-actions">
        <button className="hero-button primary" disabled={busy}>{signup ? '회원가입' : '로그인'}</button>
        <a href={signup ? '/login' : '/signup'}>{signup ? '로그인 화면' : '회원가입'}</a>
      </div>
    </form>}
    <p><a href="/newsroom">편집 업무 공간으로 이동</a></p>
  </div>
}
