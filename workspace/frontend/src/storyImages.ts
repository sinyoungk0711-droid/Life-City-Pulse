import type { ArticleImage, ArticleSummary } from './data'

export const museumPhoto: ArticleImage = {
  key: 'chunghyeon-museum',
  src: '/article-media/chunghyeon-museum.jpg',
  alt: '경기 광명 충현박물관',
  credit: '자료 사진 · 광명 충현박물관',
  kind: 'photo',
  attribution: {
    author: 'Aspere',
    source_url: 'https://commons.wikimedia.org/wiki/File:230813_충현박물관.jpg',
    license_name: 'CC0 1.0',
    license_url: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
}

// These published photos also cover the older release API that omitted cover metadata.
const legacyArticlePhotos: Partial<Record<string, ArticleImage>> = {
  'culture-gap': {
    key: 'incheon-open-port-museum',
    src: '/article-media/incheon-open-port-museum.jpg',
    alt: '인천개항장 근대건축전시관의 야간 외관',
    credit: '인천개항장 근대건축전시관 · Boubloub · CC0 1.0',
    kind: 'photo',
  },
  'gyeonggi-library-trend-2022-2026': {
    key: 'seongnam-central-library',
    src: '/article-media/seongnam-central-library.jpg',
    alt: '경기 성남시 중앙도서관 건물 전경',
    credit: '성남시 중앙도서관 · Bykim2012 · CC0 1.0',
    kind: 'photo',
  },
  'jeju-culture-by-type-2026': {
    key: 'jeju-stone-museum',
    src: '/article-media/jeju-stone-museum.jpg',
    alt: '제주돌문화공원 제주돌박물관',
    credit: '제주돌박물관 · Bernard Gagnon · CC0 1.0',
    kind: 'photo',
  },
}

export function publishedCover(article: ArticleSummary) {
  return article.cover === undefined ? legacyArticlePhotos[article.slug] : article.cover
}
