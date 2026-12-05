<div align="center">

# ◎ Project Radar

### Mission control for everyone running too many Claude Code projects at once

**See every project. See how long it's been waiting. See exactly what it needs from you.**

**English** · [中文](README.zh-CN.md) · [Install guide](INSTALL.md) · [For AI agents](AGENTS.md)

![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Languages](https://img.shields.io/badge/UI-English%20%7C%20中文-8b5cf6)
![Local first](https://img.shields.io/badge/data-stays%20local-22c55e)

</div>

---

You start a project with Claude, it asks you to pick a color theme, and you switch to another project.
Two weeks later that question is still sitting there. Multiply by fifteen.

**Project Radar fixes that.** It sits in a pane beside your chat, finds every Claude Code project you have
ever touched, and keeps one line per project: **what it needs from you, and how long it has been waiting.**

```
◎ Project Radar
 ❗ Needs me 2   ✖ Failed 1   ➜ Next input 2   ◐ In progress 1   ✔ Stage done 1

 ▾ Dec 2026 · 3   ❗1 ◐1
   ▸ ❗ Recipe app · 2 d ago ●            ← waiting on you: pick a color theme
   ▸ ◐ Photo library dedupe · 18 min ago   ← hashing 48k photos, nothing needed
 ▾ Nov 2026 · 4   ✖1 ➜2
   ▸ ✖ Drone log parser · 1 d ago         ← out of GPU memory: halve the batch size?
   ▸ ➜ Grant proposal · 16 d ago          ← red: it has been waiting 16 days
```

<p align="center">
  <img src="docs/screenshots/board-pane-en-zh.png" width="820" alt="Project Radar board pane in demo mode, English (left) and Chinese (right): color-coded cards with status chips, next step, reply box, Open session and Continue buttons">
  <br><sub>The board pane docked beside the chat, in English and 中文 (demo mode, fictional projects). Switch language from the dropdown.</sub>
</p>

## Why people install it

| | |
| --- | --- |
| 🧭 **Zero setup** | Reads your Claude Code history (`~/.claude/projects`). Every project shows up on first launch. |
| 🎨 **Color = time since last activity** | 🟢 ≤1 day · 🟢 ≤3 · 🟡 ≤7 · 🟠 ≤14 · 🔴 older. Forgotten projects turn red and come to the top. |
| ❗ **Six statuses, at a glance** | ❗ needs my action · ✖ failed / stuck · ➜ next stage needs my input · ◐ in progress · ✔ stage done · ■ finished |
| ✍️ **"Next step", written for you** | After every turn, Claude Haiku reads the last exchange and writes one concrete line: *"Check Figure 3 and approve the axis labels."* |
| ☰ **List view** | Collapsible, grouped by the month each project started. The most urgent and longest-waiting items sit on top. |
| ▦ **Board view** | Trello-style columns by status, the same colors, *Move to…* on every card. Columns fit your window. |
| ↗ **Jump to the chat** | One click opens that project's latest session in the Claude desktop app, with its live state (waiting for you, running, failed, unread). |
| 📱 **Answer from your phone** | With Remote Control, the pane follows you to the Claude mobile app. Type a reply on a card, or tap **▶ Continue**, and it goes straight to that project's session. |
| 🤖 **Agents can use it too** | Four tools: Claude can answer *"what's waiting on me?"*, record a project's next step when it finishes work, and open the board. |
| 🌐 **English / 中文** | Follows your system language. Switch from a dropdown at any time. |
| 🔒 **Local first** | Statuses live on your machine. The only thing sent anywhere is the last exchange of a project, to Claude Haiku, through your own session. |

## Install in 30 seconds

In a Claude Code terminal session:

```
/plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

Answer `y`, pick a scope, done. The pane opens at the start of every session.

**Claude desktop app:** **+** next to the prompt box → **Plugins** → **Add marketplace** →
`haowenxu-phd/claude-project-radar` → **Add plugin**.

Every other way (shell, team setup, a local copy, updating, uninstalling, troubleshooting) is in the
**[install guide](INSTALL.md)**.

> Project Radar is a Claude Code *mod*: a plugin of function hooks with its own panes. Mods are an
> early-access feature, so use a recent Claude Code.

## First five minutes

1. **Open it.** The list pane opens by itself. Or type `/radar`, or `/radar-board` for the board.
2. **Fill in your old projects.** Press **✦ Analyze N unknown projects**. Haiku reads each project's last
   exchange, three at a time, in the background.
3. **Work as usual.** After every turn, the current project's card updates by itself.
4. **Try it without your data.** Type `/radar-demo` to see fictional sample projects (great for screenshots).
   Type it again to return.

### Commands

| Command | What it does |
| --- | --- |
| `/radar` | Open the list view |
| `/radar-board` | Open the board view |
| `/radar-note <text>` | Write this project's next step yourself (marked ❗). Empty clears it. |
| `/radar-done` | Mark this project finished |
| `/radar-demo` | Toggle demo mode: fictional projects in place of yours |

### On every card

- **↗ Open session**: opens the project's latest chat in the desktop app.
- **Reply box** and **▶ Continue**: send a line to that project's session without leaving the pane. This works from the phone too.
- **✦ Analyze**: re-read the project and rewrite its status.
- **Move to…**: put the card in another column by hand (marked ✎).

## For AI agents

Claude, or any agent running inside Claude Code, gets four tools once the plugin is installed:

| Tool | Use it to |
| --- | --- |
| `radar_status` | List projects with status, idle time and the user's next step (`only_needs_me: true` to filter) |
| `radar_set_status` | Record a project's status and next step when you finish work that leaves something for the user |
| `radar_open` | Open the list or board view for the user |
| `radar_demo` | Toggle demo mode |

Ask Claude *"What's waiting on me across my projects?"* and it will call `radar_status`.
Full contract, install steps for agents and examples: **[AGENTS.md](AGENTS.md)**.

## Privacy and cost

- Statuses are stored locally in the plugin's own store and shared by your sessions on that machine.
- To write a status, the last user message and Claude's last reply of that project are sent to **Claude Haiku
  through your own Claude Code session**. That is a fraction of a cent per analysis, counted in that session's usage.
- Quick replies go to your own sessions through the desktop app. Nothing is sent to any third party.
- Demo mode never reads or shows your projects.

## Contributing

Issues and pull requests are welcome. Before opening a PR:

```
claude plugin validate .
claude plugin test .
```

The UI is `hooks/register.tsx`, the text is `hooks/i18n.ts` (add a language there), and tests are in
`hooks/register.test.tsx`.

If Project Radar saves you from one forgotten project, **a ⭐ helps other people find it.**

## License

[MIT](LICENSE)
