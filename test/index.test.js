import assert from 'node:assert/strict'
import test from 'node:test'

import { Config, SECTION_NAME, apply, buildInstruction } from '../index.js'

function fakeCtx() {
  const calls = []
  return {
    calls,
    effect(fn, label) {
      const dispose = fn()
      calls.push({ label, dispose })
      return dispose
    },
    systemPrompt: {
      getSectionOrder(name) {
        assert.equal(name, 'DEPLOYMENT_PERSONA_PREFIX')
        return 0
      },
      section(section) {
        calls.push(section)
        return () => {}
      },
    },
  }
}

test('Config applies defaults', () => {
  const config = Config({})
  assert.equal(config.enabled, true)
  assert.equal(config.language, 'Simplified Chinese (简体中文)')
  assert.equal(config.extra, '')
})

test('instruction forces every thinking output into the requested language', () => {
  const text = buildInstruction({ language: 'Japanese (日本語)' })
  assert.match(text, /Every thinking output must be written in Japanese \(日本語\)/)
  assert.match(text, /with no exceptions/)
  assert.match(text, /Never produce thinking output in any other natural language/)
})

test('instruction keeps the final answer in the user language', () => {
  const text = buildInstruction({})
  assert.match(text, /final answer in the language the user used/)
})

test('custom extra text is appended after the default paragraph', () => {
  const text = buildInstruction({ extra: '  Keep thinking terse.  ' })
  assert.match(text, /Keep thinking terse\.$/)
})

test('apply registers one section right after the persona prefix', () => {
  const ctx = fakeCtx()
  apply(ctx, Config({}))

  const sections = ctx.calls.filter((call) => call.name === SECTION_NAME)
  assert.equal(sections.length, 1)
  assert.equal(sections[0].order, 10)
  assert.match(sections[0].text, /^## Thinking language/)
  assert.ok(ctx.calls.some((call) => call.label === 'dsh-think-chinese.section()'))
})

test('enabled: false registers nothing', () => {
  const ctx = fakeCtx()
  apply(ctx, Config({ enabled: false }))
  assert.equal(ctx.calls.length, 0)
})
