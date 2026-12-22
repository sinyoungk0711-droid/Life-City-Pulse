import { useEffect, useRef } from 'react'

export const screenGroups = [
  { name: '공개 웹', items: [
    ['UI-01', '메인 홈', '/'],
    ['UI-02', '카테고리', '/category'],
    ['UI-03', '기사 상세', '/article'],
    ['UI-04', '탐사보도', '/investigations'],
    ['UI-05', 'Data Lab', '/data-lab'],
    ['UI-06', '검색', '/search'],
    ['UI-07', '로그인', '/login'],
    ['UI-08', '회원가입', '/signup'],
  ] },
  { name: '편집 업무 공간', items: [
    ['UI-09', 'AI 대시보드', '/newsroom#/dashboard'],
    ['UI-10', 'AI Agent 센터', '/newsroom#/agents'],
    ['UI-11', '취재 조사', '/newsroom#/research'],
    ['UI-12', '데이터 관리', '/newsroom#/ledger'],
    ['UI-13', '분석·시각화', '/newsroom#/analysis'],
    ['UI-14', '지식베이스', '/newsroom#/knowledge'],
    ['UI-15', '기사 제작', '/newsroom#/editor/new'],
    ['UI-16', '팩트체크·승인', '/newsroom#/factcheck'],
    ['UI-17', '콘텐츠 스튜디오', '/newsroom#/content'],
    ['UI-18', '마케팅 분석', '/newsroom#/marketing'],
    ['UI-19', '사업 기획', '/newsroom#/business'],
  ] },
  { name: '관리자', items: [
    ['UI-20', '관리자 설정', '/newsroom#/settings'],
    ['UI-21', 'AI 사용량', '/newsroom#/usage'],
    ['UI-22', '감사 기록', '/newsroom#/audit'],
  ] },
] as const

export function ScreenList({ onNavigate }: { onNavigate?: () => void }) {
  return <div className="screen-groups">{screenGroups.map(group => <section className="screen-group" key={group.name}>
    <h2>{group.name}</h2>
    <ul>{group.items.map(([id, title, url]) => <li key={id}>
      <a href={url} onClick={onNavigate}><small>{id}</small> {title}</a>
    </li>)}</ul>
  </section>)}</div>
}

export function ScreenIndex({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const current = ref.current
    current?.showModal()
    return () => current?.close()
  }, [])
  return <dialog className="screen-index" ref={ref} aria-labelledby="screen-index-title"
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="screen-index-content">
      <header><h1 id="screen-index-title">Life City Pulse 화면 목록</h1><button className="ghost" type="button" onClick={close}>닫기</button></header>
      <ScreenList onNavigate={close} />
    </div>
  </dialog>
}
