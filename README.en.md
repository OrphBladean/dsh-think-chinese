# dsh-think-chinese

[![npm](https://img.shields.io/npm/v/@nahidaos/dsh-think-chinese?label=npm)](https://www.npmjs.com/package/@nahidaos/dsh-think-chinese)

A DeepSeek Harness (DSH) plugin that strengthens Chinese reasoning while the final answer still follows the user's language.

[中文](README.md)

## What it does

The plugin puts the Chinese-reasoning rule as close to the model as possible in three layers:

1. **A highest-priority system-prompt section at the end**: placed at order `10300`, requiring Chinese from the very first reasoning token and forbidding "think in English first, then translate".
2. **A short user-role reminder before every model step**, appended through `agent/pre-step`.
3. **Corrections after English output**: it observes finalized reasoning blocks and tool results; when they are English-heavy, the next reminder switches to a correction or a "keep thinking in Chinese despite English tool output" message.

- No extra model calls and no extra cost.
- Reminders are recorded as attributed context messages (`source.kind = "dsh-think-chinese"`), not as user input.
- It does not rewrite model output or interfere with tool calls; existing sessions keep working.
- Installing or upgrading does not require restarting DSH; disable and re-enable the plugin row in Plugin Manager to hot-reload it (verified locally).

## Install

### From the Plugins page

1. Open **Plugins**.
2. Click **Add plugin** and select this repository directory (or the published package name).
3. Confirm the row **Think in Chinese / 中文思考** appears.
4. Verify in a new session.

### From the command line

```sh
# Install from npm
dsh plugin --profile web add @nahidaos/dsh-think-chinese

# Install straight from GitHub
dsh plugin --profile web add github:OrphBladean/dsh-think-chinese

# Or clone locally and install
git clone https://github.com/OrphBladean/dsh-think-chinese.git
dsh plugin --profile web add ./dsh-think-chinese
```

Replace `web` with your profile name.

## Configuration

Override the plugin row in your profile's `cordis.patch.yml`:

```yaml
- id: dsh-think-chinese
  config:
    enabled: true
    language: 简体中文
    reminder: every-step
    extra: ''
```

| Option | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Set to `false` to register neither the section nor reminders. |
| `language` | `简体中文` | Target language name written into the instruction and reminders. |
| `reminder` | `every-step` | `every-step`: remind before every model step, including tool continuations; `every-turn`: only on a turn's first step; `off`: keep the system section only. |
| `extra` | `''` | Extra text appended to the system-prompt section only. |

## Verify

1. Confirm the plugin row is enabled in **Plugins**.
2. Ask a reasoning question in an existing long session or a new session.
3. Expand the **Think** row and confirm this step's reasoning is Chinese while the final answer stays in your language.
4. You can see the plugin's context reminders (produced by `dsh-think-chinese`) in the session, showing that the per-step reminder reached the model.

## Why English may still appear

This is not a problem that prompts alone can fully solve. **V4.1-Flash (API model name `deepseek-flash`) is known to ignore system prompts and keep writing raw reasoning in English in long, tool-heavy sessions.** Upstream records:

- [deepseek-ai/DeepSeek-V3#1826](https://github.com/deepseek-ai/DeepSeek-V3/issues/1826): DSH session logs show system prompts, persona, and instruction files all requiring Chinese reasoning, yet V4.1-Flash dropped to 2%–8% Chinese after compaction; switching providers did not immediately help; there is currently no official reasoning-language API parameter.
- [deepseek-ai/DeepSeek-V3#1255](https://github.com/deepseek-ai/DeepSeek-V3/issues/1255): controlled experiments show environment language has a large effect; a direct "Think in Chinese" instruction is more stable than output-level anchoring, but it does not guarantee compliance across all tool sessions.
- Community plugins document the same limit; for example [yinghan-123/dsh-thinking-language](https://github.com/yinghan-123/dsh-thinking-language) states that model compliance is outside the plugin's control and adds an optional display-level guard.

v1.3.0 adds the strongest prompt-level measures: a late system section, a per-step reminder, and corrections after English output. Locally the model may still produce English reasoning, so adding more prompt text cannot guarantee it either.

If you need the **displayed** reasoning chain to always be Chinese, add another layer:

- Enable DSH's experimental **Reasoning translation** to translate displayed English reasoning (this sends reasoning content to the chosen translation service; DeepSeek routes may incur extra cost);
- or use a display language guard that collapses/hides non-Chinese reasoning and offers a view-original action;
- or start a fresh session — new, Chinese-heavy sessions are usually more stable, though long tool sessions can still drift.

## How it works

The package is a Host-only DSH bundle. `apply(ctx, config)`:

- registers a prompt section named `dsh-think-chinese` through `ctx.inject(['systemPrompt'], ...)` at order `10300`, after the persona and all tool guidance; `interpolate: false`;
- appends a user-role context message through `ctx.on('agent/pre-step', ...)` to the end of `decision.messages` for each step, with a fresh `randomUUID()`, `source.kind = "dsh-think-chinese"`, `form: "notice"`;
- observes finalized reasoning blocks via `agent/assistant-stream` and tool results via `tools/result`; English reasoning or English-heavy tool output switches the next reminder to a correction. Reasoning detection uses English function-word density so that Chinese reasoning containing code identifiers is not misclassified;
- leaves empty first steps, filtered empty batches, `reject` decisions, aborted requests, and retries that already carry this plugin's reminder untouched.

It registers no tools, HTTP endpoints, or new session event types.

## Limitations

- This is a **prompt-level enhancement**, not a hard decoding constraint; in long V4.1-Flash tool sessions the model may still use English reasoning even with the rule in the system prompt, the user reminder, and corrective messages.
- `every-step` adds one short context message per model step and costs a small number of input tokens; use `every-turn` or `off` to reduce that.
- It only affects newly generated reasoning. Existing saved reasoning is not translated; use the built-in experimental *Reasoning translation* feature if you need a translation of displayed reasoning.
- Models without visible reasoning are unaffected.
- `extra` is written only to the system-prompt section, so it does not apply when a preset suppresses that section (for example `minimal`); the per-step reminder still works.

## Development

```sh
npm install
npm test
```

Developed and verified on DSH `0.2.2-rc.5`, using the built-in `systemPrompt` service, the `agent/pre-step` event, `agent/assistant-stream`, `tools/result`, and the `@deepseek-ai/schemastery` validator.

## License

MIT
