import { type ReactNode } from 'react'
import { ArrowRight, ChevronRight, CircleDot, Columns3, ExternalLink, List } from 'lucide-react'

const shortcuts = [
  { target: '#explore', icon: Columns3, label: '지역별 데이터', detail: '17개 시·도 비교·정렬' },
  { target: '#method', icon: List, label: '출처와 계산 방법', detail: '원자료 확인 항목과 산식' },
  { target: '#limits', icon: CircleDot, label: '데이터의 한계', detail: '이동시간·교통 등 추가 확인 항목' },
]

const services: Array<{ name: string; detail: string; href?: string }> = [
  { name: 'Culture Gap', detail: '문화시설 공급량 비교', href: '/data-lab#data-explore' },
  { name: 'Book Pulse', detail: '공공도서관 10개년 추세', href: '/data-lab?scope=library#data-explore' },
  { name: 'Fact Lens', detail: '공식 출처와 수치 검증', href: '/data-lab#data-evidence' },
  { name: 'Culture Planner', detail: '지역 문화행사 탐색' },
  { name: 'Local Story Lab', detail: '지역 이야기' },
  { name: 'Life Price', detail: '생활물가' },
  { name: 'Policy Lens', detail: '지역정책' },
  { name: 'Life Flow', detail: '도시 이동' },
  { name: 'City Pulse', detail: '지역 변화' },
]

export function CultureShortcuts() {
  return <nav className="quick-links" aria-label="데이터와 근거 바로가기">
    {shortcuts.map(({ target, icon: Icon, label, detail }) => <a key={target} href={target}>
      <span className="quick-icon"><Icon size={18} aria-hidden="true" /></span>
      <span><strong>{label}</strong><small>{detail}</small></span>
      <ChevronRight className="quick-arrow" size={14} aria-hidden="true" />
    </a>)}
  </nav>
}

export function CultureMethods({ heading }: { heading: ReactNode }) {
  return <section className="section method" id="method">
    {heading}
    <div className="method-grid">
      <article>
        <h3>같은 기준으로 비교</h3>
        <p>각 연도 1월 1일 문화시설을 직전 12월 말 주민등록 인구와 연결했습니다. 주민등록 인구에는 외국인이 포함되지 않습니다.</p>
        <p className="formula">문화시설 수 ÷ 주민등록 인구 × 100,000</p>
      </article>
      <article id="limits">
        <h3>해석의 범위</h3>
        <p>이 지표는 인구 대비 시설 공급량입니다. 교통·운영시간·비용·이용 경험을 알아보려면 별도 자료와 취재가 필요합니다.</p>
        <ul className="source-links">
          <li><a href="https://www.mcst.go.kr/site/s_policy/dept/deptView.jsp?pSeq=2208">문화체육관광부 문화기반시설 총람 <ExternalLink size={13} aria-hidden="true" /></a></li>
          <li><a href="https://jumin.mois.go.kr/">행정안전부 주민등록 인구통계 <ExternalLink size={13} aria-hidden="true" /></a></li>
        </ul>
      </article>
    </div>
  </section>
}

export function NeighborhoodDirectory({ heading }: { heading: ReactNode }) {
  return <section className="section" id="platform">
    {heading}
    <div className="service-grid">{services.map(({ name, detail, href }) =>
      <article className={href ? 'service live' : 'service'} key={name}>
        <div><h3>{name}</h3><p>{detail}</p></div>
        {href ? <a href={href} aria-label={name + ' 열기'}>열기 <ArrowRight size={14} aria-hidden="true" /></a> : <small>기획 중</small>}
      </article>)}
    </div>
  </section>
}
