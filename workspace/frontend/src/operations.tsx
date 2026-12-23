import { useState, type FormEvent, type ReactNode } from 'react'
import { number, type Article, type Releases } from './data'
import { articlePath, platformRequest, useLoad } from './platform'
import { ArticleBody } from './articlePage'
import { RemoteState } from './public'
import { P3Studio } from './p3Media'

export const operationLabels = {
  agents: 'AI Agent 센터', research: '취재 조사', ledger: '데이터 관리', analysis: '분석·시각화',
  knowledge: '지식베이스', content: '콘텐츠 스튜디오', marketing: '마케팅 분석', business: '사업 기획',
  settings: '관리자 설정', usage: 'AI 사용량', audit: '감사 기록',
} as const

export type Operation = keyof typeof operationLabels
export type PlatformRole = 'reporter' | 'editor' | 'admin'
type Props = {
  page: Operation; access: { key: string; role: PlatformRole }; analysis: ReactNode
  onEvidence: (id: string) => void; onNewDraft: (ids: string[]) => void
}
type Source = { filename: string; publisher: string; source_url: string; sha256: string; collected_at: string }
type Year = { year: number; regions: number; observations: number }
type Quality = { version: string; first_year: number; last_year: number; district_count: number; category_count: number; years: Year[]; gaps: number[] }
type Run<T> = { id: number; state: 'completed' | 'needs_review'; dataset_version: string; result: T; actor: string; created_at: string }
type AgentResult = {
  evidence_ids: string[]; steps: { name: string; detail: string }[]; statements: { evidence_id: string; text: string }[]; note: string
  storyboard?: { model: string; label: string; scenes: { start: number; end: number; narration: string; visual?: string; image_prompt?: string }[] }
}
type Work = { id: number; title: string; note: string; state: 'open' | 'done'; actor: string; updated_at: string }

function time(value: string) {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' })
    .format(new Date(value.endsWith('Z') ? value : value + 'Z'))
}

function useAction() {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  async function run(action: () => Promise<string>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      setNotice(await action())
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '작업을 완료하지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }
  return { busy, notice, error, run }
}

function ActionState({ notice, error }: { notice: string; error: string }) {
  return <>{notice && <p className="work-notice" role="status">{notice}</p>}
    {error && <p className="work-alert" role="alert">{error}</p>}</>
}

function GridTable({ label, heads, children }: { label: string; heads: string[]; children: ReactNode }) {
  return <div className="table-scroll" role="region" tabIndex={0} aria-label={label}>
    <table><thead><tr>{heads.map(head => <th key={head} scope="col">{head}</th>)}</tr></thead><tbody>{children}</tbody></table>
  </div>
}

function Sources({ sources }: { sources: Source[] }) {
  return <GridTable label="공식 자료 원장" heads={['원본 파일', '기관', '수집일', '파일 식별값']}>
    {sources.map(source => <tr key={source.filename}>
      <td><a href={source.source_url}>{source.filename}</a></td><td>{source.publisher}</td>
      <td>{source.collected_at}</td><td><details><summary>SHA-256</summary><code className="hash-value">{source.sha256}</code></details></td>
    </tr>)}
  </GridTable>
}

function Ledger({ access }: Pick<Props, 'access'>) {
  const [revision, setRevision] = useState(0)
  const result = useLoad<{ quality: Quality; sources: Source[]; latest: Run<Quality> | null }>('/workspace/ledger', access.key, revision)
  const action = useAction()
  const data = result.data
  return <>
    <RemoteState {...result} /><ActionState {...action} />
    {data && <>
      <section className="work-card work-preview">
        <div className="work-heading"><h2>자료 품질</h2><span className="work-status">{data.quality.version}</span></div>
        <p>{data.quality.district_count}개 시·도 · {data.quality.category_count}개 시설 유형 · {data.quality.first_year}~{data.quality.last_year}년</p>
        <GridTable label="연도별 관측 품질" heads={['연도', '시·도', '관측 수', '결합 상태']}>
          {data.quality.years.map(year => <tr key={year.year}><td>{year.year}</td><td>{year.regions}</td><td>{year.observations}</td>
            <td>{data.quality.gaps.includes(year.year) ? '추가 확인' : '완료'}</td></tr>)}
        </GridTable>
        {!!data.quality.gaps.length && <p className="message">누락 점검 연도 {data.quality.gaps.join(', ')}</p>}
        {data.latest && <p>최근 검사 #{data.latest.id} · {data.latest.state === 'completed' ? '완료' : '추가 확인'} · {time(data.latest.created_at)}</p>}
        {access.role !== 'admin' && <button type="button" className="hero-button primary work-start" disabled={action.busy}
          onClick={() => void action.run(async () => {
            const run = await platformRequest<Run<Quality>>('/workspace/ledger/validate', { key: access.key, method: 'POST' })
            setRevision(value => value + 1)
            return '결합 검사를 저장했습니다. 검사 #' + run.id
          })}>결합 검사 실행</button>}
      </section>
      <section className="work-card"><h2>공식 자료 원장</h2><Sources sources={data.sources} /></section>
    </>}
  </>
}

function AgentRuns({ access, onEvidence, onNewDraft }: Pick<Props, 'access' | 'onEvidence' | 'onNewDraft'>) {
  const [ids, setIds] = useState('')
  const [engine, setEngine] = useState<'rules' | 'openai'>('rules')
  const [revision, setRevision] = useState(0)
  const results = useLoad<Run<AgentResult>[]>('/workspace/agents', access.key, revision)
  const capabilities = useLoad<{ openai: boolean }>('/workspace/agents/capabilities', access.key, 0)
  const action = useAction()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const evidence_ids = [...new Set(ids.trim().split(/[\s,]+/).filter(Boolean))]
    await action.run(async () => {
      if (evidence_ids.length < 1 || evidence_ids.length > 8) throw new Error('근거 ID를 1~8개 입력하세요.')
      const result = await platformRequest<Run<AgentResult>>('/workspace/agents', { key: access.key, method: 'POST', body: { evidence_ids, engine } })
      setRevision(value => value + 1)
      return result.state === 'completed' ? '근거 처리 결과를 저장했습니다.' : '추가 확인이 필요한 작업을 저장했습니다.'
    })
  }
  return <>
    <p className="work-notice">팩트시트를 재검산해 기사 수치 문장을 만듭니다. OpenAI 연출안은 근거별 화면 연출과 이미지 프롬프트를 제안합니다. {capabilities.data && !capabilities.data.openai && 'OpenAI를 사용하려면 서버에서 키와 모델을 설정하세요.'}</p>
    {access.role !== 'admin' && <form className="work-card work-form" onSubmit={event => void submit(event)}>
      <h2>근거 분석 작업</h2>
      <label>근거 ID (1~{engine === 'openai' ? 3 : 8}개)<textarea required rows={3} value={ids} placeholder="CUL-2026-11-00" onChange={event => setIds(event.target.value)} /></label>
      <label>작업 <select value={engine} onChange={event => setEngine(event.target.value === 'openai' ? 'openai' : 'rules')}>
        <option value="rules">근거 분석</option><option value="openai" disabled={!capabilities.data?.openai}>OpenAI 60초 영상 연출안</option>
      </select></label>
      <button className="hero-button primary" disabled={action.busy}>{engine === 'openai' ? 'AI 연출안 생성' : '근거 분석 실행'}</button>
    </form>}
    <ActionState {...action} /><RemoteState {...results} />
    {results.data?.length === 0 && <p>저장된 분석 작업이 없습니다.</p>}
    {results.data?.map(run => <article className="work-card work-preview" key={run.id}>
      <div className="work-heading"><h2>실행 #{run.id}</h2>
        <span className="work-status">{run.state === 'completed' ? '완료' : '추가 확인'}</span></div>
      <p className="quiet">{time(run.created_at)} · 데이터 {run.dataset_version} · {run.actor}</p>
      <ol className="work-run-steps">{run.result.steps.map(step => <li key={step.name}><strong>{step.name}</strong> · {step.detail}</li>)}</ol>
      {run.result.statements.map(block => <div className="work-fact" key={block.evidence_id}><p>{block.text}</p>
        <button className="link-button" type="button" onClick={() => onEvidence(block.evidence_id)}>{block.evidence_id} 출처 보기</button></div>)}
      {run.result.note && <p className="message">{run.result.note}</p>}
      {run.result.storyboard && <section>
        <h3>60초 영상 연출안</h3><p className="quiet">{run.result.storyboard.label} · 모델 {run.result.storyboard.model}</p>
        <ol className="work-run-steps">{run.result.storyboard.scenes.map(scene => <li key={scene.start}>
          <strong>{scene.start}~{scene.end}초</strong> {scene.narration}
          {scene.visual && <p>화면 연출 · {scene.visual}</p>}
          {scene.image_prompt && <p>합성 이미지 프롬프트 · {scene.image_prompt}</p>}
        </li>)}</ol>
      </section>}
      {run.state === 'completed' && access.role === 'reporter' &&
        <button className="link-button" type="button" onClick={() => onNewDraft(run.result.evidence_ids)}>이 근거로 기사 작성</button>}
    </article>)}
  </>
}

function WorkBoard({ access, kind }: Pick<Props, 'access'> & { kind: 'research' | 'business' }) {
  const route = '/workspace/items/' + kind
  const [revision, setRevision] = useState(0)
  const result = useLoad<Work[]>(route, access.key, revision)
  const action = useAction()
  const [current, setCurrent] = useState<Work | null>(null)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [state, setState] = useState<Work['state']>('open')
  const name = kind === 'research' ? '취재 질문' : '사업 가설'
  function reset() {
    setCurrent(null)
    setTitle('')
    setNote('')
    setState('open')
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void action.run(async () => {
      await platformRequest<Work>(current ? route + '/' + current.id : route, {
        key: access.key, method: current ? 'PUT' : 'POST',
        body: current ? { title, note, state } : { title, note },
      })
      reset()
      setRevision(value => value + 1)
      return name + '을 저장했습니다.'
    })
  }
  return <div className="work-columns">
    <div>
      <RemoteState {...result} />
      {result.data?.length === 0 && <p className="work-card">등록된 {name}이 없습니다.</p>}
      {result.data?.map(item => <article className="work-card work-preview" key={item.id}>
        <div className="work-heading"><h2>{item.title}</h2><span className="work-status">{item.state === 'open' ? '검토 중' : '검토 완료'}</span></div>
        <p className="work-copy">{item.note}</p><p className="quiet">{time(item.updated_at)} · {item.actor}</p>
        {access.role !== 'admin' && <button className="link-button" type="button" onClick={() => {
          setCurrent(item); setTitle(item.title); setNote(item.note); setState(item.state)
        }}>수정</button>}
      </article>)}
    </div>
    {access.role !== 'admin' && <form className="work-card work-form" onSubmit={submit}>
      <h2>{name} {current ? '수정' : '등록'}</h2>
      <label>제목<input required maxLength={180} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>{kind === 'research' ? '취재 메모와 추가 확인 사항' : '대상 고객·검증 방법·관찰 결과'}
        <textarea required maxLength={4000} rows={6} value={note} onChange={event => setNote(event.target.value)} /></label>
      {current && <label>상태<select value={state} onChange={event => setState(event.target.value as Work['state'])}>
        <option value="open">검토 중</option><option value="done">검토 완료</option>
      </select></label>}
      <div className="work-actions"><button className="hero-button primary" disabled={action.busy}>저장</button>
        {current && <button type="button" className="ghost" onClick={reset}>취소</button>}</div>
      <ActionState {...action} />
    </form>}
  </div>
}

function Knowledge({ access, onEvidence }: Pick<Props, 'access' | 'onEvidence'>) {
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const result = useLoad<{ facts: { evidence_id: string; year: number; region: string; category: string; rate: number }[]; sources: Source[] }>(
    query ? '/workspace/knowledge?' + new URLSearchParams({ q: query }) : null, access.key)
  return <>
    <form className="work-card public-search" onSubmit={event => { event.preventDefault(); setQuery(input.trim()) }}>
      <label>근거 검색어<input required maxLength={100} type="search" placeholder="서울, 박물관, 문화체육관광부" value={input}
        onChange={event => setInput(event.target.value)} /></label>
      <button className="hero-button primary">검색</button>
    </form>
    <RemoteState {...result} />
    {result.data && <>
      <section className="work-card"><h2>문화시설 근거</h2>
        {result.data.facts.length ? <GridTable label="근거 검색 결과" heads={['근거 ID', '연도', '지역', '유형', '공급량 (인구 10만 명당)']}>
          {result.data.facts.map(row => <tr key={row.evidence_id}>
            <td><button type="button" className="link-button" onClick={() => onEvidence(row.evidence_id)}>{row.evidence_id}</button></td>
            <td>{row.year}</td><td>{row.region}</td><td>{row.category}</td><td>{number(row.rate, 2)}곳</td>
          </tr>)}</GridTable> : <p>검색어에 해당하는 근거가 없습니다.</p>}
      </section>
      <section className="work-card"><h2>공식 출처</h2>
        {result.data.sources.length ? <Sources sources={result.data.sources} /> : <p>검색어에 해당하는 출처가 없습니다.</p>}
      </section>
    </>}
  </>
}

function Content({ onEvidence }: Pick<Props, 'onEvidence'>) {
  const releases = useLoad<Releases>('/releases/current')
  const [selection, setSelection] = useState('')
  const story = useLoad<Article>(selection ? '/stories/' + encodeURIComponent(selection) : null)
  return <section className="work-card work-form">
    <h2>승인 기사의 파생 원고</h2><RemoteState {...releases} />
    {releases.data?.articles.length === 0 && <p>먼저 기사 버전을 승인·발행하세요. 발행 기사에서 카드뉴스, 영상 구성안, 뉴스레터 초안을 열 수 있습니다.</p>}
    {!!releases.data?.articles.length && <label>발행 기사<select value={selection} onChange={event => setSelection(event.target.value)}>
      <option value="">기사 선택</option>
      {releases.data.articles.map(article => <option value={article.slug} key={article.slug}>{article.title}</option>)}
    </select></label>}
    <RemoteState {...story} />
    {story.data && <>
      <h3>{story.data.title}</h3>
      {story.data.exports_available ? <ArticleBody article={story.data} slug={selection} onEvidence={onEvidence} /> :
        <p>이 발행본의 근거 검수 기록을 다시 확인하세요.</p>}
      <a href={articlePath(selection)}>독자 화면에서 보기</a>
    </>}
  </section>
}

const trafficLabels: Record<string, string> = {
  home_view: '홈 열기', category_view: '생활문화 열기', investigation_view: '스토리랩 열기',
  analysis_view: '데이터 저널리즘 열기', article_read: '기사·해설 열기', source_open: '근거 열기',
}

function Marketing({ access }: Pick<Props, 'access'>) {
  const rows = useLoad<{ day: string; event: string; total: number }[]>('/workspace/marketing', access.key)
  const summary = (rows.data ?? []).reduce<Record<string, number>>((counts, row) => {
    counts[row.event] = (counts[row.event] ?? 0) + row.total
    return counts
  }, {})
  return <section className="work-card work-preview">
    <h2>최근 30일 독자 화면 활동</h2><p>한국 날짜 기준의 로컬 조회 횟수입니다. 사용자 식별자와 GA4 지표를 사용하지 않습니다.</p>
    <RemoteState {...rows} />
    {rows.data && <>
      <div className="work-stats">{Object.entries(trafficLabels).map(([event, label]) => <div className="work-card work-stat" key={event}>
        <span>{label}</span><strong>{number(summary[event] ?? 0)}회</strong>
      </div>)}</div>
      {rows.data.length ? <GridTable label="일별 활동" heads={['날짜', '동작', '횟수']}>
        {rows.data.map(row => <tr key={row.day + row.event}><td>{row.day}</td><td>{trafficLabels[row.event]}</td><td>{number(row.total)}</td></tr>)}
      </GridTable> : <p>현재 수집된 조회가 없습니다.</p>}
    </>}
  </section>
}

type SettingsData = { registration_open: boolean; dataset_version: string; readers: number; roles: string[] }
function Settings({ access }: Pick<Props, 'access'>) {
  const [revision, setRevision] = useState(0)
  const settings = useLoad<SettingsData>('/workspace/admin/settings', access.key, revision)
  const action = useAction()
  const data = settings.data
  function change() {
    if (!data) return
    void action.run(async () => {
      await platformRequest<SettingsData>('/workspace/admin/settings', {
        key: access.key, method: 'PUT', body: { registration_open: !data.registration_open },
      })
      setRevision(value => value + 1)
      return '독자 회원가입 설정을 저장했습니다.'
    })
  }
  return <section className="work-card work-preview"><h2>로컬 운영 설정</h2>
    <RemoteState {...settings} /><ActionState {...action} />
    {data && <>
      <dl className="work-summary"><dt>데이터 버전</dt><dd>{data.dataset_version}</dd>
        <dt>독자 계정</dt><dd>{data.readers}개</dd><dt>업무 역할</dt><dd>작성자 · 편집자 · 관리자</dd>
        <dt>독자 회원가입</dt><dd>{data.registration_open ? '허용' : '중지'}</dd></dl>
      <button className="outline work-start" type="button" disabled={action.busy} onClick={change}>
        {data.registration_open ? '회원가입 중지' : '회원가입 허용'}
      </button>
    </>}
  </section>
}

function Usage({ access }: Pick<Props, 'access'>) {
  const result = useLoad<{ runs: number; completed: number; needs_review: number; records: Run<AgentResult>[] }>(
    '/workspace/admin/usage', access.key)
  const data = result.data
  return <section className="work-card work-preview">
    <h2>근거 처리 실행 집계</h2><p>로컬 규칙 기반 작업의 실행 횟수입니다. 외부 모델 토큰과 과금은 집계 대상에서 제외됩니다.</p>
    <RemoteState {...result} />
    {data && <>
      <div className="work-stats">{[['전체 실행', data.runs], ['완료', data.completed], ['추가 확인', data.needs_review]].map(([label, count]) =>
        <div className="work-card work-stat" key={label}><span>{label}</span><strong>{count}회</strong></div>)}</div>
      {!!data.records.length && <GridTable label="최근 근거 처리" heads={['실행 ID', '상태', '근거 수', '시각 (KST)']}>
        {data.records.map(run => <tr key={run.id}><td>#{run.id}</td><td>{run.state === 'completed' ? '완료' : '추가 확인'}</td>
          <td>{run.result.evidence_ids.length}</td><td>{time(run.created_at)}</td></tr>)}
      </GridTable>}
    </>}
  </section>
}

const auditLabels: Record<string, string> = {
  draft: '초안 작성', revision: '개정판 저장', factcheck: '팩트체크', hold: '검수 보류', release_hold: '보류 해제',
  approve: '승인', approve_p3_media: 'P3 미디어 검수', publish: '발행', run_agent: '근거 분석', run_quality: '품질 검사', registration_setting: '가입 설정 변경',
  create_research: '취재 질문 등록', update_research: '취재 질문 수정',
  create_business: '사업 가설 등록', update_business: '사업 가설 수정',
}

function Audit({ access }: Pick<Props, 'access'>) {
  const [before, setBefore] = useState<number | null>(null)
  const result = useLoad<{ id: number; actor: string; action: string; subject: string; created_at: string }[]>(
    '/workspace/admin/audit' + (before ? '?before=' + before : ''), access.key)
  return <section className="work-card work-preview">
    <h2>편집·운영 활동</h2><RemoteState {...result} />
    {result.data?.length === 0 && <p>기록된 편집 또는 운영 활동이 없습니다.</p>}
    {!!result.data?.length && <GridTable label="감사 기록" heads={['시각 (KST)', '작업자', '작업', '대상']}>
      {result.data.map(entry => <tr key={entry.id}><td>{time(entry.created_at)}</td><td>{entry.actor}</td>
        <td>{auditLabels[entry.action] ?? entry.action}</td><td>{entry.subject}</td></tr>)}
    </GridTable>}
    <div className="work-actions">
      {result.data?.length === 50 && <button className="outline" type="button" onClick={() => setBefore(result.data![49].id)}>이전 기록</button>}
      {before && <button className="outline" type="button" onClick={() => setBefore(null)}>최근 기록으로</button>}
    </div>
  </section>
}

export function Operations({ page, access, analysis, onEvidence, onNewDraft }: Props) {
  if ((page === 'settings' || page === 'usage' || page === 'audit') && access.role !== 'admin') {
    return <p className="work-alert" role="alert">관리자 키로 다시 접속하세요.</p>
  }
  switch (page) {
    case 'agents': return <AgentRuns access={access} onEvidence={onEvidence} onNewDraft={onNewDraft} />
    case 'research': case 'business': return <WorkBoard access={access} kind={page} />
    case 'ledger': return <Ledger access={access} />
    case 'analysis': return analysis
    case 'knowledge': return <Knowledge access={access} onEvidence={onEvidence} />
    case 'content': return <><P3Studio accessKey={access.key} /><Content onEvidence={onEvidence} /></>
    case 'marketing': return <Marketing access={access} />
    case 'settings': return <Settings access={access} />
    case 'usage': return <Usage access={access} />
    case 'audit': return <Audit access={access} />
  }
}
