import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, Register } from 'claude-code'

import type { RadarProject, RadarSession, RadarState, RadarStatus } from '../types'
import { pickLang, STRINGS } from './i18n'
import type { Strings } from './i18n'

type $T = EngineInterface

const PANE = 'project-radar'
const BOARD = 'project-radar-board'
const STORE_KEY = 'statuses'
const LANG_KEY = 'lang'
const MODEL = 'haiku'
const REFRESH_MS = 2 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000
const SESSIONS_SERVER = 'ccd_session_mgmt'

const projects = atom({ plugin: 'project-radar', key: 'projects' } as const, [], { shape: 'projects-3' })
const statuses = atom({ plugin: 'project-radar', key: 'statuses' } as const, {}, { shape: 'statuses-1' })
const analyzing = atom({ plugin: 'project-radar', key: 'analyzing' } as const, [], { shape: 'analyzing-1' })
const scannedAt = atom({ plugin: 'project-radar', key: 'scannedAt' } as const, 0, { shape: 'scanned-1' })
const expanded = atom({ plugin: 'project-radar', key: 'expanded' } as const, [], { shape: 'expanded-1' })
const collapsedGroups = atom({ plugin: 'project-radar', key: 'collapsedGroups' } as const, [], {
  shape: 'groups-1',
})
const lang = atom({ plugin: 'project-radar', key: 'lang' } as const, '', { shape: 'lang-1' })
const demo = atom({ plugin: 'project-radar', key: 'demo' } as const, false, { shape: 'demo-1' })
const DEMO_KEY = 'demo'

// ---------------------------------------------------------------- states

const STATES: RadarState[] = ['action', 'failed', 'next_input', 'in_progress', 'stage_done', 'done']
type Column = RadarState | 'unknown'
const COLUMNS: Column[] = ['action', 'failed', 'next_input', 'in_progress', 'stage_done', 'unknown', 'done']

const LOOK: Record<Column, { glyph: string; color: string; rank: number }> = {
  action: { glyph: '❗', color: '#f43f5e', rank: 0 },
  failed: { glyph: '✖', color: '#dc2626', rank: 0 },
  next_input: { glyph: '➜', color: '#8b5cf6', rank: 1 },
  in_progress: { glyph: '◐', color: '#3b82f6', rank: 2 },
  stage_done: { glyph: '✔', color: '#16a34a', rank: 3 },
  unknown: { glyph: '?', color: '#9ca3af', rank: 4 },
  done: { glyph: '■', color: '#9ca3af', rank: 5 },
}

const LIVE_COLOR: Record<string, string> = {
  needs_input: '#f43f5e',
  failed: '#dc2626',
  working: '#3b82f6',
  unread: '#f59e0b',
}

/** 0.1 版存的状态名换成新的。 */
const normalize = (s: RadarStatus): RadarStatus => {
  const old = s.state as string
  const state: RadarState =
    old === 'needs_me' ? 'action' : old === 'blocked' ? 'failed' : STATES.includes(s.state) ? s.state : 'in_progress'
  return { ...s, state }
}

// ---------------------------------------------------------------- helpers

/** ~/.claude/projects 用的目录名：路径里非字母数字的字符都换成 '-'。 */
const keyOf = (cwd: string) => cwd.replace(/[^a-zA-Z0-9]/g, '-')

const home = async ($: $T) =>
  ((await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? '').replace(/\\/g, '/')

const fieldRe = (field: string) => new RegExp(`"${field}":"((?:[^"\\\\]|\\\\.)*)"`, 'g')

const unquote = (raw: string) => {
  try {
    return JSON.parse(`"${raw}"`) as string
  } catch {
    return raw
  }
}

/** 在一段 JSONL 文本里找某个字符串字段最后一次出现的值。 */
const lastField = (text: string, field: string): string | undefined => {
  const re = fieldRe(field)
  let found: string | undefined
  for (let m = re.exec(text); m; m = re.exec(text)) found = m[1]
  return found === undefined ? undefined : unquote(found)
}

const firstField = (text: string, field: string): string | undefined => {
  const m = fieldRe(field).exec(text)
  return m ? unquote(m[1] ?? '') : undefined
}

const tail = async ($: $T, path: string, size: number, bytes: number) => {
  const offset = Math.max(0, size - bytes)
  return $.fs.read(path, { offset, length: size - offset })
}

const ago = (L: Strings, ms: number) => {
  const d = ms / DAY
  if (d < 1 / 24) return L.ago('min', Math.max(1, Math.round(ms / 60000)))
  if (d < 1) return L.ago('h', Math.round(ms / 3600000))
  if (d < 60) return L.ago('d', Math.round(d))
  return L.ago('mo', Math.round(d / 30))
}

const AGE_COLORS = ['#22c55e', '#84cc16', '#eab308', '#f97316', '#ef4444'] as const

const ageColor = (ms: number) => {
  const d = ms / DAY
  if (d <= 1) return AGE_COLORS[0] // 绿：今天/昨天
  if (d <= 3) return AGE_COLORS[1] // 黄绿
  if (d <= 7) return AGE_COLORS[2] // 黄：一周内
  if (d <= 14) return AGE_COLORS[3] // 橙：两周内
  return AGE_COLORS[4] // 红：两周以上没动
}

const ymd = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const toggle = (list: string[], key: string) =>
  list.includes(key) ? list.filter(k => k !== key) : [...list, key]

// ---------------------------------------------------------------- desktop sessions

type SessionRow = {
  sessionId?: string
  title?: string
  cwd?: string
  link?: string
  state?: string
  isRunning?: boolean
  isArchived?: boolean
  lastActivityAt?: string
}

const mcpJson = (result: unknown): unknown => {
  const blocks = (result as { content?: { type: string; text?: string }[] })?.content ?? []
  const text = blocks.find(b => b.type === 'text')?.text
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * The desktop app's sessions by project key, newest first wins. Only the desktop
 * app has this server; elsewhere the map is empty and no link is drawn.
 */
const desktopSessions = async ($: $T) => {
  const rows: SessionRow[] = []
  const listed = await $.mcp.call(SESSIONS_SERVER, 'list_sessions', { limit: 200 }).catch(() => undefined)
  const list = mcpJson(listed)
  if (Array.isArray(list)) rows.push(...(list as SessionRow[]))
  const self = mcpJson(await $.mcp.call(SESSIONS_SERVER, 'get_session', { session_id: 'self' }).catch(() => undefined))
  const selfId = self && typeof self === 'object' ? (self as SessionRow).sessionId : undefined
  if (self && typeof self === 'object') rows.push(self as SessionRow)

  const byKey = new Map<string, RadarSession & { at: number }>()
  for (const row of rows) {
    if (!row.cwd || !row.sessionId || row.isArchived) continue
    const key = keyOf(row.cwd)
    const at = row.lastActivityAt ? Date.parse(row.lastActivityAt) : 0
    const had = byKey.get(key)
    if (had && had.at >= at) continue
    byKey.set(key, {
      id: row.sessionId,
      title: row.title ?? '',
      link: row.link,
      state: row.state,
      isRunning: row.isRunning,
      isSelf: row.sessionId === selfId,
      at,
    })
  }
  return byKey
}

// ---------------------------------------------------------------- scanning

// 文件没变就不重读：key -> 上次读到的 mtime 和结果
const cache = new Map<string, { mtime: number; count: number; project: RadarProject }>()

/** 项目建立时间：所有会话记录里最早的 timestamp。 */
const createdAt = async ($: $T, path: string, files: { name: string; mtimeMs: number }[]) => {
  let earliest = Math.min(...files.map(f => f.mtimeMs))
  for (const f of files) {
    const head = await $.fs.read(`${path}/${f.name}`, { length: 16384 }).catch(() => '')
    const stamp = firstField(head, 'timestamp')
    const ms = stamp ? Date.parse(stamp) : NaN
    if (!Number.isNaN(ms) && ms < earliest) earliest = ms
  }
  return earliest
}

const scan = async ($: $T) => {
  const root = `${await home($)}/.claude/projects`
  const [dirs, live] = await Promise.all([$.fs.list(root).catch(() => []), desktopSessions($)])
  const found: RadarProject[] = []

  for (const dir of dirs) {
    if (dir.kind !== 'dir') continue
    const path = `${root}/${dir.name}`
    const files = (await $.fs.list(path).catch(() => [])).filter(
      f => f.kind === 'file' && f.name.endsWith('.jsonl'),
    )
    const newest = [...files].sort((a, b) => b.mtimeMs - a.mtimeMs)[0]
    if (!newest) continue
    const s = live.get(dir.name)
    const session: RadarSession | undefined = s
      ? { id: s.id, title: s.title, link: s.link, state: s.state, isRunning: s.isRunning, isSelf: s.isSelf }
      : undefined
    const hit = cache.get(dir.name)
    if (hit && hit.mtime === newest.mtimeMs && hit.count === files.length) {
      found.push({ ...hit.project, session })
      continue
    }
    const transcript = `${path}/${newest.name}`
    const text = await tail($, transcript, newest.size, 96 * 1024).catch(() => '')
    const head = await $.fs.read(transcript, { length: 8192 }).catch(() => '')
    const cwd = lastField(text, 'cwd') ?? lastField(head, 'cwd') ?? dir.name
    const title =
      lastField(text, 'customTitle') ??
      lastField(head, 'customTitle') ??
      cwd.split(/[\\/]/).filter(Boolean).pop() ??
      dir.name
    const created =
      hit && hit.count === files.length ? hit.project.createdMs : await createdAt($, path, files)
    const project: RadarProject = {
      key: dir.name,
      cwd,
      title,
      createdMs: created,
      lastActiveMs: newest.mtimeMs,
      lastPrompt: lastField(text, 'lastPrompt') ?? '',
      sessions: files.length,
      transcript,
    }
    cache.set(dir.name, { mtime: newest.mtimeMs, count: files.length, project })
    found.push({ ...project, session })
  }

  await update($, projects, () => found)
  await update($, scannedAt, () => Date.now())
}

const readStored = async ($: $T) => {
  const raw = ((await $.store.get(STORE_KEY)) ?? {}) as Record<string, RadarStatus>
  const out: Record<string, RadarStatus> = {}
  for (const [k, v] of Object.entries(raw)) out[k] = normalize(v)
  return out
}

const loadStatuses = async ($: $T) => {
  const stored = await readStored($)
  await update($, statuses, () => stored)
}

const saveStatus = async ($: $T, key: string, status: RadarStatus | undefined) => {
  const stored = await readStored($)
  if (status) stored[key] = status
  else delete stored[key]
  await $.store.set(STORE_KEY, stored)
  await update($, statuses, () => ({ ...stored }))
}

const refresh = async ($: $T) => {
  await Promise.all([scan($), loadStatuses($)])
}

// ---------------------------------------------------------------- analysis

/** 从对话记录末尾挑出最后一条用户消息和最后一条 Claude 的回答。 */
const lastExchange = async ($: $T, transcript: string) => {
  const stat = await $.fs.stat(transcript).catch(() => undefined)
  if (!stat) return { prompt: '', answer: '' }
  const text = await tail($, transcript, stat.size, 1024 * 1024).catch(() => '')
  const lines = text.split('\n').slice(1).reverse()
  let prompt = ''
  let answer = ''
  for (const line of lines) {
    if (prompt && answer) break
    if (!line.startsWith('{"') || line.length > 400000) continue
    if (!answer && line.includes('"type":"assistant"')) {
      try {
        const row = JSON.parse(line)
        const parts = (row.message?.content ?? []) as { type: string; text?: string }[]
        const said = parts.filter(p => p.type === 'text' && p.text).map(p => p.text).join('\n')
        if (said.trim()) answer = said
      } catch {}
    } else if (!prompt && line.includes('"type":"user"')) {
      try {
        const row = JSON.parse(line)
        const content = row.message?.content
        const said =
          typeof content === 'string'
            ? content
            : Array.isArray(content)
              ? content
                  .filter((p: { type: string; text?: string }) => p.type === 'text' && p.text)
                  .map((p: { text: string }) => p.text)
                  .join('\n')
              : ''
        if (!row.isMeta && said.trim() && !said.trimStart().startsWith('<')) prompt = said
      } catch {}
    }
  }
  return { prompt, answer }
}

const AUTO_STATES = ['action', 'failed', 'next_input', 'in_progress', 'stage_done']

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['state', 'next_action', 'summary'],
  properties: {
    state: { type: 'string', enum: AUTO_STATES },
    next_action: { type: 'string' },
    summary: { type: 'string' },
  },
}

const classify = async (
  $: $T,
  ctx: { title: string; cwd: string; prompt: string; answer: string },
): Promise<RadarStatus | undefined> => {
  const prompt = `You help someone who runs many Claude Code projects at once keep track of them. Below is the latest exchange in one project.
Decide the project's current state and what this person must do next themselves.

Project: ${ctx.title}
Folder: ${ctx.cwd}

<user_last_message>
${ctx.prompt.slice(0, 3000)}
</user_last_message>

<claude_last_reply>
${ctx.answer.slice(-6000)}
</claude_last_reply>

Reply with JSON only: {"state": ..., "next_action": ..., "summary": ...}
- state, exactly one of:
  - "action": the current step waits on this person: answer a question, decide, approve, test or look at a result, run a command, supply an account or file
  - "failed": something failed or is stuck (unresolved error, experiment did not work, missing resources, waiting on someone outside)
  - "next_input": the current stage is finished and the next stage needs direction, requirements, data or material from this person
  - "in_progress": work is still going (e.g. a long job is running); the next step is mostly letting Claude continue, no special input needed
  - "stage_done": this stage is finished, there is no clear next stage, and nothing is needed from this person
- next_action: one concrete sentence (at most ~15 words) saying what this person should do next; may be empty for stage_done
- summary: one sentence (at most ~15 words) on where the project stands
Write next_action and summary in the same language as the conversation (Chinese conversation → Chinese).`

  const r = await $.model.complete({ model: MODEL, prompt, schema: SCHEMA, maxTokens: 400 })
  if (!r.isAnswered) return undefined
  try {
    const json = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))
    const state: RadarState = AUTO_STATES.includes(json.state) ? json.state : 'in_progress'
    return {
      state,
      nextAction: String(json.next_action ?? ''),
      summary: String(json.summary ?? ''),
      updatedAt: await $.clock.now(),
      source: 'auto',
    }
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------- shared actions

// the manifest's language option, set when the module registers
let configuredLanguage: unknown = 'auto'

const strings = async ($: $T): Promise<Strings> => {
  const chosen = (await read($, lang)) || ((await $.store.get(LANG_KEY)) as string | undefined)
  return STRINGS[pickLang(chosen || configuredLanguage)]
}

const analyzeProject = async ($: $T, project: RadarProject) => {
  if (await read($, demo)) return $.ui.toast((await strings($)).demoOnly)
  if ((await read($, analyzing)).includes(project.key)) return
  await update($, analyzing, list => [...list, project.key])
  try {
    const { prompt, answer } = await lastExchange($, project.transcript)
    const status = await classify($, {
      title: project.title,
      cwd: project.cwd,
      prompt: prompt || project.lastPrompt,
      answer,
    })
    if (status) await saveStatus($, project.key, status)
    else $.ui.toast((await strings($)).analyzeFailed(project.title))
  } finally {
    await update($, analyzing, list => list.filter(k => k !== project.key))
  }
}

const moveTo = async ($: $T, p: RadarProject, column: string, previous?: RadarStatus) => {
  if (await read($, demo)) return $.ui.toast((await strings($)).demoOnly)
  if (column === 'unknown') return saveStatus($, p.key, undefined)
  if (!STATES.includes(column as RadarState)) return
  return saveStatus($, p.key, {
    state: column as RadarState,
    nextAction: column === 'done' ? '' : (previous?.nextAction ?? ''),
    summary: previous?.summary ?? '',
    updatedAt: await $.clock.now(),
    source: 'manual',
  })
}

/** Language dropdown: 'auto' follows the plugin setting, then the system. */
const setLang = async ($: $T, value: string) => {
  const chosen = value === 'zh' || value === 'en' ? value : ''
  await $.store.set(LANG_KEY, chosen)
  await update($, lang, () => chosen)
}

const chosenLang = async ($: $T) =>
  (await read($, lang)) || ((await $.store.get(LANG_KEY)) as string | undefined) || 'auto'

/**
 * A press may run for 10 s at most, so long work (model calls, scans) starts on
 * a timer and the press returns at once; the panes redraw from state as it lands.
 */
const inBackground = ($: $T, work: () => Promise<unknown>) => {
  $.clock.after(0, () => void work().catch(() => {}))
}

/** Analyzes projects three at a time. */
const analyzeAll = async ($: $T, items: RadarProject[]) => {
  const queue = [...items]
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) await analyzeProject($, p)
  }
  await Promise.all([worker(), worker(), worker()])
}

const openList = async ($: $T) => $.ui.open({ id: PANE, title: (await strings($)).paneTitle })
const openBoard = async ($: $T) =>
  $.ui.open({ id: BOARD, title: (await strings($)).boardTitle, placement: 'full' })

/** Fictional projects for demo mode: screenshots and a first look, none of the user's own. */
const demoData = (lang: 'zh' | 'en', now: number) => {
  const H = 60 * 60 * 1000
  const zh = lang === 'zh'
  const rows: [string, string, string, RadarState | 'unknown', number, number, string, string, string?][] = [
    ['recipe', 'Recipe app', '菜谱 App', 'action', 2 * DAY, 9 * DAY,
      zh ? '选定引导页的配色方案（Claude 给了 3 套）' : 'Pick one of the 3 color themes Claude drafted for onboarding',
      zh ? '引导页和登录已完成，等你定配色' : 'Onboarding and sign-in built; waiting on a color theme', 'needs_input'],
    ['thesis', 'Thesis figures', '论文插图', 'action', 9 * DAY, 40 * DAY,
      zh ? '检查新的图 3，确认坐标轴标签' : 'Check the new Figure 3 and approve the axis labels',
      zh ? '图 1–4 已重绘为期刊格式' : 'Figures 1–4 redrawn in journal style'],
    ['drone', 'Drone log parser', '无人机日志解析', 'failed', 1 * DAY, 20 * DAY,
      zh ? 'GPU 显存不足，决定是否把 batch size 减半' : 'Training ran out of GPU memory; decide whether to halve the batch size',
      zh ? '解析器完成，模型训练在第 3 轮失败' : 'Parser done; model training failed at epoch 3', 'failed'],
    ['platformer', 'Indie platformer', '独立平台跳跃游戏', 'next_input', 4 * DAY, 35 * DAY,
      zh ? '第 1 关已完成，描述一下第 2 关的 Boss' : 'Level 1 is done; describe the boss for level 2',
      zh ? '角色移动、存档、第 1 关可玩' : 'Movement, saves and level 1 are playable', 'unread'],
    ['grant', 'Grant proposal', '基金申请书', 'next_input', 16 * DAY, 50 * DAY,
      zh ? '初稿完成，把评审意见发给 Claude 开始修改' : 'Draft done; paste the reviewer comments to start the revision',
      zh ? '六个章节初稿已完成' : 'All six sections drafted'],
    ['photos', 'Photo library dedupe', '照片库去重', 'in_progress', 0.3 * H, 3 * DAY,
      zh ? '正在给 4.8 万张照片算哈希（约剩 2 小时），暂不需要你' : 'Hashing 48k photos (about 2 h left); nothing needed from you',
      zh ? '已找到 3,120 组重复' : '3,120 duplicate groups found so far', 'working'],
    ['website', 'Personal website', '个人网站', 'stage_done', 6 * DAY, 25 * DAY, '',
      zh ? 'v2 已上线，Lighthouse 98 分' : 'v2 deployed; Lighthouse score 98'],
    ['taxes', 'Tax spreadsheet 2025', '2025 报税表', 'done', 30 * DAY, 60 * DAY, '',
      zh ? '已提交' : 'Filed'],
    ['old', 'Old experiments', '旧实验', 'unknown', 40 * DAY, 70 * DAY, '', ''],
  ]
  const list: RadarProject[] = []
  const known: Record<string, RadarStatus> = {}
  for (const [id, en, cn, state, idle, age, next, summary, live] of rows) {
    const key = `demo-${id}`
    list.push({
      key,
      cwd: `~/projects/${id}`,
      title: zh ? cn : en,
      createdMs: now - age,
      lastActiveMs: now - idle,
      lastPrompt: '',
      sessions: 1 + (id.length % 4),
      transcript: '',
      session: { id: key, title: zh ? cn : en, link: `demo:${id}`, state: live ?? 'idle' },
    })
    if (state !== 'unknown')
      known[key] = { state, nextAction: next, summary, updatedAt: now - idle, source: 'auto' }
  }
  return { list, known }
}

/** What both views read, worked out once per draw. */
const model = async ($: $T) => {
  const L = await strings($)
  const now = await $.clock.now()
  const isDemo = await read($, demo)
  let list = await read($, projects)
  let known: Record<string, RadarStatus> = {}
  if (isDemo) {
    const d = demoData(L === STRINGS.zh ? 'zh' : 'en', now)
    list = d.list
    known = d.known
  } else {
    for (const [k, v] of Object.entries(await read($, statuses))) known[k] = normalize(v)
  }
  const busy = isDemo ? [] : await read($, analyzing)
  const column = (p: RadarProject): Column => known[p.key]?.state ?? 'unknown'
  const byPriority = (a: RadarProject, b: RadarProject) => {
    const r = LOOK[column(a)].rank - LOOK[column(b)].rank
    if (r !== 0) return r
    // 要我处理的：放得越久越靠前；其他：最近的靠前
    return LOOK[column(a)].rank === 0 ? a.lastActiveMs - b.lastActiveMs : b.lastActiveMs - a.lastActiveMs
  }
  const count = (c: Column) => list.filter(p => column(p) === c).length
  return {
    L,
    isDemo,
    list,
    known,
    busy,
    now,
    column,
    byPriority,
    count,
    unknown: list.filter(p => !known[p.key]),
    overview: L.overview({
      total: list.length,
      mine: count('action') + count('failed'),
      next: count('next_input'),
      stale: list.filter(p => LOOK[column(p)].rank < 3 && now - p.lastActiveMs > 7 * DAY).length,
    }),
  }
}

/** Sends a line to a project's session in the desktop app: the phone's way to answer it. */
const sendToSession = async ($: $T, p: RadarProject, message: string) => {
  const L = await strings($)
  const text = message.trim()
  if (!text || !p.session) return
  if (await read($, demo)) return $.ui.toast(L.demoOnly)
  const r = await $.mcp
    .call(SESSIONS_SERVER, 'send_message', { session_id: p.session.id, message: text })
    .catch(() => undefined)
  const reply = (r as { content?: { type: string; text?: string }[]; isError?: boolean } | undefined)
  const said = reply?.content?.find(b => b.type === 'text')?.text ?? ''
  const how = /delivery:\s*(\w+)/.exec(said)?.[1] ?? (said.match(/delivered|queued|unconfirmed/)?.[0] ?? '')
  $.ui.toast(!reply || reply.isError || !how ? L.sendFailed(p.title) : L.sent(p.title, how))
  void scan($)
}

const setDemo = async ($: $T, on: boolean) => {
  await $.store.set(DEMO_KEY, on)
  await update($, demo, () => on)
}

/**
 * Opens the project's newest session in the desktop app: the claude:// link is
 * handed to the operating system, which gives it to the app. A pane may only
 * draw https: links, hence a button and not a Link.
 */
const openSession = async ($: $T, p: RadarProject) => {
  const link = p.session?.link
  if (!link) return
  if (await read($, demo)) return $.ui.toast((await strings($)).demoOnly)
  const { sysname } = await $.session.machine()
  const argv = /windows/i.test(sysname)
    ? ['explorer.exe', link]
    : /darwin/i.test(sysname)
      ? ['open', link]
      : ['xdg-open', link]
  await $.process.run(argv).catch(() => $.ui.toast(link))
}

// ---------------------------------------------------------------- drawing parts

type Ui = Pick<ElementTable<'desktop'>, 'Box' | 'Text' | 'Button' | 'Select' | 'Input'>
type Model = Awaited<ReturnType<typeof model>>

/** A soft fill of a color; the terminal draws none. */
const tint = (color: string, surface: string) => (surface === 'terminal' ? undefined : `${color}1f`)

const chip = (ui: Ui, text: string, color: string, surface: string) => (
  <ui.Text backgroundColor={tint(color, surface)} color={color} bold>
    {` ${text} `}
  </ui.Text>
)

/** Title, counts as chips, and the idle-color legend. */
const drawSummary = (ui: Ui, m: Model, surface: string, title: string) => {
  const { L } = m
  const counts = COLUMNS.map(c => ({ c, n: m.count(c) })).filter(x => x.n > 0)
  return (
    <ui.Box flexDirection="column" gap={1}>
      <ui.Text bold size="title">
        ◎ {title}
      </ui.Text>
      {m.isDemo ? <ui.Text>{chip(ui, `◆ ${L.demoChip}`, '#a855f7', surface)}</ui.Text> : null}
      <ui.Text dimColor>{m.overview}</ui.Text>
      <ui.Text>
        {counts.map(({ c, n }) => (
          <ui.Text>
            {chip(ui, `${LOOK[c].glyph} ${L.short[c]} ${n}`, LOOK[c].color, surface)}{' '}
          </ui.Text>
        ))}
      </ui.Text>
      <ui.Text size="footnote">
        <ui.Text dimColor>{L.ageLegend}</ui.Text>
        {AGE_COLORS.map((col, i) => (
          <ui.Text color={col}>● {L.ageSteps[i]}{'  '}</ui.Text>
        ))}
      </ui.Text>
    </ui.Box>
  )
}

/** The view switcher and the language dropdown, in a block of their own. */
const drawViewBlock = ($: $T, ui: Ui, L: Strings, view: 'list' | 'board', langValue: string) => (
  <ui.Box
    flexDirection="row"
    justifyContent="space-between"
    alignItems="center"
    flexWrap="wrap"
    gap={1}
    borderStyle="round"
    borderDimColor
    paddingX={1}
  >
    <ui.Box flexDirection="row" gap={1} alignItems="center">
      <ui.Text dimColor>{L.view}</ui.Text>
      <ui.Button key="view-list" variant={view === 'list' ? 'primary' : 'secondary'} label={`☰ ${L.list}`} onPress={() => openList($)} />
      <ui.Button key="view-board" variant={view === 'board' ? 'primary' : 'secondary'} label={`▦ ${L.board}`} onPress={() => openBoard($)} />
    </ui.Box>
    <ui.Select
      key="lang"
      label={L.langLabel}
      value={langValue}
      options={[
        { value: 'auto', label: `🌐 ${L.langAuto}` },
        { value: 'zh', label: '中文' },
        { value: 'en', label: 'English' },
      ]}
      onSelect={value => void setLang($, value)}
    />
  </ui.Box>
)

/** Refresh and analyze, for the actions row of either view. */
const drawActions = ($: $T, ui: Ui, m: Model) => [
  <ui.Button key="refresh" label={`⟳ ${m.L.refresh}`} onPress={() => inBackground($, () => refresh($))} />,
  m.busy.length > 0 ? (
    <ui.Button key="analyze-all" dimColor label={m.L.analyzingN(m.busy.length)} onPress={() => undefined} />
  ) : m.unknown.length > 0 ? (
    <ui.Button
      key="analyze-all"
      variant="primary"
      label={`✦ ${m.L.analyzeUnknown(m.unknown.length)}`}
      onPress={() => inBackground($, () => analyzeAll($, m.unknown))}
    />
  ) : null,
]

/**
 * A project's card: status and idle chips, title, the next step in a tinted box,
 * summary, and its buttons. `prefix` keys its elements apart between the views.
 */
const drawCard = (
  $: $T,
  ui: Ui,
  m: Model,
  p: RadarProject,
  surface: string,
  prefix: string,
  head?: unknown,
) => {
  const { L, known, busy, now } = m
  const s = known[p.key]
  const c = m.column(p)
  const look = LOOK[c]
  const isDone = c === 'done'
  const age = now - p.lastActiveMs
  const color = isDone ? LOOK.done.color : ageColor(age)
  const isBusy = busy.includes(p.key)
  const isOutdated = s && s.source === 'auto' && p.lastActiveMs - s.updatedAt > 30 * 60 * 1000
  const liveState = p.session?.state ?? ''
  const live = L.live[liveState]

  return (
    <ui.Box
      key={`${prefix}card-${p.key}`}
      flexDirection="column"
      gap={1}
      borderStyle="round"
      borderColor={color}
      paddingX={1}
      paddingY={surface === 'terminal' ? 0 : 1}
      marginBottom={1}
      width="100%"
    >
      {head ? (
        (head as never)
      ) : (
        <ui.Text bold color={color} strikethrough={isDone} maxLines={2}>
          {p.title}
        </ui.Text>
      )}
      <ui.Text size="footnote">
        {chip(ui, `${look.glyph} ${L.short[c]}${s?.source === 'manual' ? ' ✎' : ''}`, look.color, surface)}{' '}
        {chip(ui, ago(L, age), color, surface)}
        {live ? (
          <ui.Text color={LIVE_COLOR[liveState]}>
            {'  '}● {live}
          </ui.Text>
        ) : null}
        {isOutdated ? <ui.Text dimColor>{L.outdated}</ui.Text> : null}
      </ui.Text>
      {s?.nextAction ? (
        <ui.Box backgroundColor={tint(look.color, surface)} paddingX={1} flexDirection="column">
          <ui.Text size="caption" bold color={look.color}>
            {L.nextLabel.toUpperCase()}
          </ui.Text>
          <ui.Text maxLines={5}>{s.nextAction}</ui.Text>
        </ui.Box>
      ) : null}
      {s?.summary ? (
        <ui.Text dimColor size="footnote" maxLines={3}>
          {s.summary}
        </ui.Text>
      ) : null}
      {!s ? (
        <ui.Text dimColor size="footnote">
          {L.noStatus}
        </ui.Text>
      ) : null}
      <ui.Text dimColor size="caption" maxLines={1}>
        {L.createdOn(ymd(p.createdMs))} · {L.sessions(p.sessions)}
      </ui.Text>
      {p.session && !p.session.isSelf && !isDone ? (
        <ui.Input
          key={`${prefix}reply-${p.key}`}
          placeholder={L.replyPlaceholder}
          submitLabel={L.send}
          onSubmit={value => inBackground($, () => sendToSession($, p, value))}
        />
      ) : null}
      <ui.Box flexDirection="row" gap={1} flexWrap="wrap">
        {p.session?.link && surface !== 'mobile' ? (
          <ui.Button key={`${prefix}open-${p.key}`} variant="primary" label={L.openSession} onPress={() => openSession($, p)} />
        ) : null}
        {p.session && !p.session.isSelf && (liveState === 'needs_input' || c === 'action' || c === 'next_input') ? (
          <ui.Button
            key={`${prefix}continue-${p.key}`}
            label={L.continueLabel}
            onPress={() => inBackground($, () => sendToSession($, p, L.continueMessage))}
          />
        ) : null}
        <ui.Button
          key={`${prefix}analyze-${p.key}`}
          label={isBusy ? L.analyzing : `✦ ${L.analyze}`}
          dimColor={isBusy}
          onPress={() => (isBusy ? undefined : inBackground($, () => analyzeProject($, p)))}
        />
      </ui.Box>
      <ui.Select
        key={`${prefix}move-${p.key}`}
        value={c}
        options={COLUMNS.map(col => ({ value: col, label: `${LOOK[col].glyph} ${L.short[col]}` }))}
        onSelect={value => void moveTo($, p, value, s)}
      />
    </ui.Box>
  )
}

// ---------------------------------------------------------------- tools for Claude and other agents


/** Plain-text report of every project, for a model to read. */
const statusReport = async ($: $T, onlyMine: boolean) => {
  if ((await read($, projects)).length === 0) await refresh($)
  const m = await model($)
  const rows = [...m.list]
    .filter(p => !onlyMine || ['action', 'failed', 'next_input'].includes(m.column(p)))
    .sort(m.byPriority)
    .map(p => {
      const c = m.column(p)
      const s = m.known[p.key]
      const idle = ago(STRINGS.en, m.now - p.lastActiveMs)
      return [
        `${LOOK[c].glyph} [${c}] ${p.title}`,
        `  folder: ${p.cwd}`,
        `  last activity: ${idle}${p.session?.state ? ` · session: ${p.session.state}` : ''}`,
        s?.nextAction ? `  next step for the user: ${s.nextAction}` : '',
        s?.summary ? `  where it stands: ${s.summary}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    })
  const overview = STRINGS.en.overview({
    total: m.list.length,
    mine: m.count('action') + m.count('failed'),
    next: m.count('next_input'),
    stale: m.list.filter(p => LOOK[m.column(p)].rank < 3 && m.now - p.lastActiveMs > 7 * DAY).length,
  })
  return `${m.isDemo ? '(demo mode: fictional projects)\n' : ''}${overview}\n\n${rows.join('\n\n') || '(no projects)'}`
}

/** Finds a project by key, folder or title; none given means this session's own. */
const findProject = async ($: $T, query: string | undefined) => {
  if ((await read($, projects)).length === 0) await scan($)
  const list = await read($, projects)
  const q = (query ?? '').trim()
  if (!q) {
    const key = keyOf(await $.session.root())
    return list.find(p => p.key === key) ?? { key, cwd: await $.session.root(), title: '', createdMs: 0, lastActiveMs: 0, lastPrompt: '', sessions: 0, transcript: '' }
  }
  const lower = q.toLowerCase()
  return (
    list.find(p => p.key === q || keyOf(p.cwd) === keyOf(q)) ??
    list.find(p => p.title.toLowerCase() === lower) ??
    list.find(p => p.title.toLowerCase().includes(lower) || p.cwd.toLowerCase().includes(lower))
  )
}

const asText = (text: string) => ({ result: text, content: [{ type: 'text' as const, text }] })

// ---------------------------------------------------------------- the module

export const register: Register = (on, options) => {
  configuredLanguage = options.language
  // 本会话最后一次用户输入（模块变量即可，重载丢了也只是少一条上下文）
  let lastPrompt = ''

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const L = await strings($)
    await $.command.register({ name: 'radar', description: L.cmd.radar })
    await $.command.register({ name: 'radar-board', description: L.cmd.board })
    await $.command.register({ name: 'radar-note', description: L.cmd.note, argumentHint: L.cmd.noteHint })
    await $.command.register({ name: 'radar-done', description: L.cmd.done })
    await $.command.register({ name: 'radar-demo', description: L.cmd.demo })
    const demoStored = (await $.store.get(DEMO_KEY)) === true
    await update($, demo, () => demoStored)
    await $.tool.register({
      name: 'radar_status',
      title: 'Project Radar status',
      description:
        "List the user's Claude Code projects with each one's status (needs the user's action, failed, next stage needs input, in progress, stage done, finished, not analyzed), time since last activity, and the concrete next step the user has to take. Use it when the user asks what needs them, what they were working on, which projects are stuck or idle, or to pick what to do next.",
      searchHint: 'projects status dashboard what needs me idle stuck next step',
      whenToUse: 'The user asks which projects need them, what they were doing, or what to work on next',
      isReadOnly: true,
      inputSchema: {
        type: 'object',
        properties: {
          only_needs_me: {
            type: 'boolean',
            description: 'Only projects that need the user: action, failed, next_input. Default false.',
          },
        },
        additionalProperties: false,
      },
    })
    await $.tool.register({
      name: 'radar_set_status',
      title: 'Set a project status',
      description:
        "Record a project's status and the user's next step on the Project Radar. Call it when you finish a piece of work that leaves something for the user (a decision, a test, input for the next stage) so their dashboard shows it, or when the user asks to mark a project. state: action = waits on the user now; failed = failed or stuck; next_input = stage done, next stage needs the user's input; in_progress = still running; stage_done = done for now; done = project finished; unknown = clear the status.",
      searchHint: 'project status mark next step needs input dashboard radar',
      inputSchema: {
        type: 'object',
        properties: {
          project: {
            type: 'string',
            description: "The project's title, folder path or key; leave out for this session's own project.",
          },
          state: { type: 'string', enum: ['action', 'failed', 'next_input', 'in_progress', 'stage_done', 'done', 'unknown'] },
          next_action: { type: 'string', description: 'One concrete sentence: what the user should do next.' },
          summary: { type: 'string', description: 'One sentence: where the project stands.' },
        },
        required: ['state'],
        additionalProperties: false,
      },
    })
    await $.tool.register({
      name: 'radar_open',
      title: 'Open Project Radar',
      description:
        'Open the Project Radar pane for the user: view "list" (grouped, collapsible) or "board" (Trello-style columns by status). Optional language switches the UI: "zh", "en" or "auto" (system language).',
      searchHint: 'open project radar board list pane',
      inputSchema: {
        type: 'object',
        properties: {
          view: { type: 'string', enum: ['list', 'board'] },
          language: { type: 'string', enum: ['auto', 'zh', 'en'] },
        },
        additionalProperties: false,
      },
    })
    await $.tool.register({
      name: 'radar_demo',
      title: 'Project Radar demo mode',
      description:
        "Turn Project Radar's demo mode on or off. In demo mode the panes show fictional sample projects instead of the user's, for screenshots or a first look.",
      searchHint: 'project radar demo sample screenshot',
      inputSchema: {
        type: 'object',
        properties: { on: { type: 'boolean' } },
        required: ['on'],
        additionalProperties: false,
      },
    })
    await refresh($)
    $.clock.every(REFRESH_MS, () => void refresh($))
    void openList($)
    return started
  })

  on('command.run', { command: 'radar' }, async $ => {
    await refresh($)
    await openList($)
    return { text: (await strings($)).cmd.opened }
  })

  on('command.run', { command: 'radar-board' }, async $ => {
    await refresh($)
    await openBoard($)
    return { text: (await strings($)).cmd.boardOpened }
  })

  on('command.run', { command: 'radar-demo' }, async $ => {
    const L = await strings($)
    const isOn = !(await read($, demo))
    await setDemo($, isOn)
    await openList($)
    return { text: isOn ? L.demoOn : L.demoOff }
  })

  on('tool.run', { tool: 'mcp__project-radar__radar_status' }, async ($, e) => {
    const input = e as unknown as { only_needs_me?: boolean }
    return asText(await statusReport($, input.only_needs_me === true))
  })

  on('tool.run', { tool: 'mcp__project-radar__radar_set_status' }, async ($, e) => {
    const input = e as unknown as { project?: string; state: string; next_action?: string; summary?: string }
    const p = await findProject($, input.project)
    if (!p) return asText(`No project matches "${input.project}". Call radar_status to see the projects.`)
    if (input.state === 'unknown') {
      await saveStatus($, p.key, undefined)
      return asText(`Cleared the status of ${p.title || p.cwd}.`)
    }
    if (!STATES.includes(input.state as RadarState)) return asText(`Unknown state "${input.state}".`)
    await saveStatus($, p.key, {
      state: input.state as RadarState,
      nextAction: input.next_action ?? '',
      summary: input.summary ?? '',
      updatedAt: await $.clock.now(),
      source: 'manual',
    })
    return asText(`${p.title || p.cwd} is now ${input.state}${input.next_action ? `; next step: ${input.next_action}` : ''}.`)
  })

  on('tool.run', { tool: 'mcp__project-radar__radar_open' }, async ($, e) => {
    const input = e as unknown as { view?: string; language?: string }
    if (input.language) await setLang($, input.language)
    await refresh($)
    if (input.view === 'board') await openBoard($)
    else await openList($)
    return asText(`Opened the ${input.view === 'board' ? 'board' : 'list'} view.`)
  })

  on('tool.run', { tool: 'mcp__project-radar__radar_demo' }, async ($, e) => {
    const input = e as unknown as { on?: boolean }
    await setDemo($, input.on === true)
    return asText(`Demo mode ${input.on ? 'on: the panes show fictional projects' : 'off'}.`)
  })

  on('command.run', { command: 'radar-note' }, async ($, e) => {
    const L = await strings($)
    const key = keyOf(await $.session.root())
    const note = e.args.trim()
    if (!note) {
      await saveStatus($, key, undefined)
      return { text: L.cmd.cleared }
    }
    await saveStatus($, key, {
      state: 'action',
      nextAction: note,
      summary: '',
      updatedAt: await $.clock.now(),
      source: 'manual',
    })
    return { text: L.cmd.noted(note) }
  })

  on('command.run', { command: 'radar-done' }, async $ => {
    const L = await strings($)
    const key = keyOf(await $.session.root())
    await saveStatus($, key, {
      state: 'done',
      nextAction: '',
      summary: L.cmd.doneSummary,
      updatedAt: await $.clock.now(),
      source: 'manual',
    })
    return { text: L.cmd.markedDone }
  })

  on('prompt.submit', async ($, e, next) => {
    if (!e.text.startsWith('/')) lastPrompt = e.text
    return next(e)
  })

  // 每轮对话结束：在后台用 Haiku 总结当前项目的状态和下一步
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId || e.reason !== 'answer' || !e.answer.trim()) return done
    const answer = e.answer
    const prompt = lastPrompt
    $.clock.after(0, () => {
      void (async () => {
        const cwd = await $.session.root()
        const key = keyOf(cwd)
        const known = (await read($, projects)).find(p => p.key === key)
        const status = await classify($, {
          title: known?.title ?? cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd,
          cwd,
          prompt,
          answer,
        })
        if (status) await saveStatus($, key, status)
        await scan($)
      })().catch(() => {})
    })
    return done
  })

  // ---------------------------------------------------------------- drawing

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const m = await model($)
    const { L, list, now } = m
    const open = await read($, expanded)
    const shut = await read($, collapsedGroups)
    const surface = e.surface

    // 按建立月份分组，新的月份在上
    const groups = new Map<string, { label: string; createdMs: number; items: RadarProject[] }>()
    for (const p of list) {
      const d = new Date(p.createdMs)
      const key = `group:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const entry = groups.get(key) ?? { label: L.month(d.getFullYear(), d.getMonth() + 1), createdMs: p.createdMs, items: [] }
      entry.items.push(p)
      entry.createdMs = Math.max(entry.createdMs, p.createdMs)
      groups.set(key, entry)
    }
    const ordered = [...groups.entries()].sort((a, b) => b[1].createdMs - a[1].createdMs)

    const row = (p: RadarProject) => {
      const c = m.column(p)
      const isDone = c === 'done'
      const age = now - p.lastActiveMs
      const color = isDone ? LOOK.done.color : ageColor(age)
      const isOpen = open.includes(p.key)
      const liveState = p.session?.state ?? ''
      const header = (
        <Button key={`toggle-${p.key}`} plain onPress={() => update($, expanded, l => toggle(l, p.key))}>
          <Text dimColor>{isOpen ? '▾ ' : '▸ '}</Text>
          <Text color={LOOK[c].color} bold>
            {LOOK[c].glyph}
          </Text>{' '}
          <Text color={color} bold={!isDone} strikethrough={isDone}>
            {p.title}
          </Text>{' '}
          <Text color={color} dimColor>
            · {ago(L, age)}
          </Text>
          {L.live[liveState] ? <Text color={LIVE_COLOR[liveState]}> ●</Text> : ''}
        </Button>
      )
      if (!isOpen) return <Box key={`card-${p.key}`} flexDirection="column">{header}</Box>
      return (
        <Box key={`card-${p.key}`} flexDirection="column" marginY={1}>
          {drawCard($, ui, m, p, surface, '', header)}
          <Text dimColor size="caption" wrap="truncate-start">
            {p.cwd}
          </Text>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        {drawSummary(ui, m, surface, L.paneTitle)}
        {drawViewBlock($, ui, L, 'list', await chosenLang($))}
        <Box flexDirection="row" gap={1} flexWrap="wrap">
          <Button key="expand-all" label={`⊞ ${L.expandAll}`} onPress={() => update($, expanded, () => list.map(p => p.key))} />
          <Button key="collapse-all" label={`⊟ ${L.collapseAll}`} onPress={() => update($, expanded, () => [])} />
          {drawActions($, ui, m)}
        </Box>
        {list.length === 0 ? <Text dimColor>{L.noProjects}</Text> : null}
        {ordered.map(([gkey, g]) => {
          const isShut = shut.includes(gkey)
          const tally = COLUMNS.map(c => ({ c, n: g.items.filter(p => m.column(p) === c).length })).filter(
            x => x.n > 0 && x.c !== 'unknown' && x.c !== 'done',
          )
          return (
            <Box key={gkey} flexDirection="column">
              <Button key={`toggle-${gkey}`} plain onPress={() => update($, collapsedGroups, l => toggle(l, gkey))}>
                <Text dimColor>{isShut ? '▸ ' : '▾ '}</Text>
                <Text bold>{g.label}</Text> <Text dimColor>· {g.items.length}</Text>
                {tally.map(({ c, n }) => (
                  <Text color={LOOK[c].color}>
                    {'  '}
                    {LOOK[c].glyph} {n}
                  </Text>
                ))}
              </Button>
              {isShut ? null : (
                <Box flexDirection="column" paddingLeft={2}>
                  {[...g.items].sort(m.byPriority).map(row)}
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
    )
  })

  // Trello 式看板：每个非空状态一列，按面板宽度排，放不下就换行；卡片沿用同样的颜色
  on('ui.render', { component: 'Pane', requestId: BOARD }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const m = await model($)
    const { L, list } = m
    const surface = e.surface

    const shown = COLUMNS.filter(c => m.count(c) > 0)
    const empty = COLUMNS.filter(c => m.count(c) === 0)
    const cells = e.props.bodyColumns ?? e.viewport?.columns ?? 120
    const gap = 2
    const minW = 30
    const maxW = 56
    const perRow = Math.max(1, Math.min(shown.length || 1, Math.floor((cells + gap) / (minW + gap))))
    const colW = Math.max(minW, Math.min(maxW, Math.floor((cells - gap * (perRow - 1)) / perRow)))

    return (
      <Box flexDirection="column" gap={1}>
        {drawSummary(ui, m, surface, L.boardTitle)}
        {drawViewBlock($, ui, L, 'board', await chosenLang($))}
        <Box flexDirection="row" gap={1} flexWrap="wrap">
          {drawActions($, ui, m)}
        </Box>
        {empty.length > 0 && list.length > 0 ? (
          <Text dimColor size="footnote">
            {L.emptyCols}: {empty.map(c => `${LOOK[c].glyph} ${L.short[c]}`).join(' · ')}
          </Text>
        ) : null}
        {list.length === 0 ? <Text dimColor>{L.noProjects}</Text> : null}
        <Box flexDirection="row" flexWrap="wrap" columnGap={gap} rowGap={1} alignItems="flex-start">
          {shown.map(c => {
            const items = list.filter(p => m.column(p) === c).sort(m.byPriority)
            return (
              <Box key={`col-${c}`} flexDirection="column" width={colW} flexShrink={0}>
                <Box
                  flexDirection="row"
                  justifyContent="space-between"
                  borderStyle="round"
                  borderColor={LOOK[c].color}
                  backgroundColor={tint(LOOK[c].color, surface)}
                  paddingX={1}
                  marginBottom={1}
                >
                  <Text bold color={LOOK[c].color} maxLines={1}>
                    {LOOK[c].glyph} {L.state[c]}
                  </Text>
                  <Text bold color={LOOK[c].color}>
                    {items.length}
                  </Text>
                </Box>
                {items.map(p => drawCard($, ui, m, p, surface, 'b'))}
              </Box>
            )
          })}
        </Box>
      </Box>
    )
  })
}
