import { useEffect, useMemo, useRef } from 'react'
import { init, use } from 'echarts/core'
import type { EChartsCoreOption } from 'echarts/core'
import { BarChart, BoxplotChart, CustomChart, HeatmapChart, LineChart, ScatterChart } from 'echarts/charts'
import type { CustomSeriesOption } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent, VisualMapComponent, AriaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { amount, number, type Metric, type Row } from './data'

use([BarChart, BoxplotChart, CustomChart, HeatmapChart, LineChart, ScatterChart, GridComponent,
  LegendComponent, TooltipComponent, VisualMapComponent, AriaComponent, CanvasRenderer])

export const chartNames = {
  bar: '지역 비교', line: '연도별 추이', stack: '유형 구성', hist: '분포', box: '분포 요약',
  scatter: '인구와 공급', heat: '지역·연도', change: '첫해·마지막 해', area: '기간별 영역 차트',
} as const
export type ChartKind = keyof typeof chartNames

const colors = ['#008e77', '#347fc3', '#e3ad43', '#a07ab8', '#3caaa9', '#5972aa', '#88a53b']
const base = {
  color: colors, animationDuration: 200, aria: { enabled: true },
  textStyle: { fontFamily: 'Malgun Gothic, sans-serif', color: '#223548' },
  tooltip: { trigger: 'axis', renderMode: 'richText' },
  grid: { left: 84, right: 24, top: 34, bottom: 48 },
}
const cat = (data: Array<string | number>) => ({ type: 'category', data })
const axis = { type: 'value', axisLabel: { formatter: (value: number) => number(value, value % 1 ? 2 : 0) } }
const latestYear = (rows: Row[]) => Math.max(...rows.map(row => row.year))
const yearsOf = (rows: Row[]) => [...new Set(rows.map(row => row.year))]
const regionsOf = (rows: Row[]) => [...new Set(rows.map(row => row.region))]
const quantile = (samples: number[], q: number) => {
  const pos = (samples.length - 1) * q
  const lower = Math.floor(pos)
  return samples[lower] + (samples[Math.ceil(pos)] - samples[lower]) * (pos - lower)
}

function build(rows: Row[], metric: Metric, kind: ChartKind): EChartsCoreOption {
  const value = (row: Row) => amount(row, metric)
  const latest = rows.filter(row => row.year === latestYear(rows))
  const years = yearsOf(rows)
  const regions = regionsOf(rows)

  switch (kind) {
    case 'area':
      return { ...base, xAxis: cat(years), yAxis: axis, series: [{ name: '선택 지역 합산', type: 'line', areaStyle: {}, data: years.map(year => {
        const selected = rows.filter(row => row.year === year)
        const count = selected.reduce((sum, row) => sum + row.facility_count, 0)
        const population = selected.reduce((sum, row) => sum + row.population, 0)
        return metric === 'count' ? count : Number((count * 100000 / population).toFixed(8))
      }) }] }
    case 'line':
      return { ...base, xAxis: cat(years), yAxis: axis, series: regions.map(region => ({
        name: region, type: 'line', data: years.map(year => {
          const row = rows.find(item => item.region === region && item.year === year)
          return row ? value(row) : null
        }),
      })) }
    case 'stack': {
      const group = [...new Set(latest.filter(row => row.category_code !== '00').map(row => row.category))]
      return { ...base, legend: { type: 'scroll' }, grid: { ...base.grid, top: 52 },
        xAxis: cat(regions), yAxis: axis, series: group.map(name => ({
          name, type: 'bar', stack: 'types', data: regions.map(region => {
            const row = latest.find(item => item.category === name && item.region === region)
            return row ? value(row) : null
          }),
        })) }
    }
    case 'hist': {
      const values = latest.map(value)
      const low = Math.min(...values)
      const high = Math.max(...values)
      const step = high === low ? 1 : (high - low) / 5
      const bins = Array.from({ length: high === low ? 1 : 5 }, () => 0)
      values.forEach(v => { bins[Math.min(bins.length - 1, Math.floor((v - low) / step))] += 1 })
      const labels = bins.map((_, i) => number(low + i * step, metric === 'rate' ? 2 : 0))
      return { ...base, xAxis: { ...cat(labels), name: '구간 시작값', nameLocation: 'middle', nameGap: 30 },
        yAxis: { ...axis, minInterval: 1 }, series: [{ name: '시·도 수', type: 'bar', data: bins }] }
    }
    case 'box':
      return { ...base, xAxis: cat(years), yAxis: axis, series: [{ type: 'boxplot', data: years.map(year => {
        const samples = rows.filter(row => row.year === year).map(value).sort((a, b) => a - b)
        return [samples[0], quantile(samples, .25), quantile(samples, .5), quantile(samples, .75), samples[samples.length - 1]]
      }) }] }
    case 'scatter':
      return { ...base, tooltip: { trigger: 'item', renderMode: 'richText' },
        xAxis: { ...axis, name: '주민등록 인구', nameLocation: 'middle', nameGap: 30 },
        yAxis: axis, series: [{ name: '인구와 공급량', type: 'scatter',
          data: latest.map(row => ({ name: row.region, value: [row.population, value(row)] })) }] }
    case 'heat':
      return { ...base, xAxis: cat(years), yAxis: cat(regions),
        grid: { ...base.grid, right: 70 },
        tooltip: { trigger: 'item', renderMode: 'richText' },
        visualMap: { min: 0, max: Math.max(1, ...rows.map(value)), right: 0, top: 24, calculable: false,
          inRange: { color: ['#e9f5f1', '#009881', '#023c38'] } },
        series: [{ type: 'heatmap', data: rows.map(row =>
          [years.indexOf(row.year), regions.indexOf(row.region), value(row)]) }] }
    case 'change': {
      const first = years[0]
      const last = years[years.length - 1]
      const renderItem: NonNullable<CustomSeriesOption['renderItem']> = (_params, api) => {
        const start = api.coord([api.value(1), api.value(0)])
        const end = api.coord([api.value(2), api.value(0)])
        return { type: 'group', children: [
          { type: 'line', shape: { x1: start[0], y1: start[1], x2: end[0], y2: end[1] },
            style: { stroke: '#9cafa9', lineWidth: 2 } },
          { type: 'circle', shape: { cx: start[0], cy: start[1], r: 6 },
            style: { fill: '#fff', stroke: '#347fc3', lineWidth: 2 } },
          { type: 'circle', shape: { cx: end[0], cy: end[1], r: 5 }, style: { fill: '#008e77' } },
        ] }
      }
      return { ...base, xAxis: axis, yAxis: cat(regions),
        tooltip: { trigger: 'item', renderMode: 'richText' },
        series: [{ name: String(first) + '년(빈 점) → ' + String(last) + '년(채운 점)', type: 'custom', renderItem,
          dimensions: ['시·도', String(first), String(last)], encode: { x: [1, 2], y: 0, tooltip: [1, 2] },
          data: regions.flatMap((region, index) => {
            const start = rows.find(row => row.year === first && row.region === region)
            const end = rows.find(row => row.year === last && row.region === region)
            return start && end ? [{ name: region, value: [index, value(start), value(end)] }] : []
          }) }] }
    }
    case 'bar': {
      const sorted = [...latest].sort((a, b) => value(a) - value(b))
      return { ...base, xAxis: axis, yAxis: cat(sorted.map(row => row.region)),
        series: [{ type: 'bar', barMaxWidth: 24, data: sorted.map(value) }] }
    }
  }
}

export function Chart({ rows, metric, kind }: { rows: Row[]; metric: Metric; kind: ChartKind }) {
  const node = useRef<HTMLDivElement>(null)
  const usable = rows.length > 0 && (kind !== 'change' || yearsOf(rows).length > 1)
  const option = useMemo(() => usable ? build(rows, metric, kind) : null, [rows, metric, kind, usable])
  useEffect(() => {
    if (!node.current || !option) return
    const element = node.current
    const chart = init(element)
    chart.setOption(option)
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(element)
    return () => { observer.disconnect(); chart.dispose() }
  }, [option])

  if (!usable) return <p className="chart-empty">{rows.length ? '두 시점을 비교하려면 2개 연도 이상을 선택하세요.' : '표시할 데이터가 없습니다.'}</p>
  return <div className="chart-canvas" ref={node} role="img" aria-label={chartNames[kind] + ' 차트. 아래 표에서 동일 자료를 확인할 수 있습니다.'} />
}
