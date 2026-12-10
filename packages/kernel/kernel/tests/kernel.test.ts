/**
 * Responsibilities: Verify that plugin effects are reversed on disposal, that one failing disposer does not stop the others, and that event listeners stop receiving events once disposed.
 * Contracts: Uses a fresh root context per test; no timers, filesystem, or network.
 * Constraints: Exercises only the public context API.
 */
import { describe, expect, it } from 'vitest'
import { Context } from '../src/index.ts'

/** What a call to an effect disposer threw synchronously, or undefined when it returned instead. */
function thrownBy(call: () => unknown): unknown {
  try {
    call()
  } catch (error: unknown) {
    return error
  }
  return undefined
}

/** The disposer `ctx.effect()` returns for a generator effect; its promise settles once an asynchronous teardown does. */
type EffectDisposer = () => Promise<void>

describe('kernel', () => {
  it('runs plugin effects and reverses them when the plugin is disposed', async () => {
    const root = new Context()
    const events: string[] = []
    const fiber = root.plugin((ctx: Context) => {
      events.push('apply')
      ctx.effect(() => () => {
        events.push('dispose')
      })
    })
    await fiber
    expect(events).toEqual(['apply'])
    await fiber.dispose()
    expect(events).toEqual(['apply', 'dispose'])
  })

  it('stops delivering events to a listener after it is disposed', async () => {
    const root = new Context()
    const received: number[] = []
    const dispose = root.on('custom-event' as never, ((value: number) => {
      received.push(value)
    }) as never)
    root.emit('custom-event' as never, 1 as never)
    dispose()
    root.emit('custom-event' as never, 2 as never)
    expect(received).toEqual([1])
  })
})

describe('effect disposal', () => {
  it('runs every yielded disposer although a later-registered one throws synchronously', async () => {
    const root = new Context()
    const order: string[] = []
    const failure = new Error('third disposer failed')
    let disposeEffect!: EffectDisposer
    const fiber = root.plugin((ctx: Context) => {
      disposeEffect = ctx.effect(function* () {
        yield () => { order.push('first') }
        yield () => { order.push('second') }
        yield () => { order.push('third'); throw failure }
      })
    })
    await fiber
    expect(thrownBy(() => disposeEffect())).toBe(failure)
    expect(order).toEqual(['third', 'second', 'first'])
    // A second call is a no-op: no disposer runs twice and the failure is not reported again.
    expect(disposeEffect()).toBeUndefined()
    expect(order).toEqual(['third', 'second', 'first'])
    await fiber.dispose()
  })

  it('runs the earlier disposers although a later-registered one rejects', async () => {
    const root = new Context()
    const order: string[] = []
    const failure = new Error('second disposer failed')
    let disposeEffect!: EffectDisposer
    const fiber = root.plugin((ctx: Context) => {
      disposeEffect = ctx.effect(function* () {
        yield () => { order.push('first') }
        yield async () => { order.push('second'); throw failure }
        yield () => { order.push('third') }
      })
    })
    await fiber
    await expect(disposeEffect()).rejects.toBe(failure)
    expect(order).toEqual(['third', 'second', 'first'])
    expect(disposeEffect()).toBeUndefined()
    expect(order).toEqual(['third', 'second', 'first'])
    await fiber.dispose()
  })

  it('reports several synchronous disposer failures together once every disposer has run', async () => {
    const root = new Context()
    const order: string[] = []
    const failures = [new Error('first disposer failed'), new Error('second disposer failed')]
    let disposeEffect!: EffectDisposer
    const fiber = root.plugin((ctx: Context) => {
      disposeEffect = ctx.effect(function* () {
        yield () => { order.push('first'); throw failures[0] }
        yield () => { order.push('second'); throw failures[1] }
      })
    })
    await fiber
    // Every disposer is synchronous, so the failures surface as one synchronous throw.
    expect(thrownBy(() => disposeEffect())).toMatchObject({ name: 'AggregateError', errors: [...failures].reverse() })
    expect(order).toEqual(['second', 'first'])
    await fiber.dispose()
  })

  it('reports mixed synchronous and rejected disposer failures together once every disposer has run', async () => {
    const root = new Context()
    const order: string[] = []
    const failures = [new Error('first disposer failed'), new Error('second disposer failed'), new Error('third disposer failed')]
    let disposeEffect!: EffectDisposer
    const fiber = root.plugin((ctx: Context) => {
      disposeEffect = ctx.effect(function* () {
        yield () => { order.push('first'); throw failures[0] }
        yield async () => { order.push('second'); throw failures[1] }
        yield () => { order.push('third'); throw failures[2] }
      })
    })
    await fiber
    const failure = await disposeEffect().catch((error: unknown) => error)
    expect(failure).toMatchObject({ name: 'AggregateError', errors: [...failures].reverse() })
    expect(order).toEqual(['third', 'second', 'first'])
    await fiber.dispose()
  })
})
