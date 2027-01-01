# dsh-think-chinese

[![npm](https://img.shields.io/npm/v/@nahidaos/dsh-think-chinese?label=npm)](https://www.npmjs.com/package/@nahidaos/dsh-think-chinese)

强化中文思考插件：让 **DeepSeek Harness（DSH）** 尽量用中文进行内部推理，最终回答仍跟随用户语言。

[English](README.en.md)

## 它做什么

本插件用三层机制把中文思考要求放到离模型最近的位置：

1. **末尾的最高优先级系统提示词段落**：放在系统提示词最后（order `10300`），要求从第一个推理 token 起使用中文，禁止先用英文或其他语言思考再翻译。
2. **每步一条短的用户级提醒**：通过 `agent/pre-step` 在每次模型请求前追加一条中文提醒。
3. **英文输出后的纠正**：监听最终 reasoning 块和工具结果；如果检测到英文推理或英文为主的工具输出，下一步会切换成“纠正”文案或“工具输出是英文也不改变思考语言”的文案。

- 不额外调用模型，不产生额外费用。
- 提醒以本插件来源的 context 消息记入会话（`source.kind = "dsh-think-chinese"`），不冒充用户输入。
- 不改写模型输出，不干预工具调用；旧会话也能继续使用。
- 安装或升级后不需要重启整个 DSH：插件管理器禁用再启用即可热重载（本机已验证）。

## 安装

### 方式一：Plugins 页面（本地目录）

1. 打开 **Plugins**。
2. 点击 **Add plugin**，选择本仓库目录（或发布后的包名）。
3. 确认插件列表出现 **中文思考 / Think in Chinese**。
4. 新建会话验证。

### 方式二：命令行

```sh
# 从 npm 安装
dsh plugin --profile web add @nahidaos/dsh-think-chinese

# 直接从 GitHub 安装
dsh plugin --profile web add github:OrphBladean/dsh-think-chinese

# 或克隆到本地后安装
git clone https://github.com/OrphBladean/dsh-think-chinese.git
dsh plugin --profile web add ./dsh-think-chinese
```

把 `web` 换成你实际使用的 profile 名称。

## 配置

在 profile 的 `cordis.patch.yml` 中按插件行 id 覆盖配置：

```yaml
- id: dsh-think-chinese
  config:
    enabled: true
    language: 简体中文
    reminder: every-step
    extra: ''
```

| 配置 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 设为 `false` 时不注册任何提示词或提醒。 |
| `language` | `简体中文` | 写入提示词和提醒的目标语言名称。 |
| `reminder` | `every-step` | `every-step`：每一步模型请求前都提醒（含工具调用后的续步）；`every-turn`：只在每轮第一步提醒；`off`：只保留系统提示词段落，不注入消息。 |
| `extra` | `''` | 追加到系统提示词段落末尾的额外要求（不会重复写入每步提醒）。 |

## 验证

1. 在 **Plugins** 中确认插件行已启用。
2. 在已有长会话或新建会话中提出一个需要推理的问题。
3. 展开 “Think / 思考” 行，确认本步推理为中文；最终答案仍是用户语言。
4. 在会话中可看到本插件产生的上下文提醒（来自 `dsh-think-chinese`），说明每步提醒已送达模型。

## 为什么仍然可能看到英文

这不是可以只靠提示词彻底解决的问题。**V4.1-Flash（API 模型名 `deepseek-flash`）在长会话、工具调用多的场景中，会无视系统提示词，继续用英文写原始 reasoning。** 相关上游记录：

- [deepseek-ai/DeepSeek-V3#1826](https://github.com/deepseek-ai/DeepSeek-V3/issues/1826)：DSH 会话日志显示，系统提示、人格设定和指令文件都要求中文思考，但 V4.1-Flash 在长会话 compaction 后 reasoning 中文占比降到 2%–8%；切换 provider 也没有立即改善；目前没有官方的 reasoning 语言 API 参数。
- [deepseek-ai/DeepSeek-V3#1255](https://github.com/deepseek-ai/DeepSeek-V3/issues/1255)：受控实验显示，语境语言的影响很大；直接的 “Think in Chinese” 指令比输出层提示更稳定，但不能保证在所有工具会话中都持续生效。
- 社区同类插件也把这个限制写进 README：例如 [yinghan-123/dsh-thinking-language](https://github.com/yinghan-123/dsh-thinking-language) 明确说“模型是否遵守仍不在插件的控制范围内”，并额外提供显示层守卫。

本插件在 v1.3.0 做了能做的最强提示词层加固：末尾系统段落、每步提醒、以及英文输出后的纠正。本机实测仍可能看到英文 reasoning，说明模型侧的漂移无法靠继续加提示词保证消除。

如果你需要**显示出来的思考链必定是中文**，需要另外一层保障：

- 启用 DSH 自带的 **Reasoning translation** 实验性功能，把显示的英文 reasoning 翻译成中文（会发送 reasoning 内容到所选翻译服务，使用 DeepSeek route 时还会产生额外费用）；
- 或使用显示层语言守卫，把非中文 reasoning 折叠/隐藏，并提供查看原文的操作；
- 或者在新会话中重新开始 —— 新鲜、以中文为主的会话通常更容易保持中文思考，但长工具会话仍可能漂移。

## 工作原理

插件是 Host-only DSH bundle，导出 `apply(ctx, config)`：

- 通过 `ctx.inject(['systemPrompt'], ...)` 注册名为 `dsh-think-chinese` 的提示词段落，order 为 `10300`，位于 persona 和所有工具指引之后；`interpolate: false`。
- 通过 `ctx.on('agent/pre-step', ...)` 在每一步的 `decision.messages` 末尾追加一条 user-role 上下文消息；消息带新 `randomUUID()`、来源标记 `dsh-think-chinese`、`form: notice`。
- 通过 `agent/assistant-stream` 观察最终 reasoning 块，通过 `tools/result` 观察工具输出；英文推理/英文工具输出会让下一步的提醒切换为纠正文案。推理检测使用英文功能词密度，避免把“中文推理里夹代码标识符”误判成英文。
- 空的首步、被过滤掉的空步骤、`reject` 决策、已中止的请求、以及已经带有本插件提醒的重试步骤都不会被注入。

插件不注册工具、不提供 HTTP 接口、不修改会话事件类型。

## 已知限制

- 这是**提示词层面的增强**，不是模型解码层面的硬锁定；在 V4.1-Flash 长工具会话中，即使提示词出现在系统、用户和纠正消息三层，模型仍可能用英文 reasoning。详见上方“为什么仍然可能看到英文”。
- `every-step` 会在每个模型步骤追加一条短上下文消息，增加少量输入 token；可改用 `every-turn` 或 `off` 控制成本。
- 只影响新生成的推理，不会翻译历史会话中已保存的思考内容；需要译文可使用 DSH 自带的 *Reasoning translation* 实验性功能。
- 对不输出可见推理内容的模型无明显效果。
- `extra` 只写入系统提示词段落；当预设屏蔽该段落（例如 `minimal`）时不会生效，但每步提醒仍然有效。

## 开发

```sh
npm install
npm test
```

插件在 DSH `0.2.2-rc.5` 上开发并验证，使用 DSH 内置的 `systemPrompt` 服务、`agent/pre-step` 与 `agent/assistant-stream` 事件、`tools/result` 事件与 `@deepseek-ai/schemastery` 校验器。

## 许可

MIT
