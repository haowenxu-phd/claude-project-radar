# Project Radar for AI agents

This file is for agents (Claude Code, or any agent driving Claude Code) that want to **install Project Radar
for a user** or **use its tools**. Humans: see [README.md](README.md) and [INSTALL.md](INSTALL.md).

## What it is

A Claude Code plugin (a *mod*: function hooks with panes). It keeps one status per project the user has worked
on with Claude Code: `action`, `failed`, `next_input`, `in_progress`, `stage_done`, `done`, or none, plus a
one-sentence next step for the user and the time since last activity. It shows them in a list pane and a
board pane, and exposes four tools.

## Install it for the user (non-interactive)

Ask the user before installing. This adds a marketplace and a plugin to their Claude Code configuration.

```bash
claude plugin install project-radar --marketplace haowenxu-phd/claude-project-radar --scope user --json
```

- Exit code `0` and a JSON line with the result: installed. It loads in the current interactive session and in new ones.
- Scope: `user` (all their projects), `project` (writes the repository's `.claude/settings.json`, shared with the team), `local` (this repository, just them).
- Language: add `--config language=zh` or `--config language=en`. The default `auto` follows the system.

Verify:

```bash
claude plugin list --json      # project-radar is listed and enabled
```

In a session, the four tools below are listed as `mcp__project-radar__<name>`, and `/radar` opens the pane.
They are deferred: load them with tool search (`radar status`) if their schemas are not in your tool list.

Update or remove:

```bash
claude plugin marketplace update claude-project-radar && claude plugin update project-radar
claude plugin uninstall project-radar
```

## Tools

### `radar_status`: read-only

Lists projects with status, folder, time since last activity, the desktop session's live state, the user's next step, and where the project stands.

```json
{ "only_needs_me": true }
```

`only_needs_me` (optional, default `false`) keeps only `action`, `failed` and `next_input`. The result is plain
text, most urgent first. Within a status, the longest-waiting comes first.

Use it when the user asks *"what's waiting on me?"*, *"what was I working on?"*, *"which projects are stuck?"*, or
*"what should I do next?"*.

### `radar_set_status`

Records a project's status and the user's next step. Manual statuses are marked ✎ in the UI.

```json
{
  "project": "Recipe app",
  "state": "next_input",
  "next_action": "Describe the boss for level 2",
  "summary": "Level 1 is playable"
}
```

- `project` (optional): title, folder path or key. Leave it out for the project of the current session.
- `state` (required): `action` (waits on the user now), `failed` (failed or stuck), `next_input` (stage done; next stage needs the user's input), `in_progress` (still running), `stage_done` (done for now), `done` (project finished), `unknown` (clear the status).
- `next_action`: one concrete sentence, in the user's language.
- `summary`: one sentence on where the project stands.

**When to call it:** at the end of a piece of work that leaves something for the user. For example: you ask them to
choose between options (`action`), a run failed and they must decide what to do (`failed`), or a milestone is finished and
the next one needs their requirements (`next_input`). Project Radar also writes a status automatically after
every turn, so call it only when you know better than the automatic summary, or when the user asks.

### `radar_open`

```json
{ "view": "board", "language": "en" }
```

Opens the list (`"list"`, default) or board (`"board"`) pane for the user. `language` (optional: `"auto"`, `"zh"`, `"en"`)
switches the UI language, the same as the pane's dropdown.

### `radar_demo`

```json
{ "on": true }
```

Shows fictional sample projects in place of the user's. Use it for screenshots or a first look. Turn it off afterwards.

## Suggested CLAUDE.md snippet

Users who want every agent to keep the radar accurate can add this to `~/.claude/CLAUDE.md`:

```markdown
## Project Radar
When you finish a piece of work that leaves something for me (a decision, a test, input for the next
stage), call `radar_set_status` for this project with a one-line `next_action` in my language.
When I ask what needs me, call `radar_status` with `only_needs_me: true`.
```

## Data and privacy

- Statuses live in the plugin's local store on the user's machine.
- Automatic analysis sends the project's last user message and last assistant reply to Claude Haiku through the user's own session.
- Quick replies from the pane go to the user's own sessions through the Claude desktop app.
- Demo mode reads and shows nothing of the user's.
