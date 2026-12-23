import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ChartNoAxesColumnIncreasing, Search } from 'lucide-react'
import { ArticleList, ArticlePage } from './articlePage'
import { type Filters, type Releases } from './data'
import { DataJournalism } from './dataJournalism'
import { platformRequest, recordEvent, useLoad, type Event } from './platform'
import { ScreenIndex, ScreenList } from './screens'
import { CultureStories } from './storyLab'
import { StoryOverview } from './storyOverview'
import './platform.css'

type Reader = { username: string; display_name: string }
const headingByPath: Record<string, string> = {
  '/category': '생활문화', '/article': '기사 상세', '/investigations': '스토리랩', '/data-lab': '데이터 저널리즘',
  '/search': '검색', '/login': '로그인', '/signup': '회원가입', '/screens': '화면 목록',
}
const nav = [
  ['/', '홈'], ['/investigations', '스토리랩'], ['/category', '생활문화'], ['/data-lab', '데이터 저널리즘'],
] as const

export function PublicHeader({ path }: { path: string }) {
  const [indexOpen, setIndexOpen] = useState(false)
  const reader = useLoad<Reader | null>('/account/session')
  return <>
    <header className={path === '/' ? 'topbar home-topbar' : 'topbar'}>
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

export function PublicFooter({ home = false }: { home?: boolean }) {
  return <footer className={home ? 'home-footer' : undefined}>
    <span>Life City Pulse / Story Lab</span><span>공공데이터 · 지역경제 · 데이터 저널리즘</span>
    {home && <nav aria-label="하단 메뉴">
      <a href="/investigations">스토리랩</a><a href="/data-lab">데이터 저널리즘</a><a href="/newsroom">AI 뉴스룸</a>
    </nav>}
  </footer>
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
  const hasOwnHeading = path === '/category' || path === '/investigations' || path === '/article' || path === '/data-lab'
  useEffect(() => { if (path !== '/article') document.title = title + ' | Life City Pulse' }, [path, title])
  return <>
    <PublicHeader path={path} />
    <main className={path === '/investigations' ? undefined : 'public-page'}>
      {!hasOwnHeading && <div className="public-page-heading"><p className="eyebrow">Life City Pulse</p><h1>{title}</h1></div>}
      {path === '/category' && <><EventView event="category_view" /><CultureStories /></>}
      {path === '/article' && <ArticlePage slug={query.get('slug')} onEvidence={onEvidence} />}
      {path === '/investigations' && <><EventView event="investigation_view" /><StoryOverview analysis={analysis} /></>}
      {path === '/data-lab' && <><EventView event="analysis_view" />
        <DataJournalism analysis={analysis} library={query.get('scope') === 'library'} region={query.get('region')} topic={query.get('question')} onEvidence={onEvidence} />
      </>}
      {path === '/search' && <SearchPage initial={query.get('q') ?? ''} />}
      {(path === '/login' || path === '/signup') && <ReaderForm signup={path === '/signup'} />}
      {path === '/screens' && <ScreenList />}
    </main>
    <PublicFooter />
  </>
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
