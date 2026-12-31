/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Copy, FolderOpen, GripVertical, Link, LoaderCircle, Menu, Plus, Printer, RefreshCw, Table2, Trash2, UsersRound } from 'lucide-react'
import { CategoryBadge } from './CategoryBadge'
import { DeleteConfirmationDialog } from './DeleteConfirmationDialog'
import { DuplicateItemDialog } from './DuplicateItemDialog'
import { DialogCloseButton } from './DialogCloseButton'
import { DataGrid } from './DataGrid'
import { ToolbarPlusIcon } from './ToolbarPlusIcon'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'
import { PracticeSheet } from './PracticeSheet'
import { ScheduleView, buildCalendarDays, defaultRelatedGameId, duplicateScheduleEventPayload, isSimpleScheduleEvent, practiceGamePlans, practiceGamePlanRange, scheduleMonths, schedulePeriod, scheduleLoadPeriod, shiftScheduleDate } from '../utils/scheduleCalendar'
import { EVENT_TYPE_ICONS } from '../utils/scheduleEventIcons'
import { generatedPracticeScriptPayload } from '../utils/gamePlanWorkspace'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const SCHEDULE_VIEWS = Object.values(ScheduleView)
const EVENT_INDICATORS = { Practice: '\u25cf', Game: '\u25a0', 'Team Meeting': '\u25b2', 'Team Meal': '\u25b2', 'Film Review': '\u25c6', 'Board Bus': '\u25cb', Scrimmage: '\u25c8', '7v7': '\u25b6', Other: '\u25cb' }

// Restore the last selected schedule view, using the month view as a safe fallback.
function savedScheduleView() {
  try {
    const saved = localStorage.getItem('teamScheduleView')
    return SCHEDULE_VIEWS.includes(saved) ? saved : ScheduleView.MONTH
  } catch {
    return ScheduleView.MONTH
  }
}
const EVENT_TYPES = ['Practice', 'Scrimmage', '7v7', 'Film Review', 'Team Meeting', 'Team Meal', 'Board Bus', 'Other']
const PRACTICE_DRESSES = ['Full Pads', 'Half Pads', 'Uppers', 'Helmets', 'Athletic']
const pad = (value) => String(value).padStart(2, '0')
const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const parseDate = (value) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}
const monthKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
const displayDate = (value) => {
  if (!value) return ''
  const date = value instanceof Date ? value : parseDate(value)
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}
const eventTime = (event) => event.startTime ? event.startTime : ''
const gameOpponent = (event) => (event.opponent || event.name || '').replace(/^Game vs\.\s*/i, '').trim()
const gameEventLabel = (event) => {
  const opponent = gameOpponent(event)
  if (!opponent) return 'Game'
  return `${event.gameSite === 'Away' ? '@' : 'vs.'} ${opponent}`
}
const gameResultClass = (result) => `schedule-game-result${result?.startsWith('W ') ? ' is-win' : result?.startsWith('L ') ? ' is-loss' : result?.startsWith('T ') ? ' is-tie' : ''}`
const calendarTime = (event) => {
  const value = eventTime(event)
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value)
  if (!match) return value
  return new Date(2000, 0, 1, Number(match[1]), Number(match[2])).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}
const scheduleGridColumns = [
  { key: 'eventDate', header: 'Date', render: (value) => value ? parseDate(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—' },
  { key: 'startTime', header: 'Time', render: (value) => value ? calendarTime({ startTime: value }) : '—' },
  { key: 'name', header: 'Event', render: (value, event) => event.kind === 'game' ? gameEventLabel(event) : event.opponent ? `${value} (vs. ${event.opponent})` : value },
  { key: 'result', header: 'Result', render: (value, event) => event.kind === 'game' && value ? <span className={gameResultClass(value)}>{value}</span> : '—' },
  { key: 'eventType', header: 'Type', render: (value, event) => <CategoryBadge value={event.kind === 'game' && event.gameSite ? `${value} - ${event.gameSite}` : value} /> },
  { key: 'location', header: 'Location', render: (value) => value || '—' },
  { key: 'notes', header: 'Notes', render: (value) => value || '—' },
]

/** Create or edit a scheduled event and its related game-plan links. */
export function ScheduleEventDialog({
  api,
  initialEvent,
  initialDate,
  canEdit,
  canCreateGame,
  canDelete,
  locationSuggestions = [],
  onCancel,
  onSave,
  onDelete,
}) {
  const defaultEventDate = initialEvent?.eventDate || initialEvent?.gameDate || initialDate || dateKey(new Date())
  const isFridayDefault = !initialEvent && parseDate(defaultEventDate).getDay() === 5
  const [eventType, setEventType] = useState(initialEvent?.kind === 'game' ? 'Game' : initialEvent?.eventType || (isFridayDefault && canCreateGame ? 'Game' : 'Practice'))
  const [name, setName] = useState(initialEvent?.kind === 'game' ? initialEvent.opponent || '' : initialEvent?.name || '')
  const [eventDate, setEventDate] = useState(defaultEventDate)
  const [startTime, setStartTime] = useState(initialEvent?.startTime || (isFridayDefault ? '19:00' : ''))
  const [endTime, setEndTime] = useState(initialEvent?.endTime || '')
  const [location, setLocation] = useState(initialEvent?.location || '')
  const [gameSite, setGameSite] = useState(initialEvent?.gameSite || '')
  const [notes, setNotes] = useState(initialEvent?.notes || '')
  const [opponent, setOpponent] = useState(initialEvent?.opponent || '')
  const [dress, setDress] = useState(initialEvent?.dress || '')
  const [practiceScriptUnit, setPracticeScriptUnit] = useState('No')
  const [relatedGames, setRelatedGames] = useState([])
  const [relatedGameId, setRelatedGameId] = useState(initialEvent?.gamePlanIds?.[0] || '')
  const isGame = eventType === 'Game'
  const hasOpponent = eventType === 'Scrimmage' || eventType === '7v7'
  const showRelatedGame = !isGame && !hasOpponent
  const [loadingRelatedGames, setLoadingRelatedGames] = useState(showRelatedGame)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const relatedLookupKey = showRelatedGame ? `${eventDate}|${initialEvent?.id || ''}` : ''
  const [prevRelatedLookupKey, setPrevRelatedLookupKey] = useState(relatedLookupKey)
  if (relatedLookupKey !== prevRelatedLookupKey) {
    setPrevRelatedLookupKey(relatedLookupKey)
    setRelatedGames([])
    if (!showRelatedGame || !initialEvent) setRelatedGameId('')
    setLoadingRelatedGames(showRelatedGame)
  }

  useEffect(() => {
    if (!showRelatedGame) return undefined
    let active = true
    api.listGamePlans(undefined, undefined, false, initialEvent ? undefined : practiceGamePlanRange(eventDate))
      .then((result) => {
        if (!active) return
        const linkedGameIds = initialEvent?.gamePlanIds || []
        const eligibleGames = practiceGamePlans(eventDate, result.items)
        const linkedGames = result.items.filter((game) => linkedGameIds.includes(game.id))
        const games = [...new Map([...eligibleGames, ...linkedGames].map((game) => [game.id, game])).values()]
        setRelatedGames(games)
        setRelatedGameId(initialEvent ? linkedGameIds[0] || '' : defaultRelatedGameId(games))
      })
      .catch((failure) => { if (active) setError(failure) })
      .finally(() => { if (active) setLoadingRelatedGames(false) })
    return () => { active = false }
  }, [api, eventDate, initialEvent, showRelatedGame])

  // Keep the current related-game link while adding or removing the selected one.
  async function submit(event) {
    event.preventDefault()
    if (loadingRelatedGames) return
    setSaving(true)
    setError(null)
    try {
      const currentGamePlanIds = initialEvent?.gamePlanIds || []
      const currentRelatedGameId = currentGamePlanIds[0]
      const gamePlanIds = relatedGameId
        ? [relatedGameId, ...currentGamePlanIds.filter((id) => id !== currentRelatedGameId && id !== relatedGameId)]
        : currentGamePlanIds.filter((id) => id !== currentRelatedGameId)
      await onSave({ eventType, name: name.trim(), eventDate, startTime, endTime, location: location.trim(), gameSite, ...(!isGame && { notes: notes.trim() }), ...(hasOpponent && { opponent: opponent.trim() }), ...(eventType === 'Practice' && { dress }), ...(showRelatedGame && { gamePlanIds }), ...(eventType === 'Practice' && !initialEvent && { practiceScriptUnit }) })
    } catch (failure) {
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="schedule-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onCancel()
      }}
    >
      <form className="schedule-dialog" onSubmit={submit} aria-busy={saving}>
        <header className="schedule-dialog-header">
          <div>
            <CalendarDays size={20} aria-hidden="true" />
            <h2>{initialEvent ? 'Edit Event' : 'Add Event'}</h2>
          </div>
          <DialogCloseButton onClick={onCancel} disabled={saving} />
        </header>
        <div className="schedule-dialog-content">
          <div className="schedule-dialog-body">
            <datalist id="schedule-location-suggestions">
              {locationSuggestions.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
            <label className="schedule-field">
              <span>Event type</span>
              <select
                value={eventType}
                onChange={(event) => {
                  setEventType(event.target.value)
                  if (event.target.value !== 'Practice') {
                    setPracticeScriptUnit('No')
                    setDress('')
                  }
                  if (event.target.value !== 'Scrimmage' && event.target.value !== '7v7') {
                    setOpponent('')
                  }
                }}
                disabled={!canEdit || saving || Boolean(initialEvent)}
              >
                <option value="Game" disabled={!canCreateGame && initialEvent?.kind !== 'game'}>
                  Game
                </option>
                {EVENT_TYPES.map((type) => (
                  <option value={type} key={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <div className={isGame || hasOpponent ? 'schedule-field-row' : undefined}>
              <label className="schedule-field">
                <span>{isGame ? 'Opponent' : 'Event name'}</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  disabled={!canEdit || saving}
                  autoFocus
                />
              </label>
              {hasOpponent && (
                <label className="schedule-field">
                  <span>Opponent</span>
                  <input
                    value={opponent}
                    onChange={(event) => setOpponent(event.target.value)}
                    disabled={!canEdit || saving}
                  />
                </label>
              )}
              {isGame && (
                <label className="schedule-field">
                  <span>Game Site</span>
                  <select
                    value={gameSite}
                    onChange={(event) => setGameSite(event.target.value)}
                    disabled={!canEdit || saving}
                  >
                    <option value="">Select game site</option>
                    <option value="Home">Home</option>
                    <option value="Away">Away</option>
                    <option value="Neutral">Neutral</option>
                  </select>
                </label>
              )}
            </div>
            {isGame && (
              <label className="schedule-field">
                <span>Location</span>
                <input
                  list="schedule-location-suggestions"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  disabled={!canEdit || saving}
                />
              </label>
            )}
            <div className="schedule-field-row">
              <label className="schedule-field">
                <span>Date</span>
                <input
                  className="date-picker"
                  type="date"
                  value={eventDate}
                  onChange={(event) => setEventDate(event.target.value)}
                  required
                  disabled={!canEdit || saving}
                />
              </label>
              <label className="schedule-field">
                <span>Start</span>
                <input
                  type="time"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  disabled={!canEdit || saving}
                />
              </label>
              {!isGame && (
                <label className="schedule-field">
                  <span>End</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(event) => setEndTime(event.target.value)}
                    disabled={!canEdit || saving}
                  />
                </label>
              )}
            </div>
            {!isGame && (
              <label className="schedule-field">
                <span>Location</span>
                <input
                  list="schedule-location-suggestions"
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  disabled={!canEdit || saving}
                />
              </label>
            )}
            {eventType === 'Practice' && (
              <label className="schedule-field">
                <span>Dress</span>
                <select
                  value={dress}
                  onChange={(event) => setDress(event.target.value)}
                  disabled={!canEdit || saving}
                >
                  <option value="">Select dress</option>
                  {PRACTICE_DRESSES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!isGame && (
              <label className="schedule-field">
                <span>Notes</span>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows="3"
                  disabled={!canEdit || saving}
                />
              </label>
            )}
            {showRelatedGame && (
              <div
                className={`schedule-field-row${eventType === 'Practice' && !initialEvent ? ' schedule-practice-options' : ''}`}
              >
                <label className="schedule-field">
                  <span>Related Game</span>
                  <select
                    value={relatedGameId}
                    onChange={(event) => setRelatedGameId(event.target.value)}
                    disabled={!canEdit || saving || loadingRelatedGames}
                  >
                    <option value="">
                      {loadingRelatedGames ? 'Loading games...' : 'No related game'}
                    </option>
                    {relatedGameId && !relatedGames.some((game) => game.id === relatedGameId) && (
                      <option value={relatedGameId}>Current linked game</option>
                    )}
                    {relatedGames.map((game) => (
                      <option key={game.id} value={game.id}>
                        {parseDate(game.gameDate).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}{' '}
                        - {gameOpponent(game) || 'Game'}
                      </option>
                    ))}
                  </select>
                </label>
                {eventType === 'Practice' && !initialEvent && (
                  <label className="schedule-field">
                    <span>Generate Practice Script?</span>
                    <select
                      value={practiceScriptUnit}
                      onChange={(event) => setPracticeScriptUnit(event.target.value)}
                      disabled={!canEdit || saving}
                    >
                      <option value="No">No</option>
                      <option value="Offense">Offense (Scout Defense)</option>
                      <option value="Defense">Defense (Scout Offense)</option>
                      <option value="Special Teams">Special Teams</option>
                    </select>
                  </label>
                )}
              </div>
            )}
            <ErrorDialog
              error={error}
              message="We couldn't save this event. Your changes are still here so you can try again."
            />
          </div>
        </div>
        <footer className="schedule-dialog-actions">
          {initialEvent && canDelete && (
            <button
              type="button"
              className="schedule-delete-button"
              onClick={onDelete}
              disabled={saving}
            >
              <Trash2 size={16} /> Delete
            </button>
          )}
          <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          {canEdit && (
            <button type="submit" className="primary-button" disabled={saving || loadingRelatedGames}>
              {saving ? 'Saving…' : 'Save Event'}
            </button>
          )}
        </footer>
      </form>
    </div>
  )
}

// Render one calendar event with its details and optional drag handle.
function CalendarEventPill({ event, canEdit, movingEventKey, onOpenEvent, onContextMenu, onDragEvent, onDragEnd }) {
  const eventKey = `${event.kind}-${event.id}`
  const eventClass = `schedule-event schedule-event-${event.kind === 'game' ? 'game' : event.eventType.toLowerCase().replaceAll(' ', '-')}`
  const showNotes = ['Practice', 'Film Review', 'Board Bus', 'Scrimmage', '7v7', 'Other'].includes(event.eventType)
  const MealIcon = EVENT_TYPE_ICONS['Team Meal']
  const FilmIcon = EVENT_TYPE_ICONS['Film Review']
  const PracticeIcon = EVENT_TYPE_ICONS.Practice
  const BusIcon = EVENT_TYPE_ICONS['Board Bus']
  const ScrimmageIcon = EVENT_TYPE_ICONS.Scrimmage
  const SevenOnSevenIcon = EVENT_TYPE_ICONS['7v7']
  const eventIcon = event.eventType === 'Film Review' ? <FilmIcon size={14} aria-hidden="true" /> : event.eventType === 'Practice' ? <PracticeIcon size={14} aria-hidden="true" /> : event.eventType === 'Team Meal' ? <MealIcon size={14} aria-hidden="true" /> : event.eventType === 'Team Meeting' ? <UsersRound size={14} aria-hidden="true" /> : event.eventType === 'Board Bus' ? <BusIcon size={14} aria-hidden="true" /> : event.eventType === 'Scrimmage' ? <ScrimmageIcon size={14} aria-hidden="true" /> : event.eventType === '7v7' ? <SevenOnSevenIcon size={14} aria-hidden="true" /> : <Clock3 size={14} aria-hidden="true" />
  const isMoving = movingEventKey === eventKey
  const linkedIndicator = event.kind !== 'game' && event.gamePlanIds?.length > 0 ? <span
    className="schedule-event-link-indicator"
    title="Linked to a Game"
    aria-label="Linked to a Game"
  >
    <Link size={12} aria-hidden="true" />
  </span> : null
  return <div className={eventClass} onContextMenu={(contextEvent) => onContextMenu(contextEvent, event)}>
    <button
      type="button"
      className="schedule-event-content"
      onClick={() => onOpenEvent(event)}
      title={`${calendarTime(event)} ${event.name}`}
    >
      {event.kind === 'game' ? (
        <>
          {calendarTime(event) && (
            <span className="schedule-event-time">{calendarTime(event)}</span>
          )}
          <span className="schedule-event-details">
            <span className="schedule-event-label">
              <span className="schedule-football" aria-hidden="true">
                🏈
              </span>
              <span className="schedule-event-name">{gameEventLabel(event)}</span>
            </span>
            {event.location?.trim() && (
              <span className="schedule-event-location" title={event.location}>
                {event.location}
              </span>
            )}
            {event.result && <span className={gameResultClass(event.result)}>{event.result}</span>}
          </span>
        </>
      ) : (
        <>
          {eventTime(event) && <span className="schedule-event-time">{calendarTime(event)}</span>}
          {showNotes ? (
            <span className="schedule-event-details">
              <span className="schedule-event-label">
                {eventIcon}
                <span className="schedule-event-name">{event.name}</span>
                {linkedIndicator}
              </span>
              {event.opponent?.trim() && (
                <span className="schedule-event-opponent" title={`vs. ${event.opponent}`}>
                  vs. {event.opponent}
                </span>
              )}
              {event.notes?.trim() && (
                <span className="schedule-event-notes" title={event.notes}>
                  {event.notes}
                </span>
              )}
            </span>
          ) : (
            <span className="schedule-event-label">
              {eventIcon}
              <span className="schedule-event-name">{event.name}</span>
              {linkedIndicator}
            </span>
          )}
        </>
      )}
    </button>
    {canEdit && (
      <button
        type="button"
        className="schedule-event-drag-handle"
        aria-label={`${isMoving ? 'Saving' : 'Drag'} ${event.kind === 'game' ? gameOpponent(event) || 'game' : event.name}`}
        title={isMoving ? 'Saving event' : 'Drag event'}
        disabled={isMoving}
        draggable={!isMoving}
        aria-busy={isMoving}
        onDragStart={(dragEvent) => {
          dragEvent.dataTransfer.effectAllowed = 'move'
          dragEvent.dataTransfer.setData('text/plain', eventKey)
          onDragEvent(event)
        }}
        onDragEnd={onDragEnd}
      >
        {isMoving ? (
          <LoaderCircle size={15} className="schedule-event-saving-spinner" aria-hidden="true" />
        ) : (
          <GripVertical size={15} aria-hidden="true" />
        )}
      </button>
    )}
  </div>
}

// Provide accessible event actions with keyboard navigation and viewport dismissal.
function ScheduleEventContextMenu({ event, position, canEdit, canDelete, onClose, onOpen, onDuplicate, onDelete }) {
  const menuRef = useRef(null)

  useEffect(() => {
    menuRef.current?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })

    function handleOutsideClick(clickEvent) {
      if (!menuRef.current?.contains(clickEvent.target)) onClose()
    }
    function handleKeyDown(keyEvent) {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault()
        onClose()
        position.trigger?.focus()
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(keyEvent.key)) {
        keyEvent.preventDefault()
        const buttons = [...menuRef.current.querySelectorAll('button:not(:disabled)')]
        const currentIndex = buttons.indexOf(document.activeElement)
        const nextIndex = keyEvent.key === 'Home' ? 0 : keyEvent.key === 'End' ? buttons.length - 1
          : (currentIndex + (keyEvent.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        buttons[nextIndex]?.focus()
      } else if (keyEvent.key === 'Tab') {
        onClose()
      }
    }
    function closeOnViewportChange() {
      onClose()
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', closeOnViewportChange, true)
    window.addEventListener('resize', closeOnViewportChange)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', closeOnViewportChange, true)
      window.removeEventListener('resize', closeOnViewportChange)
    }
  }, [onClose, position.trigger])

  const actions = [
    { key: 'open', label: 'Open', icon: FolderOpen, onClick: () => onOpen(event) },
    ...(event.kind !== 'game' && canEdit ? [{ key: 'duplicate', label: 'Duplicate', icon: Copy, onClick: () => onDuplicate(event) }] : []),
    ...(canDelete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onClick: () => onDelete(event) }] : []),
  ]

  return createPortal(
    <div
      className="toolbar-dropdown row-actions-dropdown"
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      style={{ position: 'fixed', top: position.top, right: position.right }}
    >
      {actions.map((action) => (
        <button
          key={action.key}
          type="button"
          role="menuitem"
          className={`menu-item${action.destructive ? ' row-actions-destructive' : ''}`}
          onClick={() => {
            onClose()
            action.onClick()
          }}
        >
          <action.icon className="menu-item-icon" aria-hidden="true" />
          {action.label}
        </button>
      ))}
    </div>,
    document.body
  )
}

function ScheduleDays({ month, mode, eventsByDate, canEdit, draggedEvent, dropTargetDate, movingEventKey, pulseToday, onDropTarget, onMoveEvent, onAddEvent, ...eventProps }) {
  const days = buildCalendarDays(month, mode)
  const today = dateKey(new Date())
  return <>
    <div className="schedule-weekdays" aria-hidden="true">
      {WEEKDAYS.map((label) => (
        <div key={label}>{label}</div>
      ))}
    </div>
    <div className="schedule-days">
      {days.map((date) => {
        const key = dateKey(date)
        return (
          <section
            key={key}
            className={`schedule-day${date.getMonth() !== month.getMonth() && mode === 'month' ? ' outside-month' : ''}${key === today ? ' today' : ''}${pulseToday && key === today ? ' today-pulse' : ''}${dropTargetDate === key ? ' schedule-drop-target' : ''}`}
            aria-label={displayDate(date)}
            onDragOver={(dragEvent) => {
              if (!canEdit || !draggedEvent || draggedEvent.eventDate === key || movingEventKey)
                return
              dragEvent.preventDefault()
              dragEvent.dataTransfer.dropEffect = 'move'
              onDropTarget(key)
            }}
            onDragLeave={(dragEvent) => {
              if (!dragEvent.currentTarget.contains(dragEvent.relatedTarget)) onDropTarget(null)
            }}
            onDrop={(dropEvent) => {
              dropEvent.preventDefault()
              onDropTarget(null)
              if (draggedEvent) void onMoveEvent(draggedEvent, key)
            }}
          >
            <header>
              <span>{date.getDate()}</span>
              {mode === 'week' && (
                <small>{date.toLocaleDateString(undefined, { month: 'short' })}</small>
              )}
              {canEdit && (
                <button
                  type="button"
                  className="schedule-day-add"
                  aria-label={`Add event ${key}`}
                  onClick={() => onAddEvent(key)}
                >
                  <Plus size={15} />
                </button>
              )}
            </header>
            <div className="schedule-day-events">
              {(eventsByDate.get(key) || []).map((event) => (
                <CalendarEventPill
                  key={`${event.kind}-${event.id}`}
                  event={event}
                  canEdit={canEdit}
                  movingEventKey={movingEventKey}
                  {...eventProps}
                />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  </>
}

/** Render the month grid for the selected schedule date. */
export function MonthCalendar({ month, showHeading = false, highlightCurrent = false, ...props }) {
  const weeks = buildCalendarDays(month, 'month').length / 7
  return <section className={`schedule-calendar schedule-month schedule-month-${weeks}-weeks${highlightCurrent ? ' schedule-centered-month' : ''}`} aria-label={month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}>
    {showHeading && <h2 className="schedule-calendar-heading">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>}
    <ScheduleDays month={month} mode="month" {...props} />
  </section>
}

/** Render a year overview with event indicators and month navigation. */
export function YearCalendar({ date, eventsByDate, onSelectMonth }) {
  const today = dateKey(new Date())
  return <div className="schedule-year">
    <div className="schedule-year-legend" aria-label="Event types">
      {Object.entries(EVENT_INDICATORS).map(([type, symbol]) => (
        <span key={type}>
          <span
            className={`schedule-indicator schedule-indicator-${type.toLowerCase().replaceAll(' ', '-')}`}
            aria-hidden="true"
          >
            {symbol}
          </span>
          {type}
        </span>
      ))}
    </div>
    <div className="schedule-year-months">
      {scheduleMonths(date, ScheduleView.YEAR).map((month) => (
        <button
          key={monthKey(month)}
          type="button"
          className="schedule-mini-month"
          aria-label={`Open ${month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`}
          onClick={() => onSelectMonth(month)}
        >
          <span className="schedule-mini-heading">
            {month.toLocaleDateString(undefined, { month: 'long' })}
          </span>
          <span className="schedule-mini-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day.slice(0, 2)}</span>
            ))}
          </span>
          <span className="schedule-mini-days">
            {buildCalendarDays(month, 'month').map((day) => {
              const key = dateKey(day)
              const inMonth = day.getMonth() === month.getMonth()
              const dayEvents = inMonth ? eventsByDate.get(key) || [] : []
              const types = [...new Set(dayEvents.map((event) => event.eventType))]
              return (
                <span
                  key={key}
                  className={`schedule-mini-day${key === today ? ' today' : ''}`}
                  title={
                    inMonth
                      ? `${displayDate(day)}${dayEvents.length ? `: ${dayEvents.map((event) => `${calendarTime(event)} ${event.name}`).join(', ')}` : ''}`
                      : undefined
                  }
                >
                  {inMonth && (
                    <>
                      <span>{day.getDate()}</span>
                      <span className="schedule-mini-indicators">
                        {types.map((type) => (
                          <span
                            key={type}
                            className={`schedule-indicator schedule-indicator-${type.toLowerCase().replaceAll(' ', '-')}`}
                            aria-label={`${dayEvents.filter((event) => event.eventType === type).length} ${type}`}
                          >
                            {EVENT_INDICATORS[type] || EVENT_INDICATORS.Other}
                          </span>
                        ))}
                      </span>
                    </>
                  )}
                </span>
              )
            })}
          </span>
        </button>
      ))}
    </div>
  </div>
}

/** Coordinate calendar views, scheduled events, and the selected practice sheet. */
export function TeamSchedule({
  api,
  displayMode,
  onDisplayModeChange,
  canEdit,
  canDelete,
  canCreateGame,
  onCreateGame,
  onOpenGame,
  onWorkspaceUpdated,
  locationSuggestions = [],
  periodSuggestions = [],
  activityGroupSuggestions = [],
  practiceId,
  practiceBreadcrumbSettingsTarget,
  onOpenPractice,
  onOpenBoardBus,
  onOpenScheduleEvent,
  onClosePractice,
  onGuardChange,
  requestLeave,
  onPracticeLoaded,
  onCreateScoutPlay,
  onOpenScoutPlay,
  onOpenScript,
  onCreatePracticeScript,
  onPrintPracticeAttachments,
  practiceSheetRevisionToken,
}) {
  const cacheVersion = useSyncExternalStore(api.breadcrumbCache.subscribe, api.breadcrumbCache.getSnapshot)
  const [calendarDate, setCalendarDate] = useState(() => new Date())
  const [mode, setMode] = useState(savedScheduleView)
  const [viewMenuOpen, setViewMenuOpen] = useState(false)
  const [events, setEvents] = useState([])
  const [loadedRequest, setLoadedRequest] = useState(null)
  const [error, setError] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [practiceRevision, setPracticeRevision] = useState(0)
  const [eventContextMenu, setEventContextMenu] = useState(null)
  const [eventToDelete, setEventToDelete] = useState(null)
  const [eventToDuplicate, setEventToDuplicate] = useState(null)
  const [draggedEvent, setDraggedEvent] = useState(null)
  const [dropTargetDate, setDropTargetDate] = useState(null)
  const [movingEventKey, setMovingEventKey] = useState(null)
  const [todayPulse, setTodayPulse] = useState(null)
  const viewMenuRef = useRef(null)
  const { start: loadStart, end: loadEnd } = scheduleLoadPeriod(calendarDate, mode, displayMode)
  const loadSummary = mode === ScheduleView.YEAR && displayMode === 'calendar'
  const loadRequestKey = `${loadStart}/${loadEnd}/${loadSummary}/${refresh}/${cacheVersion}`
  const loading = loadedRequest !== loadRequestKey

  useEffect(() => {
    try { localStorage.setItem('teamScheduleView', mode) } catch { return }
  }, [mode])

  useEffect(() => {
    if (!todayPulse) return undefined
    const timer = setTimeout(() => setTodayPulse(null), 2500)
    return () => clearTimeout(timer)
  }, [todayPulse])

  useEffect(() => {
    if (!viewMenuOpen) return undefined
    function handleOutsideClick(event) {
      if (!viewMenuRef.current?.contains(event.target)) setViewMenuOpen(false)
    }
    function handleEscape(event) {
      if (event.key === 'Escape') {
        setViewMenuOpen(false)
        viewMenuRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [viewMenuOpen])

  useEffect(() => {
    let active = true
    const range = { start: loadStart, end: loadEnd, summary: loadSummary }
    Promise.all([api.listScheduleEvents(range), api.listGamePlans(undefined, undefined, false, range)])
      .then(([eventResult, gameResult]) => {
        if (!active) return
        const regularEvents = eventResult.items.map((event) => ({ ...event, kind: 'event', eventDate: event.eventDate }))
        const games = gameResult.items.filter((game) => game.gameDate && game.recordStatus !== 'Archived').map((game) => ({ ...game, kind: 'game', eventType: 'Game', eventDate: game.gameDate }))
        setEvents([...regularEvents, ...games].sort((a, b) => `${a.eventDate} ${eventTime(a)}`.localeCompare(`${b.eventDate} ${eventTime(b)}`)))
        setError(null)
      })
      .catch((failure) => { if (active) setError(failure) })
      .finally(() => { if (active) setLoadedRequest(loadRequestKey) })
    return () => { active = false }
  }, [api, loadStart, loadEnd, loadSummary, loadRequestKey])

  const { start: periodStart, end: periodEnd } = schedulePeriod(calendarDate, mode)
  const periodLabel = mode === ScheduleView.YEAR
    ? String(calendarDate.getFullYear())
    : mode === ScheduleView.MONTH
      ? calendarDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : `${parseDate(periodStart).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} - ${parseDate(periodEnd).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
  const printTitle = `Team Schedule - ${periodLabel}`
  const todayKey = dateKey(new Date())
  const periodEvents = events
    .filter((event) => event.eventDate >= periodStart && event.eventDate <= periodEnd)
    .sort((left, right) => right.eventDate.localeCompare(left.eventDate))

  useEffect(() => {
    if (practiceId) return undefined
    const originalTitle = document.title
    let printHeading
    const setPrintTitle = () => {
      document.title = printTitle
      if (printHeading?.isConnected) return
      printHeading = document.createElement('h1')
      printHeading.className = 'schedule-print-title'
      printHeading.textContent = printTitle
      document.querySelector('.team-schedule')?.prepend(printHeading)
    }
    const restoreTitle = () => {
      printHeading?.remove()
      printHeading = null
      document.title = originalTitle
    }
    window.addEventListener('beforeprint', setPrintTitle)
    window.addEventListener('afterprint', restoreTitle)
    return () => {
      window.removeEventListener('beforeprint', setPrintTitle)
      window.removeEventListener('afterprint', restoreTitle)
      restoreTitle()
    }
  }, [printTitle, practiceId])

  function openEvent(event) {
    if (event.kind === 'game') onOpenGame(event)
    else if (event.eventType === 'Practice') onOpenPractice(event)
    else if (event.eventType === 'Board Bus' && onOpenBoardBus) onOpenBoardBus(event)
    else if (isSimpleScheduleEvent(event.eventType) && onOpenScheduleEvent) onOpenScheduleEvent(event)
    else setDialog({ event })
  }

  function openEventContextMenu(contextEvent, event) {
    contextEvent.preventDefault()
    const actions = 1 + (event.kind !== 'game' && canEdit ? 1 : 0) + (canDelete ? 1 : 0)
    const menuHeight = actions * 44 + 12
    const top = contextEvent.clientY + 4 + menuHeight <= window.innerHeight
      ? contextEvent.clientY + 4 : Math.max(8, contextEvent.clientY - menuHeight - 4)
    setEventContextMenu({
      event,
      trigger: contextEvent.currentTarget.querySelector('.schedule-event-content'),
      top,
      right: Math.max(8, window.innerWidth - contextEvent.clientX),
    })
  }

  function moveCalendar(direction) {
    setCalendarDate((current) => shiftScheduleDate(current, mode, direction))
  }

  async function saveEvent(values) {
    setError(null)
    if (values.eventType === 'Game') {
      const payload = {
        name: `Game vs. ${values.name}`,
        opponent: values.name,
        gameDate: values.eventDate,
        year: Number(values.eventDate.slice(0, 4)),
        startTime: values.startTime,
        endTime: values.endTime,
        location: values.location,
        ...(values.gameSite && { gameSite: values.gameSite }),
        ...(dialog.event?.installPlaybookIds && { installPlaybookIds: dialog.event.installPlaybookIds }),
      }
      if (dialog.event?.kind === 'game') await api.updateGamePlan(dialog.event.id, payload)
      else await onCreateGame(payload)
    } else {
      const payload = { name: values.name, eventType: values.eventType, eventDate: values.eventDate, startTime: values.startTime, endTime: values.endTime, location: values.location, notes: values.notes, ...((values.eventType === 'Scrimmage' || values.eventType === '7v7') && { opponent: values.opponent }), ...(values.eventType === 'Practice' && { dress: values.dress }), ...(values.gamePlanIds && { gamePlanIds: values.gamePlanIds }) }
      if (dialog.event?.kind === 'event') {
        await api.updateScheduleEvent(dialog.event.id, payload)
        if (dialog.event.id === practiceId) setPracticeRevision((value) => value + 1)
      }
      else {
        const createdEvent = await api.createScheduleEvent(payload)
        const scriptPayload = generatedPracticeScriptPayload(createdEvent, values.practiceScriptUnit)
        if (scriptPayload) {
          try {
            await api.createPlaybook(scriptPayload)
          } catch (failure) {
            setError(new Error(`Practice created, but its Practice Script could not be created: ${failure.message}`))
          }
        }
      }
    }
    setDialog(null)
    setRefresh((value) => value + 1)
    onWorkspaceUpdated?.()
  }

  async function duplicateEvent(event, name) {
    await api.createScheduleEvent(duplicateScheduleEventPayload(event, name))
    setRefresh((value) => value + 1)
    onWorkspaceUpdated?.()
  }

  async function moveEventToDate(event, destinationDate) {
    const eventKey = `${event.kind}-${event.id}`
    if (!canEdit || event.eventDate === destinationDate || movingEventKey) return
    setMovingEventKey(eventKey)
    setError(null)
    try {
      if (event.kind === 'game') {
        await api.updateGamePlan(event.id, { gameDate: destinationDate, year: Number(destinationDate.slice(0, 4)) })
      } else {
        await api.updateScheduleEvent(event.id, { eventDate: destinationDate })
      }
      setRefresh((value) => value + 1)
      onWorkspaceUpdated?.()
    } catch (failure) {
      setError(failure)
    } finally {
      setMovingEventKey(null)
      setDraggedEvent(null)
      setDropTargetDate(null)
    }
  }

  async function removeEvent(event) {
    if (!canDelete) return
    try {
      if (event.kind === 'game') await api.deleteGamePlan(event.id)
      else await api.deleteScheduleEvent(event.id)
      setDialog(null)
      setRefresh((value) => value + 1)
      onWorkspaceUpdated?.()
    } catch (failure) {
      setError(failure)
      throw failure
    }
  }

  const eventsByDate = new Map()
  for (const event of events) {
    if (event._gridDeleted) continue
    if (!eventsByDate.has(event.eventDate)) eventsByDate.set(event.eventDate, [])
    eventsByDate.get(event.eventDate).push(event)
  }
  const calendarProps = {
    eventsByDate, canEdit, draggedEvent, dropTargetDate, movingEventKey, pulseToday: Boolean(todayPulse),
    onDropTarget: setDropTargetDate, onMoveEvent: moveEventToDate,
    onAddEvent: (date) => setDialog({ date }), onOpenEvent: openEvent,
    onContextMenu: openEventContextMenu,
    onDragEvent: setDraggedEvent, onDragEnd: () => { setDraggedEvent(null); setDropTargetDate(null) },
  }

  if (practiceId) return <main className="team-schedule">
    <PracticeSheet key={`${practiceId}-${practiceRevision}-${practiceSheetRevisionToken}`} api={api} eventId={practiceId} canEdit={canEdit} canDelete={canDelete} periodSuggestions={periodSuggestions} activityGroupSuggestions={activityGroupSuggestions} breadcrumbSettingsTarget={practiceBreadcrumbSettingsTarget} onGuardChange={onGuardChange} requestLeave={requestLeave} onEventLoaded={onPracticeLoaded} onCreateScoutPlay={onCreateScoutPlay} onOpenScoutPlay={onOpenScoutPlay} onOpenScript={onOpenScript} onCreatePracticeScript={onCreatePracticeScript} onPrintAttachments={onPrintPracticeAttachments} onEditEvent={(event) => setDialog({ event: { ...event, kind: 'event' } })} onSaved={() => { setRefresh((value) => value + 1); onWorkspaceUpdated?.() }} />
    {dialog && <ScheduleEventDialog api={api} initialEvent={dialog.event} canEdit={canEdit} canCreateGame={canCreateGame} canDelete={canDelete} locationSuggestions={locationSuggestions} onCancel={() => setDialog(null)} onSave={saveEvent} onDelete={() => setEventToDelete(dialog.event)} />}
    {eventToDelete && <DeleteConfirmationDialog message={`Are you sure you want to delete "${eventToDelete.name}"? This cannot be undone.`} onCancel={() => setEventToDelete(null)} onConfirm={async () => { await removeEvent(eventToDelete); setEventToDelete(null); onClosePractice() }} />}
  </main>

  return (
    <main className="team-schedule">
      <header className="schedule-toolbar">
        <div className="schedule-subtoolbar-actions">
          <button
            type="button"
            className="primary-button"
            disabled={!canEdit}
            onClick={() => setDialog({ date: dateKey(calendarDate) })}
          >
            <ToolbarPlusIcon icon={CalendarDays} />
            New Event
          </button>
          <label className="schedule-jump-picker" htmlFor="jump-to-date">
            <span>Jump to</span>
            <input
              className="date-picker"
              id="jump-to-date"
              aria-label="Jump to date"
              type="date"
              value={dateKey(calendarDate)}
              onChange={(event) => {
                if (event.target.value) setCalendarDate(parseDate(event.target.value))
              }}
            />
          </label>
        </div>
        <div className="schedule-toolbar-controls">
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setCalendarDate(new Date())
              setTodayPulse({})
            }}
          >
            Today
          </button>
          <button
            type="button"
            className="schedule-icon-button"
            aria-label="Previous period"
            onClick={() => moveCalendar(-1)}
          >
            <ChevronLeft size={20} />
          </button>
          <label className="schedule-month-picker">
            <span className="sr-only">Choose month</span>
            <input
              type="month"
              value={monthKey(calendarDate)}
              onChange={(event) => {
                if (event.target.value) setCalendarDate(parseDate(`${event.target.value}-01`))
              }}
            />
          </label>
          <button
            type="button"
            className="schedule-icon-button"
            aria-label="Next period"
            onClick={() => moveCalendar(1)}
          >
            <ChevronRight size={20} />
          </button>
          <div className="schedule-view-actions">
            <div className="schedule-view-switch" role="group" aria-label="Calendar view">
              {SCHEDULE_VIEWS.map((view) => (
                <button
                  key={view}
                  type="button"
                  aria-pressed={mode === view}
                  onClick={() => setMode(view)}
                >
                  {view[0].toUpperCase() + view.slice(1)}
                </button>
              ))}
            </div>
            <div className="schedule-view-menu" ref={viewMenuRef}>
              <button
                type="button"
                className="hamburger-button"
                aria-label="Schedule view options"
                aria-haspopup="true"
                aria-expanded={viewMenuOpen}
                title="Schedule view options"
                onClick={() => setViewMenuOpen((open) => !open)}
              >
                <Menu size={19} aria-hidden="true" />
              </button>
              {viewMenuOpen && (
                <div
                  className="toolbar-dropdown data-grid-toolbar-dropdown schedule-view-dropdown"
                  role="menu"
                  aria-label="Schedule options"
                >
                  <div className="data-grid-menu-panes">
                    <div className="data-grid-status-filter" role="group" aria-label="Schedule view">
                      <div className="account-menu-section-label">View</div>
                      {[
                        { id: 'calendar', label: 'Calendar View', icon: CalendarDays },
                        { id: 'grid', label: 'Grid View', icon: Table2 },
                      ].map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          role="menuitemradio"
                          className="menu-item-radio"
                          aria-checked={displayMode === id}
                          onClick={() => {
                            onDisplayModeChange(id)
                            setViewMenuOpen(false)
                          }}
                        >
                          <Icon size={16} className="data-grid-option-icon" aria-hidden="true" />
                          <span>{label}</span>
                          <Check size={16} className="data-grid-status-check" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                    <div
                      className="data-grid-menu-actions"
                      role="group"
                      aria-label="Schedule actions"
                    >
                      <div className="account-menu-section-label">Actions</div>
                      <button
                        type="button"
                        role="menuitem"
                        className="menu-item"
                        onClick={() => {
                          api.breadcrumbCache.clear()
                          setRefresh((value) => value + 1)
                          setViewMenuOpen(false)
                        }}
                      >
                        <RefreshCw className="menu-item-icon" aria-hidden="true" />
                        <span className="data-grid-menu-action-label">Refresh</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="menu-item"
                        onClick={() => {
                          window.print()
                          setViewMenuOpen(false)
                        }}
                      >
                        <Printer className="menu-item-icon" aria-hidden="true" />
                        <span className="data-grid-menu-action-label">Print</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      <ErrorDialog
        error={error}
        message="We couldn't load or update your schedule. Please try again."
      />
      {displayMode === 'calendar' ? (
        loading ? (
          <LoadingIndicator className="schedule-loading" label="Loading schedule..." />
        ) : mode === ScheduleView.YEAR ? (
          <YearCalendar
            date={calendarDate}
            eventsByDate={eventsByDate}
            onSelectMonth={(month) => {
              setCalendarDate(month)
              setMode(ScheduleView.MONTH)
            }}
          />
        ) : mode === ScheduleView.QUARTER ? (
          <div className="schedule-quarter">
            {scheduleMonths(calendarDate, mode).map((month, index) => (
              <MonthCalendar
                key={monthKey(month)}
                month={month}
                showHeading
                highlightCurrent={index === 1}
                {...calendarProps}
              />
            ))}
          </div>
        ) : mode === ScheduleView.MONTH ? (
          <MonthCalendar month={calendarDate} {...calendarProps} />
        ) : (
          <div className="schedule-calendar schedule-week">
            <ScheduleDays month={calendarDate} mode="week" {...calendarProps} />
          </div>
        )
      ) : (
        <section className="schedule-grid-view" aria-label="Schedule events">
          {loading ? (
            <LoadingIndicator className="schedule-loading" label="Loading schedule..." />
          ) : (
            !error && (
              <DataGrid
                title="Schedule Events"
                columns={scheduleGridColumns}
                items={periodEvents}
                compact
                rowType="Event"
                getRowIcon={(event) => EVENT_TYPE_ICONS[event.eventType] || Clock3}
                rowClassName={(event) =>
                  event.eventDate < todayKey ? 'schedule-grid-row-past' : undefined
                }
                onRowDoubleClick={openEvent}
                rowActions={(event) => [
                  { label: 'Open', icon: FolderOpen, onClick: () => openEvent(event) },
                ]}
              />
            )
          )}
        </section>
      )}
      {dialog && (
        <ScheduleEventDialog
          api={api}
          initialEvent={dialog.event}
          initialDate={dialog.date}
          canEdit={canEdit}
          canCreateGame={canCreateGame}
          canDelete={canDelete}
          locationSuggestions={locationSuggestions}
          onCancel={() => setDialog(null)}
          onSave={saveEvent}
          onDelete={() => setEventToDelete(dialog.event)}
        />
      )}
      {eventContextMenu && (
        <ScheduleEventContextMenu
          event={eventContextMenu.event}
          position={eventContextMenu}
          canEdit={canEdit}
          canDelete={canDelete}
          onClose={() => setEventContextMenu(null)}
          onOpen={openEvent}
          onDuplicate={setEventToDuplicate}
          onDelete={(event) => setEventToDelete(event)}
        />
      )}
      {eventToDuplicate && (
        <DuplicateItemDialog
          onCancel={() => setEventToDuplicate(null)}
          onDuplicate={(name) => duplicateEvent(eventToDuplicate, name)}
        />
      )}
      {eventToDelete && (
        <DeleteConfirmationDialog
          message={`Are you sure you want to delete "${eventToDelete.kind === 'game' ? eventToDelete.opponent || eventToDelete.name : eventToDelete.name}"? This cannot be undone.`}
          onCancel={() => setEventToDelete(null)}
          onConfirm={() => removeEvent(eventToDelete)}
        />
      )}
    </main>
  )
}