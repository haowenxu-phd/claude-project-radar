/**
 * action      ❗ 需要我行动（回答、决定、测试、提供东西）
 * failed      ✖ 失败 / 卡住
 * stage_done  ✔ 这一阶段完成了，暂时不需要我
 * next_input  ➜ 下一阶段需要我给输入（方向、数据、需求）才能开始
 * in_progress ◐ 进行中
 * done        ■ 整个项目已完结（手动标记）
 */
export type RadarState = 'action' | 'failed' | 'stage_done' | 'next_input' | 'in_progress' | 'done'

export type RadarStatus = {
  state: RadarState
  nextAction: string
  summary: string
  updatedAt: number
  source: 'auto' | 'manual'
}

/** The desktop app's newest session for a project, when the app reports one. */
export type RadarSession = {
  id: string
  title: string
  /** claude://… link that opens the session in the desktop app */
  link?: string
  /** sidebar mark: needs_input, failed, working, unread or idle */
  state?: string
  isRunning?: boolean
  /** the session this pane is drawn in: no quick reply to itself */
  isSelf?: boolean
}

export type RadarProject = {
  key: string
  cwd: string
  title: string
  createdMs: number
  lastActiveMs: number
  lastPrompt: string
  sessions: number
  transcript: string
  session?: RadarSession
}

declare module 'claude-code' {
  interface PluginState {
    'project-radar': {
      projects: Shaped<RadarProject[]>
      statuses: Shaped<Record<string, RadarStatus>>
      analyzing: Shaped<string[]>
      scannedAt: Shaped<number>
      /** 展开的卡片 key，以及折叠起来的分组 key（前缀 group:） */
      expanded: Shaped<string[]>
      collapsedGroups: Shaped<string[]>
      /** 'zh' | 'en' chosen with the toggle; '' follows the setting */
      lang: Shaped<string>
      /** demo mode: fictional projects in place of yours, for screenshots and trying it out */
      demo: Shaped<boolean>
    }
  }
}
