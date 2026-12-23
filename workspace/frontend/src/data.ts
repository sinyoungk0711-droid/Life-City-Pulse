export type Option = { code: string; name: string }
export type Dataset = { version: string; first_year: number; last_year: number; title: string }
export type Filters = { dataset: Dataset; regions: Option[]; categories: Option[] }
export type Metric = 'rate' | 'count'

export type Row = {
  evidence_id: string
  year: number
  region_code: string
  region: string
  category_code: string
  category: string
  facility_count: number
  population: number
  rate: number
  facility_date: string
  population_date: string
}

export type Evidence = {
  row: Row & { population_row: number }
  version: string
  formula: string
  locations: Array<{ sheet: string; rows: [number, number][] }>
  sources: Array<{ filename: string; publisher: string; source_url: string; sha256: string }>
}
export type ArticleSummary = {
  slug: string
  title: string
  summary?: string | null
  published_at: string | null
  byline?: string | null
  written_at?: string | null
  cover?: ArticleImage | null
}
export type Releases = { articles: ArticleSummary[] }
export type ArticleCopy = { deck: string; body: string; caption: string }
export type ArticleImage = {
  key: string; src: string; alt: string; credit: string; kind?: 'illustration' | 'chart' | 'photo'
  attribution?: { author: string; source_url: string; license_name: string; license_url: string } | null
}
export type ArticleMedia = ArticleImage & { chart?: ArticleImage | null }
export type Article = {
  editorial: ArticleCopy | null
  cover: ArticleMedia | null
  id: number
  title: string
  published_at: string
  exports_available: boolean
  p3_media_available: boolean
  blocks: Array<{ text: string; evidence_id: string }>
}

export type FactSheet = {
  version: string
  formula: string
  limitation: string
  sources: Evidence['sources']
  facts: Array<Pick<Row, 'evidence_id' | 'year' | 'region' | 'category' |
    'facility_count' | 'population' | 'facility_date' | 'population_date'> & {
      rate: string
      display_rate: string
      facility_source: string
      population_source: string
      population_row: number
      locations: Evidence['locations']
    }>
}

export const number = (value: number, digits = 0) =>
  new Intl.NumberFormat('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
export const amount = (row: Row, metric: Metric) => metric === 'rate' ? row.rate : row.facility_count

export async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api' + url, { signal })
  if (!response.ok) {
    const content = await response.json().catch(() => ({}))
    throw new Error(typeof content.detail === 'string' ? content.detail : '데이터를 불러오지 못했습니다.')
  }
  return await response.json() as T
}
