import { useEffect, useState, type FormEvent } from 'react'
import { ChartNoAxesColumnIncreasing, ClipboardCheck, FilePenLine, LayoutDashboard, Send } from 'lucide-react'
import { get, number, type ArticleCopy, type FactSheet } from './data'
import './newsroom.css'

type Role = 'reporter' | 'editor'
type Access = { key: string; role: Role }
type Status = 'draft' | 'approved' | 'published' | 'superseded'
type Page = 'dashboard' | 'editor' | 'factcheck' | 'publish'
type Target = { page: Page; id: number | null }
type Version = {
  id: number; slug: string; title: string; state: Status; author: string; reviewer: string | null
  hold_reason: string | null; checked_at: string | null; is_latest: boolean
}
type VersionList = { rows: Version[]; next_before: number | null }
type Activity = Pick<Version, 'id' | 'title' | 'state' | 'checked_at' | 'hold_reason'> & {
  reviewed_at: string | null; published_at: string | null
}
type DashboardSummary = {
  region_count: number
  article_count: number
  active: (Activity & { slug: string; evidence_count: number }) | null
  recent: Activity[]
}
type Review = Omit<Version, 'id'> & {
  article_version: number
  dataset_version: string
  facts: FactSheet['facts']
  blocks: Array<{ evidence_id: string; text: string }>
  editorial: ArticleCopy | null
  factcheck_complete: boolean
  checked_by: string | null
  reviewed_at: string | null
  published_at: string | null
}
type Draft = { slug: string; title: string; evidence_ids: string[]; editorial: ArticleCopy }

const statusLabels: Record<Status | 'held', string> = {
  draft: '초안', approved: '승인', published: '발행', superseded: '이전 발행본', held: '검수 보류',
}
const pages = [
  { id: 'dashboard', text: '뉴스룸 대시보드', icon: LayoutDashboard },
  { id: 'editor', text: '기사 편집', icon: FilePenLine },
  { id: 'factcheck', text: '팩트체크', icon: ClipboardCheck },
  { id: 'publish', text: '승인·발행', icon: Send },
] as const
const pageDescription: Record<Page, string> = {
  dashboard: '편집 중인 기사와 최근 작업 기록을 확인합니다.',
  editor: '제목과 본문을 수정하고 팩트시트 근거를 연결해 새 버전을 저장합니다.',
  factcheck: '기사 문장, 수치와 공식 출처를 대조합니다.',
  publish: '검수가 완료된 버전을 승인하고 독자 화면에 발행합니다.',
}
const startCopy: ArticleCopy = { deck: '', body: '', caption: '' }

function route(): Target {
  const [, name, id] = window.location.hash.split('/')
  const page = pages.find(item => item.id === name)?.id ?? 'dashboard'
  const targetId = Number(id)
  return { page, id: /^\d+$/.test(id ?? '') && targetId > 0 && Number.isSafeInteger(targetId) ? targetId : null }
}

function href(page: Page, id?: number | null) {
  if (page === 'dashboard') return '#/dashboard'
  return '#/' + page + (id ? '/' + id : page === 'editor' ? '/new' : '')
}

async function request<T>(path: string, key: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { Authorization: 'Bearer ' + key }
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api/newsroom' + path, {
    headers, method, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal,
  })
  if (!response.ok) {
    const content = await response.json().catch(() => ({}))
    throw new Error(typeof content.detail === 'string' ? content.detail : '입력 항목과 근거 ID를 확인하세요.')
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}

function status(version: Pick<Version, 'hold_reason' | 'state' | 'checked_at'>) {
  if (version.hold_reason) return statusLabels.held
  if (version.state === 'draft' && version.checked_at) return '팩트체크 완료'
  return statusLabels[version.state]
}

function displayTime(utc: string) {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' })
    .format(new Date(utc + 'Z'))
}

export function Newsroom({ initialFacts, onEvidence }: { initialFacts: string[]; onEvidence: (id: string) => void }) {
  const [target, setTarget] = useState(route)
  const [access, setAccess] = useState<Access | null>(null)
  const [keyInput, setKeyInput] = useState('')
  const [versions, setVersions] = useState<Version[]>([])
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [selected, setSelected] = useState<number | null>(target.id)
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [filter, setFilter] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [requestError, setRequestError] = useState('')
  const heading = pages.find(item => item.id === target.page)?.text

  useEffect(() => {
    const selectPage = () => {
      const next = route()
      setTarget(next)
      if (next.id) setSelected(next.id)
      setError('')
      setRequestError('')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', selectPage)
    return () => window.removeEventListener('hashchange', selectPage)
  }, [])

  useEffect(() => {
    if (!access) return
    const controller = new AbortController()
    if (target.page === 'dashboard') {
      setLoading(true)
      const query = filter ? '?state=' + encodeURIComponent(filter) : ''
      Promise.all([
        request<VersionList>('/versions' + query, access.key, 'GET', undefined, controller.signal),
        request<DashboardSummary>('/dashboard', access.key, 'GET', undefined, controller.signal),
      ]).then(([result, overview]) => {
        setVersions(result.rows)
        setNextBefore(result.next_before)
        setSummary(overview)
      }).catch(failure => {
        if (!controller.signal.aborted) setRequestError(failure.message)
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    } else if (target.id) {
      setLoading(true)
      request<Review>('/versions/' + target.id, access.key, 'GET', undefined, controller.signal).then(setReview)
        .catch(failure => {
          if (!controller.signal.aborted) setRequestError(failure.message)
        }).finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    } else {
      setLoading(false)
    }
    return () => controller.abort()
  }, [access, target, filter])

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '뉴스룸에 연결할 수 없습니다.')
    } finally {
      setBusy(false)
    }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const key = keyInput.trim()
    void perform(async () => {
      const { role } = await request<{ role: Role }>('/session', key)
      setAccess({ key, role })
      setKeyInput('')
    })
  }

  function signOut() {
    setAccess(null)
    setReview(null)
    setVersions([])
    setSummary(null)
    setNotice('')
    setError('')
    setRequestError('')
  }

  function saveDraft(draft: Draft, id: number | null) {
    if (!access) return
    void perform(async () => {
      const path = id ? '/versions/' + id + '/revisions' : '/versions'
      const { id: versionId } = await request<{ id: number }>(path, access.key, 'POST', draft)
      setNotice('버전 #' + versionId + '을 저장했습니다.')
      setSelected(versionId)
      window.location.hash = href('editor', versionId)
    })
  }

  function addPage() {
    if (!access || !nextBefore) return
    void perform(async () => {
      const query = new URLSearchParams({ before: String(nextBefore) })
      if (filter) query.set('state', filter)
      const result = await request<VersionList>('/versions?' + query.toString(), access.key)
      setVersions(previous => [...previous, ...result.rows])
      setNextBefore(result.next_before)
    })
  }

  function transition(action: 'factcheck' | 'approve' | 'publish' | 'hold', body?: object, method = 'POST') {
    if (!access || !target.id) return
    void perform(async () => {
      await request<void>('/versions/' + target.id + '/' + action, access.key, method, body)
      const messages = {
        factcheck: '팩트체크를 완료했습니다.', approve: '편집 승인을 기록했습니다.',
        publish: '공개 웹에 기사를 발행했습니다.', hold: method === 'DELETE' ? '보류를 해제했습니다.' : '검수를 보류했습니다.',
      }
      setNotice(messages[action])
      setReview(await request<Review>('/versions/' + target.id, access.key))
    })
  }

  const article = review?.article_version === target.id ? review : null

  return <div className="workroom">
    <aside className="work-sidebar">
      <a className="work-brand" href={href('dashboard')}><ChartNoAxesColumnIncreasing size={22} aria-hidden="true" />
        <span>Life City Pulse<span>.</span></span></a>
      <p className="work-context">STORY LAB WORKSPACE</p>
      <nav aria-label="뉴스룸 작업 단계">
        <p className="work-nav-label">편집 작업</p>
        {pages.map(({ id, text, icon: Icon }) => <a key={id} href={href(id, target.id ?? selected)}
          aria-current={target.page === id ? 'page' : undefined}><Icon size={17} aria-hidden="true" />{text}</a>)}
        <p className="work-nav-label">자료·콘텐츠</p>
        <a className="work-resource" href="/#method">원자료·출처</a>
        <a className="work-resource" href="/#explore">분석·팩트시트</a>
        <a className="work-resource" href="/#report">발행 기사·파생 원고</a>
      </nav>
    </aside>
    <div className="work-area">
      <header className="work-top">
        <p>워크스페이스 / {heading}</p>
        <div className="work-top-actions">
          <details className="work-index">
            <summary className="ghost">화면 목록</summary>
            <nav aria-label="뉴스룸 화면 목록">{pages.map(({ id, text }) =>
              <a key={id} href={href(id, target.id ?? selected)} onClick={event => {
                event.currentTarget.closest('details')?.removeAttribute('open')
              }}>{text}</a>)}</nav>
          </details>
          {access && <>
            <span className="work-role">{access.role === 'reporter' ? '작성자' : '편집자'}</span>
            <button type="button" className="ghost" onClick={signOut} disabled={busy}>접속 종료</button>
          </>}
          <a className="ghost" href="/">독자 화면</a>
        </div>
      </header>
      <main className="work-main">
        <header className="work-head">
          <p className="eyebrow">Culture Gap · 생활문화</p>
          <h1>{heading}</h1>
          <p>{pageDescription[target.page]}</p>
        </header>
        <nav className="work-flow" aria-label="기사 제작 흐름">
          <a href="/#method">원자료·출처</a>
          <a href="/#explore">분석·팩트시트</a>
          <a href={href('editor', target.id ?? selected)} aria-current={target.page === 'editor' ? 'step' : undefined}>기사 제작</a>
          <a href={href('factcheck', target.id ?? selected)} aria-current={target.page === 'factcheck' || target.page === 'publish' ? 'step' : undefined}>검증·발행</a>
        </nav>
        {error && <p className="work-alert" role="alert">{error}</p>}
        {requestError && <p className="work-alert" role="alert">{requestError}</p>}
        {notice && <p className="work-notice" role="status">{notice}</p>}
        {(busy || loading) && <p role="status">처리 중입니다.</p>}
        {!access ? <form className="work-card work-form work-login" onSubmit={signIn}>
          <h2>뉴스룸 접속</h2>
          <label>뉴스룸 접속 키<input type="password" required autoComplete="current-password" value={keyInput}
            onChange={event => setKeyInput(event.target.value)} /></label>
          <button className="hero-button primary" disabled={busy}>접속</button>
        </form> : target.page === 'dashboard' ? <>
          {summary && <DashboardOverview summary={summary} access={access} />}
          <div className="work-toolbar">
            <label>기사 상태 <select value={filter} disabled={busy} onChange={event => {
              setRequestError('')
              setFilter(event.target.value)
            }}>
              <option value="">전체</option>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            {access.role === 'reporter' && <a className="hero-button primary" href={href('editor')}>새 기사 작성</a>}
          </div>
          <section className="work-card" aria-labelledby="work-versions">
            <h2 id="work-versions">기사 버전</h2>
            {!versions.length && !loading && <p>표시할 기사 버전이 없습니다.</p>}
            {!!versions.length && <div className="table-scroll" tabIndex={0} role="region" aria-label="기사 목록">
              <table><thead><tr><th scope="col">버전</th><th scope="col">기사</th><th scope="col">상태</th><th scope="col">다음 작업</th></tr></thead>
                <tbody>{versions.map(version => {
                  const step = access.role === 'reporter' ? 'editor' : version.state === 'draft' && !version.checked_at ? 'factcheck' : 'publish'
                  return <tr key={version.id}>
                    <td>#{version.id}{version.is_latest && <small> 최신</small>}</td>
                    <td><strong>{version.title}</strong><br /><small>{version.slug} · {version.author}</small></td>
                    <td><span className="work-status">{status(version)}</span></td>
                    <td><a href={href(step, version.id)}>{pages.find(item => item.id === step)?.text}</a></td>
                  </tr>
                })}</tbody>
              </table>
            </div>}
            {nextBefore && <button type="button" className="ghost" disabled={busy} onClick={addPage}>이전 버전 더 보기</button>}
          </section>
        </> : target.page === 'editor' && (!target.id || article) ?
          access.role === 'reporter' ?
            <ArticleForm key={article?.article_version ?? 'new'} article={article} initialFacts={initialFacts}
              disabled={busy || Boolean(article && !article.is_latest)} onSave={saveDraft} onEvidence={onEvidence} /> :
            article ? <ArticlePreview article={article} onEvidence={onEvidence} /> : <p>대시보드에서 검수할 기사를 선택하세요.</p>
          : article && target.page === 'factcheck' ? <Verification key={article.article_version} article={article}
            editor={access.role === 'editor'} busy={busy} onEvidence={onEvidence} onTransition={transition} />
          : article && target.page === 'publish' ? <Publication key={article.article_version} article={article}
            editor={access.role === 'editor'} busy={busy} onEvidence={onEvidence} onTransition={transition} />
          : !target.id && <p><a href={href('dashboard')}>대시보드에서 작업할 기사를 선택하세요.</a></p>}
      </main>
    </div>
  </div>
}

function DashboardOverview({ summary, access }: { summary: DashboardSummary; access: Access }) {
  const { active, recent } = summary
  const stats = [
    ['편집 프로젝트', number(summary.article_count) + '편'],
    ['자료 범위', number(summary.region_count) + '개 시·도'],
    ['근거 확인', active ? (active.checked_at ? active.evidence_count : 0) + ' / ' + active.evidence_count : '—'],
    ['현재 버전', active ? '#' + active.id : '—'],
  ]
  return <>
    <div className="work-stats">
      {stats.map(([label, value]) => <div className="work-card work-stat" key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </div>
    <div className="work-columns work-dashboard-panels">
      <section className="work-card work-preview">
        <div className="work-heading"><h2>{active?.state === 'published' ? '최근 발행 기사' : '편집 중인 기사'}</h2>{active && <span className="work-status">{status(active)}</span>}</div>
        {active ? <>
          <p><strong>{active.title}</strong></p>
          <p className="quiet">생활문화 · 버전 #{active.id}</p>
          <div className="work-actions">
            {access.role === 'reporter' && <a className="hero-button primary" href={href('editor', active.id)}>초안 열기</a>}
            <a className="outline" href={href('factcheck', active.id)}>검증 상태</a>
            {active.state === 'approved' && <a className="outline" href={href('publish', active.id)}>승인·발행 보기</a>}
          </div>
        </> : <>
          <p>편집 중인 기사가 없습니다.</p>
          {access.role === 'reporter' && <a className="hero-button primary work-start" href={href('editor')}>초안 만들기</a>}
        </>}
      </section>
      <section className="work-card work-preview work-tinted">
        <h2>최근 활동</h2>
        {recent.length ? <ul className="work-timeline">{recent.map(item => {
          const time = item.published_at ?? item.reviewed_at ?? item.checked_at
          return <li key={item.id}>
            <a href={href('factcheck', item.id)}>#{item.id} {item.title}</a>
            <small>{status(item)}{time && ' · ' + displayTime(time)}</small>
          </li>
        })}</ul> : <p>기사를 저장하면 최근 활동이 표시됩니다.</p>}
      </section>
    </div>
    <div className="work-shortcuts">
      <section className="work-card work-preview"><h2>자료 검토</h2><p>시설 수, 인구, 출처와 비교 기준</p><a href="/#method">자료와 산식 보기</a></section>
      <section className="work-card work-preview"><h2>기사 근거</h2><p>시·도별 수치와 팩트시트</p><a href="/#explore">데이터랩에서 확인</a></section>
      <section className="work-card work-preview"><h2>파생 콘텐츠</h2><p>발행 기사에서 카드뉴스·영상·뉴스레터 원고 이용</p><a href="/#report">발행 기사에서 확인</a></section>
    </div>
  </>
}

function ArticleForm({ article, initialFacts, disabled, onSave, onEvidence }: {
  article: Review | null; initialFacts: string[]; disabled: boolean
  onSave: (draft: Draft, id: number | null) => void; onEvidence: (id: string) => void
}) {
  const [title, setTitle] = useState(article?.title ?? '')
  const [slug, setSlug] = useState(article?.slug ?? 'culture-gap')
  const [editorial, setCopy] = useState(article?.editorial ?? startCopy)
  const [facts, setFacts] = useState((article?.facts.map(fact => fact.evidence_id) ?? initialFacts).join('\n'))
  const [preview, setPreview] = useState<{ key: string; facts: FactSheet['facts'] }>()
  const [inspecting, setInspecting] = useState(false)
  const [error, setError] = useState('')
  const ids = [...new Set(facts.trim().split(/[\s,]+/).filter(Boolean))]
  const idsKey = ids.join(',')
  const formPreview = preview?.key === idsKey ? preview.facts : null

  async function inspect() {
    setError('')
    if (!ids.length || ids.length > 8) return setError('근거 ID를 1~8개 입력하세요.')
    const params = new URLSearchParams(ids.map(id => ['evidence_id', id]))
    setInspecting(true)
    try {
      const sheet = await get<FactSheet>('/fact-sheets?' + params.toString(), new AbortController().signal)
      setPreview({ key: idsKey, facts: sheet.facts })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '팩트시트를 읽을 수 없습니다.')
    } finally {
      setInspecting(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!ids.length || ids.length > 8) return setError('근거 ID를 1~8개 입력하세요.')
    onSave({ slug: slug.trim(), title: title.trim(), evidence_ids: ids, editorial }, article?.article_version ?? null)
  }

  return <div className="work-columns">
    <form className="work-form work-card" onSubmit={submit}>
      <div className="work-heading">
        <h2>기사 초안</h2>
        {article && <span className="work-version">버전 #{article.article_version}</span>}
        {article && <span className="work-status">{status(article)}</span>}
      </div>
      {article && !article.is_latest && <p>이전 버전입니다. 대시보드에서 최신 버전을 열어 수정하세요.</p>}
      <label>기사 주소 식별자<input required readOnly={Boolean(article)} maxLength={80} pattern="[a-z0-9]+(?:\x2d[a-z0-9]+)*"
        value={slug} onChange={e => setSlug(e.target.value)} /></label>
      <label>기사 제목<input required maxLength={180} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label>부제<input maxLength={300} value={editorial.deck} onChange={e => setCopy({ ...editorial, deck: e.target.value })} /></label>
      <label>기사 본문<textarea rows={9} maxLength={12000} value={editorial.body} onChange={e => setCopy({ ...editorial, body: e.target.value })} /></label>
      <label>차트 캡션<input maxLength={240} value={editorial.caption} onChange={e => setCopy({ ...editorial, caption: e.target.value })} /></label>
      <label>근거 ID (1~8개)<textarea required rows={3} value={facts} placeholder="CUL-2026-11-00" onChange={e => setFacts(e.target.value)} /></label>
      {error && <p className="work-alert" role="alert">{error}</p>}
      <div className="work-toolbar">
        <button className="hero-button primary" disabled={disabled || inspecting}>{article ? '새 버전으로 저장' : '초안 저장'}</button>
        {article && <a className="outline" href={href('factcheck', article.article_version)}>팩트체크로 이동</a>}
      </div>
    </form>
    <section className="work-card work-source">
      <h2>기사 근거</h2>
      <p>원고 본문과 별도로 검증된 수치 문장이 자동으로 연결됩니다.</p>
      <button type="button" className="outline" disabled={inspecting || !ids.length} onClick={() => void inspect()}>근거 미리보기</button>
      {(formPreview ?? article?.facts ?? []).map(fact => <div className="work-fact" key={fact.evidence_id}>
        <strong>{fact.year}년 {fact.region} {fact.category}</strong>
        <p>인구 10만 명당 {fact.display_rate}곳</p>
        <small>{fact.facility_source} · {fact.population_source}</small>
        <button type="button" className="link-button" onClick={() => onEvidence(fact.evidence_id)}>{fact.evidence_id} 출처 보기</button>
      </div>)}
    </section>
  </div>
}

function ArticlePreview({ article, onEvidence, embedded = false }: {
  article: Review; onEvidence: (id: string) => void; embedded?: boolean
}) {
  return <article className={embedded ? 'work-preview work-excerpt' : 'work-card work-preview'}>
    <div className="work-heading"><h2>{article.title}</h2><span className="work-status">{status(article)}</span></div>
    <p className="quiet">버전 #{article.article_version} · 작성자 {article.author} · 데이터 {article.dataset_version}</p>
    {article.editorial?.deck && <p className="work-deck">{article.editorial.deck}</p>}
    {article.editorial?.body && <p className="work-copy">{article.editorial.body}</p>}
    {article.editorial?.caption && <p className="quiet">{article.editorial.caption}</p>}
    {article.blocks.map(block => <div key={block.evidence_id} className="work-fact">
      <p>{block.text}</p>
      <button type="button" className="link-button" onClick={() => onEvidence(block.evidence_id)}>{block.evidence_id} 출처 보기</button>
    </div>)}
  </article>
}

type ReviewProps = {
  article: Review; editor: boolean; busy: boolean; onEvidence: (id: string) => void
  onTransition: (action: 'factcheck' | 'approve' | 'publish' | 'hold', body?: object, method?: string) => void
}

function Verification({ article, editor, busy, onEvidence, onTransition }: ReviewProps) {
  const [checked, setChecked] = useState<string[]>([])
  const [copyChecked, setCopyChecked] = useState(false)
  const [reason, setReason] = useState('')
  const copyRequired = Boolean(article.editorial)
  const canCheck = editor && article.is_latest && article.state === 'draft' && !article.hold_reason
  return <div className="work-columns">
    <section className="work-card work-form">
      <div className="work-heading"><h2>주장별 근거</h2><span className="work-version">버전 #{article.article_version}</span></div>
      {!article.is_latest && <p>이전 버전입니다. 최신 버전에서 검수를 진행하세요.</p>}
      {article.hold_reason && <p className="work-alert">보류 사유 · {article.hold_reason}</p>}
      {article.factcheck_complete && article.checked_at && <p>검수자 {article.checked_by} · {displayTime(article.checked_at)}</p>}
      <details className="work-review-copy">
        <summary>현재 버전 기사 원문 보기</summary>
        <ArticlePreview article={article} onEvidence={onEvidence} embedded />
      </details>
      {article.facts.map(fact => <div className="work-fact" key={fact.evidence_id}>
        <strong>{fact.year}년 {fact.region} · {fact.category}</strong>
        <p>{number(fact.facility_count)}곳 ÷ {number(fact.population)}명 × 100,000 = {fact.display_rate}곳</p>
        <small>시설 기준일 {fact.facility_date} · 인구 기준일 {fact.population_date}</small>
        <small>출처 파일 {fact.facility_source} · {fact.population_source}</small>
        <button type="button" className="link-button" onClick={() => onEvidence(fact.evidence_id)}>원자료 확인 · {fact.evidence_id}</button>
        {canCheck && !article.factcheck_complete && <label className="work-check">
          <input type="checkbox" checked={checked.includes(fact.evidence_id)} disabled={busy}
            onChange={event => {
              const marked = event.target.checked
              setChecked(current => marked ? [...current, fact.evidence_id] : current.filter(id => id !== fact.evidence_id))
            }} /> 수치와 원자료 일치 · {fact.evidence_id}
        </label>}
      </div>)}
      {canCheck && !article.factcheck_complete && <>
        {copyRequired && <label className="work-check"><input type="checkbox" checked={copyChecked} disabled={busy}
          onChange={event => setCopyChecked(event.target.checked)} /> 제목·부제·본문·캡션을 원자료와 대조했습니다.</label>}
        <button type="button" className="hero-button primary" disabled={busy || checked.length !== article.facts.length || (copyRequired && !copyChecked)}
          onClick={() => onTransition('factcheck', { checked_evidence_ids: checked, copy_checked: copyChecked })}>팩트체크 완료</button>
      </>}
    </section>
    <section className="work-card work-form work-tinted">
      <h2>편집 승인 및 발행</h2>
      <p>확인된 근거 <strong>{article.factcheck_complete ? article.facts.length : checked.length} / {article.facts.length}</strong></p>
      <ApprovalSummary article={article} />
      <a className="outline" href={href('publish', article.article_version)}>승인·발행으로 이동</a>
      {editor && article.is_latest && article.state === 'draft' && (article.hold_reason ?
        <button type="button" className="ghost" disabled={busy} onClick={() => {
          setChecked([])
          setCopyChecked(false)
          onTransition('hold', undefined, 'DELETE')
        }}>보류 해제</button> :
        <form className="work-form work-hold" onSubmit={event => {
          event.preventDefault()
          setChecked([])
          setCopyChecked(false)
          onTransition('hold', { reason })
        }}>
          <label>보류 사유<input required maxLength={300} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <button className="ghost" disabled={busy}>검수 보류</button>
        </form>)}
    </section>
  </div>
}

function ApprovalSummary({ article }: { article: Review }) {
  return <dl className="work-summary">
    <dt>버전</dt><dd>#{article.article_version}</dd>
    <dt>팩트체크</dt><dd>{article.factcheck_complete ? '완료' : '미완료'}</dd>
    <dt>편집 승인</dt><dd>{article.reviewed_at ? displayTime(article.reviewed_at) + ' · ' + article.reviewer : '대기'}</dd>
    <dt>발행</dt><dd>{article.published_at ? displayTime(article.published_at) : '대기'}</dd>
  </dl>
}

function Publication({ article, editor, busy, onEvidence, onTransition }: ReviewProps) {
  const [confirm, setConfirm] = useState(false)
  const canManage = editor && article.is_latest && !article.hold_reason
  return <div className="work-columns">
    <section className="work-card work-form">
      <h2>편집 승인 및 발행</h2>
      <ApprovalSummary article={article} />
      {!article.is_latest && <p>이전 버전입니다. 최신 버전에서 승인·발행할 수 있습니다.</p>}
      {article.hold_reason && <p className="work-alert">보류 사유 · {article.hold_reason}</p>}
      {article.state === 'draft' && !article.factcheck_complete &&
        <a className="outline" href={href('factcheck', article.article_version)}>팩트체크 열기</a>}
      {canManage && article.state === 'draft' && article.factcheck_complete &&
        <button className="hero-button primary" type="button" disabled={busy} onClick={() => onTransition('approve')}>편집 승인</button>}
      {canManage && article.state === 'approved' && <>
        <label className="work-check"><input type="checkbox" checked={confirm} disabled={busy}
          onChange={event => setConfirm(event.target.checked)} /> 이 승인본을 공개 웹에 게시합니다.</label>
        <button className="hero-button primary" type="button" disabled={busy || !confirm} onClick={() => onTransition('publish')}>발행</button>
      </>}
      {article.state === 'published' && <a className="hero-button primary" href={'/?article=' + encodeURIComponent(article.slug) + '#report'}>발행 기사 보기</a>}
    </section>
    <ArticlePreview article={article} onEvidence={onEvidence} />
  </div>
}
