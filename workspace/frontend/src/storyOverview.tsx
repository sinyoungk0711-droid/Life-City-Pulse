import { type ReactNode } from 'react'
import { ArticleList } from './articlePage'
import { ArticleCover } from './articleCover'
import { CultureMethods, CultureShortcuts, NeighborhoodDirectory } from './cultureSections'
import { type Releases } from './data'
import { articlePath, useLoad } from './platform'
import './storyOverview.css'

export function StoryOverview({ analysis }: { analysis: ReactNode }) {
  const releases = useLoad<Releases>('/releases/current')
  const articles = releases.data?.articles ?? []
  const featured = articles.find(article => article.slug === 'culture-gap')

  return <>
    <div className="overview-location" id="culture">
      <nav aria-label="현재 위치"><a href="#report">스토리랩</a><span aria-hidden="true">/</span><a href="/category">생활문화</a></nav>
      <span>문화시설 데이터</span>
    </div>
    <section className="overview-hero" aria-labelledby="overview-title">
      <div>
        <h1 id="overview-title">우리 지역에는<br />문화시설이<br /><em>얼마나 있을까?</em></h1>
        <p className="overview-intro">전국 17개 시·도, 같은 기준으로 살펴본 문화시설 공급. 인구 10만 명당 몇 곳인지 우리 지역의 값을 비교해 보세요.</p>
        <div className="overview-actions">
          <a className="hero-button primary" href={featured ? articlePath(featured.slug) : '/article'}>기사 읽기</a>
          <a className="hero-button secondary" href="#explore">지역 비교</a>
        </div>
        <p className="overview-note">전국 17개 시·도 · 생활문화 데이터</p>
      </div>
      {featured?.cover ? <ArticleCover image={featured.cover} featured className="overview-cover" /> :
        <figure className="overview-cover">
          <img src="/culture-library.jpg" width="1320" height="880" alt="은행나무 옆에 자리한 지역 공공도서관 예시" fetchPriority="high" />
          <figcaption>AI 생성 이미지 · 문화시설 예시</figcaption>
        </figure>}
    </section>
    <CultureShortcuts />
    <section className="section" id="report">
      <div className="section-title"><p className="eyebrow">스토리랩 · 생활문화</p><h2>문화시설 공급량을 어떻게 비교했을까?</h2></div>
      <p className="overview-report-intro">지역마다 인구가 달라 시설 수만으로는 비교하기 어렵습니다. Culture Gap은 같은 인구 기준으로 전국 17개 시·도를 비교하고, 각 수치의 산식과 공식 출처를 함께 보여줍니다.</p>
      {releases.loading && <p role="status">발행 기사를 불러오는 중입니다.</p>}
      {releases.error && <p className="message" role="alert">{releases.error}</p>}
      {releases.data && !articles.length && <p className="overview-report-intro">발행된 기사는 편집 승인 후 이곳에 표시됩니다.</p>}
      {articles.length > 0 && <div className="overview-published"><h3>발행 기사</h3><ArticleList articles={articles} /></div>}
    </section>
    <section className="section" id="explore">
      <div className="section-title"><p className="eyebrow">Culture Gap</p><h2>지역별 문화시설 비교</h2>
        <p>기간, 시·도, 시설 유형을 선택해 비교할 수 있습니다.</p>
      </div>
      {analysis}
    </section>
    <CultureMethods heading={<div className="section-title"><p className="eyebrow">방법과 출처</p><h2>수치는 어떻게 계산했을까?</h2></div>} />
    <NeighborhoodDirectory heading={<div className="section-title">
      <p className="eyebrow">공공데이터 · 지역경제 · 데이터 저널리즘</p>
      <h2>우리 동네 생활 관측소</h2>
      <p>지역별 기후·교통·생활·물가 등 주요 생활 지표의 변화를 뉴스로 전달하는 것을 목표로 합니다. Culture Gap에서 전국 17개 시·도의 문화시설 공급량을 비교할 수 있습니다.</p>
    </div>} />
  </>
}
