import { useEffect } from 'react'
import { ArrowRight, ChevronRight, ExternalLink } from 'lucide-react'
import { Chart } from './charts'
import { ArticleCover } from './articleCover'
import { number, type Article, type Releases, type Row } from './data'
import { PublishedP3Media } from './p3Media'
import { articlePath, recordEvent, useLoad } from './platform'
import './articlePage.css'

const cultureTitle = '우리 지역에는 문화시설이 얼마나 있을까?'
const articleDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeZone: 'Asia/Seoul' })
const topics = [
  ['article-comparison', '지역별 공급량'],
  ['article-method', '계산 방법'],
  ['article-limits', '해석의 범위'],
  ['article-sources', '공식 자료 출처'],
] as const

export function ArticleList({ articles }: { articles: Releases['articles'] }) {
  return <ul className="entry-list public-entries">{articles.map(article => <li key={article.slug}>
    <a href={articlePath(article.slug)}>{article.title}<ArrowRight size={15} aria-hidden="true" /></a>
  </li>)}</ul>
}

export function ArticleBody({ article, slug, onEvidence, showDeck = true, showCover = true }: {
  article: Article; slug: string; onEvidence: (id: string) => void; showDeck?: boolean; showCover?: boolean
}) {
  return <>
    {showDeck && article.editorial?.deck && <p className="article-deck">{article.editorial.deck}</p>}
    {showCover && article.cover && <ArticleCover image={article.cover} />}
    {article.editorial?.body && <p className="article-copy">{article.editorial.body}</p>}
    {article.cover?.chart && <ArticleCover image={article.cover.chart} />}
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

function CultureCover() {
  return <figure className="story-article-cover">
    <img src="/culture-library.jpg" width="1320" height="880" alt="가을 나무와 벽돌 외관이 보이는 문화시설 예시" fetchPriority="high" />
    <figcaption>AI 생성 이미지 · 문화시설 예시</figcaption>
  </figure>
}

function CultureComparison({ onEvidence }: { onEvidence: (id: string) => void }) {
  const metrics = useLoad<{ rows: Row[] }>('/metrics?category=00')
  const year = metrics.data?.rows.length ? Math.max(...metrics.data.rows.map(row => row.year)) : null
  const rows = metrics.data?.rows.filter(row => row.year === year).sort((a, b) => b.rate - a.rate) ?? []

  return <section id="article-comparison" aria-labelledby="article-comparison-title">
    <h2 id="article-comparison-title">지역별 문화시설 공급량</h2>
    <p>같은 인구 규모를 기준으로 전국 17개 시·도의 문화시설 공급량을 비교했습니다. 지역별 인구 차이를 반영해 시설 수와 주민등록 인구 10만 명당 수치를 함께 볼 수 있습니다.</p>
    {metrics.loading && <p role="status">지역별 비교 자료를 불러오는 중입니다.</p>}
    {metrics.error && <p className="message" role="alert">차트를 불러오지 못했습니다. 출처와 계산 방법은 본문에서 확인할 수 있습니다.</p>}
    {year !== null && <figure className="story-article-chart" aria-labelledby="article-chart-title">
      <h3 id="article-chart-title">{year}년 시·도별 인구 10만 명당 문화시설 수</h3>
      <Chart rows={rows} kind="bar" metric="rate" />
      <figcaption>단위 곳 · 문화체육관광부 전국 문화기반시설 총람, 행정안전부 주민등록 인구통계</figcaption>
    </figure>}
    {rows.length > 0 && <details className="story-article-table">
      <summary>차트 수치와 근거 보기</summary>
      <div role="region" aria-label="지역 비교 수치 표" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">시·도</th><th scope="col">시설 수</th><th scope="col">10만 명당 시설 수</th><th scope="col">출처 확인</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.evidence_id}>
            <th scope="row">{row.region}</th><td>{number(row.facility_count)}곳</td><td>{number(row.rate, 2)}곳</td>
            <td><button type="button" className="link-button" onClick={() => onEvidence(row.evidence_id)}>{row.region} 근거</button></td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
    <a className="story-article-link" href="/data-lab">기간·지역·시설 유형 바꿔 보기 <ArrowRight size={17} aria-hidden="true" /></a>
  </section>
}

export function ArticlePage({ slug, onEvidence }: { slug: string | null; onEvidence: (id: string) => void }) {
  const result = useLoad<Article>(slug ? '/stories/' + encodeURIComponent(slug) : null)
  const releases = useLoad<Releases>(slug ? null : '/releases/current')
  const article = result.data
  const title = slug ? article?.title ?? '기사 상세' : cultureTitle
  const reading = !slug || Boolean(article)
  const publishedAt = article?.published_at ? new Date(article.published_at + 'Z') : null

  useEffect(() => { document.title = title + ' | Life City Pulse' }, [title])
  useEffect(() => { if (reading) recordEvent('article_read') }, [reading, slug])

  return <>
    <nav className="story-article-path" aria-label="기사 위치">
      <a href="/investigations">스토리랩</a><ChevronRight size={14} aria-hidden="true" />
      <span aria-current="page">{slug ? '발행 기사' : '데이터 해설'}</span>
    </nav>
    {!slug && <CultureCover />}
    {article?.cover && <ArticleCover image={article.cover} featured />}
    <article className="story-article" aria-labelledby="story-article-title">
      <header className="story-article-header">
        <p className="story-article-topic">{!slug || slug === 'culture-gap' ? '생활문화 · Culture Gap' : 'Life City Pulse'}</p>
        <h1 id="story-article-title">{title}</h1>
        {!slug && <p className="story-article-lead">전국 17개 시·도의 문화시설 공급량을 같은 기준으로 비교했습니다. 우리 지역의 수치와 계산 근거를 확인해 보세요.</p>}
        {article?.editorial?.deck && <p className="story-article-lead">{article.editorial.deck}</p>}
        {!slug && <p className="story-article-meta">Life City Pulse 데이터 해설</p>}
        {publishedAt && Number.isFinite(publishedAt.getTime()) && <p className="story-article-meta">
          발행 <time dateTime={publishedAt.toISOString()}>{articleDate.format(publishedAt)}</time>
        </p>}
      </header>
      {slug ? <div className="story-article-prose story-article-published">
        {result.loading && <p role="status">기사를 불러오는 중입니다.</p>}
        {result.error && <p className="message" role="alert">{result.error}</p>}
        {article && <ArticleBody article={article} slug={slug} onEvidence={onEvidence} showDeck={false} showCover={false} />}
      </div> : <div className="story-article-layout">
        <aside className="story-article-aside">
          <nav aria-label="기사 목차">
            <p>이 기사에서</p>
            <ul>{topics.map(([id, name]) => <li key={id}><a href={'#' + id}>{name}</a></li>)}</ul>
          </nav>
        </aside>
        <div className="story-article-prose">
          <CultureComparison onEvidence={onEvidence} />
          <section id="article-method">
            <h2>기준일과 계산 방법</h2>
            <p>각 연도 1월 1일의 문화시설 수에 직전 12월 말 주민등록 인구를 연결했습니다. 주민등록 인구에는 외국인이 포함되지 않습니다.</p>
            <p className="story-article-equation">문화시설 수 ÷ 주민등록 인구 × 100,000</p>
          </section>
          <section id="article-limits">
            <h2>시설 수로 알 수 있는 범위</h2>
            <p>이 지표는 인구 대비 시설 공급량을 보여줍니다. 실제 문화시설 이용 여건을 비교하려면 이동시간, 교통, 운영시간, 비용 같은 자료와 추가 취재가 필요합니다.</p>
          </section>
          <section id="article-sources">
            <h2>공식 자료 출처</h2>
            <ul className="source-links">
              <li><a href="https://www.mcst.go.kr/site/s_policy/dept/deptView.jsp?pSeq=2208">문화체육관광부 전국 문화기반시설 총람 <ExternalLink size={14} aria-hidden="true" /></a></li>
              <li><a href="https://jumin.mois.go.kr/statMonth.do">행정안전부 주민등록 인구통계 <ExternalLink size={14} aria-hidden="true" /></a></li>
            </ul>
          </section>
          {releases.data?.articles.length ? <section>
            <h2>함께 읽을 기사</h2><ArticleList articles={releases.data.articles} />
          </section> : null}
        </div>
      </div>}
    </article>
    <div className="story-article-end">
      <a className="story-article-link" href="/investigations">스토리랩으로 돌아가기 <ArrowRight size={17} aria-hidden="true" /></a>
    </div>
  </>
}
