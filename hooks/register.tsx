import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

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
      ? { id: s.id, title: s.title, link: s.link, state: s.state, isRunning: s.isRunning }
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

/** What both views read, worked out once per draw. */
const model = async ($: $T) => {
  const L = await strings($)
  const list = await read($, projects)
  const known: Record<string, RadarStatus> = {}
  for (const [k, v] of Object.entries(await read($, statuses))) known[k] = normalize(v)
  const busy = await read($, analyzing)
  const now = await $.clock.now()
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

/**
 * Opens the project's newest session in the desktop app: the claude:// link is
 * handed to the operating system, which gives it to the app. A pane may only
 * draw https: links, hence a button and not a Link.
 */
const openSession = async ($: $T, p: RadarProject) => {
  const link = p.session?.link
  if (!link) return
  const { sysname } = await $.session.machine()
  const argv = /windows/i.test(sysname)
    ? ['explorer.exe', link]
    : /darwin/i.test(sysname)
      ? ['open', link]
      : ['xdg-open', link]
  await $.process.run(argv).catch(() => $.ui.toast(link))
}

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
    const { Box, Text, Button, Select } = $.ui.resolve(e)
    const m = await model($)
    const { L, list, known, busy, now } = m
    const open = await read($, expanded)
    const view = String(e.requestId) === BOARD ? 'board' : 'list'
    const langValue = await chosenLang($)
    const toolbarView = (
      <Box
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1}
        borderStyle="round"
        borderDimColor
        paddingX={1}
        marginTop={1}
      >
        <Box flexDirection="row" gap={1} alignItems="center">
          <Text dimColor>{L.view}</Text>
          <Button key="view-list" variant={view === 'list' ? 'primary' : 'secondary'} label={L.list} onPress={() => openList($)} />
          <Button key="view-board" variant={view === 'board' ? 'primary' : 'secondary'} label={L.board} onPress={() => openBoard($)} />
        </Box>
        <Select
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
      </Box>
    )
    const toolbarActions = [
      <Button key="refresh" label={L.refresh} onPress={() => inBackground($, () => refresh($))} />,
      busy.length > 0 ? (
        <Button key="analyze-all" dimColor label={L.analyzingN(busy.length)} onPress={() => undefined} />
      ) : m.unknown.length > 0 ? (
        <Button
          key="analyze-all"
          variant="primary"
          label={L.analyzeUnknown(m.unknown.length)}
          onPress={() => inBackground($, () => analyzeAll($, m.unknown))}
        />
      ) : null,
    ]
    const shut = await read($, collapsedGroups)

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
    const tally = (items: RadarProject[]) =>
      (['action', 'failed', 'next_input', 'in_progress', 'stage_done'] as Column[])
        .map(c => ({ c, n: items.filter(p => m.column(p) === c).length }))
        .filter(x => x.n > 0)

    const card = (p: RadarProject) => {
      const s = known[p.key]
      const c = m.column(p)
      const look = LOOK[c]
      const isDone = c === 'done'
      const age = now - p.lastActiveMs
      const color = isDone ? LOOK.done.color : ageColor(age)
      const isOpen = open.includes(p.key)
      const isBusy = busy.includes(p.key)
      const isOutdated = s && s.source === 'auto' && p.lastActiveMs - s.updatedAt > 30 * 60 * 1000
      const live = p.session?.state && L.live[p.session.state]

      const header = (
        <Button key={`toggle-${p.key}`} plain onPress={() => update($, expanded, l => toggle(l, p.key))}>
          {isOpen ? '▾ ' : '▸ '}
          <Text color={look.color} bold>
            {look.glyph}
          </Text>{' '}
          <Text color={color} bold={!isDone} strikethrough={isDone}>
            {p.title}
          </Text>{' '}
          <Text color={color} dimColor>
            · {ago(L, age)}
          </Text>
          {live ? <Text color={LIVE_COLOR[p.session?.state ?? ''] ?? '#9ca3af'}> ●</Text> : ''}
        </Button>
      )

      if (!isOpen) return <Box key={`card-${p.key}`} flexDirection="column">{header}</Box>

      return (
        <Box key={`card-${p.key}`} flexDirection="column" borderStyle="round" borderColor={color} paddingX={1} marginY={1}>
          {header}
          <Text dimColor size="footnote" wrap="truncate-start">
            {p.cwd} · {L.sessions(p.sessions)} · {L.createdOn(ymd(p.createdMs))}
          </Text>
          <Text bold color={look.color}>
            {look.glyph} {L.state[c]}
            {s?.source === 'manual' ? L.manual : ''}
            {isOutdated ? L.outdated : ''}
          </Text>
          {live ? <Text color={LIVE_COLOR[p.session?.state ?? '']}>● {live}</Text> : null}
          {s?.nextAction ? <Text>→ {s.nextAction}</Text> : null}
          {s?.summary ? <Text dimColor>{s.summary}</Text> : null}
          {!s ? <Text dimColor>{L.noStatus}</Text> : null}
          <Box flexDirection="row" gap={1} flexWrap="wrap" alignItems="center">
            {p.session?.link ? (
              <Button key={`open-${p.key}`} variant="primary" label={L.openSession} onPress={() => openSession($, p)} />
            ) : null}
            <Button
              key={`analyze-${p.key}`}
              label={isBusy ? L.analyzing : L.analyze}
              dimColor={isBusy}
              onPress={() => (isBusy ? undefined : inBackground($, () => analyzeProject($, p)))}
            />
            <Button
              key={`done-${p.key}`}
              label={isDone ? L.reopen : L.markDone}
              onPress={() => moveTo($, p, isDone ? 'unknown' : 'done', s)}
            />
            <Select
              key={`move-${p.key}`}
              label={L.moveTo}
              value={c}
              options={COLUMNS.map(col => ({ value: col, label: `${LOOK[col].glyph} ${L.state[col]}` }))}
              onSelect={value => void moveTo($, p, value, s)}
            />
          </Box>
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        <Box flexDirection="column" marginBottom={1}>
          <Text bold size="heading">
            {L.paneTitle}
          </Text>
          <Text dimColor>{m.overview}</Text>
          <Text size="footnote">
            {(['action', 'failed', 'next_input', 'in_progress', 'stage_done', 'done'] as Column[]).map(c => (
              <Text color={LOOK[c].color}>
                {LOOK[c].glyph} {L.state[c]}
                {'  '}
              </Text>
            ))}
          </Text>
          <Text size="footnote">
            <Text dimColor>{L.ageLegend}</Text>
            {AGE_COLORS.map((col, i) => (
              <Text color={col}>{L.ageSteps[i]} </Text>
            ))}
          </Text>
          {toolbarView}
          <Box flexDirection="row" gap={1} flexWrap="wrap" marginTop={1}>
            <Button key="expand-all" label={L.expandAll} onPress={() => update($, expanded, () => list.map(p => p.key))} />
            <Button key="collapse-all" label={L.collapseAll} onPress={() => update($, expanded, () => [])} />
            {toolbarActions}
          </Box>
        </Box>
        {list.length === 0 ? <Text dimColor>{L.noProjects}</Text> : null}
        {ordered.map(([gkey, g]) => {
          const isShut = shut.includes(gkey)
          return (
            <Box key={gkey} flexDirection="column" marginBottom={1}>
              <Button key={`toggle-${gkey}`} plain onPress={() => update($, collapsedGroups, l => toggle(l, gkey))}>
                {isShut ? '▸ ' : '▾ '}
                <Text bold>{g.label}</Text> <Text dimColor>（{g.items.length}）</Text>
                {tally(g.items).map(({ c, n }) => (
                  <Text color={LOOK[c].color}>
                    {' '}
                    {LOOK[c].glyph}
                    {n}
                  </Text>
                ))}
              </Button>
              {isShut ? null : (
                <Box flexDirection="column" paddingLeft={2}>
                  {[...g.items].sort(m.byPriority).map(card)}
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
    )
  })

  // Trello 式看板：每个状态一列，卡片沿用同样的颜色
  on('ui.render', { component: 'Pane', requestId: BOARD }, async ($, e) => {
    const { Box, Text, Button, Select } = $.ui.resolve(e)
    const m = await model($)
    const { L, list, known, busy, now } = m
    const width = 34
    const view = String(e.requestId) === BOARD ? 'board' : 'list'
    const langValue = await chosenLang($)
    const toolbarView = (
      <Box
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
        flexWrap="wrap"
        gap={1}
        borderStyle="round"
        borderDimColor
        paddingX={1}
        marginTop={1}
      >
        <Box flexDirection="row" gap={1} alignItems="center">
          <Text dimColor>{L.view}</Text>
          <Button key="view-list" variant={view === 'list' ? 'primary' : 'secondary'} label={L.list} onPress={() => openList($)} />
          <Button key="view-board" variant={view === 'board' ? 'primary' : 'secondary'} label={L.board} onPress={() => openBoard($)} />
        </Box>
        <Select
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
      </Box>
    )
    const toolbarActions = [
      <Button key="refresh" label={L.refresh} onPress={() => inBackground($, () => refresh($))} />,
      busy.length > 0 ? (
        <Button key="analyze-all" dimColor label={L.analyzingN(busy.length)} onPress={() => undefined} />
      ) : m.unknown.length > 0 ? (
        <Button
          key="analyze-all"
          variant="primary"
          label={L.analyzeUnknown(m.unknown.length)}
          onPress={() => inBackground($, () => analyzeAll($, m.unknown))}
        />
      ) : null,
    ]

    const boardCard = (p: RadarProject) => {
      const s = known[p.key]
      const c = m.column(p)
      const isDone = c === 'done'
      const age = now - p.lastActiveMs
      const color = isDone ? LOOK.done.color : ageColor(age)
      const isBusy = busy.includes(p.key)
      const live = p.session?.state && L.live[p.session.state]

      return (
        <Box
          key={`bcard-${p.key}`}
          flexDirection="column"
          borderStyle="round"
          borderColor={color}
          paddingX={1}
          marginBottom={1}
          width={width}
        >
          <Text bold color={color} strikethrough={isDone} maxLines={2}>
            {LOOK[c].glyph} {p.title}
          </Text>
          <Text color={color} dimColor size="footnote">
            {ago(L, age)} · {L.createdOn(ymd(p.createdMs))}
          </Text>
          {live ? (
            <Text color={LIVE_COLOR[p.session?.state ?? '']} size="footnote">
              ● {live}
            </Text>
          ) : null}
          {s?.nextAction ? <Text maxLines={3}>→ {s.nextAction}</Text> : null}
          {s?.summary ? (
            <Text dimColor size="footnote" maxLines={2}>
              {s.summary}
            </Text>
          ) : null}
          <Box flexDirection="row" gap={1} flexWrap="wrap" alignItems="center">
            {p.session?.link ? (
              <Button key={`bopen-${p.key}`} variant="primary" label={L.openSession} onPress={() => openSession($, p)} />
            ) : null}
            <Button
              key={`banalyze-${p.key}`}
              label={isBusy ? L.analyzing : L.analyze}
              dimColor={isBusy}
              onPress={() => (isBusy ? undefined : inBackground($, () => analyzeProject($, p)))}
            />
          </Box>
          <Select
            key={`bmove-${p.key}`}
            label={L.moveTo}
            value={c}
            options={COLUMNS.map(col => ({ value: col, label: `${LOOK[col].glyph} ${L.state[col]}` }))}
            onSelect={value => void moveTo($, p, value, s)}
          />
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        <Box flexDirection="column" marginBottom={1}>
          <Text bold size="heading">
            {L.boardTitle}
          </Text>
          <Text dimColor>{m.overview}</Text>
          <Text size="footnote">
            <Text dimColor>{L.ageLegend}</Text>
            {AGE_COLORS.map((col, i) => (
              <Text color={col}>{L.ageSteps[i]} </Text>
            ))}
          </Text>
          {toolbarView}
          <Box flexDirection="row" gap={1} flexWrap="wrap" marginTop={1}>
            {toolbarActions}
          </Box>
        </Box>
        <Box flexDirection="row" gap={2} overflowX="scroll" alignItems="flex-start">
          {COLUMNS.map(c => {
            const items = list.filter(p => m.column(p) === c).sort(m.byPriority)
            return (
              <Box key={`col-${c}`} flexDirection="column" width={width + 2} flexShrink={0}>
                <Box borderStyle="round" borderColor={LOOK[c].color} paddingX={1} marginBottom={1}>
                  <Text bold color={LOOK[c].color}>
                    {LOOK[c].glyph} {L.state[c]} ({items.length})
                  </Text>
                </Box>
                {items.length === 0 ? <Text dimColor>{L.emptyColumn}</Text> : null}
                {items.map(boardCard)}
              </Box>
            )
          })}
        </Box>
      </Box>
    )
  })
}
