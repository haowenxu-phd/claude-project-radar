import type { RadarState } from '../types'

export type Lang = 'zh' | 'en'

export type Strings = {
  paneTitle: string
  boardTitle: string
  state: Record<RadarState | 'unknown', string>
  short: Record<RadarState | 'unknown', string>
  emptyCols: string
  demoChip: string
  demoOnly: string
  replyPlaceholder: string
  send: string
  continueLabel: string
  continueMessage: string
  sent: (title: string, how: string) => string
  sendFailed: (title: string) => string
  demoOn: string
  demoOff: string
  nextLabel: string
  live: Record<string, string>
  ago: (unit: 'min' | 'h' | 'd' | 'mo', n: number) => string
  month: (year: number, month: number) => string
  createdOn: (date: string) => string
  sessions: (n: number) => string
  overview: (c: { total: number; mine: number; next: number; stale: number }) => string
  ageLegend: string
  ageSteps: [string, string, string, string, string]
  expandAll: string
  collapseAll: string
  refresh: string
  board: string
  list: string
  langLabel: string
  langAuto: string
  analyzingN: (n: number) => string
  view: string
  actions: string
  analyzeUnknown: (n: number) => string
  analyze: string
  analyzing: string
  markDone: string
  reopen: string
  openSession: string
  moveTo: string
  manual: string
  outdated: string
  noStatus: string
  noProjects: string
  emptyColumn: string
  analyzeFailed: (title: string) => string
  cmd: {
    radar: string
    board: string
    demo: string
    note: string
    noteHint: string
    done: string
    opened: string
    boardOpened: string
    cleared: string
    noted: (note: string) => string
    markedDone: string
    doneSummary: string
  }
}

export const STRINGS: Record<Lang, Strings> = {
  zh: {
    paneTitle: '项目雷达',
    boardTitle: '项目雷达 · 看板',
    state: {
      action: '需要我行动',
      failed: '失败/卡住',
      next_input: '下一阶段需要我的输入',
      in_progress: '进行中',
      stage_done: '阶段完成',
      done: '已完结',
      unknown: '未分析',
    },
    short: {
      action: '要我行动',
      failed: '失败',
      next_input: '待我输入',
      in_progress: '进行中',
      stage_done: '阶段完成',
      done: '已完结',
      unknown: '未分析',
    },
    emptyCols: '空列',
    demoChip: '演示模式 · 输入 /radar-demo 退出',
    demoOnly: '演示模式下这个按钮不会改动任何东西',
    replyPlaceholder: '给这个会话回一句话…',
    send: '发送',
    continueLabel: '▶ 继续',
    continueMessage: '继续',
    sent: (t, how) => `已发给「${t}」（${how}）`,
    sendFailed: t => `没能发给「${t}」`,
    demoOn: '已进入演示模式：面板显示虚构的项目，你的真实项目不会显示。再输入 /radar-demo 退出。',
    demoOff: '已退出演示模式。',
    nextLabel: '下一步',
    live: {
      needs_input: '会话在等你回复',
      failed: '会话出错了',
      working: '会话正在运行',
      unread: '会话有新回复未读',
    },
    ago: (unit, n) => `${n} ${{ min: '分钟', h: '小时', d: '天', mo: '个月' }[unit]}前`,
    month: (y, m) => `${y} 年 ${m} 月`,
    createdOn: date => `建于 ${date}`,
    sessions: n => `${n} 个会话`,
    overview: c =>
      `${c.total} 个项目 · ${c.mine} 个要我处理 · ${c.next} 个等下一阶段输入 · ${c.stale} 个超过一周没动`,
    ageLegend: '标题颜色＝多久没动：',
    ageSteps: ['≤1天', '≤3天', '≤7天', '≤14天', '更久'],
    expandAll: '全部展开',
    collapseAll: '全部折叠',
    refresh: '刷新',
    board: '看板视图',
    list: '列表视图',
    langLabel: '语言',
    langAuto: '跟随系统',
    analyzingN: n => `分析中…（剩 ${n} 个）`,
    view: '视图',
    actions: '操作',
    analyzeUnknown: n => `分析 ${n} 个未知项目`,
    analyze: '分析',
    analyzing: '分析中…',
    markDone: '标为已完结',
    reopen: '重新打开',
    openSession: '↗ 打开会话',
    moveTo: '移到…',
    manual: '（手动）',
    outdated: ' · 状态可能过时',
    noStatus: '还没有状态。点「分析」让 Claude 读一下最近的对话。',
    noProjects: '还没找到任何 Claude Code 项目。',
    emptyColumn: '（空）',
    analyzeFailed: t => `没能分析「${t}」`,
    cmd: {
      radar: '打开项目雷达面板（列表）',
      board: '打开项目雷达看板（Trello 式）',
      demo: '切换演示模式（显示虚构项目，方便截图和试用）',
      note: '手动写下当前项目的下一步，标为「需要我行动」（留空则清除）',
      noteHint: '<下一步要做的事>',
      done: '把当前项目标记为已完结',
      opened: '项目雷达已打开。',
      boardOpened: '项目雷达看板已打开。',
      cleared: '已清除当前项目的状态。',
      noted: n => `已记下：${n}`,
      markedDone: '当前项目已标记为已完结。',
      doneSummary: '手动标记为已完结',
    },
  },
  en: {
    paneTitle: 'Project Radar',
    boardTitle: 'Project Radar · Board',
    state: {
      action: 'Needs my action',
      failed: 'Failed / stuck',
      next_input: 'Next stage needs my input',
      in_progress: 'In progress',
      stage_done: 'Stage done',
      done: 'Finished',
      unknown: 'Not analyzed',
    },
    short: {
      action: 'Needs me',
      failed: 'Failed',
      next_input: 'Next input',
      in_progress: 'In progress',
      stage_done: 'Stage done',
      done: 'Finished',
      unknown: 'Unknown',
    },
    emptyCols: 'Empty',
    demoChip: 'DEMO MODE · type /radar-demo to exit',
    demoOnly: 'Demo mode: this button changes nothing',
    replyPlaceholder: 'Reply to this session…',
    send: 'Send',
    continueLabel: '▶ Continue',
    continueMessage: 'continue',
    sent: (t, how) => `Sent to "${t}" (${how})`,
    sendFailed: t => `Could not send to "${t}"`,
    demoOn: 'Demo mode on: the panes show fictional projects and none of yours. Type /radar-demo again to exit.',
    demoOff: 'Demo mode off.',
    nextLabel: 'Next',
    live: {
      needs_input: 'Session is waiting for you',
      failed: 'Session failed',
      working: 'Session is running',
      unread: 'Session has an unread reply',
    },
    ago: (unit, n) => `${n} ${{ min: 'min', h: 'h', d: 'd', mo: 'mo' }[unit]} ago`,
    month: (y, m) =>
      `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`,
    createdOn: date => `created ${date}`,
    sessions: n => `${n} session${n === 1 ? '' : 's'}`,
    overview: c =>
      `${c.total} projects · ${c.mine} need me · ${c.next} await next-stage input · ${c.stale} idle over a week`,
    ageLegend: 'Title color = time since last activity: ',
    ageSteps: ['≤1d', '≤3d', '≤7d', '≤14d', 'older'],
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    refresh: 'Refresh',
    board: 'Board view',
    list: 'List view',
    langLabel: 'Language',
    langAuto: 'System',
    analyzingN: n => `Analyzing… (${n} left)`,
    view: 'View',
    actions: 'Actions',
    analyzeUnknown: n => `Analyze ${n} unknown project${n === 1 ? '' : 's'}`,
    analyze: 'Analyze',
    analyzing: 'Analyzing…',
    markDone: 'Mark finished',
    reopen: 'Reopen',
    openSession: '↗ Open session',
    moveTo: 'Move to…',
    manual: ' (manual)',
    outdated: ' · may be outdated',
    noStatus: 'No status yet. Press Analyze to have Claude read the latest conversation.',
    noProjects: 'No Claude Code projects found yet.',
    emptyColumn: '(empty)',
    analyzeFailed: t => `Could not analyze "${t}"`,
    cmd: {
      radar: 'Open the Project Radar pane (list)',
      board: 'Open the Project Radar board (Trello style)',
      demo: 'Toggle demo mode (fictional projects, for screenshots and trying it out)',
      note: "Write this project's next step yourself, marked as needing your action (empty clears it)",
      noteHint: '<what to do next>',
      done: 'Mark this project as finished',
      opened: 'Project Radar opened.',
      boardOpened: 'Project Radar board opened.',
      cleared: "Cleared this project's status.",
      noted: n => `Noted: ${n}`,
      markedDone: 'This project is marked as finished.',
      doneSummary: 'Marked finished by hand',
    },
  },
}

/** 'zh' / 'en' as set; anything else follows the system locale. */
export const pickLang = (setting: unknown): Lang => {
  if (setting === 'zh' || setting === 'en') return setting
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale
    return locale.toLowerCase().startsWith('zh') ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}
