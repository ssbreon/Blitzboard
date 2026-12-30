/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Archive, ArchiveRestore, ArrowLeft, ArrowRight, BookOpen, BookOpenCheck, CalendarDays, ClipboardList, Copy, GripVertical, Link, MoreVertical, Pencil, Plus, Presentation, ScanSearch, Trash2, Unlink, X } from 'lucide-react'
import { CategoryBadge } from './CategoryBadge'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'
import { DialogCloseButton } from './DialogCloseButton'
import { getCategoryBadgeStyle } from '../utils/categoryBadge'
import { EVENT_TYPE_ICONS } from '../utils/scheduleEventIcons'
import { ScheduleEventDialog } from './TeamSchedule'
import { PracticeSheet } from './PracticeSheet'
import { ToolbarPlusIcon } from './ToolbarPlusIcon'
import { GAME_UNITS, buildGamePlanCards, gamePreparation, generatedPracticeScriptPayload, linkableGamePlanActivities, linkedPracticeEventIds, moveGamePlanCard, playEntryCount, reorderGamePlanCards } from '../utils/gamePlanWorkspace'
import { findPlayTemplate } from '../utils/formations'
import { scoutingTendencyRows, scoutingTemplatesForUnit } from '../utils/scoutingTemplates'
import './GamePlanWorkspace.css'
import './PracticeSheet.css'

const CARD_TYPE_META = {
  installs: { label: 'Install', icon: BookOpenCheck },
  practiceScripts: { label: 'Practice Script', icon: ClipboardList },
  scoutingReports: { label: 'Scouting Report', icon: ScanSearch },
}

// Return today's local calendar date in the API's YYYY-MM-DD format.
const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
// Format event dates and times consistently with the workspace locale.
const dateLabel = (value) => value
  ? new Date(`${value}T00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  : 'Date not set'
const shortDateLabel = (value) => value
  ? new Date(`${value}T00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  : ''
const timeLabel = (value) => value
  ? new Date(`2000-01-01T${value}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  : 'Time not set'

const byEventStart = (a, b) => `${a.eventDate || ''} ${a.startTime || ''}`.localeCompare(`${b.eventDate || ''} ${b.startTime || ''}`)

// Show the event type using the matching shared icon.
function EventTypeIcon({ type, size }) {
  const Icon = EVENT_TYPE_ICONS[type] || CalendarDays
  return <span role="img" aria-label={type} title={type} className="gp-event-icon">
    <Icon size={size} aria-hidden="true" />
  </span>
}

// Render a compact action button for event-level tools.
function ToolButton({ icon: Icon, label, onClick, disabled, destructive }) {
  return <button
    type="button"
    className={`gp-tool${destructive ? ' is-destructive' : ''}`}
    title={label}
    aria-label={label}
    onClick={onClick}
    disabled={disabled}
  >
    <Icon size={17} aria-hidden="true" />
  </button>
}

// Summarize a card's key count or formation without repeating grid columns.
function cardSummaryDetails(item) {
  if (item.gamePlanGroup === 'scoutingReports') {
    return findPlayTemplate(item.template)?.label || item.template || 'Formation not set'
  }
  const count = playEntryCount(item)
  return `${count} ${count === 1 ? 'play entry' : 'play entries'}`
}

/** Display the selected game's identity, schedule, and result. */
export function GamePlanHeader({ game, onBack, onEditEvent, editDisabled }) {
  const days = game.gameDate ? Math.round((new Date(`${game.gameDate}T00:00`) - new Date(`${today()}T00:00`)) / 86400000) : null
  const opponent = (game.opponent || game.name || '').replace(/^Game vs\.\s*/i, '')

  return <header className="gp-header">
    <div>
      <p className="gp-eyebrow">Game Plan {game.gameSite && ` / ${game.gameSite}`}</p>
      <h1>
        {game.gameSite === 'Away' ? '@' : 'vs.'} {opponent}
      </h1>
      <div className="gp-header-info-overlay">
        <p className="gp-game-details">
          <CalendarDays size={16} aria-hidden="true" />
          {dateLabel(game.gameDate)}
          <span>{timeLabel(game.startTime)}</span>
          {game.location && <span>{game.location}</span>}
          {days !== null && (
            <span className="gp-countdown">
              {days > 0
                ? `${days} ${days === 1 ? 'day' : 'days'} to game time!`
                : days === 0
                  ? 'Game day'
                  : 'Past game'}
            </span>
          )}
          {days < 0 && game.result && (
            <span
              className={`gp-result gp-result-${game.result[0].toLowerCase()}`}
              aria-label={`Result: ${game.result}`}
            >
              {game.result}
            </span>
          )}
        </p>
      </div>
    </div>
    <div className="gp-header-right">
      {onBack && (
        <button type="button" className="gp-back-button" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Game Plan
        </button>
      )}
      {onEditEvent && (
        <button
          type="button"
          className="primary-button gp-edit-event"
          onClick={onEditEvent}
          disabled={editDisabled}
        >
          <Pencil size={16} aria-hidden="true" />
          Edit Event
        </button>
      )}
    </div>
  </header>
}

/** Render category-colored unit filters for the Game Plan summary. */
export function GamePlanUnitFilter({ selectedUnits, onToggle }) {
  return <div className="data-grid-category-filter gp-unit-filter" role="group" aria-label="Filter by unit">{GAME_UNITS.map((unit) => {
    const active = selectedUnits.includes(unit)
    return <button key={unit} type="button" className={`category-badge category-filter-badge${active ? ' is-active' : ''}`} style={getCategoryBadgeStyle(unit)} aria-pressed={active} onClick={() => onToggle(unit)}>{unit}</button>
  })}</div>
}

/** Render the free-flow Game Plan card board with toolbar filters, drag reorder, and event links. */
export function GamePlanCardBoard({
  group = 'scoutingReports',
  cards,
  visibleCards,
  practices,
  eventsById,
  selectedUnits,
  onToggleUnit,
  readOnly,
  busy,
  onNewReport,
  canNewReport,
  onOpenCard,
  cardActions,
  onTogglePracticeLink,
  onOpenLinkEvents,
  onLinkInstalls,
  onReorderCards,
  draggedCardKey,
  onDragCardChange,
}) {
  const [openMenuCardKey, setOpenMenuCardKey] = useState(null)
  const [menuPosition, setMenuPosition] = useState(null)
  const [openLinkCardKey, setOpenLinkCardKey] = useState(null)
  const [dropTargetKey, setDropTargetKey] = useState(null)
  const menuRef = useRef(null)
  const menuTriggerRef = useRef(null)
  const linkDialogRef = useRef(null)

  function closeMenu() {
    setOpenMenuCardKey(null)
    setMenuPosition(null)
  }

  useEffect(() => {
    function handleOutside(event) {
      if (!event.target.closest('.row-actions') && !event.target.closest('.row-actions-dropdown')) {
        closeMenu()
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  useEffect(() => {
    if (!openMenuCardKey) return undefined
    const focusTarget = menuRef.current?.querySelector('button:not(:disabled)') || menuRef.current
    focusTarget?.focus({ preventScroll: true })
    window.addEventListener('scroll', closeMenu, true)
    window.addEventListener('resize', closeMenu)
    return () => {
      window.removeEventListener('scroll', closeMenu, true)
      window.removeEventListener('resize', closeMenu)
    }
  }, [openMenuCardKey])

  function closePracticeLinks() {
    setOpenLinkCardKey(null)
    menuTriggerRef.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!openLinkCardKey) return undefined
    linkDialogRef.current?.querySelector('input:not(:disabled), button:not(:disabled)')?.focus({ preventScroll: true })
    return undefined
  }, [openLinkCardKey])

  useEffect(() => {
    if (!openLinkCardKey) return undefined
    function handleEscape(event) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault()
        closePracticeLinks()
      }
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [busy, openLinkCardKey])

  function menuActions(item) {
    const actions = cardActions(item)
    if (readOnly || item.gamePlanGroup === 'scoutingReports') return actions
    const linkAction = {
      key: 'link-event', label: 'Link Event', icon: Link, onClick: () => {
        if (practices.length) setOpenLinkCardKey(item.cardKey)
        else onOpenLinkEvents()
      },
    }
    return [...actions.slice(0, 1), linkAction, ...actions.slice(1)]
  }

  function openCardMenu(item, trigger, point) {
    if (!trigger || trigger.disabled) return false
    const actions = menuActions(item)
    if (!actions.length) return false
    const rect = point ? { top: point.y, bottom: point.y, right: point.x } : trigger.getBoundingClientRect()
    const menuHeight = actions.length * 44 + 12
    const top = rect.bottom + 4 + menuHeight <= window.innerHeight
      ? rect.bottom + 4 : Math.max(8, rect.top - menuHeight - 4)
    menuTriggerRef.current = trigger
    setMenuPosition({ top, right: Math.max(8, window.innerWidth - rect.right) })
    setOpenMenuCardKey(item.cardKey)
    return true
  }

  const canDrag = !readOnly && !busy && (cards.length > 1 || (group === 'installs' && cards.length > 0))
  const isInstalls = group === 'installs'

  return (
    <section
      className={isInstalls ? 'gp-section gp-installs-section' : 'gp-section gp-summary-section'}
      aria-label={isInstalls ? 'Installs' : 'Scouting Reports'}
    >
      {isInstalls ? (
        <header>
          <p className="gp-eyebrow">Installs</p>
          {!readOnly && onLinkInstalls && (
            <button
              type="button"
              className="secondary-button"
              onClick={onLinkInstalls}
              disabled={busy}
            >
              <Link size={16} />
              Link Install
            </button>
          )}
        </header>
      ) : (
        <div className="data-grid-toolbar gp-summary-toolbar">
          <div className="gp-summary-toolbar-content">
            <div className="data-grid-toolbar-actions gp-quick-actions">
              {canNewReport && (
                <button
                  type="button"
                  className="primary-button"
                  onClick={onNewReport}
                  disabled={busy}
                >
                  <ToolbarPlusIcon icon={ScanSearch} />
                  Scouting Report
                </button>
              )}
            </div>
            <GamePlanUnitFilter selectedUnits={selectedUnits} onToggle={onToggleUnit} />
          </div>
        </div>
      )}

      <div className="gp-card-board-wrap">
        {!cards.length ? (
          <p className={isInstalls ? 'gp-empty' : 'gp-empty gp-board-empty'}>
            {isInstalls ? 'No installs linked to this Game Plan.' : 'No scouting reports yet.'}
          </p>
        ) : !visibleCards.length ? (
          <p className="gp-empty gp-board-empty">No cards match the selected filters.</p>
        ) : (
          <div
            className="gp-card-board"
            role="list"
            aria-label={isInstalls ? 'Installs' : 'Scouting Reports'}
          >
            {visibleCards.map((item) => {
              const meta = CARD_TYPE_META[item.gamePlanGroup]
              const TypeIcon = meta.icon
              const actions = menuActions(item)
              const linkedEvents = item.linkedEventIds.map((id) => eventsById.get(id)).filter(Boolean)
              const tendencies =
                item.gamePlanGroup === 'scoutingReports' && Array.isArray(item.scoutingTendencies)
                  ? item.scoutingTendencies.filter(
                      (row) =>
                        row &&
                        ((typeof row.tendency === 'string' && row.tendency.trim()) ||
                          (typeof row.notes === 'string' && row.notes.trim())),
                    )
                  : []
              const isMenuOpen = openMenuCardKey === item.cardKey
              const isLinkOpen = openLinkCardKey === item.cardKey

              return (
                <article
                  key={item.cardKey}
                  role="listitem"
                  tabIndex={0}
                  draggable={canDrag}
                  aria-label={`${meta.label}: ${item.name}`}
                  className={[
                    'gp-item-card',
                    `gp-item-card-${item.gamePlanGroup}`,
                    canDrag && 'is-draggable',
                    draggedCardKey === item.cardKey && 'is-dragging',
                    dropTargetKey === item.cardKey && 'is-drop-target',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={(event) => {
                    if (
                      event.target.closest(
                        'button, a, input, label, select, .row-actions, .gp-item-card-grip',
                      )
                    )
                      return
                    onOpenCard(item)
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.target === event.currentTarget &&
                      (event.key === 'Enter' || event.key === ' ')
                    ) {
                      event.preventDefault()
                      onOpenCard(item)
                    }
                  }}
                  onContextMenu={(event) => {
                    const trigger = event.currentTarget.querySelector('.row-actions-button')
                    if (openCardMenu(item, trigger, { x: event.clientX, y: event.clientY }))
                      event.preventDefault()
                  }}
                  onDragStart={
                    canDrag
                      ? (event) => {
                          setOpenLinkCardKey(null)
                          closeMenu()
                          onDragCardChange(item.cardKey)
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData('text/plain', item.cardKey)
                        }
                      : undefined
                  }
                  onDragEnd={
                    canDrag
                      ? () => {
                          onDragCardChange(null)
                          setDropTargetKey(null)
                        }
                      : undefined
                  }
                  onDragOver={
                    canDrag &&
                    draggedCardKey?.startsWith(`${group}:`) &&
                    draggedCardKey !== item.cardKey
                      ? (event) => {
                          event.preventDefault()
                          event.dataTransfer.dropEffect = 'move'
                          if (dropTargetKey !== item.cardKey) setDropTargetKey(item.cardKey)
                        }
                      : undefined
                  }
                  onDragLeave={() => {
                    if (dropTargetKey === item.cardKey) setDropTargetKey(null)
                  }}
                  onDrop={
                    canDrag &&
                    draggedCardKey?.startsWith(`${group}:`) &&
                    draggedCardKey !== item.cardKey
                      ? (event) => {
                          event.preventDefault()
                          const sourceKey = draggedCardKey
                          onDragCardChange(null)
                          setDropTargetKey(null)
                          onReorderCards(sourceKey, item.cardKey)
                        }
                      : undefined
                  }
                >
                  <div className="gp-item-card-header">
                    {canDrag && (
                      <span className="gp-item-card-grip" title="Drag to reorder" aria-hidden="true">
                        <GripVertical size={15} />
                      </span>
                    )}
                    <span className="gp-event-icon" aria-hidden="true">
                      <TypeIcon size={20} />
                    </span>
                    <div className="gp-item-card-body">
                      <h3 className="gp-item-card-title">{item.name}</h3>
                      <p className="gp-item-card-details">{cardSummaryDetails(item)}</p>
                    </div>
                    {actions.length > 0 && (
                      <div className="row-actions">
                        <button
                          type="button"
                          className="row-actions-button"
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          aria-label={`Actions for ${item.name}`}
                          disabled={busy}
                          onClick={(event) => {
                            event.stopPropagation()
                            setOpenLinkCardKey(null)
                            if (isMenuOpen) closeMenu()
                            else openCardMenu(item, event.currentTarget)
                          }}
                        >
                          <MoreVertical size={18} aria-hidden="true" />
                        </button>
                        {isMenuOpen &&
                          menuPosition &&
                          typeof document !== 'undefined' &&
                          createPortal(
                            <div
                              ref={menuRef}
                              className="toolbar-dropdown row-actions-dropdown"
                              role="menu"
                              aria-label={`Actions for ${item.name}`}
                              style={{
                                position: 'fixed',
                                top: `${menuPosition.top}px`,
                                right: `${menuPosition.right}px`,
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                  closeMenu()
                                  menuTriggerRef.current?.focus()
                                } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                                  event.preventDefault()
                                  const buttons = [
                                    ...(menuRef.current?.querySelectorAll('button:not(:disabled)') ||
                                      []),
                                  ]
                                  if (!buttons.length) return
                                  const currentIndex = buttons.indexOf(document.activeElement)
                                  const offset = event.key === 'ArrowDown' ? 1 : -1
                                  const nextIndex =
                                    currentIndex < 0
                                      ? 0
                                      : (currentIndex + offset + buttons.length) % buttons.length
                                  buttons[nextIndex]?.focus()
                                } else if (event.key === 'Tab') {
                                  closeMenu()
                                  menuTriggerRef.current?.focus()
                                }
                              }}
                            >
                              {actions.map((action) => (
                                <button
                                  key={action.key}
                                  type="button"
                                  role="menuitem"
                                  disabled={busy || action.disabled}
                                  className={`menu-item${action.destructive ? ' row-actions-destructive' : ''}`}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    closeMenu()
                                    menuTriggerRef.current?.focus()
                                    action.onClick(item)
                                  }}
                                >
                                  {action.icon && (
                                    <action.icon className="menu-item-icon" aria-hidden="true" />
                                  )}
                                  {action.label}
                                </button>
                              ))}
                            </div>,
                            document.body,
                          )}
                      </div>
                    )}
                  </div>

                  {tendencies.length > 0 && (
                    <section className="gp-card-tendencies" aria-label="Scouting Tendencies">
                      <h4>Scouting Tendencies</h4>
                      <ul>
                        {tendencies.map((row, index) => (
                          <li key={row.id || index}>
                            {typeof row.tendency === 'string' && row.tendency.trim() && (
                              <strong>{row.tendency}</strong>
                            )}
                            {typeof row.notes === 'string' && row.notes.trim() && <p>{row.notes}</p>}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {item.gamePlanGroup !== 'scoutingReports' && linkedEvents.length > 0 && (
                    <div className="gp-item-card-links">
                      {linkedEvents.map((event) => {
                        const shortDate = shortDateLabel(event.eventDate)
                        const pillLabel = shortDate ? `${shortDate} · ${event.name}` : event.name
                        return (
                          <span
                            key={event.id}
                            className="gp-item-linked-pill"
                            title={
                              event.eventDate
                                ? `${dateLabel(event.eventDate)} · ${event.name}`
                                : event.name
                            }
                          >
                            <CalendarDays size={13} aria-hidden="true" />
                            <span>{pillLabel}</span>
                            {!readOnly && (
                              <button
                                type="button"
                                className="gp-item-unlink-button"
                                aria-label={`Unlink ${item.name} from ${event.name}`}
                                title={`Unlink ${event.name}`}
                                disabled={busy}
                                onClick={(clickEvent) => {
                                  clickEvent.stopPropagation()
                                  onTogglePracticeLink(item, event.id, false)
                                }}
                              >
                                <X size={12} aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        )
                      })}
                    </div>
                  )}

                  {isLinkOpen &&
                    typeof document !== 'undefined' &&
                    createPortal(
                      <div
                        className="schedule-overlay"
                        onClick={(event) => event.stopPropagation()}
                        onMouseDown={(event) => {
                          if (event.target === event.currentTarget && !busy) closePracticeLinks()
                        }}
                      >
                        <section
                          ref={linkDialogRef}
                          className="schedule-dialog practice-sheet-attachment-dialog"
                          role="dialog"
                          aria-modal="true"
                          aria-label={`Link ${item.name} to practice`}
                        >
                          <header className="schedule-dialog-header">
                            <div>
                              <Link size={20} aria-hidden="true" />
                              <h2>Link to Practice</h2>
                            </div>
                            <DialogCloseButton onClick={closePracticeLinks} disabled={busy} />
                          </header>
                          <div className="schedule-dialog-body gp-item-link-popover-list">
                            {practices.map((practice) => (
                              <label key={practice.id} className="gp-item-link-option">
                                <input
                                  type="checkbox"
                                  checked={item.linkedEventIds.includes(practice.id)}
                                  disabled={busy}
                                  onChange={(event) =>
                                    onTogglePracticeLink(item, practice.id, event.target.checked)
                                  }
                                />
                                <span>
                                  <strong>{practice.name}</strong>
                                  <small>
                                    {dateLabel(practice.eventDate)} · {timeLabel(practice.startTime)}
                                  </small>
                                </span>
                              </label>
                            ))}
                          </div>
                          <footer className="schedule-dialog-actions">
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={closePracticeLinks}
                              disabled={busy}
                            >
                              Done
                            </button>
                          </footer>
                        </section>
                      </div>,
                      document.body,
                    )}

                  <footer className="gp-item-card-footer">
                    <span className="gp-item-card-meta">
                      {item.ownerName || '\u2014'} ·{' '}
                      {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : '\u2014'}
                    </span>
                    <div className="gp-item-card-badges">
                      {item.gamePlanGroup !== 'scoutingReports' &&
                        item.gamePlanGroup !== 'installs' && (
                          <span className={`gp-item-type-badge gp-item-type-${item.gamePlanGroup}`}>
                            <TypeIcon size={14} aria-hidden="true" />
                            <span>{meta.label}</span>
                          </span>
                        )}
                      <CategoryBadge value={item.unit} />
                    </div>
                  </footer>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

/** Load and manage a game's plays, scouting reports, practices, and linked events. */
export function GamePlanWorkspace({
  api,
  game,
  reloadToken,
  readOnly,
  onEditEvent,
  editEventDisabled,
  canCreate,
  canDuplicate,
  canDelete,
  cards,
  onAdd,
  onOpen,
  onSlideshow,
  onDuplicate,
  onDelete,
  onNewReport,
  onOpenReport,
  reportActions,
  scoutingTendencies = {},
  practiceId,
  practiceBreadcrumbSettingsTarget,
  onOpenPractice,
  onGuardChange,
  requestLeave,
  onPracticeLoaded,
  onCreateScoutPlay,
  onOpenScoutPlay,
  onPrintPracticeAttachments,
  practiceSheetRevisionToken,
}) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [activityDialog, setActivityDialog] = useState(null)
  const [practiceRevision, setPracticeRevision] = useState(0)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkIds, setLinkIds] = useState(new Set())
  const [installLinkOpen, setInstallLinkOpen] = useState(false)
  const [installLinkIds, setInstallLinkIds] = useState(new Set())
  const [reportUnit, setReportUnit] = useState(null)
  const [reportTemplate, setReportTemplate] = useState('')
  const [selectedUnits, setSelectedUnits] = useState([])
  const [cardOrderState, setCardOrderState] = useState(null)
  const [draggedCardKey, setDraggedCardKey] = useState(null)
  const [dropEventId, setDropEventId] = useState(null)
  const installDialogRef = useRef(null)
  const installLinkTriggerRef = useRef(null)

  useEffect(() => {
    if (installLinkOpen) installDialogRef.current?.querySelector('input:not(:disabled), button:not(:disabled)')?.focus({ preventScroll: true })
    else if (!busy && installLinkTriggerRef.current) {
      installLinkTriggerRef.current.focus({ preventScroll: true })
      installLinkTriggerRef.current = null
    }
  }, [busy, installLinkOpen])

  useEffect(() => {
    if (!installLinkOpen) return undefined
    function handleEscape(event) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault()
        setInstallLinkOpen(false)
        setInstallLinkIds(new Set())
      }
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [busy, installLinkOpen])

  const cardOrder = cardOrderState?.gameId === game.id
    ? cardOrderState.order
    : (Array.isArray(game.cardOrder) ? game.cardOrder : [])

  useEffect(() => {
    let active = true
    const loadGamePlan = typeof api.getGamePlan === 'function' ? api.getGamePlan(game.id) : Promise.resolve(null)
    Promise.all([api.listPlaybooks(), api.listScoutPlays(game.id), api.listScheduleEvents(), loadGamePlan])
      .then(([books, reports, events, gamePlan]) => {
        if (active) {
          setData({ books: books.items.filter((item) => !item._gridDeleted), reports: reports.items.filter((item) => !item._gridDeleted), events: events.items.filter((item) => !item._gridDeleted), gamePlan })
          if (Array.isArray(gamePlan?.cardOrder)) setCardOrderState({ gameId: game.id, order: gamePlan.cardOrder })
          setError(null)
        }
      })
      .catch((failure) => { if (active) setError(failure) })
    return () => {
      // Ignore results from requests that finish after this game or view changes.
      active = false
    }
  }, [api, game.id, reloadToken, revision])

  // Run a workspace mutation while keeping busy, error, and reload state in sync.
  async function mutate(action) {
    if (busy) return
    setBusy(true)
    try { await action(); setRevision((value) => value + 1); setError(null) }
    catch (failure) { setError(failure) }
    finally { setBusy(false) }
  }

  const prep = gamePreparation(game.id, data?.books || [], data?.events || [], data?.reports || [], data?.gamePlan ? data.gamePlan.installPlaybookIds : game.installPlaybookIds)
  const activeItems = (items) => items.filter((item) => item.recordStatus !== 'Archived')
  const practices = prep.activities.filter((event) => event.eventType === 'Practice')
  const eventsById = new Map(prep.activities.map((event) => [event.id, event]))
  const practicePlaybooks = (data?.books || []).filter((item) => {
    const isInstallOrScript = item.gameCardId?.endsWith('-installs') || item.gameCardId?.endsWith('-scout')
    return isInstallOrScript
  })
  const scriptedPlayEntries = (eventId) => activeItems(prep.scripts).filter((script) => linkedPracticeEventIds(script).includes(eventId)).reduce((total, script) => total + playEntryCount(script), 0)
  const selectedUnit = selectedUnits.length === 1 ? selectedUnits[0] : 'Offense'
  const reportTemplates = scoutingTemplatesForUnit(reportUnit)
  const selectedReportTemplate = reportTemplates.some((template) => template.id === reportTemplate) ? reportTemplate : reportTemplates[0]?.id || ''
  const cardFor = (item) => cards.find((card) => card.id === item.gameCardId)

  // Open the matching creation flow, asking for a practice link when required.
  function addItem(kind, practiceEventId) {
    if (kind === 'scout' && !practices.length) { setLinkOpen(true); return }
    const card = cards.find((item) => item.unit === selectedUnit && item.tab === kind)
    onAdd?.(card, practices, practiceEventId)
  }

  // Toggle a unit filter without mutating the existing selection.
  function toggleUnit(unit) {
    setSelectedUnits((current) => current.includes(unit)
      ? current.filter((value) => value !== unit)
      : [...current, unit])
  }

  const availableEvents = linkableGamePlanActivities(game.gameDate, data?.events || [])
  const linkedInstallIds = prep.installs.map((item) => item.id)
  const availableInstalls = (data?.books || []).filter((item) => item.gameCardId?.endsWith('-installs') && item.recordStatus !== 'Archived' && !linkedInstallIds.includes(item.id))

  async function saveInstallLinks(installPlaybookIds) {
    await api.updateGamePlan(game.id, { installPlaybookIds })
    setData((current) => current && { ...current, gamePlan: { ...current.gamePlan, installPlaybookIds } })
  }

  // Close the event-link dialog and reset its temporary selection.
  function closeLinkDialog() {
    setLinkOpen(false)
    setLinkIds(new Set())
  }

  const orderedCards = buildGamePlanCards(prep, cardOrder, game.category)
  const reportCards = orderedCards.filter((item) => item.gamePlanGroup === 'scoutingReports')
  const installCards = orderedCards.filter((item) => item.gamePlanGroup === 'installs')
  const visibleReports = reportCards.filter((item) => !selectedUnits.length || selectedUnits.includes(item.unit))

  // Persist a reordered card list while updating the local board optimistically.
  async function persistCardOrder(nextOrder) {
    const previousState = cardOrderState
    setCardOrderState({ gameId: game.id, order: nextOrder })
    if (typeof api.updateGamePlan !== 'function') return
    try {
      await api.updateGamePlan(game.id, { cardOrder: nextOrder })
      setError(null)
    } catch (failure) {
      setCardOrderState(previousState)
      setError(failure)
    }
  }

  function persistGroupOrder(group, nextGroupOrder) {
    let index = 0
    persistCardOrder(orderedCards.map((card) => card.gamePlanGroup === group ? nextGroupOrder[index++] : card.cardKey))
  }

  // Update a card's linked Practice events on the backend.
  function togglePracticeLink(item, eventId, linked) {
    if (item.gamePlanGroup === 'scoutingReports') return
    const currentIds = linkedPracticeEventIds(item)
    const nextPracticeEventIds = linked
      ? (currentIds.includes(eventId) ? currentIds : [...currentIds, eventId])
      : currentIds.filter((id) => id !== eventId)
    if (nextPracticeEventIds.length === currentIds.length && linked === currentIds.includes(eventId)) return
    mutate(() => api.updatePlaybook(item.id, { practiceEventIds: nextPracticeEventIds }))
  }

  // Drill into a card using the existing breadcrumb navigation.
  function openCardItem(item) {
    if (item.gamePlanGroup === 'scoutingReports') onOpenReport(item)
    else onOpen(cardFor(item), item)
  }

  function cardActions(item) {
    const baseActions = item.gamePlanGroup === 'scoutingReports'
      ? (reportActions?.(item) || [])
      : (() => {
        const card = cardFor(item)
        return [
          { key: 'open', label: 'Open', icon: BookOpen, onClick: (row) => onOpen(card, row) },
          { key: 'slideshow', label: 'Slideshow', icon: Presentation, onClick: (row) => onSlideshow(card, row) },
          ...(!readOnly ? [{ key: 'unlink-game', label: 'Unlink from Game', icon: Unlink, onClick: (row) => mutate(() => saveInstallLinks(linkedInstallIds.filter((id) => id !== row.id))) }] : []),
          ...(canDuplicate ? [{ key: 'duplicate', label: 'Duplicate', icon: Copy, onClick: onDuplicate }] : []),
          ...(!readOnly ? [{
            key: item.recordStatus === 'Archived' ? 'restore' : 'archive',
            label: item.recordStatus === 'Archived' ? 'Restore' : 'Archive',
            icon: item.recordStatus === 'Archived' ? ArchiveRestore : Archive,
            onClick: (row) => mutate(() => api.updatePlaybook(row.id, { recordStatus: item.recordStatus === 'Archived' ? 'Active' : 'Archived' })),
          }] : []),
          ...(canDelete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onClick: onDelete }] : []),
        ]
      })()

    const groupCards = item.gamePlanGroup === 'installs' ? installCards : reportCards
    if (readOnly || groupCards.length < 2) return baseActions
    const index = groupCards.findIndex((card) => card.cardKey === item.cardKey)
    const moves = [
      {
        key: 'move-earlier',
        label: 'Move Earlier',
        icon: ArrowLeft,
        disabled: index <= 0,
        onClick: () => persistGroupOrder(item.gamePlanGroup, moveGamePlanCard(groupCards, item.cardKey, -1)),
      },
      {
        key: 'move-later',
        label: 'Move Later',
        icon: ArrowRight,
        disabled: index < 0 || index >= groupCards.length - 1,
        onClick: () => persistGroupOrder(item.gamePlanGroup, moveGamePlanCard(groupCards, item.cardKey, 1)),
      },
    ]
    const destructiveIndex = baseActions.findIndex((action) => action.destructive)
    const insertAt = destructiveIndex < 0 ? baseActions.length : destructiveIndex
    return [...baseActions.slice(0, insertAt), ...moves, ...baseActions.slice(insertAt)]
  }

  function openActivity(event) {
    if (event.eventType === 'Practice') onOpenPractice(event)
    else setActivityDialog(event)
  }

  const draggedCard = draggedCardKey ? orderedCards.find((card) => card.cardKey === draggedCardKey) : null
  const canDropOnPractice = Boolean(draggedCard && draggedCard.gamePlanGroup !== 'scoutingReports' && !readOnly && !busy)

  if (practiceId) return <section className="gp-workspace">
    <PracticeSheet key={`${practiceId}-${practiceRevision}-${practiceSheetRevisionToken}`} api={api} eventId={practiceId} canEdit={!readOnly} canDelete={canDelete} breadcrumbSettingsTarget={practiceBreadcrumbSettingsTarget} onGuardChange={onGuardChange} requestLeave={requestLeave} onEventLoaded={onPracticeLoaded} onCreateScoutPlay={(request) => onCreateScoutPlay?.({ ...request, gamePlanId: game.id })} onCreatePracticeScript={canCreate ? (practiceEventId) => addItem('scout', practiceEventId) : undefined} onOpenScoutPlay={onOpenScoutPlay} onEditEvent={setActivityDialog} onSaved={() => setRevision((value) => value + 1)} playbooks={practicePlaybooks} playbooksLoading={!data} onOpenScript={(item) => onOpen(cardFor(item), item)} onPrintAttachments={onPrintPracticeAttachments} />
    {activityDialog && <ScheduleEventDialog api={api} initialEvent={activityDialog} canEdit={!readOnly} canCreateGame={false} canDelete={false} onCancel={() => setActivityDialog(null)} onSave={async (payload) => {
      await api.updateScheduleEvent(activityDialog.id, payload)
      setActivityDialog(null)
      setPracticeRevision((value) => value + 1)
      setRevision((value) => value + 1)
    }} />}
  </section>

  return <section
    className="gp-workspace gp-workspace-overview"
    aria-label="Game week workspace"
    aria-busy={busy}
  >
    <GamePlanHeader game={game} onEditEvent={onEditEvent} editDisabled={editEventDisabled} />
    <ErrorDialog
      error={error}
      message="We couldn't complete the workspace action. Your existing records are unchanged unless the action succeeded."
    />
    {!data ? (
      <div className="gp-empty">
        {error ? (
          <button type="button" onClick={() => setRevision((value) => value + 1)}>
            Retry
          </button>
        ) : (
          <LoadingIndicator compact label="Loading Game Plan..." />
        )}
      </div>
    ) : (
      <div className="gp-overview">
        <GamePlanCardBoard
          cards={reportCards}
          visibleCards={visibleReports}
          practices={practices}
          eventsById={eventsById}
          selectedUnits={selectedUnits}
          onToggleUnit={toggleUnit}
          readOnly={readOnly}
          busy={busy}
          canCreate={canCreate}
          onNewReport={() => setReportUnit(selectedUnit)}
          canNewReport={Boolean(onNewReport)}
          onOpenCard={openCardItem}
          cardActions={cardActions}
          onTogglePracticeLink={togglePracticeLink}
          onOpenLinkEvents={() => setLinkOpen(true)}
          onReorderCards={(sourceKey, targetKey) =>
            persistGroupOrder(
              'scoutingReports',
              reorderGamePlanCards(reportCards, sourceKey, targetKey),
            )
          }
          draggedCardKey={draggedCardKey}
          onDragCardChange={(key) => {
            setDraggedCardKey(key)
            if (!key) setDropEventId(null)
          }}
        />
        <aside className="gp-overview-sidebar" aria-label="Installs and linked events">
          <GamePlanCardBoard
            group="installs"
            cards={installCards}
            visibleCards={installCards}
            practices={practices}
            eventsById={eventsById}
            readOnly={readOnly}
            busy={busy}
            onOpenCard={openCardItem}
            cardActions={cardActions}
            onTogglePracticeLink={togglePracticeLink}
            onOpenLinkEvents={() => setLinkOpen(true)}
            onLinkInstalls={(event) => {
              installLinkTriggerRef.current = event.currentTarget
              setInstallLinkIds(new Set())
              setInstallLinkOpen(true)
            }}
            onReorderCards={(sourceKey, targetKey) =>
              persistGroupOrder(
                'installs',
                reorderGamePlanCards(installCards, sourceKey, targetKey),
              )
            }
            draggedCardKey={draggedCardKey}
            onDragCardChange={(key) => {
              setDraggedCardKey(key)
              if (!key) setDropEventId(null)
            }}
          />
          <section className="gp-section gp-linked-section">
            <header>
              <p className="gp-eyebrow">Linked Events</p>
              {!readOnly && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setLinkOpen(true)}
                >
                  <Link size={16} />
                  Link Event
                </button>
              )}
            </header>
            {prep.activities.length ? (
              <div className="gp-activities">
                {[...prep.activities].sort(byEventStart).map((event) => {
                  const acceptsDrop = canDropOnPractice && event.eventType === 'Practice'
                  return (
                    <article
                      className={`gp-event-card gp-linked-event-card gp-schedule-event schedule-event-${event.eventType.toLowerCase().replaceAll(' ', '-')}${dropEventId === event.id ? ' is-drop-target' : ''}`}
                      key={event.id}
                      onDragOver={
                        acceptsDrop
                          ? (dragEvent) => {
                              dragEvent.preventDefault()
                              dragEvent.dataTransfer.dropEffect = 'link'
                              if (dropEventId !== event.id) setDropEventId(event.id)
                            }
                          : undefined
                      }
                      onDragLeave={() => {
                        if (dropEventId === event.id) setDropEventId(null)
                      }}
                      onDrop={
                        acceptsDrop
                          ? (dragEvent) => {
                              dragEvent.preventDefault()
                              const droppedCard = draggedCard
                              setDraggedCardKey(null)
                              setDropEventId(null)
                              if (droppedCard) togglePracticeLink(droppedCard, event.id, true)
                            }
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        className="gp-linked-event-open"
                        onClick={() => openActivity(event)}
                      >
                        <EventTypeIcon type={event.eventType} size={20} />
                        <span className="gp-event-copy">
                          <small>
                            {dateLabel(event.eventDate)} · {timeLabel(event.startTime)}
                          </small>
                          <strong>{event.name}</strong>
                          {event.eventType === 'Practice' && (
                            <span>{scriptedPlayEntries(event.id)} scripted play entries</span>
                          )}
                        </span>
                      </button>
                      {!readOnly && (
                        <ToolButton
                          icon={Unlink}
                          label={`Unlink ${event.name}`}
                          disabled={busy}
                          onClick={() =>
                            mutate(() =>
                              api.updateScheduleEvent(event.id, {
                                gamePlanIds: event.gamePlanIds.filter((id) => id !== game.id),
                              }),
                            )
                          }
                        />
                      )}
                    </article>
                  )
                })}
              </div>
            ) : (
              <p className="gp-empty">No events linked to this Game Plan.</p>
            )}
          </section>
        </aside>
      </div>
    )}
    {reportUnit !== null && (
      <div
        className="schedule-overlay"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setReportUnit(null)
        }}
      >
        <form
          className="schedule-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-scouting-report-title"
          onSubmit={(event) => {
            event.preventDefault()
            onNewReport(
              reportUnit,
              'scoutingReports',
              selectedReportTemplate,
              scoutingTendencyRows(selectedReportTemplate, scoutingTendencies),
            )
            setReportUnit(null)
          }}
        >
          <header className="schedule-dialog-header">
            <div>
              <ScanSearch size={20} aria-hidden="true" />
              <h2 id="new-scouting-report-title">New Scouting Report</h2>
            </div>
            <DialogCloseButton onClick={() => setReportUnit(null)} />
          </header>
          <div className="schedule-dialog-body">
            <label className="schedule-field">
              <span>Unit</span>
              <select
                autoFocus
                value={reportUnit}
                onChange={(event) => {
                  const unit = event.target.value
                  setReportUnit(unit)
                  setReportTemplate(scoutingTemplatesForUnit(unit)[0]?.id || '')
                }}
              >
                {GAME_UNITS.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="schedule-field">
              <span>Scouting Template</span>
              <select
                value={selectedReportTemplate}
                onChange={(event) => setReportTemplate(event.target.value)}
                required
              >
                {reportTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <footer className="schedule-dialog-actions">
            <button type="button" className="secondary-button" onClick={() => setReportUnit(null)}>
              Cancel
            </button>
            <button type="submit" className="primary-button">
              Continue
            </button>
          </footer>
        </form>
      </div>
    )}
    {installLinkOpen && (
      <div
        className="schedule-overlay"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) setInstallLinkOpen(false)
        }}
      >
        <form
          ref={installDialogRef}
          className="schedule-dialog practice-sheet-attachment-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-game-plan-install-title"
          aria-busy={busy}
          onSubmit={(event) => {
            event.preventDefault()
            if (installLinkIds.size)
              mutate(async () => {
                await saveInstallLinks([...linkedInstallIds, ...installLinkIds])
                setInstallLinkOpen(false)
                setInstallLinkIds(new Set())
              })
          }}
        >
          <header className="schedule-dialog-header">
            <div>
              <Link size={20} aria-hidden="true" />
              <h2 id="link-game-plan-install-title">Link Installs</h2>
            </div>
            <DialogCloseButton onClick={() => setInstallLinkOpen(false)} disabled={busy} />
          </header>
          <div className="schedule-dialog-body practice-sheet-attachment-options">
            {availableInstalls.length ? (
              availableInstalls.map((item) => (
                <label className="practice-sheet-attachment-option" key={item.id}>
                  <input
                    type="checkbox"
                    checked={installLinkIds.has(item.id)}
                    disabled={busy}
                    onChange={(input) =>
                      setInstallLinkIds((current) => {
                        const next = new Set(current)
                        if (input.target.checked) next.add(item.id)
                        else next.delete(item.id)
                        return next
                      })
                    }
                  />
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {item.category || 'Unit not set'} · {playEntryCount(item)}{' '}
                      {playEntryCount(item) === 1 ? 'play' : 'plays'}
                    </small>
                  </span>
                </label>
              ))
            ) : (
              <p className="practice-sheet-empty">No unlinked installs are available.</p>
            )}
          </div>
          <footer className="schedule-dialog-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => setInstallLinkOpen(false)}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={!installLinkIds.size || busy}
            >
              {busy ? 'Linking...' : 'Link'}
            </button>
          </footer>
        </form>
      </div>
    )}
    {linkOpen && (
      <div
        className="schedule-overlay"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) closeLinkDialog()
        }}
      >
        <form
          className="schedule-dialog practice-sheet-attachment-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="link-game-plan-event-title"
          aria-busy={busy}
          onSubmit={(event) => {
            event.preventDefault()
            const activities = availableEvents.filter((item) => linkIds.has(item.id))
            if (activities.length)
              mutate(async () => {
                await Promise.all(
                  activities.map((activity) =>
                    api.updateScheduleEvent(activity.id, {
                      gamePlanIds: [...(activity.gamePlanIds || []), game.id],
                    }),
                  ),
                )
                closeLinkDialog()
              })
          }}
        >
          <header className="schedule-dialog-header">
            <div>
              <Link size={20} aria-hidden="true" />
              <h2 id="link-game-plan-event-title">Link Game Plan Events</h2>
            </div>
            <DialogCloseButton onClick={closeLinkDialog} disabled={busy} />
          </header>
          <div className="schedule-dialog-body practice-sheet-attachment-options">
            {availableEvents.length ? (
              availableEvents.map((event) => (
                <label className="practice-sheet-attachment-option" key={event.id}>
                  <input
                    type="checkbox"
                    checked={linkIds.has(event.id)}
                    disabled={busy}
                    onChange={(input) =>
                      setLinkIds((current) => {
                        const next = new Set(current)
                        if (input.target.checked) next.add(event.id)
                        else next.delete(event.id)
                        return next
                      })
                    }
                  />
                  <span>
                    <strong>{event.name}</strong>
                    <small>
                      {dateLabel(event.eventDate)} · {event.eventType}
                    </small>
                  </span>
                </label>
              ))
            ) : (
              <p className="practice-sheet-empty">
                No events are available to link to this Game Plan.
              </p>
            )}
          </div>
          <footer className="schedule-dialog-actions">
            <button
              type="button"
              className="secondary-button gp-link-new-event-button"
              onClick={() => {
                closeLinkDialog()
                setActivityDialog('new')
              }}
              disabled={busy}
            >
              <Plus size={16} />
              New Event
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={closeLinkDialog}
              disabled={busy}
            >
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={!linkIds.size || busy}>
              {busy ? 'Linking...' : 'Link'}
            </button>
          </footer>
        </form>
      </div>
    )}
    {activityDialog && (
      <ScheduleEventDialog
        api={api}
        key={activityDialog.id || 'new'}
        initialEvent={activityDialog === 'new' ? undefined : activityDialog}
        initialDate={today()}
        canEdit={!readOnly}
        canCreateGame={false}
        canDelete={false}
        onCancel={() => setActivityDialog(null)}
        onSave={async (payload) => {
          if (activityDialog === 'new') {
            const createdEvent = await api.createScheduleEvent({
              ...payload,
              gamePlanIds: [game.id],
            })
            const scriptPayload = generatedPracticeScriptPayload(
              createdEvent,
              payload.practiceScriptUnit,
            )
            setActivityDialog(null)
            if (scriptPayload) {
              try {
                await api.createPlaybook(scriptPayload)
              } catch (failure) {
                setError(
                  new Error(
                    `Practice created, but its Practice Script could not be created: ${failure.message}`,
                  ),
                )
              }
            }
          } else {
            await api.updateScheduleEvent(activityDialog.id, payload)
            setActivityDialog(null)
          }
          setRevision((value) => value + 1)
        }}
      />
    )}
  </section>
}
