# dsh-think-chinese

中文思考插件：让 **DeepSeek Harness（DSH）** 的所有思考输出都强制使用中文，最终回答仍跟随用户语言。

[English](README.en.md)

## 它做什么

本插件用两层机制强制中文思考：

1. **中文系统提示词段落**：向系统提示词加入“所有思考输出必须使用中文”的强制规则。
2. **每步一条用户级提醒**：在每次模型请求前，通过 `agent/pre-step` 追加一条短提醒，要求本步继续使用中文推理。

只有系统提示词时，长会话、英文历史或工具调用之后模型仍可能滑回英文；`minimal` 预设的 complete persona 还会屏蔽所有额外系统提示词段落。第二层提醒紧贴模型请求、并把规则本身写成中文，因此对这两种情况同样生效。

- 不额外调用模型，不产生额外费用。
- 提醒作为本插件来源的 context 消息记入会话（`source.kind = "dsh-think-chinese"`），不冒充用户输入。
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

## 为什么不只写系统提示词

在实际会话日志中可以复现两类失效：

- 系统提示词已经包含中文要求，但长时间、以英文为主的会话在工具调用后仍会让推理滑回英文。
- DSH 的 `minimal` 预设使用 `persona.complete = true`，按 DSH 的提示词规则会抑制其他所有 section。

因此 v1.2.0 增加了 `agent/pre-step` 层：在每一步模型请求前追加一条**新的、本插件来源的 user-role 上下文提醒**。这与社区中 `dsh-thinking-language`、`dsh-thinking-zh` 等插件的做法一致；本插件同时把规则文本本身改为中文，以强化语言信号。

## 工作原理

插件是 Host-only DSH bundle，导出 `apply(ctx, config)`：

- 通过 `ctx.inject(['systemPrompt'], ...)` 注册名为 `dsh-think-chinese` 的提示词段落，位置紧跟在部署 persona 之后（order 1）。
- 通过 `ctx.on('agent/pre-step', ...)` 在每一步的 `decision.messages` 末尾追加一条 user-role 上下文消息；消息以 `randomUUID()` 生成新 id，来源标记为 `dsh-think-chinese`，`form: notice`。
- 空的首步、被过滤掉的空步骤、`reject` 决策、已中止的请求、以及已经带有本插件提醒的重试步骤都不会被注入。

插件不注册工具、不提供 HTTP 接口、不修改会话事件类型。

## 已知限制

- 这是**提示词层面的强制要求**，不是模型解码层面的硬锁定；不同模型仍可能有极少数不遵守的情况。
- `every-step` 会在每个模型步骤追加一条短上下文消息，增加少量输入 token；可改用 `every-turn` 或 `off` 控制成本。
- 只影响新生成的推理，不会翻译历史会话中已保存的思考内容；需要译文可使用 DSH 自带的 *Reasoning translation* 实验性功能。
- 对不输出可见推理内容的模型无明显效果。
- `extra` 只写入系统提示词段落；当预设屏蔽该段落（例如 `minimal`）时不会生效。

## 开发

```sh
npm install
npm test
```

插件在 DSH `0.2.2-rc.5` 上开发并验证，使用 DSH 内置的 `systemPrompt` 服务、`agent/pre-step` 事件与 `@deepseek-ai/schemastery` 校验器。

## 许可

MIT
