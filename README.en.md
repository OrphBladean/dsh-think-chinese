# dsh-think-chinese

A DeepSeek Harness (DSH) plugin that forces every thinking output to be written in Chinese while the final answer still follows the user's language.

[中文](README.md)

## What it does

The plugin enforces Chinese reasoning in two layers:

1. **A Chinese system-prompt section** requiring every thinking output to be Chinese.
2. **A user-role reminder before every model step**, appended through `agent/pre-step`.

A system-prompt instruction alone can be ignored in long, English-heavy sessions or after tool results, and DSH's `minimal` preset uses a complete persona that suppresses every other prompt section. The per-step reminder lands immediately before each model request and carries the rule in Chinese, so it covers both cases.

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
| `language` | `简体中文` | Target language name written into the instruction and reminder. |
| `reminder` | `every-step` | `every-step`: remind before every model step, including tool continuations; `every-turn`: only on a turn's first step; `off`: keep the system section only. |
| `extra` | `''` | Extra text appended to the system-prompt section only. |

## Verify

1. Confirm the plugin row is enabled in **Plugins**.
2. Ask a reasoning question in an existing long session or a new session.
3. Expand the **Think** row and confirm this step's reasoning is Chinese while the final answer stays in your language.
4. You can see the plugin's context reminders (produced by `dsh-think-chinese`) in the session, showing that the per-step reminder reached the model.

## Why not only a system prompt

Two failure modes were reproduced from real session logs:

- The system prompt already contained the Chinese rule, but long, English-heavy sessions still drifted back to English after tool calls.
- DSH's `minimal` preset sets `persona.complete = true`, which by DSH's prompt rules suppresses all other sections.

v1.2.0 therefore adds an `agent/pre-step` layer that appends a fresh user-role context reminder before every model request. This matches what community plugins such as `dsh-thinking-language` and `dsh-thinking-zh` do; this plugin also writes the rule text itself in Chinese to reinforce the language signal.

## How it works

The package is a Host-only DSH bundle. `apply(ctx, config)`:

- registers a prompt section named `dsh-think-chinese` through `ctx.inject(['systemPrompt'], ...)`, ordered right after the deployment persona (order 1);
- appends a user-role context message through `ctx.on('agent/pre-step', ...)` to the end of `decision.messages` for each step, with a fresh `randomUUID()` id and `source.kind = "dsh-think-chinese"`, `form: notice`;
- leaves empty first steps, filtered empty batches, `reject` decisions, aborted requests, and retries that already carry this plugin's reminder untouched.

It registers no tools, HTTP endpoints, or new session event types.

## Limitations

- This is a strict prompt-level requirement, not a hard decoding constraint; a model may still ignore it in rare cases.
- `every-step` adds one short context message per model step and costs a small number of input tokens; use `every-turn` or `off` to reduce that.
- It only affects newly generated reasoning. Existing saved reasoning is not translated; use the built-in experimental *Reasoning translation* feature if you need a translation of displayed reasoning.
- Models without visible reasoning are unaffected.
- `extra` is written only to the system-prompt section, so it does not apply when a preset suppresses that section (for example `minimal`).

## Development

```sh
npm install
npm test
```

Developed and verified on DSH `0.2.2-rc.5`, using the built-in `systemPrompt` service, the `agent/pre-step` event, and the `@deepseek-ai/schemastery` validator.

## License

MIT
