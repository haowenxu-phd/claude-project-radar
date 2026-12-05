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

const seed = (on: On) => {
  on('clock.now', () => ({ value: NOW }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: {} }) as never)
  // seed only what the kit's own state store does not hold yet
  on('state.get', async (_, e, next) => {
    const got = (await next(e)) as { value?: { value?: unknown; version: number } }
    if (got?.value?.version) return got as never
    return { value: { value: SEED[(e as { key: string }).key], version: 0 } } as never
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
    expect((await ui.find({ type: 'Text', text: /Choose the API provider/ }))?.text).toBe('→ Choose the API provider')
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

    const heads = await ui.findAll({ type: 'Text', text: /\(\d+\)$/ })
    expect(heads.map(h => h.text)).toEqual([
      '❗ 需要我行动 (1)',
      '✖ 失败/卡住 (0)',
      '➜ 下一阶段需要我的输入 (0)',
      '◐ 进行中 (0)',
      '✔ 阶段完成 (0)',
      '? 未分析 (1)',
      '■ 已完结 (0)',
    ])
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
  expect(await ui.find({ type: 'Text', text: '❗ Needs my action (1)' })).toBeTruthy()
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
