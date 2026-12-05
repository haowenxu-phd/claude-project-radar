# Project Radar for Claude Code

**English** · [中文](README.zh-CN.md)

Running a dozen Claude Code projects at once? Project Radar puts all of them in a pane beside your chat and
shows, for each one, **how long it has been idle** and **what it needs from you next**, so nothing quietly
stalls while waiting on your input.

- **Finds every project automatically** from your Claude Code history (`~/.claude/projects`). No setup.
- **Color by idle time**: green ≤1 day · lime ≤3 · yellow ≤7 · orange ≤14 · red older.
- **Status glyphs**: ❗ needs my action · ✖ failed / stuck · ➜ next stage needs my input · ◐ in progress ·
  ✔ stage done · ■ finished.
- **"Next step" written for you**: after every turn, Claude Haiku reads your last message and Claude's reply and
  writes one concrete line, such as *"Check lulc_map.html and decide whether to keep tuning the grass/asphalt split"*.
- **Two views**:
  - **List**: collapsible, grouped by the month each project was started. ❗ and ✖ come first, and the longest-waiting ones sit at the top.
  - **Board**: Trello-style columns, one per status, with the same colors. Move a card with *Move to…*.
- **Jump straight to the session**: *↗ Open session* opens that project's latest chat in the Claude desktop app.
  The sidebar's live state (waiting for you, running, failed, unread) is shown on each card.
- **中文 / English**: follows your system language. Change it from the language dropdown in the pane, or in the plugin's settings.

## Install

In a terminal session of Claude Code:

```
/plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```
claude plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

In the Claude desktop app: click **+** next to the prompt box → **Plugins** → **Add marketplace** →
`haowenxu-phd/claude-project-radar` → **Add plugin**.

The pane opens by itself at the start of each session.

> Project Radar is a Claude Code *mod* (function hooks with a pane UI), an early-access Claude Code feature.
> Use a recent Claude Code; older builds do not load mods.

## Use

| Command | What it does |
| --- | --- |
| `/radar` | Open the list pane |
| `/radar-board` | Open the Trello-style board |
| `/radar-note <text>` | Write this project's next step yourself (marked ❗); empty clears it |
| `/radar-done` | Mark this project finished |

Old projects start without a status. Press **Analyze N unknown projects** once to fill them in.

## Privacy and cost

- Everything is stored locally in the plugin's own store, shared by your sessions.
- To write a status, the last exchange of a project (your last message and Claude's last reply) is sent to
  Claude Haiku through your own Claude Code session. Each analysis costs a fraction of a cent, counted in that session's usage.
- Nothing is sent anywhere else.

## Development

```
claude plugin validate .
claude plugin test .
```

Run it from a working copy with `claude --plugin-dir <this folder>`.

## License

MIT
