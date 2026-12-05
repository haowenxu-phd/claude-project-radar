# Install and deploy Project Radar

**English** · [中文](#中文安装部署指南)

- [Requirements](#requirements)
- [1. Terminal: one line](#1-terminal-one-line)
- [2. Shell / scripts / CI](#2-shell--scripts--ci)
- [3. Claude desktop app](#3-claude-desktop-app)
- [4. A whole team, per repository](#4-a-whole-team-per-repository)
- [5. From a local copy (hacking on it)](#5-from-a-local-copy-hacking-on-it)
- [6. Phone: Remote Control](#6-phone-remote-control)
- [Settings](#settings)
- [Update, disable, uninstall](#update-disable-uninstall)
- [Check that it works](#check-that-it-works)
- [Troubleshooting](#troubleshooting)

## Requirements

| | |
| --- | --- |
| Claude Code | A recent release. Project Radar is a *mod* (function hooks with panes), an early-access feature that older builds do not load. |
| Where it draws | Claude desktop app (Code tab), the terminal (fullscreen layout docks the pane), VS Code, and the Claude mobile app through Remote Control. |
| Desktop-only extras | *↗ Open session*, quick reply and live session state use the Claude desktop app's session list. Elsewhere those parts hide themselves; everything else works. |
| Account | Any account that runs Claude Code. Status analysis uses Claude Haiku through your own session. |
| OS | Windows, macOS, Linux. |

## 1. Terminal: one line

In any Claude Code terminal session:

```
/plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

1. `Add marketplace? github:haowenxu-phd/claude-project-radar`: type `y`.
2. Pick a scope. **User** (the first choice) means every project on this computer.
3. You see `Installed project-radar. Plugin is now active.` The pane opens in this session right away,
   and at the start of every later one.

## 2. Shell / scripts / CI

```bash
claude plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

Useful flags:

| Flag | Effect |
| --- | --- |
| `-s user` / `-s project` / `-s local` | Where it is installed: you everywhere, this repository for everyone, or this repository just for you |
| `--config language=en` | Set the UI language at install (`auto`, `zh`, `en`) |
| `--json` | One machine-readable result line, for scripts |

Two steps, if you prefer to add the marketplace first:

```bash
claude plugin marketplace add haowenxu-phd/claude-project-radar
claude plugin install project-radar@claude-project-radar
```

## 3. Claude desktop app

1. Click **+** next to the prompt box.
2. **Plugins** → **Add marketplace** → enter `haowenxu-phd/claude-project-radar`.
3. Find **project-radar** → **Add plugin**.
4. Start a new session (or keep working: it loads in new sessions). The *Project Radar* pane opens beside the chat.

`/plugin` typed in the desktop app's prompt is not available there; use the **+** menu, or install
from a terminal once (user scope) and the desktop app's sessions load it too.

## 4. A whole team, per repository

In the repository's root:

```bash
claude plugin install project-radar --marketplace haowenxu-phd/claude-project-radar --scope project
```

This records the marketplace and the plugin in the repository's `.claude/settings.json`. Commit that file.
Claude Code then picks the plugin up for teammates who open the repository; they may be asked to confirm
the marketplace or trust the folder first.

## 5. From a local copy (hacking on it)

```bash
git clone https://github.com/haowenxu-phd/claude-project-radar
claude --plugin-dir ./claude-project-radar
```

`--plugin-dir` loads it for that session only, and reloads it when you save a file. For sessions you
don't start yourself (the desktop app, an SDK host), name the folder in `CLAUDE_CODE_PLUGIN_DIRS`, either in
the environment or in the `env` block of `~/.claude/settings.json`:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "/absolute/path/to/claude-project-radar" } }
```

Or install it from the folder, so `/reload-plugins` picks up your edits:

```bash
claude plugin marketplace add ./claude-project-radar
claude plugin install project-radar@claude-project-radar
```

Run the checks before a pull request:

```bash
claude plugin validate .
claude plugin test .
```

## 6. Phone: Remote Control

1. Install Project Radar on the computer (any method above) and use the Claude desktop app there.
2. In the desktop app, turn on **Remote Control** for a session (Environment → Remote Control).
3. Open that session in the Claude mobile app. Panes from mods are drawn for the phone: the radar shows up
   there, laid out in one column.
4. On a card, type in the reply box or tap **▶ Continue**. The message goes to that project's session on your
   computer, which picks it up and keeps working.

*↗ Open session* is hidden on the phone (it opens a window on the computer). The computer must stay on and
the desktop app open.

## Settings

| Option | Values | Default |
| --- | --- | --- |
| `language` | `auto` (system language), `zh`, `en` | `auto` |

Change it in the pane's language dropdown (kept across sessions), in `/config`, or from a shell:

```bash
echo '{"language":"en"}' | claude plugin configure project-radar --values-stdin
```

## Update, disable, uninstall

```bash
claude plugin marketplace update claude-project-radar   # fetch the newest catalog
claude plugin update project-radar                      # then restart Claude Code
claude plugin disable project-radar
claude plugin enable project-radar
claude plugin uninstall project-radar
```

Uninstalling leaves the saved statuses in the plugin's store. Reinstalling picks them up again.

## Check that it works

1. In a session, type `/radar`. You should see `Project Radar opened.` and the pane.
2. Type `/radar-demo`. The pane switches to fictional projects with a purple **DEMO MODE** chip.
   Type `/radar-demo` again to return to yours.
3. Ask Claude: *"Use radar_status: what is waiting on me?"* It should list your projects.
4. `claude plugin list` shows `project-radar` as enabled.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| No pane, no `/radar` command | Update Claude Code; mods need a recent build. Check `claude plugin list`. Start a new session after installing from the desktop app. |
| Pane is empty | You have no Claude Code history yet (`~/.claude/projects` is empty), or the folder isn't readable. Press **⟳ Refresh**. |
| Every card says *Not analyzed* | Press **✦ Analyze N unknown projects** once. New turns update the current project by themselves. |
| No *↗ Open session* or reply box | Those use the Claude desktop app's session list; they hide in a plain terminal. The session must still exist (not archived). |
| *Open session* does nothing | Your OS needs the `claude://` link handler that the Claude desktop app installs. Reinstall the desktop app, or open the session from the sidebar. |
| A reply says *Could not send* | The target session was archived or deleted, or is the session you are typing in. |
| Wrong language | Pick it in the pane's language dropdown, or set `language`. |
| `ui.press hook skipped` line in the transcript | You are on a pre-0.3.1 copy: update the plugin. |

---

# 中文安装部署指南

## 环境要求

- **Claude Code**：较新版本。项目雷达是 *mod*（带面板的函数 hook 插件），属于抢先体验功能，旧版本加载不了。
- **能在哪里显示**：Claude 桌面应用（Code 标签页）、终端（全屏布局下面板停靠在旁边）、VS Code，以及通过 Remote Control 连接的 Claude 手机 App。
- **只有桌面应用才有的功能**：「↗ 打开会话」、快速回复和会话实时状态，依赖桌面应用的会话列表。在其他地方这些部分会自动隐藏，其余功能照常可用。
- **系统**：Windows、macOS、Linux 都支持。

## 1. 终端一行安装

```
/plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

提示 `Add marketplace?` 时输入 `y`，安装范围选 **User**（对这台电脑上的所有项目生效）。装好后当前会话立刻出现面板，之后每个会话开始时也会自动打开。

## 2. 命令行 / 脚本 / CI

```bash
claude plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

常用参数：
- `-s user` / `-s project` / `-s local`：安装范围，分别是你自己所有项目、这个仓库的所有人、这个仓库只给你自己。
- `--config language=zh`：安装时就设好界面语言（`auto`、`zh`、`en`）。
- `--json`：输出一行机器可读的结果，方便脚本处理。

## 3. Claude 桌面应用

输入框旁边的 **+** → **Plugins** → **Add marketplace** → 填 `haowenxu-phd/claude-project-radar` → 找到 **project-radar** → **Add plugin**。新开一个会话，面板就会出现在对话旁边。

## 4. 团队统一部署（按仓库）

在仓库根目录运行：

```bash
claude plugin install project-radar --marketplace haowenxu-phd/claude-project-radar --scope project
```

这会把插件写进仓库的 `.claude/settings.json`，把这个文件提交上去即可。队友用 Claude Code 打开这个仓库时就会用上这个插件，可能需要先确认添加 marketplace 或信任这个文件夹。

## 5. 本地副本（想改代码）

```bash
git clone https://github.com/haowenxu-phd/claude-project-radar
claude --plugin-dir ./claude-project-radar
```

如果会话不是你自己用命令启动的（比如桌面应用），就把这个文件夹的绝对路径写进 `~/.claude/settings.json` 的 `env` 里：`{"env": {"CLAUDE_CODE_PLUGIN_DIRS": "/绝对路径/claude-project-radar"}}`。提 PR 前请先跑 `claude plugin validate .` 和 `claude plugin test .`。

## 6. 手机遥控（Remote Control）

1. 在电脑上装好项目雷达，并使用 Claude 桌面应用。
2. 在桌面应用里给某个会话打开 **Remote Control**（Environment → Remote Control）。
3. 在 Claude 手机 App 里打开这个会话，项目雷达面板会以单列布局显示在手机上。
4. 在卡片的回复框里打字，或者点「▶ 继续」，消息会发到电脑上对应项目的会话里，它收到后会接着干活。

手机上没有「↗ 打开会话」按钮，因为它是在电脑上打开窗口的。电脑需要保持开机，桌面应用也要开着。

## 设置

`language`：`auto`（跟随系统，默认）、`zh`、`en`。可以在面板的语言下拉框里改（会一直保留），也可以在 `/config` 里改，或者用命令：

```bash
echo '{"language":"zh"}' | claude plugin configure project-radar --values-stdin
```

## 更新、停用、卸载

```bash
claude plugin marketplace update claude-project-radar
claude plugin update project-radar        # 更新后需要重启 Claude Code
claude plugin disable project-radar
claude plugin enable project-radar
claude plugin uninstall project-radar
```

卸载不会删除已保存的状态，重新安装后会自动恢复。

## 检查是否装好

1. 输入 `/radar`，看到「项目雷达已打开。」和面板。
2. 输入 `/radar-demo`，面板切换成虚构项目，并带一个紫色的「演示模式」标签。再输一次就切回来。
3. 问 Claude：「用 radar_status 看看哪些项目在等我」，它应该能列出你的项目。

## 常见问题

| 现象 | 解决办法 |
| --- | --- |
| 没有面板，也没有 `/radar` 命令 | 更新 Claude Code，mod 需要较新版本；用 `claude plugin list` 确认插件已启用；在桌面应用里装完后要新开一个会话。 |
| 面板是空的 | 你还没有 Claude Code 的历史记录（`~/.claude/projects` 是空的），或者这个文件夹读不了。点「⟳ 刷新」试试。 |
| 卡片都显示「未分析」 | 点一次「✦ 分析 N 个未知项目」。之后每轮新对话都会自动更新当前项目。 |
| 没有「打开会话」按钮或回复框 | 这两个功能依赖桌面应用的会话列表，在纯终端里会隐藏。另外，会话必须还在（没有被归档）。 |
| 点「打开会话」没反应 | 系统里需要有 Claude 桌面应用注册的 `claude://` 链接处理程序。重装桌面应用，或者直接从侧边栏打开会话。 |
| 回复显示「没能发给…」 | 目标会话已经归档或删除，或者就是你正在打字的这个会话。 |
