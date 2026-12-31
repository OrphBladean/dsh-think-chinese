/**
 * dsh-think-chinese — force every thinking output to use Chinese.
 *
 * Two layers are registered:
 *   1. a system-prompt section, placed at the very end of the assembled prompt;
 *   2. a short user-role reminder appended before each model step.
 *
 * A compact detector switches the next reminder to a corrective line after an
 * English-heavy reasoning block or tool result. V4.1-Flash is known to drift back
 * to English in long, tool-heavy sessions even when its system prompt says to
 * think in Chinese; this plugin keeps the rule close to every request, but it is
 * still a prompt-level measure.
 */
import { randomUUID } from 'node:crypto'
import z from '@deepseek-ai/schemastery'

/** Cordis plugin name. */
export const name = 'dsh-think-chinese'

/** Every service is acquired per branch; the reminder layers do not require systemPrompt. */
export const inject = []

/** Stable prompt-section name; a scoped preset can shadow it by using the same name. */
export const SECTION_NAME = 'dsh-think-chinese'

/** Highest declared order: after the persona suffix and all tool guidance. */
const SECTION_ORDER = 10300

const CHINESE_LANGUAGE = /中文|汉语|漢語|chinese|(^|[^a-z])zh(-|$)/i

/** English function words used only to tell English prose from Chinese prose full of identifiers. */
const ENGLISH_FUNCTION_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by', 'can', 'could',
  'did', 'do', 'does', 'for', 'from', 'had', 'has', 'have', 'he', 'here', 'if', 'in', 'into',
  'is', 'it', 'its', 'let', 'may', 'me', 'might', 'must', 'my', 'need', 'needs', 'needed',
  'no', 'not', 'now', 'of', 'on', 'or', 'our', 'out', 'over', 'should', 'so', 'that', 'the',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'to', 'under', 'up',
  'us', 'was', 'we', 'were', 'will', 'with', 'would', 'yes', 'you', 'your',
])

/** Plugin config. */
export const Config = z.object({
  /** Register the prompt section and the per-step reminders. */
  enabled: z.boolean().default(true),
  /** Language name written into the instruction and the reminders. */
  language: z.string().default('简体中文'),
  /** Extra text appended to the system-prompt section only. */
  extra: z.string().default(''),
  /**
   * `every-step` (default) reminds before every model step, including steps
   * after tool results; `every-turn` only on a turn's first step; `off` keeps
   * the system-prompt section but injects no messages.
   */
  reminder: z.union([
    z.const('every-step'),
    z.const('every-turn'),
    z.const('off'),
  ]).default('every-step'),
})

function normalizedLanguage(config) {
  return (config.language ?? '').trim() || '简体中文'
}

function isChineseLanguage(language) {
  return CHINESE_LANGUAGE.test(language)
}

function letterCounts(text) {
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return { cjk, latin }
}

/**
 * True when a reasoning block is clearly English prose rather than Chinese
 * prose mixed with identifiers. English function-word density distinguishes the
 * two; a raw Latin-letter ratio would flag "Read the file and fix this" and also
 * Chinese sentences containing code names.
 */
export function isNonCompliantReasoning(text) {
  if (typeof text !== 'string' || text.length === 0) return false
  const { cjk, latin } = letterCounts(text)
  const total = cjk + latin
  if (total < 120) return false
  const words = text.match(/[A-Za-z][A-Za-z'’\-]*/g) ?? []
  let functionWords = 0
  for (const word of words) {
    if (ENGLISH_FUNCTION_WORDS.has(word.toLowerCase())) functionWords += 1
  }
  return cjk / total < 0.25 && functionWords >= 12
}

/** True when a tool result is dominated by Latin letters (English/code output). */
export function isEnglishHeavyText(text) {
  if (typeof text !== 'string' || text.length === 0) return false
  const { cjk, latin } = letterCounts(text)
  const total = cjk + latin
  if (total === 0) return false
  return latin >= 150 && latin / total >= 0.6
}

function toolResultText(result) {
  if (!Array.isArray(result?.content)) return ''
  return result.content
    .filter(block => block?.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
}

/**
 * Build the system-prompt section. It is placed last so it follows the long
 * English harness and tool instructions instead of preceding them.
 * @param {Config} config - plugin config.
 * @returns {string} the section text.
 */
export function buildInstruction(config = {}) {
  const language = normalizedLanguage(config)
  const extra = (config.extra ?? '').trim()
  const lines = isChineseLanguage(language)
    ? [
      '## 强制中文思考（最高优先级）',
      '',
      `**Highest priority: think in ${language} from the very first reasoning token.**`,
      '',
      `从第一个推理 token 起，你的全部内部思考（reasoning / thinking）必须使用${language}，包括规划、工具选择、工具结果后的分析、自检与错误复盘。禁止先用英文或其他语言思考再翻译。即使工具结果、代码、日志或历史消息是英文，也不要改用英文思考。若发现自己正在用其他语言思考，立即改用${language}继续，不必解释。`,
      '代码、命令、路径、URL 等字面内容保持原样。最终回答跟随用户语言。',
    ]
    : [
      '## Enforced reasoning language (highest priority)',
      '',
      `**Highest priority: think in ${language} from the very first reasoning token.**`,
      '',
      `Every thinking output (reasoning / thinking) must use ${language}, including planning, tool selection, analysis after tool results, self-checking, and error review. Never reason in English or another language first and then translate. Tool results, code, logs, and earlier messages may be English; that does not change this rule. If you catch yourself thinking in another language, switch back to ${language} immediately.`,
      'Keep code, commands, paths, and URLs as written. The final answer follows the user\'s language.',
    ]
  if (extra) lines.push('', extra)
  return lines.join('\n')
}

/**
 * Build the one-line reminder core for the requested situation.
 * @param {Config} config - plugin config.
 * @param {'normal'|'washout'|'correction'} kind - why the reminder is stronger.
 * @returns {string} the reminder text without a wrapper.
 */
export function reminderCore(config = {}, kind = 'normal') {
  const language = normalizedLanguage(config)
  if (isChineseLanguage(language)) {
    if (kind === 'correction') {
      return `【强制思考语言·纠正】你刚才的思考没有使用${language}。从下一个字起必须全程使用${language}思考，禁止先用英文或其他语言思考再翻译。`
    }
    if (kind === 'washout') {
      return `【强制思考语言】上一步工具输出以英文为主；不要模仿它的语言，下一步仍必须从第一句起用${language}思考，禁止先用英文思考再翻译。`
    }
    return `【强制思考语言】继续用${language}完成本步全部内部推理，从第一句起；禁止先用英文或其他语言思考再翻译。`
  }
  if (kind === 'correction') {
    return `[Thinking language] Your previous reasoning did not use ${language}. From the next token on, reason entirely in ${language}; never reason in another language first and translate afterwards.`
  }
  if (kind === 'washout') {
    return `[Thinking language] The previous tool output was mostly English, but your internal reasoning must stay in ${language}; do not imitate the tool output's language.`
  }
  return `[Thinking language] Continue reasoning in ${language} from the first sentence; do not think in another language first and translate afterwards.`
}

/** User-role reminder text, wrapped for the model. */
export function buildReminder(config = {}, kind = 'normal') {
  return `<system-reminder>\n${reminderCore(config, kind)}\n</system-reminder>`
}

function reminderSource(language) {
  return Object.freeze({
    kind: name,
    form: 'notice',
    summary: `强制思考语言：${language}`,
  })
}

/** Create the durable user-role context message for one reminder. */
export function createReminderMessage(text, language) {
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
    source: reminderSource(language),
  })
}

function sessionIdOf(agent) {
  const id = agent?.session?.id ?? agent?.id
  return typeof id === 'string' && id !== '' ? id : undefined
}

/**
 * Register the prompt section, the per-step messages, and the observation
 * listeners that switch to corrective text after an English-heavy step.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {Config} config - plugin config.
 */
export function apply(ctx, config = {}) {
  if (config.enabled === false) return

  /** Sessions whose latest reasoning block was English-heavy. */
  const reasoningViolations = new Set()
  /** Sessions whose latest tool result was English-heavy. */
  const toolWashouts = new Set()
  const language = normalizedLanguage(config)

  ctx.inject(['systemPrompt'], (promptCtx) => {
    promptCtx.effect(() => promptCtx.systemPrompt.section({
      name: SECTION_NAME,
      order: SECTION_ORDER,
      interpolate: false,
      text: buildInstruction(config),
    }), 'dsh-think-chinese.section()')
  })

  ctx.on('agent/assistant-stream', (payload) => {
    const sessionId = sessionIdOf(payload?.agent)
    if (sessionId === undefined) return
    const frame = payload?.frame
    if (frame?.type !== 'chunk') return
    const chunk = frame.chunk
    if (chunk?.type !== 'block-end') return
    const block = chunk.block
    if (block?.type !== 'reasoning' || typeof block.text !== 'string') return
    if (isNonCompliantReasoning(block.text)) reasoningViolations.add(sessionId)
    else reasoningViolations.delete(sessionId)
  }, { global: true })

  ctx.on('tools/result', (exec, result) => {
    const sessionId = sessionIdOf(exec?.agent)
    if (sessionId === undefined) return
    if (isEnglishHeavyText(toolResultText(result))) toolWashouts.add(sessionId)
    else toolWashouts.delete(sessionId)
  }, { global: true })

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision.kind !== 'enter' || payload.signal.aborted) return decision
    if (config.reminder === 'off') return decision
    if (config.reminder === 'every-turn' && payload.step !== 1) return decision

    // Match the host's no-request cases: never revive an empty first step or a
    // step whose incoming messages were filtered away. A later step whose
    // decision is empty can still be a valid tool-continuation step.
    if (decision.messages.length === 0
      && (payload.step === 1 || payload.messages.length > 0)) return decision

    // A retried step can already carry the reminder injected for this step.
    if (decision.messages.some(message => message.source?.kind === name)) return decision

    const sessionId = sessionIdOf(payload.agent)
    let kind = 'normal'
    if (sessionId !== undefined && reasoningViolations.has(sessionId)) kind = 'correction'
    else if (sessionId !== undefined && toolWashouts.has(sessionId)) kind = 'washout'
    if (sessionId !== undefined) {
      // One-shot: the observation listeners set the flag again if the next step
      // is still English-heavy.
      reasoningViolations.delete(sessionId)
      toolWashouts.delete(sessionId)
    }

    const reminder = createReminderMessage(buildReminder(config, kind), language)
    return { ...decision, messages: [...decision.messages, reminder] }
  }, { prepend: true })
}
