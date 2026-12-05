/** Session-panel task list following the current Session's todo projection. */
import { useId, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@game-agent/client-ui-slots'
import type { TodoItem } from '@game-agent/tool-todo/client'
import {
  IconChevronDownOutlineRegular, IconChevronUpOutlineRegular, StateDot, type StateDotState,
} from '@game-agent/client-ui-primitives'
import type {} from './slots.ts'
import css from './TodoPanel.module.css'

export interface TodoPanelProps {
  /** The Session's current plan; an empty list has no section body. */
  todos: readonly TodoItem[]
  /** Session-panel copy shared with the section title. */
  t: TodoSectionProps['t']
}

/* v8 ignore next 3 -- closed-union backstop; only reached if status is forged */
function assertNever(value: never): never {
  throw new Error(`unreachable todo status: ${String(value)}`)
}

/** Map task lifecycle states onto the shared compact status language. */
function statusDotState(status: TodoItem['status']): StateDotState {
  switch (status) {
    case 'completed': return 'done'
    case 'in_progress': return 'ongoing'
    case 'pending': return 'idle'
    /* v8 ignore next -- closed TodoItem status union */
    default: return assertNever(status)
  }
}

/** Text beside a status marker makes its meaning independent of color. */
function statusLabel(status: TodoItem['status'], t: TodoPanelProps['t']): string {
  switch (status) {
    case 'completed': return t('todo.status.completed')
    case 'in_progress': return t('todo.status.inProgress')
    case 'pending': return t('todo.status.pending')
    /* v8 ignore next -- closed TodoItem status union */
    default: return assertNever(status)
  }
}

/** Per-status counts omit empty categories and retain parallel active tasks. */
function progressLabel(todos: readonly TodoItem[], t: TodoPanelProps['t']): string {
  const done = todos.filter(item => item.status === 'completed').length
  const active = todos.filter(item => item.status === 'in_progress').length
  const pending = todos.length - done - active
  return [
    ...done > 0 ? [t('todo.progress.done', { done })] : [],
    ...active > 0 ? [t('todo.progress.active', { active })] : [],
    ...pending > 0 ? [t('todo.progress.pending', { pending })] : [],
  ].join('\u2002·\u2002')
}

/** An unboxed, collapsible task list; the surrounding panel owns its section title. */
export function TodoPanel({ todos, t }: TodoPanelProps) {
  const [collapsed, setCollapsed] = useState(true)
  const listId = useId()
  if (todos.length === 0) return null
  const progress = progressLabel(todos, t)
  return (
    <section className={css.root} data-testid="todo-panel" aria-label={t('todo.title')}>
      <button type="button" className={css.header} aria-label={`${t('todo.title')} · ${progress.replace(/\s+/g, ' ')}`}
        aria-expanded={!collapsed} aria-controls={collapsed ? undefined : listId}
        onClick={() => { setCollapsed(value => !value) }}>
        <span className={css.progress}>{progress}</span>
        <span className={css.chevron} aria-hidden="true">
          {collapsed ? <IconChevronDownOutlineRegular size={14} /> : <IconChevronUpOutlineRegular size={14} />}
        </span>
      </button>
      {!collapsed && (
        <ul id={listId} className={css.list} aria-label={t('todo.title')}>
          {todos.map(item => (
            <li key={item.content} className={css.item} data-status={item.status}>
              <span className={css.glyph} role="img" aria-label={statusLabel(item.status, t)}>
                <StateDot state={statusDotState(item.status)} />
              </span>
              <span className={css.content}>{item.content}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Full props of the task section, scoped to the Session shown by the panel. */
export type TodoSectionProps = PropsRuntime<'conversation.session.panel.section'> & PropsLocale<'sessionPanel'>

/** Read the Host-computed task projection without owning or mutating task state. */
export function TodoSection({ useProjection, t }: TodoSectionProps) {
  const todos = useProjection('todos')
  return <TodoPanel todos={todos ?? []} t={t} />
}
