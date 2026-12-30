import assert from 'node:assert/strict'
import test from 'node:test'

import {
  Config,
  SECTION_NAME,
  apply,
  buildInstruction,
  buildReminder,
} from '../index.js'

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

function preStep(ctx) {
  const entry = ctx.listeners.find(item => item.event === 'agent/pre-step')
  assert.ok(entry, 'agent/pre-step listener was not registered')
  return entry
}

function payload(overrides = {}) {
  return {
    agent: {},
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

test('the system instruction is written in Chinese and demands every thinking output', () => {
  const text = buildInstruction(Config({}))
  assert.match(text, /^## 内部推理语言（强制）/)
  assert.match(text, /所有思考输出必须使用简体中文/)
  assert.match(text, /没有任何例外/)
  assert.match(text, /最终回答继续使用用户的语言/)
})

test('a non-Chinese target still receives an enforcement instruction', () => {
  const text = buildInstruction(Config({ language: 'Japanese (日本語)' }))
  assert.match(text, /Every thinking output must be written in Japanese \(日本語\)/)
})

test('the per-step reminder names the language and is wrapped as a system reminder', () => {
  const text = buildReminder(Config({}))
  assert.match(text, /^<system-reminder>/)
  assert.match(text, /本步的所有内部推理/)
  assert.match(text, /简体中文/)
  assert.match(text, /最终回答跟随用户语言/)
})

test('custom extra text is appended to the section only', () => {
  const config = Config({ extra: 'Keep thinking terse.' })
  assert.match(buildInstruction(config), /Keep thinking terse\.$/)
  assert.doesNotMatch(buildReminder(config), /Keep thinking terse\./)
})

test('apply registers the section and a prepended pre-step listener', () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))

  const section = ctx.sections.find(item => item.name === SECTION_NAME)
  assert.ok(section)
  assert.equal(section.order, 1)

  const listener = preStep(ctx)
  assert.equal(listener.options?.prepend, true)
})

test('a fresh user-role reminder is appended to every step, including tool continuations', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { listener } = preStep(ctx)

  const first = await listener(payload({ step: 1 }), async () => decision())
  const firstReminder = first.messages.at(-1)
  assert.equal(firstReminder.role, 'user')
  assert.equal(firstReminder.source.kind, 'dsh-think-chinese')
  assert.equal(firstReminder.source.form, 'notice')
  assert.match(firstReminder.content[0].text, /强制思考语言/)

  const continuation = await listener(payload({ step: 2, messages: [] }), async () => decision([]))
  assert.equal(continuation.messages.length, 1)
  assert.equal(continuation.messages[0].source.kind, 'dsh-think-chinese')
})

test('every-turn mode skips later steps, off injects nothing', async () => {
  const turnCtx = fakeCtx()
  apply(turnCtx, Config({ reminder: 'every-turn' }))
  const turnListener = preStep(turnCtx).listener
  const later = await turnListener(payload({ step: 2 }), async () => decision())
  assert.equal(later.messages.length, 1)

  const offCtx = fakeCtx()
  apply(offCtx, Config({ reminder: 'off' }))
  const offListener = preStep(offCtx).listener
  const off = await offListener(payload({ step: 1 }), async () => decision())
  assert.equal(off.messages.length, 1)
})

test('empty request batches are not revived and duplicate reminders are skipped', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { listener } = preStep(ctx)

  const emptyFirst = await listener(payload({ step: 1 }), async () => decision([]))
  assert.equal(emptyFirst.messages.length, 0)

  const filtered = await listener(payload({ step: 1, messages: [{}] }), async () => decision([]))
  assert.equal(filtered.messages.length, 0)

  const duplicate = await listener(payload({ step: 2 }), async () => decision([
    { role: 'user', source: { kind: 'dsh-think-chinese' } },
  ]))
  assert.equal(duplicate.messages.length, 1)
})

test('a reject decision is left untouched', async () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))
  const { listener } = preStep(ctx)
  const rejected = await listener(payload({}), async () => ({ kind: 'reject' }))
  assert.deepEqual(rejected, { kind: 'reject' })
})

test('enabled: false registers nothing', () => {
  const ctx = fakeCtx()
  apply(ctx, Config({ enabled: false }))
  assert.equal(ctx.sections.length, 0)
  assert.equal(ctx.listeners.length, 0)
})
