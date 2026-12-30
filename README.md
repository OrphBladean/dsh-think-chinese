# dsh-think-chinese

中文思考插件：让 **DeepSeek Harness（DSH）** 的所有思考输出都强制使用中文，最终回答仍跟随用户语言。

[English](README.en.md)

## 它做什么

DSH 在每次向模型发送请求前，会组装一份系统提示词。本插件向其中加入一条固定指令：

> **所有思考输出都必须使用中文**，包括规划、工具选择、自我检查、不确定性与错误分析，没有任何例外；即使对话、工具结果或文件使用其他语言。最终回答继续使用用户的语言；代码、命令、路径等字面内容保持原有语法。

这样模型展开的 “Think / 思考” 内容全部是中文，而不会把最终答案也强制成中文。

- 不额外调用模型，不产生额外费用。
- 不改写会话记录，不干预工具调用，已有会话可以正常继续。
- 建议安装后**新建会话**验证；本插件注册的是全局系统提示词段落，也可能在当前会话的下一次模型请求时就生效。

## 安装

### 方式一：Plugins 页面（本地目录）

1. 打开 **Plugins**。
2. 点击 **Add plugin**，选择本仓库目录（或发布后的包名）。
3. 确认插件列表出现 **中文思考 / Think in Chinese**。
4. 新建一个会话生效。

### 方式二：命令行

```sh
# 直接从 GitHub 安装
dsh plugin --profile web add github:OrphBladean/dsh-think-chinese

# 或克隆到本地后安装
git clone https://github.com/OrphBladean/dsh-think-chinese.git
dsh plugin --profile web add ./dsh-think-chinese
```

把 `web` 换成你实际使用的 profile 名称。安装完成后同样需要**新建会话**。

## 配置

在 profile 的 `cordis.patch.yml` 中按插件行 id 覆盖配置：

```yaml
- id: dsh-think-chinese
  config:
    enabled: true
    language: Simplified Chinese (简体中文)
    extra: ''
```

| 配置 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 设为 `false` 时不注册指令，可临时关闭而无需卸载插件。 |
| `language` | `Simplified Chinese (简体中文)` | 写入提示词的思考语言名称。可以改成 `日本語`、`Traditional Chinese (繁體中文)` 等。 |
| `extra` | `''` | 追加到指令末尾的额外要求，例如补充术语或格式约束。 |

## 验证

1. 在 **Plugins** 中确认插件行已启用。
2. 新建会话，提出一个需要推理的问题。
3. 展开回答中的 “Think / 思考” 行，确认推理内容全部为中文，而最终答案仍是你的提问语言。

## 工作原理

插件是一个 Host-only DSH bundle，导出 `apply(ctx, config)`，通过 `ctx.systemPrompt.section()` 注册名为 `dsh-think-chinese` 的提示词段落，位置在部署 persona 之前、工具指引之前。插件不写入会话事件，也不注册任何工具或 HTTP 接口。

## 已知限制

- 这是**提示词层面的强制要求**，不是模型解码层面的硬保证；极少数模型或提示词冲突下仍可能混用语言。
- 只影响新生成的推理，不会翻译历史会话中已经保存的思考内容；若需要译文，可使用 DSH 自带的 *Reasoning translation* 实验性功能。
- 对不输出可见推理内容的模型无明显效果。
- 最终回答语言由指令保持为“跟随用户”，若希望最终回答也强制中文，可在 `extra` 中补充要求。

## 开发

```sh
npm install
npm test
```

插件在 DSH `0.2.2-rc.5` 上开发并验证，依赖 DSH 内置的 `systemPrompt` 服务与 `@deepseek-ai/schemastery` 校验器。

## 许可

MIT
