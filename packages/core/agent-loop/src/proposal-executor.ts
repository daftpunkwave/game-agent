/**
 * Record model proposals in the owning Agent's Session and end the decision
 * turn. The game runtime owns validation and dispatch.
 * @module
 */
import { createToolResultMessage, type ToolSchema } from '@game-agent/llm'
import { TOOL_ABORTED_BEFORE_DISPATCH, ToolBatchExecutionError } from '@game-agent/tools'
import type { ToolBatchInput, ToolBatchResult, ToolCallResult, ToolExecutionResult, ToolExecutor, ToolModelInput } from '@game-agent/tools'

/** Acknowledge the proposal without implying that the game accepted an action. */
function proposalReceipt(signal: AbortSignal): ToolExecutionResult {
  if (signal.aborted) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'Error: tool call aborted before dispatch' }],
      error: {
        message: 'tool call aborted before dispatch',
        info: { name: 'AbortError', code: TOOL_ABORTED_BEFORE_DISPATCH },
      },
    }
  }
  const message = 'Proposal received for validation. No game action has been executed.'
  return { isError: false, value: message, content: [{ type: 'text', text: message }], concludesTurn: true }
}

/** Expose the current decision's tools and record their calls as proposals. */
export class ProposalExecutor implements ToolExecutor {
  /** The owner supplies the allowed schemas before starting each decision. */
  schemas: readonly ToolSchema[] = []

  describe(): ToolModelInput {
    return { schemas: this.schemas, knownNames: this.schemas.map(schema => schema.name) }
  }

  async execute(input: ToolBatchInput): Promise<ToolBatchResult> {
    const { agent, log, signal } = input
    const results: ToolCallResult[] = []
    try {
      for (const call of input.calls) {
        const callEvent = log === undefined ? undefined : agent!.session.append('tool/call', {
          ...log, callId: call.id, name: call.name, arguments: call.arguments,
        })
        const result = proposalReceipt(signal)
        if (log !== undefined && callEvent !== undefined) {
          agent!.session.append('tool/result', {
            ...log,
            message: createToolResultMessage({ callId: call.id, content: result.content, isError: result.isError }),
            ...result.error?.info ? { error: result.error.info } : {},
          }, { surfaceOp: 'append', sourceEventSeqs: [callEvent.seq] })
        }
        results.push({ callId: call.id, result })
      }
    } catch (error: unknown) {
      throw new ToolBatchExecutionError(error, { results, additionalContexts: [], concluded: results.some(({ result }) => result.concludesTurn) })
    }
    return { results, additionalContexts: [], concluded: true }
  }
}
