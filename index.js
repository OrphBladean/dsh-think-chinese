/**
 * dsh-think-chinese — force every thinking output to use Chinese.
 *
 * Two layers are registered:
 *   1. a system-prompt section, assembled for standard/PTC/custom presets;
 *   2. a short user-role reminder appended to every step through the
 *      `agent/pre-step` waterfall.
 *
 * Layer 2 is what keeps older, long-running or tool-heavy sessions from drifting
 * back to English, and it also reaches the `minimal` preset whose complete
 * persona suppresses every other prompt section. Reminders are recorded as
 * attributable context messages, so the session log remains the source of truth
 * and the model sees the rule again immediately before each request.
 */
import { randomUUID } from 'node:crypto'
import z from '@deepseek-ai/schemastery'

/** Cordis plugin name. */
export const name = 'dsh-think-chinese'

/**
 * The prompt service is optional for the reminder half, so it is acquired in a
 * nested inject branch instead of being a hard plugin-level dependency.
 */
export const inject = []

/** Stable prompt-section name; a scoped preset can shadow it by using the same name. */
export const SECTION_NAME = 'dsh-think-chinese'

/** Placement: immediately after the deployment persona prefix (order 0). */
const SECTION_ORDER = 1

/** Plugin config. */
export const Config = z.object({
  /** Register the prompt section and the per-step reminder. */
  enabled: z.boolean().default(true),
  /** Language name written into the instruction and the reminder. */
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

/** True when the rule itself can be written in Chinese. */
function isChineseLanguage(language) {
  return /中文|汉语|漢語|chinese|(^|[^a-z])zh(-|$)/i.test(language)
}

function normalizedLanguage(config) {
  return (config.language ?? '').trim() || '简体中文'
}

/**
 * Build the system-prompt section.
 * @param {Config} config - plugin config.
 * @returns {string} the section text.
 */
export function buildInstruction(config = {}) {
  const language = normalizedLanguage(config)
  const extra = (config.extra ?? '').trim()
  const lines = isChineseLanguage(language)
    ? [
      '## 内部推理语言（强制）',
      '',
      `所有思考输出必须使用${language}，包括规划、分析、工具选择、自我检查、不确定性与错误复盘；没有任何例外，即使对话、工具结果或文件使用其他语言。`,
      `禁止使用其他自然语言进行内部推理。若技术术语没有通行译法，可在用${language}解释后用括号保留原文。代码、命令行、文件路径、URL、报错原文等字面内容保持原样。`,
      '用户可见的最终回答继续使用用户的语言，除非用户明确要求其他语言。',
    ]
    : [
      '## Reasoning language (enforced)',
      '',
      `Every thinking output must be written in ${language}. This includes the entire chain of thought — planning, analysis, tool selection, self-checking, uncertainty, and error review — with no exceptions, even when the conversation, tool results, or files use another language.`,
      `Never use another natural language for internal reasoning. If a technical term has no standard translation, keep the original term in parentheses after explaining it in ${language}. Keep code, commands, file paths, URLs, and exact error messages as written.`,
      "The user-visible final answer continues in the user's language unless they explicitly ask for another one.",
    ]
  if (extra) lines.push('', extra)
  return lines.join('\n')
}

/**
 * Build the short reminder appended immediately before each model step.
 * @param {Config} config - plugin config.
 * @returns {string} the reminder text, wrapped in a system-reminder block.
 */
export function buildReminder(config = {}) {
  const language = normalizedLanguage(config)
  const text = isChineseLanguage(language)
    ? `【强制思考语言】本步的所有内部推理（包括规划、工具选择、自检与错误复盘）必须继续使用${language}，即使工具结果或历史对话是其他语言。不要改用其他自然语言思考。代码、命令、路径、URL 保持原样。最终回答跟随用户语言。`
    : `[Thinking language] All internal reasoning in this step (planning, tool selection, self-checking, error review) must continue in ${language}, even when tool results or earlier messages use another language. Do not switch to another natural language for thinking. Keep code, commands, paths, and URLs as written. The final answer follows the user's language.`
  return `<system-reminder>\n${text}\n</system-reminder>`
}

/**
 * Create the durable context message for one reminder.
 * @param {string} text - reminder text.
 * @param {string} language - language label for the one-line summary.
 * @returns {object} a user-role message attributed to this plugin.
 */
export function createReminderMessage(text, language) {
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: Object.freeze([Object.freeze({ type: 'text', text })]),
    source: Object.freeze({
      kind: name,
      form: 'notice',
      summary: `强制思考语言：${language}`,
    }),
  })
}

/**
 * Register the prompt section and the per-step reminder.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {Config} config - plugin config.
 */
export function apply(ctx, config = {}) {
  if (config.enabled === false) return

  ctx.inject(['systemPrompt'], (promptCtx) => {
    promptCtx.effect(() => promptCtx.systemPrompt.section({
      name: SECTION_NAME,
      order: SECTION_ORDER,
      text: buildInstruction(config),
    }), 'dsh-think-chinese.section()')
  })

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

    const language = normalizedLanguage(config)
    const reminder = createReminderMessage(buildReminder(config), language)
    return { ...decision, messages: [...decision.messages, reminder] }
  }, { prepend: true })
}
