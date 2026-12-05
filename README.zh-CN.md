# 项目雷达 · Project Radar for Claude Code

[English](README.md) · **中文**

同时开着十几个 Claude Code 项目，经常忘了哪个在等你？项目雷达在对话旁边放一个面板，列出你所有的项目，
每个项目都标出**多久没动了**和**下一步需要你做什么**，不会再有项目因为等你而悄悄搁置。

- **自动发现项目**：从 Claude Code 的历史记录（`~/.claude/projects`）里读，不用任何设置。
- **按闲置时间着色**：绿 ≤1 天 · 黄绿 ≤3 天 · 黄 ≤7 天 · 橙 ≤14 天 · 红 更久。
- **状态符号**：❗ 需要我行动 · ✖ 失败/卡住 · ➜ 下一阶段需要我的输入 · ◐ 进行中 · ✔ 阶段完成 · ■ 已完结。
- **自动写「下一步」**：每轮对话结束后，Claude Haiku 读你最后的问题和 Claude 的回答，写一句具体的下一步，
  比如「刷新 lulc_map.html 查看草坪是否被标成水泥，决定是否继续改草/水泥分类」。
- **两种视图**：
  - **列表**：可折叠，按项目最初建立的月份分组；❗ 和 ✖ 排最前，等得越久越靠上。
  - **看板**：Trello 式，每个状态一列，颜色和列表一致；用「移到…」手动挪卡片。
- **一键跳到会话**：「↗ 打开会话」在 Claude 桌面应用里打开这个项目最近的会话。
  卡片上还会显示侧边栏的实时状态（在等你回复、正在运行、出错、有未读回复）。
- **中文 / English**：默认跟随系统语言，可以在面板上的语言下拉框里切换，也可以在插件设置里固定。

## 安装

在 Claude Code 的终端会话里输入：

```
/plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

先输入 `y` 添加 marketplace，再选安装范围。也可以在命令行里运行：

```
claude plugin install project-radar --marketplace haowenxu-phd/claude-project-radar
```

在 Claude 桌面应用里：点输入框旁边的 **+** → **Plugins** → **Add marketplace** →
填 `haowenxu-phd/claude-project-radar` → **Add plugin**。

之后每个会话开始时，面板会自动打开。

> 项目雷达是 Claude Code 的 *mod*（带面板界面的函数 hook），属于 Claude Code 的抢先体验功能。
> 请使用较新版本的 Claude Code，旧版本加载不了 mod。

## 使用

| 命令 | 作用 |
| --- | --- |
| `/radar` | 打开列表面板 |
| `/radar-board` | 打开 Trello 式看板 |
| `/radar-note <文字>` | 手动写下当前项目的下一步（标为 ❗）；不带文字则清除 |
| `/radar-done` | 把当前项目标为已完结 |

老项目一开始没有状态。点一次「分析 N 个未知项目」就能补上。

## 隐私和费用

- 所有状态都保存在本机，存在插件自己的存储里，你的各个会话共享。
- 写状态时，会把这个项目最后一轮交流（你最后的消息和 Claude 最后的回答）通过你自己的 Claude Code 会话发给
  Claude Haiku。每次分析花费不到一美分，计入那个会话的用量。
- 不会发到其他任何地方。

## 许可证

MIT
