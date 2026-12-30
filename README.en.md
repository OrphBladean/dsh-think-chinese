# dsh-think-chinese

A DeepSeek Harness (DSH) plugin that forces every thinking output to be written in Chinese while the final answer still follows the user's language.

[中文](README.md)

## What it does

Before every model request, DSH assembles a system prompt. This plugin adds one instruction to it:

> **Every thinking output must be written in Chinese**, including planning, tool selection, self-checking, uncertainty, and error analysis, with no exceptions — even when the conversation, tool results, or files use another language. Keep the final answer in the user's language, and keep code, commands, paths, and other literal content in their required syntax.

All expanded “Think” content is then Chinese, without forcing the final answer into Chinese.

- No extra model calls and no extra cost.
- Does not rewrite the session log or interfere with tool calls; existing sessions keep working.
- Start a **new session** to verify after installation; because the plugin registers a global prompt section, it may also take effect on the next model request of an existing session.

## Install

### From the Plugins page

1. Open **Plugins**.
2. Click **Add plugin** and select this repository directory (or the published package name).
3. Confirm the row **Think in Chinese / 中文思考** appears.
4. Start a new session.

### From the command line

```sh
# Install straight from GitHub
dsh plugin --profile web add github:OrphBladean/dsh-think-chinese

# Or clone locally and install
git clone https://github.com/OrphBladean/dsh-think-chinese.git
dsh plugin --profile web add ./dsh-think-chinese
```

Replace `web` with your profile name, then start a **new session**.

## Configuration

Override the plugin row in your profile's `cordis.patch.yml`:

```yaml
- id: dsh-think-chinese
  config:
    enabled: true
    language: Simplified Chinese (简体中文)
    extra: ''
```

| Option | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Set to `false` to skip the instruction without unloading the bundle. |
| `language` | `Simplified Chinese (简体中文)` | The reasoning language name written into the prompt. |
| `extra` | `''` | Extra requirement appended to the instruction. |

## Verify

1. Confirm the plugin row is enabled in **Plugins**.
2. Start a new session and ask a question that needs reasoning.
3. Expand the **Think** row and confirm all reasoning is Chinese while the final answer stays in your language.

## How it works

The package is a Host-only DSH bundle. `apply(ctx, config)` registers one prompt section named `dsh-think-chinese` through `ctx.systemPrompt.section()`, placed after the deployment persona and before tool guidance. It writes no session events and registers no tools or HTTP endpoints.

## Limitations

- This is a strict prompt-level requirement, not a hard decoding constraint; a model may still mix languages in edge cases.
- It only affects newly generated reasoning. Existing saved reasoning is not translated; use the built-in experimental *Reasoning translation* feature if you need a translation of displayed reasoning.
- Models without visible reasoning are unaffected.
- The final answer language stays “follow the user”. Add a requirement to `extra` if you want the answer forced into Chinese too.

## Development

```sh
npm install
npm test
```

Developed and verified on DSH `0.2.2-rc.5`, using the built-in `systemPrompt` service and the `@deepseek-ai/schemastery` validator.

## License

MIT
