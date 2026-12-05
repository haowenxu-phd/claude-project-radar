import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const NOW = Date.now()
const DAY = 24 * 60 * 60 * 1000

const PROJECTS = [
  {
    key: 'C--a',
    cwd: 'C:\\code\\a',
    title: 'Fresh project',
    createdMs: NOW - 3 * DAY,
    lastActiveMs: NOW - 2 * 60 * 60 * 1000,
    lastPrompt: '',
    sessions: 1,
    transcript: 'C:/x/a.jsonl',
    session: { id: 'local_a', title: 'Fresh', link: 'claude://claude.ai/epitaxy/local_a', state: 'needs_input' },
  },
  {
    key: 'C--b',
    cwd: 'C:\\code\\b',
    title: 'Forgotten project',
    createdMs: NOW - 70 * DAY,
    lastActiveMs: NOW - 20 * DAY,
    lastPrompt: '',
    sessions: 3,
    transcript: 'C:/x/b.jsonl',
  },
]

const STATUSES = {
  'C--b': {
    state: 'needs_me' /* 0.1's old name: shown as 「需要我行动」 */,
    nextAction: 'Choose the API provider',
    summary: 'Prototype works',
    updatedAt: NOW - 20 * DAY,
    source: 'auto',
  },
}

const SEED: Record<string, unknown> = {
  projects: { shape: 'projects-3', value: PROJECTS },
  statuses: { shape: 'statuses-1', value: STATUSES },
  analyzing: { shape: 'analyzing-1', value: [] },
  scannedAt: { shape: 'scanned-1', value: NOW },
  expanded: { shape: 'expanded-1', value: [] },
  collapsedGroups: { shape: 'groups-1', value: [] },
  lang: { shape: 'lang-1', value: 'zh' },
}

const pane = (requestId: string) =>
  ({
    plugin: 'project-radar',
    component: 'Pane',
    requestId,
    props: {
      title: 'radar',
      isFocused: false,
      bodyColumns: 120,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 60 },
      view: {},
    },
  }) as const

type On = Parameters<TestBody>[1]

const seed = (on: On, extra: Record<string, unknown> = {}) => {
  const values: Record<string, unknown> = { ...SEED, ...extra }
  on('clock.now', () => ({ value: NOW }))
  on('store.get', () => ({ value: undefined }))
  on('env.get', () => ({ value: 'C:/home' }) as never)
  on('fs.list', () => ({ value: [] }) as never)
  on('store.set', () => ({ value: {} }) as never)
  // seed only what the kit's own state store does not hold yet
  on('state.get', async (_, e, next) => {
    const got = (await next(e)) as { value?: { value?: unknown; version: number } }
    if (got?.value?.version) return got as never
    return { value: { value: values[(e as { key: string }).key], version: 0 } } as never
  })
}

test('list: collapsed overview, months, glyphs; a press expands a card with its session link', async ($, on) => {
  seed(on)
  const opened: (readonly string[])[] = []
  on('session.machine', () => ({ value: { sysname: 'Windows_NT', release: '10', machine: 'x86_64', packageManagers: [], runtimes: [] } }) as never)
  on('process.run', (_, e) => {
    opened.push((e as { argv: readonly string[] }).argv)
    return { value: { code: 0, stdout: '', stderr: '' } } as never
  })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...pane('project-radar'), surface })

    const header = await ui.find({ type: 'Text', text: /要我处理/ })
    expect(header?.text).toContain('2 个项目 · 1 个要我处理')
    expect(await ui.find({ type: 'Text', text: /Choose the API provider/ })).toBeFalsy()
    expect((await ui.findAll({ type: 'Text', text: /^\d{4} 年 \d+ 月$/ })).length).toBe(2)
    expect(await ui.find({ type: 'Text', text: '❗' })).toBeTruthy()

    await ui.press({ key: 'toggle-C--b' })
    expect((await ui.find({ type: 'Text', text: /Choose the API provider/ }))?.text).toBe('Choose the API provider')
    await ui.press({ key: 'toggle-C--b' })

    await ui.press({ key: 'toggle-C--a' })
    await ui.press({ key: 'open-C--a' })
    expect(opened.at(-1)).toEqual(['explorer.exe', 'claude://claude.ai/epitaxy/local_a'])
    expect(await ui.find({ type: 'Text', text: /会话在等你回复/ })).toBeTruthy()
    await ui.press({ key: 'toggle-C--a' })
    await ui.unmount()
  }
})

test('board: one column per state, cards under their state, same colors', async ($, on) => {
  seed(on)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...pane('project-radar-board'), surface })

    // only the non-empty columns are drawn; the rest are named on one line
    expect(await ui.find({ type: 'Text', text: '❗ 需要我行动' })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: '? 未分析' })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: '✖ 失败/卡住' })).toBeFalsy()
    expect((await ui.find({ type: 'Text', text: /^空列: / }))?.text).toBe('空列: ✖ 失败 · ➜ 待我输入 · ◐ 进行中 · ✔ 阶段完成 · ■ 已完结')
    expect((await ui.find({ type: 'Text', text: /Forgotten project/ }))?.props.color).toBe('#ef4444')
    expect((await ui.find({ type: 'Text', text: /Fresh project/ }))?.props.color).toBe('#22c55e')
    expect(await ui.find({ type: 'Text', text: /Choose the API provider/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('the language dropdown switches the whole pane to English', async ($, on) => {
  seed(on)
  const ui = await $.ui.mount({ ...pane('project-radar-board'), surface: 'desktop' })
  await ui.select({ key: 'lang', value: 'en' })
  expect(await ui.find({ type: 'Text', text: '❗ Needs my action' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /2 projects · 1 need me/ })).toBeTruthy()
  await ui.unmount()
})

test('analyze-all returns at once and works in the background', async ($, on) => {
  seed(on)
  const ui = await $.ui.mount({ ...pane('project-radar'), surface: 'desktop' })
  const started = Date.now()
  await ui.press({ key: 'analyze-all' })
  expect(Date.now() - started).toBeLessThan(2000)
  expect(await ui.find({ type: 'Button', key: 'view-board' })).toBeTruthy()
  expect(await ui.find({ type: 'Select', key: 'lang' })).toBeTruthy()
  await ui.unmount()
})

test('board columns fit the pane: narrow panes wrap, nothing wider than the pane', async ($, on) => {
  seed(on)
  for (const bodyColumns of [60, 120, 220]) {
    const p = pane('project-radar-board')
    const ui = await $.ui.mount({ ...p, props: { ...p.props, bodyColumns }, surface: 'desktop' })
    const cols = (await ui.findAll({ type: 'Box' })).filter(b => String(b.key ?? '').startsWith('col-'))
    expect(cols.length).toBe(2)
    for (const col of cols) expect(Number(col.props.width)).toBeLessThanOrEqual(Math.max(30, bodyColumns))
    await ui.unmount()
  }
})

test('demo mode shows only fictional projects, and says so', async ($, on) => {
  seed(on, { demo: { shape: 'demo-1', value: true } })
  const ui = await $.ui.mount({ ...pane('project-radar-board'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /演示模式/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: '菜谱 App' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Forgotten project/ })).toBeFalsy()
  await ui.unmount()
})

test('a quick reply goes to the project session through the desktop app', async ($, on) => {
  seed(on)
  const sent: unknown[] = []
  on('mcp.call', (_, e) => {
    sent.push(e)
    return { value: { content: [{ type: 'text', text: 'ok (delivery: queued; message_id: 1)' }] } } as never
  })
  on('ui.toast', () => ({ value: {} }) as never)
  // the timer that starts background work fires at once here
  on('clock.after', () => ({ value: {} }) as never)
  const ui = await $.ui.mount({ ...pane('project-radar'), surface: 'mobile' })
  await ui.press({ key: 'toggle-C--a' })
  // the desktop-only open button is left out on the phone
  expect(await ui.find({ type: 'Button', key: 'open-C--a' })).toBeFalsy()
  await ui.input({ key: 'reply-C--a', text: 'use the blue theme' })
  expect(JSON.stringify(sent)).toContain('send_message')
  expect(JSON.stringify(sent)).toContain('use the blue theme')
  await ui.unmount()
})

test('radar_status tells an agent what needs the user', async ($, on) => {
  seed(on)
  const r = await $.tool.call({ tool: 'mcp__project-radar__radar_status', only_needs_me: true } as never)
  // a tool's result is text, as the engine requires
  expect(typeof (r as { result?: unknown }).result).toBe('string')
  const text = JSON.stringify(r)
  expect(text).toContain('Forgotten project')
  expect(text).toContain('Choose the API provider')
  expect(text).not.toContain('Fresh project')
})
