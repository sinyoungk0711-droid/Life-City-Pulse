import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ChartNoAxesColumnIncreasing, ClipboardCheck, FilePenLine, LayoutDashboard, Send } from 'lucide-react'
import { ArticleCover } from './articleCover'
import { get, number, type ArticleCopy, type ArticleMedia, type FactSheet } from './data'
import { Operations, operationLabels, type Operation, type PlatformRole } from './operations'
import { articlePath, platformRequest, useLoad } from './platform'
import { RemoteState } from './public'
import { ScreenIndex } from './screens'
import './newsroom.css'

type Role = PlatformRole
type Access = { key: string; role: Role }
type Status = 'draft' | 'approved' | 'published' | 'superseded'
type EditorialPage = 'dashboard' | 'editor' | 'factcheck' | 'publish'
type Page = EditorialPage | Operation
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
  cover: ArticleMedia | null
  factcheck_complete: boolean
  p3_media_reviewed_at: string | null
  checked_by: string | null
  reviewed_at: string | null
  published_at: string | null
}
type Draft = { slug: string; title: string; evidence_ids: string[]; editorial: ArticleCopy; cover_key: string | null }

const statusLabels: Record<Status | 'held', string> = {
  draft: '초안', approved: '승인', published: '발행', superseded: '이전 발행본', held: '검수 보류',
}
const pages = [
  { id: 'dashboard', text: '뉴스룸 대시보드', icon: LayoutDashboard },
  { id: 'editor', text: '기사 편집', icon: FilePenLine },
  { id: 'factcheck', text: '팩트체크', icon: ClipboardCheck },
  { id: 'publish', text: '승인·발행', icon: Send },
] as const
const pageDescription: Record<EditorialPage, string> = {
  dashboard: '편집 중인 기사와 최근 작업 기록을 확인합니다.',
  editor: '제목과 본문을 수정하고 팩트시트 근거를 연결해 새 버전을 저장합니다.',
  factcheck: '기사 문장, 수치와 공식 출처를 대조합니다.',
  publish: '검수가 완료된 버전을 승인하고 독자 화면에 발행합니다.',
}
const startCopy: ArticleCopy = { deck: '', body: '', caption: '' }

function isOperation(page: string): page is Operation {
  return Object.hasOwn(operationLabels, page)
}

function route(): Target {
  const [, name, id] = window.location.hash.split('/')
  if (name && isOperation(name)) return { page: name, id: null }
  const page = pages.find(item => item.id === name)?.id ?? 'dashboard'
  const targetId = Number(id)
  return { page, id: /^\d+$/.test(id ?? '') && targetId > 0 && Number.isSafeInteger(targetId) ? targetId : null }
}

function href(page: Page, id?: number | null) {
  if (page === 'dashboard' || isOperation(page)) return '#/' + page
  return '#/' + page + (id ? '/' + id : page === 'editor' ? '/new' : '')
}

function request<T>(path: string, key: string, method = 'GET', body?: object, signal?: AbortSignal) {
  return platformRequest<T>('/newsroom' + path, { key, method, body, signal })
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

export function Newsroom({ initialFacts, onEvidence, analysis }: {
  initialFacts: string[]; onEvidence: (id: string) => void; analysis: ReactNode
}) {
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
  const [indexOpen, setIndexOpen] = useState(false)
  const [draftFacts, setDraftFacts] = useState(initialFacts)
  const heading = isOperation(target.page) ? operationLabels[target.page] : pages.find(item => item.id === target.page)?.text
  const description = isOperation(target.page) ? '' : pageDescription[target.page]

  useEffect(() => {
    const selectPage = () => {
      const next = route()
      setTarget(next)
      setReview(null)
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

  function transition(action: 'factcheck' | 'approve' | 'publish' | 'hold' | 'p3-media', body?: object, method = 'POST') {
    if (!access || !target.id) return
    void perform(async () => {
      await request<void>('/versions/' + target.id + '/' + action, access.key, method, body)
      const messages = {
        factcheck: '팩트체크를 완료했습니다.', approve: '편집 승인을 기록했습니다.',
        publish: '공개 웹에 기사를 발행했습니다.', 'p3-media': 'P3 영상·저널 검수 기록을 저장했습니다.', hold: method === 'DELETE' ? '보류를 해제했습니다.' : '검수를 보류했습니다.',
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
        {([
          ['취재·데이터', ['agents', 'research', 'ledger', 'analysis', 'knowledge']],
          ['제작·성과', ['content', 'marketing', 'business']],
          ['운영', ['settings', 'usage', 'audit']],
        ] as const).map(([group, items]) => <div className="work-nav-group" key={group}>
          <p className="work-nav-label">{group}</p>
          {items.map(page => <a key={page} className="work-resource" href={href(page)}
            aria-current={target.page === page ? 'page' : undefined}>{operationLabels[page]}</a>)}
        </div>)}
      </nav>
    </aside>
    <div className="work-area">
      <header className="work-top">
        <p>워크스페이스 / {heading}</p>
        <div className="work-top-actions">
          <button className="ghost" type="button" aria-haspopup="dialog" onClick={() => setIndexOpen(true)}>화면 목록</button>
          {access && <>
            <span className="work-role">{{ reporter: '작성자', editor: '편집자', admin: '관리자' }[access.role]}</span>
            <button type="button" className="ghost" onClick={signOut} disabled={busy}>접속 종료</button>
          </>}
          <a className="ghost" href="/">독자 화면</a>
        </div>
      </header>
      <main className="work-main">
        <header className="work-head">
          <p className="eyebrow">Culture Gap · 생활문화</p>
          <h1>{heading}</h1>
          {description && <p>{description}</p>}
        </header>
        <nav className="work-flow" aria-label="기사 제작 흐름">
          <a href={href('ledger')} aria-current={target.page === 'ledger' ? 'step' : undefined}>원자료·출처</a>
          <a href={href('analysis')} aria-current={target.page === 'analysis' ? 'step' : undefined}>분석·팩트시트</a>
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
        </form> : isOperation(target.page) ? <Operations key={target.page} page={target.page}
          access={access} analysis={analysis} onEvidence={onEvidence} onNewDraft={ids => {
            setDraftFacts(ids)
            window.location.hash = href('editor')
          }} /> : target.page === 'dashboard' ? <>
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
            <ArticleForm key={article?.article_version ?? 'new'} article={article} initialFacts={draftFacts} accessKey={access.key}
              disabled={busy || Boolean(article && !article.is_latest)} onSave={saveDraft} onEvidence={onEvidence} /> :
            article ? <ArticlePreview article={article} onEvidence={onEvidence} /> : <p>대시보드에서 검수할 기사를 선택하세요.</p>
          : article && target.page === 'factcheck' ? <Verification key={article.article_version} article={article}
            editor={access.role === 'editor'} busy={busy} onEvidence={onEvidence} onTransition={transition} />
          : article && target.page === 'publish' ? <Publication key={article.article_version} article={article}
            editor={access.role === 'editor'} busy={busy} onEvidence={onEvidence} onTransition={transition} />
          : !target.id && <VersionPicker access={access} page={target.page === 'publish' ? 'publish' : 'factcheck'} />}
      </main>
    </div>
    {indexOpen && <ScreenIndex close={() => setIndexOpen(false)} />}
  </div>
}

function VersionPicker({ access, page }: { access: Access; page: 'factcheck' | 'publish' }) {
  const result = useLoad<VersionList>('/newsroom/versions', access.key)
  return <section className="work-card work-preview">
    <h2>검수할 기사 선택</h2><RemoteState {...result} />
    {result.data?.rows.length === 0 && <p>저장된 원고가 없습니다. <a href={href('editor')}>기사 제작 열기</a></p>}
    <ul className="entry-list">{result.data?.rows.map(item => <li key={item.id}>
      <a href={href(page, item.id)}>#{item.id} {item.title} · {status(item)}</a>
    </li>)}</ul>
  </section>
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
      <section className="work-card work-preview"><h2>자료 검토</h2><p>시설 수, 인구, 출처와 비교 기준</p><a href={href('ledger')}>데이터 관리 열기</a></section>
      <section className="work-card work-preview"><h2>AI Agent 센터</h2><p>팩트시트 재검산과 기사 수치 문장 생성</p><a href={href('agents')}>근거 처리 이력 보기</a></section>
      <section className="work-card work-preview"><h2>파생 콘텐츠</h2><p>발행 기사에서 카드뉴스·영상·뉴스레터 원고 이용</p><a href={href('content')}>콘텐츠 스튜디오 열기</a></section>
    </div>
  </>
}

function ArticleForm({ article, initialFacts, accessKey, disabled, onSave, onEvidence }: {
  article: Review | null; initialFacts: string[]; accessKey: string; disabled: boolean
  onSave: (draft: Draft, id: number | null) => void; onEvidence: (id: string) => void
}) {
  const [title, setTitle] = useState(article?.title ?? '')
  const [slug, setSlug] = useState(article?.slug ?? 'culture-gap')
  const [editorial, setCopy] = useState(article?.editorial ?? startCopy)
  const [coverKey, setCoverKey] = useState(article?.cover?.key ?? '')
  const catalog = useLoad<ArticleMedia[]>('/newsroom/covers', accessKey)
  const covers = catalog.data ?? []
  const savedCover = article?.cover
  const options = savedCover && !covers.some(image => image.key === savedCover.key) ? [savedCover, ...covers] : covers
  const selectedCover = savedCover?.key === coverKey ? savedCover : options.find(image => image.key === coverKey)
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
    onSave({ slug: slug.trim(), title: title.trim(), evidence_ids: ids, editorial, cover_key: coverKey || null }, article?.article_version ?? null)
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
      <label>대표 이미지<select value={coverKey} onChange={e => setCoverKey(e.target.value)}>
        <option value="">이미지 없음</option>
        {options.map(image => <option key={image.key} value={image.key}>{image.credit}</option>)}
      </select></label>
      {catalog.error && <p className="quiet" role="status">등록 이미지를 불러오지 못했습니다. 화면을 새로고침해 주세요.</p>}
      {selectedCover && <ArticleCover image={selectedCover} />}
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
    {article.cover && <ArticleCover image={article.cover} />}
    {article.editorial?.body && <p className="work-copy">{article.editorial.body}</p>}
    {article.cover?.chart && <ArticleCover image={article.cover.chart} />}
    {article.editorial?.caption && <p className="quiet">{article.editorial.caption}</p>}
    {article.blocks.map(block => <div key={block.evidence_id} className="work-fact">
      <p>{block.text}</p>
      <button type="button" className="link-button" onClick={() => onEvidence(block.evidence_id)}>{block.evidence_id} 출처 보기</button>
    </div>)}
  </article>
}

type ReviewProps = {
  article: Review; editor: boolean; busy: boolean; onEvidence: (id: string) => void
  onTransition: (action: 'factcheck' | 'approve' | 'publish' | 'hold' | 'p3-media', body?: object, method?: string) => void
}

function Verification({ article, editor, busy, onEvidence, onTransition }: ReviewProps) {
  const [checked, setChecked] = useState<string[]>([])
  const [copyChecked, setCopyChecked] = useState(false)
  const [reason, setReason] = useState('')
  const copyRequired = Boolean(article.editorial || article.cover)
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
          onChange={event => setCopyChecked(event.target.checked)} /> 기사 문구를 원자료와 대조하고 대표 이미지가 있으면 출처·AI 표기를 확인했습니다.</label>}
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
  const [mediaChecked, setMediaChecked] = useState(false)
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
      {article.p3_media_reviewed_at && <p>P3 영상·저널 검수 완료 · {displayTime(article.p3_media_reviewed_at)}</p>}
      {canManage && article.state === 'approved' && <>
        {!article.p3_media_reviewed_at && <fieldset className="work-form">
          <legend>프로젝트 3 영상·저널 검수</legend>
          <p><a href={href('content')}>콘텐츠 스튜디오에서 미리보기</a></p>
          <label className="work-check"><input type="checkbox" checked={mediaChecked} disabled={busy}
            onChange={event => setMediaChecked(event.target.checked)} />영상·저널의 수치, 출처, AI 합성 표시를 대조했습니다.</label>
          <button type="button" className="outline" disabled={busy || !mediaChecked}
            onClick={() => onTransition('p3-media', { checked: true })}>P3 미디어 검수 저장</button>
        </fieldset>}
        <label className="work-check"><input type="checkbox" checked={confirm} disabled={busy}
          onChange={event => setConfirm(event.target.checked)} /> 이 승인본을 공개 웹에 게시합니다.</label>
        <button className="hero-button primary" type="button" disabled={busy || !confirm} onClick={() => onTransition('publish')}>발행</button>
      </>}
      {article.state === 'published' && <a className="hero-button primary" href={articlePath(article.slug)}>발행 기사 보기</a>}
    </section>
    <ArticlePreview article={article} onEvidence={onEvidence} />
  </div>
}
