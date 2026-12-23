import { ArrowRight } from 'lucide-react'
import { ArticleCover } from './articleCover'
import type { ArticleSummary } from './data'
import { articlePath } from './platform'

const storyDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeZone: 'Asia/Seoul' })

const interpretations: Readonly<Partial<Record<string, string>>> = {
  'culture-gap': '제주와 인천의 시설 총수는 비슷하지만 주민등록 인구 규모가 달라 인구 대비 공급량에는 차이가 났습니다. 주민이 체감하는 접근성을 비교하려면 시설 위치와 이동 시간, 운영 시간, 이용료를 함께 살펴봐야 합니다.',
  'gyeonggi-library-trend-2022-2026': '인구가 늘어난 기간에도 주민 수를 기준으로 한 도서관 공급은 증가했습니다. 어느 시·군에서 주민이 이용하기 쉬워졌는지는 시설 위치와 운영 시간을 지역별로 살펴봐야 알 수 있습니다.',
  'jeju-culture-by-type-2026': '박물관에 이어 공공도서관과 미술관이 같은 수로 집계됐습니다. 방문 목적이 다른 시설들을 한데 합하면 구성 차이가 가려집니다. 이용 기회를 살피려면 유형별 시설 위치와 관람객 기록을 함께 볼 필요가 있습니다.',
}

function StoryByline({ article }: { article: ArticleSummary }) {
  const timestamp = article.written_at ?? article.published_at
  const utc = timestamp && !/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp) ? timestamp + 'Z' : timestamp
  const date = utc ? new Date(utc) : null
  const hasDate = date !== null && Number.isFinite(date.getTime())
  if (!article.byline && !hasDate) return null

  return <p className="home-story-byline">
    {article.byline && <span>작성자 {article.byline}</span>}
    {article.byline && hasDate && <span aria-hidden="true">·</span>}
    {date && hasDate && <span>{article.written_at ? '작성일 ' : '발행일 '}<time dateTime={date.toISOString()}>{storyDate.format(date)}</time></span>}
  </p>
}

function RelatedStories({ articles }: { articles: ArticleSummary[] }) {
  return <section className="home-story-related" aria-labelledby="home-related-title">
    <h2 id="home-related-title">관련 기사</h2>
    <ul className="home-related-list" role="list">
      {articles.map(article => <li key={article.slug}>
        <article className="home-related-story">
          <a className="home-related-link" href={articlePath(article.slug)} aria-labelledby={`home-related-${article.slug}`}>
            {article.cover && <img src={article.cover.src} alt={article.cover.alt} width={320} height={180} loading="lazy" />}
            <h3 id={`home-related-${article.slug}`}>{article.title}</h3>
          </a>
          <StoryByline article={article} />
          {article.summary && <p className="home-related-summary">{article.summary}</p>}
          {interpretations[article.slug] && <p className="home-related-summary">{interpretations[article.slug]}</p>}
        </article>
      </li>)}
    </ul>
  </section>
}

export function HomeStoryLab({ articles }: { articles: ArticleSummary[] }) {
  const featured = articles.find(article => article.slug === 'culture-gap')
  const related = articles.filter(article => article.slug !== featured?.slug).slice(0, 2)
  const interpretation = featured && interpretations[featured.slug]

  return <section className="home-feature" aria-labelledby="hero-title">
    <div className="home-column-heading">
      <span lang="en">Story Lab</span><a href="/investigations">스토리랩 열기 <ArrowRight size={15} aria-hidden="true" /></a>
    </div>
    {featured?.cover ? <ArticleCover image={featured.cover} featured className="home-feature-image" /> :
      <figure className="home-feature-image">
        <img src="/culture-library.jpg" width="1320" height="880" alt="은행나무 옆에 자리한 지역 공공도서관 예시" fetchPriority="high" />
        <figcaption>AI 생성 이미지 · 문화시설 예시</figcaption>
      </figure>}
    <div className="home-feature-copy">
      <p className="home-story-label">데이터 해설 · 생활문화</p>
      <h1 id="hero-title">{featured?.title ?? '우리 지역에는 문화시설이 얼마나 있을까?'}</h1>
      {featured && <StoryByline article={featured} />}
      <p className="home-feature-summary">{featured?.summary || '전국 17개 시·도의 문화시설 공급량을 주민등록 인구 10만 명당 수치로 비교했습니다. 우리 지역의 값과 계산 근거를 확인해 보세요.'}</p>
      {interpretation && <p className="home-feature-interpretation">{interpretation}</p>}
      <div className="home-feature-actions">
        <a className="hero-button primary" href={featured ? articlePath(featured.slug) : '/article'}>기사 읽기 <ArrowRight size={17} aria-hidden="true" /></a>
        <a className="hero-button secondary" href="#explore">지역 비교</a>
      </div>
    </div>
    {related.length > 0 && <RelatedStories articles={related} />}
  </section>
}
