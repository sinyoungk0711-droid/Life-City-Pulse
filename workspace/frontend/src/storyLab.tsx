import { useState } from 'react'
import { ArrowUpRight, Search } from 'lucide-react'
import type { ArticleImage, Releases } from './data'
import { articlePath, useLoad } from './platform'
import { museumPhoto, publishedCover } from './storyImages'
import './storyLab.css'

const kinds = ['발행 기사', '데이터 해설', '데이터 탐색', '취재 방법'] as const
type StoryKind = typeof kinds[number]

type Story = {
  kind: StoryKind
  title: string
  href: string
  topic?: string
  summary?: string | null
  publishedAt?: string | null
  image?: ArticleImage | null
}

const cultureIllustration: ArticleImage = {
  key: 'culture-library',
  src: '/culture-library.jpg',
  alt: '은행나무 옆의 벽돌 문화시설 예시',
  credit: 'AI 생성 이미지 · 문화시설 예시',
  kind: 'illustration',
}

const libraryPhoto: ArticleImage = {
  key: 'yongin-central-library',
  src: '/article-media/yongin-central-library.jpg',
  alt: '경기 용인중앙도서관',
  credit: '용인중앙도서관',
  kind: 'photo',
  attribution: {
    author: 'Bykim2012',
    source_url: 'https://commons.wikimedia.org/wiki/File:용인중앙도서관.jpg',
    license_name: 'CC0 1.0',
    license_url: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
}

const guides: Story[] = [
  {
    kind: '데이터 해설', topic: '생활문화', title: '우리 지역에는 문화시설이 얼마나 있을까?',
    summary: '전국 17개 시·도의 문화시설 7유형을 인구 10만 명당 수치로 비교하고 계산 기준을 살펴봅니다.',
    href: '/article', image: cultureIllustration,
  },
  {
    kind: '데이터 탐색', topic: '공공도서관', title: '우리 지역 공공도서관은 10년 사이 어떻게 달라졌을까?',
    summary: '2017~2026년 공공도서관 공급량을 기간과 지역별로 탐색하고 공식 원자료를 확인합니다.',
    href: '/data-lab?scope=library', image: libraryPhoto,
  },
  {
    kind: '취재 방법', topic: '출처와 산식', title: '문화시설 공급량은 어떤 기준으로 비교할까?',
    summary: '시설과 주민등록 인구의 기준일, 인구 10만 명당 산식, 수치를 해석할 때의 한계를 확인합니다.',
    href: '/investigations#method', image: museumPhoto,
  },
]

const pageSize = 9
const publishDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' })

function StoryCard({ story }: { story: Story }) {
  const [failedImage, setFailedImage] = useState<string>()
  const image = story.image?.src && story.image.src !== failedImage ? story.image : museumPhoto
  const attribution = image.attribution
  const date = story.publishedAt ? new Date(story.publishedAt + 'Z') : null
  return <li className="story-grid-item">
    <article>
      <a className="story-card" href={story.href}>
        <figure className="story-cover">
          <img src={image.src} alt={image.alt} loading="lazy"
            onError={image.src === museumPhoto.src ? undefined : () => setFailedImage(image.src)} />
          <figcaption>{image.credit}{attribution && ' · ' + attribution.author + ' · ' + attribution.license_name}</figcaption>
        </figure>
        <div className="story-card-copy">
          <p className="story-meta"><strong>{story.kind}</strong>{story.topic && <span>{story.topic}</span>}</p>
          <h3>{story.title}</h3>
          {date && Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>{publishDate.format(date)}</time>}
          {story.summary && <p className="story-summary">{story.summary}</p>}
          <span className="story-card-link">{story.kind === '데이터 탐색' ? '10년 추세 보기' : '자세히 보기'}<ArrowUpRight size={17} aria-hidden="true" /></span>
        </div>
      </a>
    </article>
  </li>
}

function StoryArchive() {
  const result = useLoad<Releases>('/releases/current')
  const [keyword, setKeyword] = useState('')
  const [kind, setKind] = useState('')
  const [page, setPage] = useState(0)
  const search = keyword.trim().toLowerCase()
  const published: Story[] = (result.data?.articles ?? []).map(article => ({
    kind: '발행 기사', title: article.title, summary: article.summary, publishedAt: article.published_at,
    href: articlePath(article.slug), image: publishedCover(article),
  }))
  const matches = [...published, ...guides].filter(story => (!kind || story.kind === kind) &&
    `${story.title} ${story.topic ?? ''} ${story.summary ?? ''} ${story.kind}`.toLowerCase().includes(search))
  const start = page * pageSize

  return <>
    <section className="story-archive" aria-labelledby="story-archive-title">
      <h2 id="story-archive-title">스토리 모아보기</h2>
      <div className="story-filters" role="search" aria-label="스토리 검색">
        <label><span>검색어</span><span className="story-search-input"><Search size={18} aria-hidden="true" />
          <input type="search" placeholder="제목, 주제, 요약 검색" maxLength={100} value={keyword}
            onChange={event => { setKeyword(event.target.value); setPage(0) }} />
        </span></label>
        <label><span>콘텐츠 유형</span><select value={kind} onChange={event => { setKind(event.target.value); setPage(0) }}>
          <option value="">전체 유형</option>{kinds.map(option => <option key={option}>{option}</option>)}
        </select></label>
      </div>
      {(kind || search) && <p className="story-result-count" role="status">검색 결과 {matches.length}건</p>}
      {result.loading && <p className="story-state" role="status">발행 기사를 불러오는 중입니다.</p>}
      {result.error && <p className="message" role="alert">발행 기사 목록을 불러오지 못했습니다.</p>}
      {matches.length ? <ul className="story-grid">
        {matches.slice(start, start + pageSize).map(story => <StoryCard key={story.href} story={story} />)}
      </ul> : !result.loading && !(result.error && kind === '발행 기사') && <p className="story-state">
        {kind === '발행 기사' && !search ? '현재 발행된 기사가 없습니다. 편집 승인을 마친 기사가 여기에 표시됩니다.' : '조건에 맞는 스토리가 없습니다.'}
      </p>}
      {matches.length > pageSize && <nav className="story-pagination" aria-label="스토리 목록 페이지">
        <button className="ghost" type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>이전</button>
        <span role="status">{page + 1} / {Math.ceil(matches.length / pageSize)}</span>
        <button className="ghost" type="button" disabled={start + pageSize >= matches.length} onClick={() => setPage(page + 1)}>다음</button>
      </nav>}
    </section>
  </>
}

export function CultureStories() {
  const [category, setCategory] = useState('생활문화')
  return <>
    <header className="story-heading">
      <p lang="en">Local Culture</p>
      <h1>생활문화</h1>
      <p>우리 지역 문화시설과 공공도서관의 변화를 데이터로 살펴보세요.</p>
    </header>
    <nav className="chart-controls" aria-label="콘텐츠 주제">
      {['생활문화', '지역경제', '기후', '교통', '지역정책'].map(item => <button type="button" key={item}
        aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}
    </nav>
    {category === '생활문화' ? <StoryArchive /> :
      <section className="work-card"><h2>{category}</h2><p>현재 발행된 {category} 기사가 없습니다.</p></section>}
  </>
}
