/**
 * Responsibilities: Order the simulated game's future happenings (settlements, raids, scripted chat) by game time.
 * Contracts: `popDue(now)` returns happenings due at or before `now` in time order, ties in insertion order.
 * Constraints: Binary min-heap; no timers. The world decides what each happening does.
 */

/** Something the world must process at a game time. */
export type Happening =
  | { readonly kind: 'settle'; readonly accountId: string; readonly correlationId: string }
  | { readonly kind: 'raid-announce'; readonly accountId: string }
  | { readonly kind: 'raid-arrive'; readonly accountId: string; readonly raidId: string }
  | { readonly kind: 'ambient-chat'; readonly channel: string }

interface Entry {
  readonly at: number
  readonly order: number
  readonly happening: Happening
}

/** Min-heap of happenings keyed by game time. */
export class HappeningQueue {
  private readonly heap: Entry[] = []
  private order = 0

  get size(): number {
    return this.heap.length
  }

  /** Game time of the earliest happening. */
  peekTime(): number | undefined {
    return this.heap[0]?.at
  }

  push(at: number, happening: Happening): void {
    this.order += 1
    const entry: Entry = { at, order: this.order, happening }
    const heap = this.heap
    heap.push(entry)
    let index = heap.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      const above = heap[parent] as Entry
      if (!this.before(entry, above)) break
      heap[index] = above
      index = parent
    }
    heap[index] = entry
  }

  /** Remove and return the earliest happening due at or before `now`. */
  popDue(now: number): { readonly at: number; readonly happening: Happening } | undefined {
    const top = this.heap[0]
    if (top === undefined || top.at > now) return undefined
    const last = this.heap.pop() as Entry
    if (this.heap.length > 0) {
      let index = 0
      for (;;) {
        const left = index * 2 + 1
        if (left >= this.heap.length) break
        const right = left + 1
        const child = right < this.heap.length && this.before(this.heap[right] as Entry, this.heap[left] as Entry) ? right : left
        if (!this.before(this.heap[child] as Entry, last)) break
        this.heap[index] = this.heap[child] as Entry
        index = child
      }
      this.heap[index] = last
    }
    return { at: top.at, happening: top.happening }
  }

  private before(left: Entry, right: Entry): boolean {
    return left.at < right.at || (left.at === right.at && left.order < right.order)
  }
}
