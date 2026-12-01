/**
 * The answer an expired blocking question receives when nobody replied in time.
 *
 * Responsibilities: Turn one question batch and the configured rule into a complete answer batch, one item per question.
 * Contracts: Selected values are the option labels exactly as asked, the same values a person would return. An
 *   approval intent always answers its reject label and a plan-review intent never answers its approve label, so an
 *   expired wait can never grant access or approve a plan.
 * Constraints: Pure and synchronous; the caller owns the deadline and marks the batch as automatic.
 */

import { isRecommendedLabel, type AskUserQuestionAnswerItem, type AskUserQuestionItem } from './types.ts'

/** How an expired blocking question is answered; `'fail'` raises instead of answering. */
export type UnansweredQuestionRule = 'recommended' | 'first' | 'skip' | 'fail'

/**
 * Choose the automatic answer of every question in one expired batch.
 * @param questions - The batch as asked.
 * @param rule - The configured rule; `'fail'` is handled by the caller before this runs.
 * @returns One answer item per question, in ask order.
 */
export function autoAnswer(
  questions: readonly AskUserQuestionItem[],
  rule: Exclude<UnansweredQuestionRule, 'fail'>,
): AskUserQuestionAnswerItem[] {
  return questions.map(question => ({ id: question.id, selected: autoSelection(question, rule) }))
}

function autoSelection(question: AskUserQuestionItem, rule: Exclude<UnansweredQuestionRule, 'fail'>): string[] {
  const labels = (question.options ?? []).map(option => option.label)
  const intent = question.intent
  if (intent?.kind === 'approval') return [intent.reject]
  // A plan review declines by choosing any option other than its approve label.
  const eligible = intent?.kind === 'plan-review' ? labels.filter(label => label !== intent.approve) : labels
  if (intent?.kind === 'plan-review') return eligible.slice(0, 1)
  if (rule === 'recommended') {
    const recommended = eligible.filter(isRecommendedLabel)
    return question.multiSelect === true ? recommended : recommended.slice(0, 1)
  }
  if (rule === 'first') return eligible.slice(0, 1)
  return []
}
