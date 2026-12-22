import { useEffect, useState } from 'react'

export async function platformRequest<T>(path: string, options: {
  key?: string; method?: string; body?: object; signal?: AbortSignal
} = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (options.key) headers.Authorization = 'Bearer ' + options.key
  if (options.body) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api' + path, {
    method: options.method, headers, body: options.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store', signal: options.signal,
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    const detail = typeof body.detail === 'string' ? body.detail : body.detail?.[0]?.msg
    throw new Error(detail ?? '요청을 처리할 수 없습니다.')
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}

export function useLoad<T>(path: string | null, key?: string, revision = 0) {
  const [result, setResult] = useState<{ path: string; key?: string; revision: number; data?: T; error?: string }>()
  useEffect(() => {
    if (!path) return
    const request = new AbortController()
    platformRequest<T>(path, { key, signal: request.signal }).then(data => {
      setResult({ path, key, revision, data })
    }).catch(failure => {
      if (!request.signal.aborted) setResult({ path, key, revision, error: failure.message })
    })
    return () => request.abort()
  }, [path, key, revision])
  const current = result?.path === path && result.key === key && result.revision === revision ? result : undefined
  return { data: current?.data, error: current?.error, loading: Boolean(path && !current) }
}

export type Event = 'home_view' | 'category_view' | 'investigation_view' | 'analysis_view' | 'article_read' | 'source_open'

export function recordEvent(event: Event) {
  void fetch('/api/workspace/activity', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event }), keepalive: true,
  }).catch(() => {})
}

export function articlePath(slug: string) {
  return '/article?' + new URLSearchParams({ slug })
}
