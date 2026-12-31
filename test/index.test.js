import assert from 'node:assert/strict'
import test from 'node:test'

import {
  Config,
  SECTION_NAME,
  apply,
  buildInstruction,
  buildReminder,
  isEnglishHeavyText,
  isNonCompliantReasoning,
  reminderCore,
} from '../index.js'

const ENGLISH_REASONING = 'The user wants the service restarted. We need to check the current process and then inspect the log file. This is the next step, and it should be done before we answer.'

function fakeCtx() {
  const sections = []
  const listeners = []
  const promptCtx = {
    effect(fn, label) {
      const dispose = fn()
      sections.push({ label, dispose })
      return dispose
    },
    systemPrompt: {
      section(section) {
        sections.push(section)
        return () => {}
      },
    },
  }
  return {
    sections,
    listeners,
    inject(names, callback) {
      if (names.includes('systemPrompt')) callback(promptCtx)
    },
    on(event, listener, options) {
      listeners.push({ event, listener, options })
      return () => {}
    },
  }
}

function listenerFor(ctx, event) {
  const entry = ctx.listeners.find(item => item.event === event)
  assert.ok(entry, `${event} listener was not registered`)
  return entry
}

function fakeAgent(sessionId = 'session-1') {
  const appended = []
  return {
    appended,
    agent: {
      id: sessionId,
      session: {
        id: sessionId,
        append(type, data, options) {
          appended.push({ type, data, options })
        },
      },
    },
  }
}

function payload(agent, overrides = {}) {
  return {
    agent,
    messages: [],
    turn: 1,
    step: 1,
    signal: new AbortController().signal,
    modelSelection: {},
    ...overrides,
  }
}

function decision(messages = [{ role: 'user', source: { kind: 'user' } }]) {
  return { kind: 'enter', messages }
}

test('Config applies defaults', () => {
  const config = Config({})
  assert.equal(config.enabled, true)
  assert.equal(config.language, '简体中文')
  assert.equal(config.extra, '')
  assert.equal(config.reminder, 'every-step')
})

test('the system instruction demands Chinese from the very first reasoning token', () => {
  const text = buildInstruction(Config({}))
  assert.match(text, /^## 强制中文思考（最高优先级）/)
  assert.match(text, /from the very first reasoning token/)
  assert.match(text, /从第一个推理 token 起/)
  assert.match(text, /禁止先用英文或其他语言思考再翻译/)
})

test('a non-Chinese target still receives an enforcement instruction', () => {
  const text = buildInstruction(Config({ language: 'Japanese (日本語)' }))
  assert.match(text, /Highest priority: think in Japanese \(日本語\)/)
})

test('reminder variants distinguish normal, washout, and correction', () => {
  assert.match(buildReminder(Config({})), /^<system-reminder>/)
  assert.match(reminderCore(Config({})), /继续用简体中文完成本步全部内部推理/)
  assert.match(reminderCore(Config({}), 'washout'), /上一步工具输出以英文为主/)
  assert.match(reminderCore(Config({}), 'correction'), /你刚才的思考没有使用简体中文/)
})

test('custom extra text is appended to the section only', () => {
  const config = Config({ extra: 'Keep thinking terse.' })
  assert.match(buildInstruction(config), /Keep thinking terse\.$/)
  assert.doesNotMatch(buildReminder(config), /Keep thinking terse\./)
})

test('reasoning detection flags English prose but not Chinese prose with identifiers', () => {
  assert.equal(isNonCompliantReasoning(ENGLISH_REASONING), true)
  assert.equal(
    isNonCompliantReasoning('我已经检查了 system prompt 和 config，下一步需要修改 index.js 并运行测试。这个改动会影响 process 和 service，但不会改变 API。'),
    false,
  )
  assert.equal(isEnglishHeavyText('error: module not found at /home/user/project/node_modules/example/index.js '.repeat(3)), true)
  assert.equal(isEnglishHeavyText('已经完全处理完毕，没有错误。'.repeat(10)), false)
})

test('apply registers the late section, both observers, and the pre-step listener', () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))

  const section = ctx.sections.find(item => item.name === SECTION_NAME)
  assert.ok(section)
  assert.equal(section.order, 10300)
  assert.equal(section.interpolate, false)

  const pre = listenerFor(ctx, 'agent/pre-step')
  assert.equal(pre.options?.prepend, true)
  assert.ok(ctx.listeners.some(item => item.event === 'agent/assistant-stream'))
  assert.ok(ctx.listeners.some(item => item.event === 'tools/result'))
})

test('a fresh user reminder is added each step', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { agent } = fakeAgent()
  const { listener } = listenerFor(ctx, 'agent/pre-step')

  const result = await listener(payload(agent), async () => decision())
  const reminder = result.messages.at(-1)
  assert.equal(reminder.role, 'user')
  assert.equal(reminder.source.kind, 'dsh-think-chinese')
  assert.equal(reminder.source.form, 'notice')
  assert.match(reminder.content[0].text, /强制思考语言/)
})

test('English tool output switches the next reminder to a washout correction', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { agent } = fakeAgent()
  const { listener: toolListener } = listenerFor(ctx, 'tools/result')
  const { listener: preStep } = listenerFor(ctx, 'agent/pre-step')

  toolListener({ agent }, { content: [{ type: 'text', text: 'module not found at /home/user/project/index.js '.repeat(10) }] })
  const result = await preStep(payload(agent, { step: 2 }), async () => decision())
  assert.match(result.messages.at(-1).content[0].text, /上一步工具输出以英文为主/)
})

test('English reasoning switches the next reminder to a language correction', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { agent } = fakeAgent()
  const { listener: streamListener } = listenerFor(ctx, 'agent/assistant-stream')
  const { listener: preStep } = listenerFor(ctx, 'agent/pre-step')

  streamListener({
    agent,
    frame: { type: 'chunk', chunk: { type: 'block-end', block: { type: 'reasoning', text: ENGLISH_REASONING } } },
  })
  const result = await preStep(payload(agent, { step: 2 }), async () => decision())
  assert.match(result.messages.at(-1).content[0].text, /你刚才的思考没有使用简体中文/)
})

test('every-turn mode skips later steps, off injects nothing', async () => {
  const turnCtx = fakeCtx()
  apply(turnCtx, Config({ reminder: 'every-turn' }))
  const { agent } = fakeAgent()
  const turnListener = listenerFor(turnCtx, 'agent/pre-step').listener
  const later = await turnListener(payload(agent, { step: 2 }), async () => decision())
  assert.equal(later.messages.length, 1)

  const offCtx = fakeCtx()
  apply(offCtx, Config({ reminder: 'off' }))
  const { agent: offAgent } = fakeAgent()
  const offListener = listenerFor(offCtx, 'agent/pre-step').listener
  const off = await offListener(payload(offAgent, { step: 1 }), async () => decision())
  assert.equal(off.messages.length, 1)
})

test('empty request batches are not revived and duplicate reminders are skipped', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { agent } = fakeAgent()
  const { listener } = listenerFor(ctx, 'agent/pre-step')

  const emptyFirst = await listener(payload(agent, { step: 1 }), async () => decision([]))
  assert.equal(emptyFirst.messages.length, 0)

  const filtered = await listener(payload(agent, { step: 1, messages: [{}] }), async () => decision([]))
  assert.equal(filtered.messages.length, 0)

  const duplicate = await listener(payload(agent, { step: 2 }), async () => decision([
    { role: 'user', source: { kind: 'dsh-think-chinese' } },
  ]))
  assert.equal(duplicate.messages.length, 1)
})

test('a reject decision is left untouched', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { agent } = fakeAgent()
  const { listener } = listenerFor(ctx, 'agent/pre-step')
  const rejected = await listener(payload(agent), async () => ({ kind: 'reject' }))
  assert.deepEqual(rejected, { kind: 'reject' })
})

test('enabled: false registers nothing', () => {
  const ctx = fakeCtx()
  apply(ctx, Config({ enabled: false }))
  assert.equal(ctx.sections.length, 0)
  assert.equal(ctx.listeners.length, 0)
})
