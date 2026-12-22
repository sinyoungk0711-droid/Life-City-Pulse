import { useEffect, useState } from 'react'
import { useLoad } from './platform'

type PreviewKind = 'video' | 'journal'
type P3Bundle = { available: boolean; dataset_version: string; required_evidence: string[] }

export function p3Path(slug: string, version: number, kind: PreviewKind | 'poster') {
  return '/api/stories/' + encodeURIComponent(slug) + '/media/' + kind + '?article_version=' + version
}

export function PublishedP3Media({ slug, version }: { slug: string; version: number }) {
  const video = p3Path(slug, version, 'video')
  return <section className="work-preview">
    <h3>60초 데이터 뉴스와 저널</h3>
    <video controls playsInline preload="metadata" poster={p3Path(slug, version, 'poster')} aria-label="60초 문화시설 데이터 뉴스">
      <source src={video} type="video/mp4" />
      <a href={video}>영상 파일 열기</a>
    </video>
    <p className="quiet">AI 보조 대본 · 한국어 합성 음성 · 공식 원자료 기반</p>
    <a className="outline work-start" href={p3Path(slug, version, 'journal')}>인포그래픽 뉴스저널 PDF 열기</a>
  </section>
}

function usePreview(key: string, kind: PreviewKind | null) {
  const [result, setResult] = useState<{ kind: PreviewKind; url?: string; error?: string } | null>(null)
  useEffect(() => {
    if (!kind) return
    const request = new AbortController()
    let url = ''
    fetch('/api/newsroom/p3-media/' + kind, {
      headers: { Authorization: 'Bearer ' + key }, signal: request.signal,
    }).then(response => {
      if (!response.ok) throw new Error('검토 파일을 불러올 수 없습니다.')
      return response.blob()
    }).then(blob => {
      if (request.signal.aborted) return
      url = URL.createObjectURL(blob)
      setResult({ kind, url })
    }).catch(failure => {
      if (!request.signal.aborted) setResult({ kind, error: failure.message })
    })
    return () => {
      request.abort()
      if (url) URL.revokeObjectURL(url)
      setResult(null)
    }
  }, [key, kind])
  return result?.kind === kind ? result : null
}

export function P3Studio({ accessKey }: { accessKey: string }) {
  const { data, loading, error } = useLoad<P3Bundle>('/newsroom/p3-media', accessKey)
  const [kind, setKind] = useState<PreviewKind | null>(null)
  const preview = usePreview(accessKey, kind)

  return <section className="work-card work-preview">
    <h2>P3 영상·저널 검토</h2>
    {loading && <p role="status">P3 패키지를 확인 중입니다.</p>}
    {error && <p className="work-alert" role="alert">{error}</p>}
    {data?.available === false && <p>P3 영상·저널 패키지가 필요합니다. 실행 가이드의 로컬 패키지 준비 절차를 확인하세요.</p>}
    {data?.available && <>
      <p>데이터 {data.dataset_version} · AI 보조 대본 · 한국어 합성 음성</p>
      <p>검수할 기사 근거 {data.required_evidence.join(', ')}</p>
      <div className="work-actions">
        <button type="button" className="outline" aria-pressed={kind === 'video'} onClick={() => setKind('video')}>60초 영상 미리보기</button>
        <button type="button" className="outline" aria-pressed={kind === 'journal'} onClick={() => setKind('journal')}>뉴스저널 미리보기</button>
      </div>
      {kind && !preview && <p role="status">검토 파일을 불러오는 중입니다.</p>}
      {preview?.error && <p className="work-alert" role="alert">{preview.error}</p>}
      {preview?.url && kind === 'video' && <video controls playsInline preload="metadata"
        src={preview.url} aria-label="검토용 60초 데이터 뉴스" />}
      {preview?.url && kind === 'journal' && <a className="outline work-start" href={preview.url}
        target="_blank" rel="noreferrer">검토용 뉴스저널 PDF 열기</a>}
    </>}
  </section>
}
