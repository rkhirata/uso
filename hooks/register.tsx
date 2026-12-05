import type { EngineInterface, Register } from 'claude-code'

// Weather bands, by percent of the context window used.
const FORECAST = [
  { upTo: 25, color: '#f5b301' },
  { upTo: 50, color: '#22d3ee' },
  { upTo: 75, color: '#60a5fa' },
  { upTo: 90, color: '#c084fc' },
  { upTo: Infinity, color: '#f87171' },
]

const GREEN = '#34c759'
const AMBER = '#f5b301'
const RED = '#f87171'
const PURPLE = '#a78bfa'
const CYAN = '#22d3ee'
const TEXT = '#f2f2f2'
const MUTED = '#9aa0a6'
const PILL_BG = '#1b1e26'

// Under this much time left, the cache pill turns red.
const CACHE_WARN_MS = 5 * 60_000
const TICK_MS = 30_000
const PX_PER_COLUMN = 7.5
const PILL_H = 22
const BAND_H = 22
const GAP = 8

// The cache's mark in the text line under the prompt.
const CACHE_ICON = '⚡'

const MODES = ['above', 'below', 'both', 'off'] as const
type Mode = (typeof MODES)[number]

type Limit = { kind: string; percentUsed: number; resetsAt?: string }
type Item =
  | { kind: 'icon'; name: 'sun' | 'gauge' | 'calendar' | 'bolt' | 'clock' | 'dollar'; color: string }
  | { kind: 'text'; text: string; color: string; bold?: boolean }
  | { kind: 'trend'; isUp: boolean }
  | { kind: 'divider' }
type Pill = { color: string; items: Item[] }
type Layout = { size: boolean; trend: boolean; week: boolean; cache: boolean; cost: boolean }

let tokens = 0
let windowSize = 0
let percent = 0
let delta = 0
let limits: Limit[] = []
let costUsd: number | undefined
// This session's prompt cache, as the engine reports it: absent before the first response.
let cache: { isWarm: boolean; expiresAt?: number } | undefined
let hasReading = false
let isTicking = false
let columns = 80
// above: the pills over the prompt; below: one line of text under it; both; off.
let mode: Mode = 'below'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)

    const saved = await $.store.get('mode')
    mode = MODES.find(m => m === saved) ?? 'below'

    // Versions up to 0.5.0 kept the last turn's time here, shared by every session.
    await $.store.delete('lastTurnAt')

    await $.command.register({
      name: 'weather',
      description: 'Where the weather band shows: above, below, both or off',
    })
    await takeReading($)

    if (!isTicking) {
      isTicking = true
      $.clock.every(TICK_MS, async () => {
        await takeReading($)
      })
    }

    return result
  })

  // The engine pushes fresh figures after each main-thread turn and when a limit moves.
  on('session.measure', async ($, e, next) => {
    const result = await next(e)
    await takeReading($)

    return result
  })

  on('command.run', { command: 'weather' }, async ($, e) => {
    const asked = e.args.trim().toLowerCase()
    const picked = MODES.find(m => m === asked)

    if (!picked) {
      return { text: `Weather band: ${mode}. Use /weather above, below, both or off.` }
    }

    mode = picked
    await $.store.set('mode', mode)
    await takeReading($)

    return { text: `Weather band: ${mode}.` }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    columns = e.props.bodyColumns ?? columns

    // The Svg element is the desktop's; other surfaces keep the engine's own band.
    if (!showsAbove() || e.props.hasSurvey || !hasReading || e.surface !== 'desktop') {
      return next(e)
    }

    const now = await $.clock.now()
    const drawing = fit(columns * PX_PER_COLUMN, now, 1)
    const { Box, Svg } = $.ui.resolve(e)

    return (
      <Box width="100%" justifyContent="center">
        <Svg source={drawing.source} alt={drawing.alt} width={drawing.width} height={BAND_H} />
      </Box>
    )
  })

}

function showsAbove(): boolean {
  return mode === 'above' || mode === 'both'
}

function showsBelow(): boolean {
  return mode === 'below' || mode === 'both'
}

// One plain line for the status row under the prompt, always the same wording:
// 🧠 25% 246k  ⏳ 32% 1h12  📅 28% 2d13h  ⚡1h00  🪙 $2.99
function statusLine(now: number): string {
  const limitText = (icon: string, kind: string) => {
    const limit = limits.find(l => l.kind === kind)

    if (!limit) {
      return ''
    }

    const reset = countdown(limit.resetsAt, now)

    return `${icon} ${Math.round(limit.percentUsed)}%${reset ? ` ${reset}` : ''}`
  }

  const left = cacheLeft(now)
  const cacheText = left === undefined ? '' : `${CACHE_ICON}${left > 0 ? clock(left) : 'cold'}`
  const cost = costUsd !== undefined ? `🪙 $${costUsd.toFixed(2)}` : ''

  return [`🧠 ${percent}% ${short(tokens)}`, limitText('⏳', 'five_hour'), limitText('📅', 'seven_day'), cacheText, cost]
    .filter(Boolean)
    .join('  ')
}

// Milliseconds until this session's prompt cache expires: 0 once it is cold,
// undefined before the first response has cached anything.
function cacheLeft(now: number): number | undefined {
  if (!cache) {
    return undefined
  }

  if (!cache.isWarm || cache.expiresAt === undefined) {
    return 0
  }

  return Math.max(0, cache.expiresAt - now)
}

async function takeReading($: EngineInterface) {
  try {
    const usage = await $.session.usage()
    const context = usage.context

    if (context && context.window) {
      const next = context.tokens ?? 0

      if (hasReading && next !== tokens && tokens > 0) {
        delta = next - tokens
      }

      tokens = next
      windowSize = context.window
      percent = Math.round(context.percent ?? (tokens / context.window) * 100)
      hasReading = true
    }

    limits = usage.rateLimits ?? []
    costUsd = usage.cost?.usd
    cache = usage.promptCache
    $.ui.status(hasReading && showsBelow() ? statusLine(await $.clock.now()) : undefined)
    $.ui.invalidate('ui.render')
  } catch {
    // No reading this time; the band keeps the last one.
  }
}

// Richest layout that fits `budget` pixels, then the next one down.
function fit(budget: number, now: number, scale: number) {
  const layouts: Layout[] = [
    { size: true, trend: true, week: true, cache: true, cost: true },
    { size: true, trend: true, week: true, cache: true, cost: false },
    { size: true, trend: true, week: true, cache: false, cost: false },
    { size: true, trend: false, week: true, cache: false, cost: false },
    { size: false, trend: false, week: true, cache: false, cost: false },
    { size: false, trend: false, week: false, cache: false, cost: false },
  ]
  const drawings = layouts.map(l => draw(build(now, l)))

  return drawings.find(d => d.width * scale <= budget) ?? drawings[drawings.length - 1]!
}

function build(now: number, layout: Layout): Pill[] {
  const forecast = FORECAST.find(f => percent < f.upTo) ?? FORECAST[FORECAST.length - 1]!
  const pills: Pill[] = []

  const ctx: Item[] = [
    { kind: 'icon', name: 'sun', color: forecast.color },
    { kind: 'text', text: `${percent}%`, color: TEXT, bold: true },
  ]
  if (layout.size) {
    ctx.push({ kind: 'text', text: `${short(tokens)}/${short(windowSize)}`, color: MUTED })
  }
  if (layout.trend && delta !== 0) {
    ctx.push({ kind: 'divider' }, { kind: 'trend', isUp: delta > 0 })
    ctx.push({ kind: 'text', text: `${delta > 0 ? '+' : '-'}${short(Math.abs(delta))}`, color: MUTED })
  }
  pills.push({ color: forecast.color, items: ctx })

  const five = limits.find(l => l.kind === 'five_hour')
  if (five) {
    pills.push(limitPill('5h', five, now, GREEN, 'gauge'))
  }

  const seven = limits.find(l => l.kind === 'seven_day')
  if (layout.week && seven) {
    pills.push(limitPill('7d', seven, now, PURPLE, 'calendar'))
  }

  const left = cacheLeft(now)
  if (layout.cache && left !== undefined) {
    const color = left > CACHE_WARN_MS ? CYAN : RED
    pills.push({
      color,
      items: [
        { kind: 'icon', name: 'bolt', color },
        { kind: 'text', text: left > 0 ? clock(left) : 'cold', color: TEXT, bold: true },
      ],
    })
  }

  if (layout.cost && costUsd !== undefined) {
    pills.push({
      color: AMBER,
      items: [
        { kind: 'icon', name: 'dollar', color: AMBER },
        { kind: 'text', text: costUsd.toFixed(2), color: TEXT, bold: true },
      ],
    })
  }

  return pills
}

function limitPill(label: string, limit: Limit, now: number, color: string, icon: 'gauge' | 'calendar'): Pill {
  const used = Math.min(100, Math.max(0, limit.percentUsed))
  const level = used < 70 ? TEXT : used < 90 ? AMBER : RED
  const items: Item[] = [
    { kind: 'icon', name: icon, color },
    { kind: 'text', text: label, color: MUTED },
    { kind: 'text', text: `${Math.round(used)}%`, color: level, bold: true },
  ]

  const reset = countdown(limit.resetsAt, now)
  if (reset) {
    items.push({ kind: 'divider' }, { kind: 'icon', name: 'clock', color }, { kind: 'text', text: reset, color: MUTED })
  }

  return { color, items }
}

function itemWidth(item: Item): number {
  switch (item.kind) {
    case 'icon': return 14
    case 'text': return Math.ceil(item.text.length * (item.bold ? 7.9 : 7.2))
    case 'trend': return 8
    case 'divider': return 1
  }
}

// Each pill: 10px padding, the items 6px apart, a 8px gap to the next pill.
function draw(pills: Pill[]) {
  const parts: string[] = []
  let x = 1

  for (const pill of pills) {
    const inner = pill.items.reduce((sum, it, i) => sum + itemWidth(it) + (i > 0 ? 6 : 0), 0)
    const w = inner + 20
    const y = (BAND_H - PILL_H) / 2

    parts.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${PILL_H}" rx="${PILL_H / 2}" fill="${PILL_BG}" stroke="${pill.color}" stroke-opacity="0.75"/>`,
    )

    let cx = x + 10
    pill.items.forEach((it, i) => {
      if (i > 0) {
        cx += 6
      }
      parts.push(drawItem(it, cx, BAND_H / 2))
      cx += itemWidth(it)
    })

    x += w + GAP
  }

  const width = Math.max(1, x - GAP + 1)
  const source =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${BAND_H}" viewBox="0 0 ${width} ${BAND_H}" ` +
    `font-family="Segoe UI, system-ui, -apple-system, sans-serif" font-size="13">` +
    parts.join('') +
    `</svg>`
  const alt = `Context ${percent}% used` + limits.map(l => `, ${l.kind} ${Math.round(l.percentUsed)}%`).join('')

  return { source, alt, width }
}

function drawItem(it: Item, x: number, cy: number): string {
  switch (it.kind) {
    case 'text':
      return `<text x="${x}" y="${cy + 4.5}" fill="${it.color}" font-weight="${it.bold ? 700 : 400}">${it.text}</text>`
    case 'divider':
      return `<line x1="${x + 0.5}" y1="${cy - 7}" x2="${x + 0.5}" y2="${cy + 7}" stroke="#ffffff" stroke-opacity="0.22"/>`
    case 'trend': {
      const d = it.isUp ? `M${x},${cy + 3.5} L${x + 4},${cy - 3.5} L${x + 8},${cy + 3.5} Z` : `M${x},${cy - 3.5} L${x + 4},${cy + 3.5} L${x + 8},${cy - 3.5} Z`
      return `<path d="${d}" fill="${MUTED}"/>`
    }
    case 'icon':
      return icon(it.name, x, cy, it.color)
  }
}

// 14px line icons, drawn around (x, cy).
function icon(name: string, x: number, cy: number, color: string): string {
  const y = cy - 7
  const g = (body: string) => `<g transform="translate(${x},${y})" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</g>`

  switch (name) {
    case 'sun':
      return g(
        `<circle cx="7" cy="7" r="2.6"/>` +
          [0, 45, 90, 135, 180, 225, 270, 315]
            .map(a => `<line x1="7" y1="1" x2="7" y2="2.4" transform="rotate(${a} 7 7)"/>`)
            .join(''),
      )
    case 'gauge':
      return g(`<path d="M1.5 10.5 A5.5 5.5 0 1 1 12.5 10.5"/><line x1="7" y1="8" x2="9.6" y2="4.8"/>`)
    case 'calendar':
      return g(`<rect x="1.5" y="2.5" width="11" height="10" rx="2"/><line x1="1.5" y1="6" x2="12.5" y2="6"/><line x1="4.5" y1="1" x2="4.5" y2="3.8"/><line x1="9.5" y1="1" x2="9.5" y2="3.8"/>`)
    case 'bolt':
      return g(`<path d="M8 1 L3 8 H7 L6 13 L11 6 H7 Z"/>`)
    case 'clock':
      return g(`<circle cx="7" cy="7" r="5.5"/><polyline points="7,4 7,7 9,8.5"/>`)
    default:
      return `<text x="${x + 3}" y="${cy + 4.5}" fill="${color}" font-weight="700">$</text>`
  }
}

function countdown(resetsAt: string | undefined, now: number): string {
  if (!resetsAt) {
    return ''
  }

  const ms = Date.parse(resetsAt) - now
  if (!(ms > 0)) {
    return ''
  }

  const minutes = Math.floor(ms / 60000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60

  if (days > 0) return `${days}d${hours}h`
  if (hours > 0) return `${hours}h${String(mins).padStart(2, '0')}`

  return `${mins}m`
}

function clock(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60000))

  if (minutes >= 60) return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`

  return `${minutes} min`
}

function short(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`

  return String(n)
}
