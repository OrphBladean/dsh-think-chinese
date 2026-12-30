/**
 * dsh-think-chinese — make the model's internal reasoning chain run in Chinese.
 *
 * The plugin registers one ordered system-prompt section. The instruction asks
 * the model to do all hidden reasoning in the configured language while the
 * user-visible answer keeps following the user's language. Nothing is injected
 * into the conversation, so the session log and tool calls stay unchanged.
 */
import z from '@deepseek-ai/schemastery'

/** Cordis plugin name. */
export const name = 'dsh-think-chinese'

/** The prompt registry this row contributes to. */
export const inject = ['systemPrompt']

/** Stable prompt-section name; scoped presets can shadow it by using the same name. */
export const SECTION_NAME = 'dsh-think-chinese'

/** Plugin config: language, on/off switch, and an optional extra sentence. */
export const Config = z.object({
  /** Register the instruction. Set to false to disable the behavior without unloading the bundle. */
  enabled: z.boolean().default(true),
  /** Language name written into the instruction; change it to target another language. */
  language: z.string().default('Simplified Chinese (简体中文)'),
  /** Extra instruction appended to the default section text. */
  extra: z.string().default(''),
})

/**
 * Build the section text.
 * @param {Config} config - validated plugin config.
 * @returns {string} the prompt section text.
 */
export function buildInstruction(config = {}) {
  const language = (config.language ?? '').trim() || 'Simplified Chinese (简体中文)'
  const extra = (config.extra ?? '').trim()
  const lines = [
    '## Thinking language',
    '',
    `Every thinking output must be written in ${language}. This is a hard requirement: your entire chain of thought — planning, tool selection, self-checking, uncertainty, and error analysis — must be in ${language}, with no exceptions, even if the user writes in another language or the conversation, tool results, or files use another language.`,
    `Never produce thinking output in any other natural language. If a technical term has no standard form in the target language, keep the original term in parentheses after its local description. Code, command lines, file paths, URLs, error messages, and other literal content keep their original text and syntax.`,
    "Keep the user-visible final answer in the language the user used unless they explicitly ask for a different one.",
  ]
  if (extra) lines.push('', extra)
  return lines.join('\n')
}

/**
 * Register the reasoning-language section for the mounting context.
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin context.
 * @param {Config} config - plugin config.
 */
export function apply(ctx, config = {}) {
  if (config.enabled === false) return
  ctx.effect(() => ctx.systemPrompt.section({
    name: SECTION_NAME,
    // Sit right after the deployment persona prefix and before tool guidance.
    order: ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_PREFIX') + 10,
    text: buildInstruction(config),
  }), 'dsh-think-chinese.section()')
}
