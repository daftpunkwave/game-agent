/**
 * Responsibilities: Keep the simulated game's clock: game time derived from an injected base clock, a speed rate, pause, and manual steps, plus conversions back to the base clock.
 * Contracts: `now()` never decreases; rate changes, pauses, resumes, and steps re-anchor so elapsed game time is never rewritten. `toBaseTime` estimates when a future game time is reached at the current rate and returns `undefined` while paused.
 * Constraints: Reads time only from the injected base clock and owns no timers; callers that need progress query `now()`.
 */
import { GameAgentError } from '@game-agent/error'
import type { Clock } from '@game-agent/ports'

/** Largest accepted speed-up; beyond it one base millisecond covers more than a game minute. */
export const MAX_GAME_CLOCK_RATE = 100_000

/** Settings of a game clock. */
export interface GameClockOptions {
  /** Game time at creation; defaults to the base clock's time. */
  readonly startGameTime?: number
  /** Game milliseconds per base millisecond; defaults to 1. */
  readonly rate?: number
}

/** Observable state of a game clock. */
export interface GameClockStatus {
  readonly gameTime: number
  readonly baseTime: number
  readonly rate: number
  readonly paused: boolean
}

function checkedRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0 || rate > MAX_GAME_CLOCK_RATE) {
    throw new GameAgentError(`game clock rate must be greater than 0 and at most ${MAX_GAME_CLOCK_RATE}`, 'SIM_CLOCK_INVALID')
  }
  return rate
}

/** Accelerated, pausable game clock over an injected base clock. */
export class GameClock {
  private readonly base: Clock
  private baseAnchor: number
  private gameAnchor: number
  private rateValue: number
  private pausedValue = false

  constructor(base: Clock, options: GameClockOptions = {}) {
    this.base = base
    this.baseAnchor = base.now()
    this.gameAnchor = options.startGameTime ?? this.baseAnchor
    this.rateValue = checkedRate(options.rate ?? 1)
  }

  /** Current game time in epoch milliseconds. */
  now(): number {
    if (this.pausedValue) return this.gameAnchor
    return this.gameAnchor + (this.base.now() - this.baseAnchor) * this.rateValue
  }

  /** Current base-clock time, the time axis shared with agents. */
  baseNow(): number {
    return this.base.now()
  }

  /**
   * Base-clock time at which a future game time is reached at the current rate.
   * @returns `undefined` while paused, because the moment depends on when the clock resumes.
   */
  toBaseTime(gameTime: number): number | undefined {
    if (this.pausedValue) return undefined
    return this.base.now() + Math.max(0, Math.ceil((gameTime - this.now()) / this.rateValue))
  }

  /** Base-clock estimate of when a past game time occurred, never later than the base clock's present. */
  toPastBaseTime(gameTime: number): number {
    const base = this.base.now()
    if (this.pausedValue) return base
    return Math.min(base, Math.floor(base - (this.now() - gameTime) / this.rateValue))
  }

  /**
   * Change the speed from now on.
   * @throws GameAgentError `SIM_CLOCK_INVALID` when the rate is not in (0, MAX_GAME_CLOCK_RATE].
   */
  setRate(rate: number): void {
    const next = checkedRate(rate)
    this.reanchor()
    this.rateValue = next
  }

  /** Stop game time until `resume()`. */
  pause(): void {
    this.reanchor()
    this.pausedValue = true
  }

  /** Let game time run again from where it stopped. */
  resume(): void {
    this.reanchor()
    this.pausedValue = false
  }

  /**
   * Move game time forward immediately, paused or not.
   * @throws GameAgentError `SIM_CLOCK_INVALID` when the step is negative or not finite.
   */
  step(milliseconds: number): void {
    if (!Number.isFinite(milliseconds) || milliseconds < 0) throw new GameAgentError('game clock step must be a non-negative number of milliseconds', 'SIM_CLOCK_INVALID')
    this.reanchor()
    this.gameAnchor += milliseconds
  }

  status(): GameClockStatus {
    return { gameTime: this.now(), baseTime: this.base.now(), rate: this.rateValue, paused: this.pausedValue }
  }

  private reanchor(): void {
    this.gameAnchor = this.now()
    this.baseAnchor = this.base.now()
  }
}
