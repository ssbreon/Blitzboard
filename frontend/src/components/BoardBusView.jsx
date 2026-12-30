/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useRef, useState } from 'react'
import { Bus, CalendarDays, Clock3, History, MapPin, Menu, Pencil, Plus, Printer, RefreshCw, Save, UserRound, X } from 'lucide-react'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'
import { ScheduleEventDialog } from './TeamSchedule'
import { practiceSheetDateLabel, practiceSheetTimeLabel } from '../utils/practiceSheet.jsx'
import './PracticeSheet.css'
import './BoardBusView.css'

/** Create the seating layout for three buses. */
const emptySeats = () => Array.from({ length: 3 }, () => Array(56).fill(null))
/** Distinguish players and staff even when their IDs overlap. */
const personKey = (person) => `${person.kind}:${person.id}`
/** Compare two seat occupants by kind and ID. */
const samePerson = (first, second) => first && second && first.kind === second.kind && first.id === second.id

/** Find the date two calendar months earlier, clamping the day when needed. */
function twoMonthsBefore(date) {
  const [year, month, day] = date.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month - 2, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 3, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

/** Display and manage bus seating for a schedule event. */
export function BoardBusView({ api, eventId, workspaceKind, canEdit, onEventLoaded, onGuardChange, requestLeave, locationSuggestions = [] }) {
  const [event, setEvent] = useState(null)
  const [people, setPeople] = useState([])
  const [seats, setSeats] = useState(emptySeats)
  const [savedSeats, setSavedSeats] = useState(emptySeats)
  const [selected, setSelected] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [dropTarget, setDropTarget] = useState(null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [revision, setRevision] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importNotice, setImportNotice] = useState('')
  const [importError, setImportError] = useState(null)
  const menuRef = useRef(null)
  const dirty = JSON.stringify(seats) !== JSON.stringify(savedSeats)
  const busy = saving || importing

  useEffect(() => {
    // Ignore responses from an earlier event or an unmounted view.
    let active = true
    Promise.all([api.getScheduleEvent(eventId), api.members(), workspaceKind === 'team' ? api.roster() : Promise.resolve({ items: [] })])
      .then(([record, staff, roster]) => {
        if (!active) return
        const nextSeats = record.busSeats || emptySeats()
        setEvent(record)
        setSeats(nextSeats)
        setSavedSeats(nextSeats)
        setPeople([
          ...roster.items.map((player) => ({ kind: 'player', id: player.id, first: player.first_name, last: player.last_name, grade: player.grade, detail: player.jersey_number ? `#${player.jersey_number}` : 'Player' })),
          ...staff.items.map((member) => {
            const parts = (member.name || '').trim().split(/\s+/)
            return { kind: 'staff', id: member.userId, first: parts.length > 1 ? parts[0] : '', last: parts.at(-1) || 'Staff', detail: member.coachingTitle || 'Staff' }
          }),
        ])
        onEventLoaded?.(record)
      }).catch((failure) => { if (active) setError(failure) })
    return () => { active = false }
  }, [api, eventId, workspaceKind, onEventLoaded, revision])

  useEffect(() => {
    if (!menuOpen) return undefined
    /** Close the options menu when a click falls outside it. */
    function handleOutsideClick(clickEvent) {
      if (!menuRef.current?.contains(clickEvent.target)) setMenuOpen(false)
    }
    /** Close the options menu and restore focus on Escape. */
    function handleEscape(keyEvent) {
      if (keyEvent.key !== 'Escape') return
      setMenuOpen(false)
      menuRef.current?.querySelector('button')?.focus()
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuOpen])

  /** Reload the event after resolving any unsaved changes. */
  function refresh() {
    setMenuOpen(false)
    requestLeave(() => {
      setEvent(null)
      setSeats(emptySeats())
      setSavedSeats(emptySeats())
      setSelected(null)
      setError(null)
      setImportNotice('')
      setImportError(null)
      setRevision((value) => value + 1)
    }, 'Refresh Board Bus')
  }

  /** Close the options menu and print the current seating view. */
  function print() {
    setMenuOpen(false)
    window.print()
  }

  /** Import the most recent eligible seating assignments for current attendees. */
  async function importPreviousRosters() {
    setMenuOpen(false)
    setImporting(true)
    setImportNotice('')
    setImportError(null)
    try {
      const { items } = await api.listScheduleEvents({ start: twoMonthsBefore(event.eventDate), end: event.eventDate })
      const current = new Set(people.map(personKey))
      /** Check whether an occupant is still on the roster or staff list. */
      const isCurrent = (occupant) => Boolean(occupant) && current.has(personKey(occupant))
      /** Combine the date and time for chronological comparisons. */
      const startsAt = (record) => `${record.eventDate}T${record.startTime || ''}`
      // Select the latest earlier Board Bus event with at least one current attendee.
      const source = items
        .filter((record) => record.id !== event.id && record.eventType === 'Board Bus' && startsAt(record) < startsAt(event) && record.busSeats?.flat().some(isCurrent))
        .sort((first, second) => startsAt(second).localeCompare(startsAt(first)))[0]
      if (!source) {
        setImportNotice('No Board Bus seating with current players or staff was found in the previous 2 months.')
        return
      }
      const occupants = source.busSeats.flat().filter(Boolean)
      const skipped = occupants.filter((occupant) => !isCurrent(occupant)).length
      setSeats(source.busSeats.map((bus) => bus.map((occupant) => isCurrent(occupant) ? { kind: occupant.kind, id: occupant.id } : null)))
      setSelected(null)
      setImportNotice(`Imported ${occupants.length - skipped} from ${source.name} (${source.eventDate}).${skipped ? ` Skipped ${skipped} no longer available.` : ''}`)
    } catch (failure) {
      setImportError(failure)
    } finally { setImporting(false) }
  }

  /** Save changed assignments using the event's seating revision. */
  async function saveSeats() {
    if (!dirty) return true
    setSaving(true)
    setError(null)
    setImportNotice('')
    try {
      const updated = await api.updateScheduleEvent(eventId, { busSeats: seats, busSeatsRevision: event.busSeatsRevision || 0 })
      setEvent(updated)
      setSeats(updated.busSeats)
      setSavedSeats(updated.busSeats)
      return true
    } catch (failure) {
      setError(failure)
      return false
    } finally { setSaving(false) }
  }

  useEffect(() => {
    onGuardChange?.({ dirty, saving: busy, canSave: canEdit && Boolean(event), save: saveSeats })
    return () => onGuardChange?.(null)
  })

  useEffect(() => {
    /** Warn before leaving the page with unsaved seating changes. */
    function warnBeforeUnload(unloadEvent) {
      if (dirty) { unloadEvent.preventDefault(); unloadEvent.returnValue = '' }
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [dirty])

  /** Place an attendee in a seat, swapping occupants when moving between seats. */
  function place(person, busIndex, seatIndex) {
    if (!canEdit || busy || !person) return
    if (!people.some((item) => samePerson(item, person)) && !seats.flat().some((item) => samePerson(item, person))) return
    setSeats((current) => {
      const next = current.map((bus) => [...bus])
      const previousSeat = next[busIndex][seatIndex]
      let source = null
      next.forEach((bus, sourceBus) => bus.forEach((occupant, sourceSeat) => {
        if (samePerson(occupant, person)) source = [sourceBus, sourceSeat]
      }))
      // A seated attendee takes the destination occupant's place when swapping.
      if (source) next[source[0]][source[1]] = previousSeat
      next[busIndex][seatIndex] = { kind: person.kind, id: person.id }
      return next
    })
    setSelected(null)
  }

  const assigned = new Set(seats.flat().filter(Boolean).map(personKey))
  const available = people.filter((person) => !assigned.has(personKey(person)))
  const peopleById = new Map(people.map((person) => [personKey(person), person]))
  const lastNameCounts = new Map()
  people.forEach((person) => lastNameCounts.set(person.last.toLocaleLowerCase(), (lastNameCounts.get(person.last.toLocaleLowerCase()) || 0) + 1))
  /** Add a first initial when attendees share a last name. */
  const personLabel = (person) => `${lastNameCounts.get(person.last.toLocaleLowerCase()) > 1 && person.first ? `${person.first[0]}. ` : ''}${person.last}`

  if (!event) return (
    <main className="board-bus-view">
      <ErrorDialog error={error} message="We couldn't load this Board Bus event." />
      {!error && <LoadingIndicator label="Loading buses..." />}
    </main>
  )

  return (
    <main className="board-bus-view" onDragEnd={() => { setDragging(false); setDropTarget(null) }}>
      <ErrorDialog error={error} message="We couldn't save the bus seating. Your changes are still here." />
      <ErrorDialog error={importError} message="We couldn't import previous rosters." />
      <section className="board-bus-section">
        <header className="practice-sheet-header board-bus-header">
          <div className="practice-sheet-header-details">
            <p className="practice-sheet-eyebrow">Board Bus</p>
            <h1>{event.name}</h1>
            <div className="practice-sheet-header-meta-overlay">
              <div className="practice-sheet-meta">
                <span>
                  <CalendarDays size={15} aria-hidden="true" /> {practiceSheetDateLabel(event.eventDate)}
                </span>
                {event.startTime && (
                  <span>
                    <Clock3 size={15} aria-hidden="true" /> {practiceSheetTimeLabel(event.startTime)}
                  </span>
                )}
                {event.location && (
                  <span>
                    <MapPin size={15} aria-hidden="true" /> {event.location}
                  </span>
                )}
              </div>
              {event.notes && (
                <div className="practice-sheet-dress-row">
                  <p className="practice-sheet-event-notes" title={event.notes}>
                    <strong>Notes</strong>
                    <span>{event.notes}</span>
                  </p>
                </div>
              )}
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              className="primary-button practice-sheet-edit-event"
              onClick={() => requestLeave(() => setEditing(true), 'Edit Event')}
              disabled={busy}
            >
              <Pencil size={16} aria-hidden="true" />
              Edit Event
            </button>
          )}
        </header>
        <div className="board-bus-toolbar">
          <div>
            <strong>Bus seating</strong>
            <span>{assigned.size} assigned</span>
            <span role="status">{importing ? 'Importing...' : importNotice}</span>
          </div>
          <div>
            <div className="toolbar-menu" ref={menuRef}>
              <button
                type="button"
                className="hamburger-button"
                aria-label="Board Bus options"
                aria-haspopup="true"
                aria-expanded={menuOpen}
                title="Board Bus options"
                disabled={busy}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <Menu size={19} aria-hidden="true" />
              </button>
              {menuOpen && (
                <div className="toolbar-dropdown data-grid-toolbar-dropdown board-bus-dropdown" role="menu" aria-label="Board Bus options">
                  <div className="data-grid-menu-actions" role="group" aria-label="Board Bus actions">
                    <div className="account-menu-section-label">Actions</div>
                    {canEdit && (
                      <>
                        <button type="button" role="menuitem" className="menu-item" onClick={() => { setMenuOpen(false); setSeats(emptySeats()); setSelected(null); setImportNotice('') }}>
                          <X className="menu-item-icon" aria-hidden="true" />
                          <span className="data-grid-menu-action-label">Empty Seats</span>
                        </button>
                        <button type="button" role="menuitem" className="menu-item" onClick={() => { void importPreviousRosters() }}>
                          <History className="menu-item-icon" aria-hidden="true" />
                          <span className="data-grid-menu-action-label">Import Previous Rosters</span>
                        </button>
                      </>
                    )}
                    <button type="button" role="menuitem" className="menu-item" onClick={refresh}>
                      <RefreshCw className="menu-item-icon" aria-hidden="true" />
                      <span className="data-grid-menu-action-label">Refresh</span>
                    </button>
                    <button type="button" role="menuitem" className="menu-item" onClick={print}>
                      <Printer className="menu-item-icon" aria-hidden="true" />
                      <span className="data-grid-menu-action-label">Print</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
            {canEdit && (
              <>
                <button type="button" className="secondary-button" disabled={!dirty || busy} onClick={() => { setSeats(savedSeats); setSelected(null); setImportNotice('') }}>
                  Cancel
                </button>
                <button type="button" className="primary-button" disabled={!dirty || busy} onClick={() => { void saveSeats() }}>
                  <Save size={16} aria-hidden="true" />
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </>
            )}
          </div>
        </div>
        <div className="board-bus-content">
          <div className="board-bus-cards">
            {seats.map((bus, busIndex) => (
              <section className="board-bus-card" key={busIndex} aria-label={`Bus ${busIndex + 1}`}>
                <h2>
                  <span className="board-bus-label">
                    <Bus size={19} aria-hidden="true" />
                    Bus {busIndex + 1}
                  </span>
                  <span className="board-bus-count">{bus.filter(Boolean).length}/56</span>
                </h2>
                <div className="board-bus-shell">
                  <div className="board-bus-driver">
                    <UserRound size={16} aria-hidden="true" />
                    Driver
                  </div>
                  <div className="board-bus-seating">
                    <span />
                    {['A', 'B', 'C', 'D'].map((letter) => (
                      <span className={`board-bus-column board-bus-column-${letter}`} key={letter}>{letter}</span>
                    ))}
                    {Array.from({ length: 14 }, (_, row) => (
                      <div className="board-bus-seat-row" key={row}>
                        <span className="board-bus-row-number">{row + 1}</span>
                        {['A', 'B', 'C', 'D'].map((letter, column) => {
                          const seatIndex = row * 4 + column
                          const occupant = bus[seatIndex]
                          const person = occupant && peopleById.get(personKey(occupant))
                          const label = person ? personLabel(person) : occupant ? 'Unavailable' : 'Empty'
                          return (
                            <div
                              key={letter}
                              className={`board-bus-seat-wrap board-bus-seat-${letter}`}
                              onDragOver={(dragEvent) => { if (canEdit && !busy) { dragEvent.preventDefault(); if (dragging && (dropTarget?.busIndex !== busIndex || dropTarget?.seatIndex !== seatIndex)) setDropTarget({ busIndex, seatIndex }) } }}
                              onDragLeave={(dragEvent) => { if (!dragEvent.currentTarget.contains(dragEvent.relatedTarget)) setDropTarget(null) }}
                              onDrop={(dragEvent) => { dragEvent.preventDefault(); setDragging(false); setDropTarget(null); try { place(JSON.parse(dragEvent.dataTransfer.getData('application/json')), busIndex, seatIndex) } catch { return } }}
                            >
                              <button
                                type="button"
                                className={`board-bus-seat${occupant ? ' is-occupied' : ''}${selected && samePerson(occupant, selected) ? ' is-selected' : ''}${dropTarget?.busIndex === busIndex && dropTarget?.seatIndex === seatIndex ? ' is-drop-target' : ''}`}
                                aria-label={`Bus ${busIndex + 1} seat ${row + 1}${letter}: ${label}`}
                                disabled={!canEdit || busy}
                                draggable={Boolean(occupant && canEdit)}
                                onDragStart={(dragEvent) => { setDragging(true); dragEvent.dataTransfer.setData('application/json', JSON.stringify(occupant)) }}
                                onClick={() => selected ? place(selected, busIndex, seatIndex) : occupant && setSelected(occupant)}
                              >
                                {occupant ? (
                                  <>
                                    <small>{person?.detail || 'Unavailable'}</small>
                                    <strong>{label}</strong>
                                  </>
                                ) : <Plus size={18} aria-hidden="true" />}
                              </button>
                              {occupant && canEdit && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  className="board-bus-remove"
                                  title="Remove from seat"
                                  aria-label={`Remove ${label} from bus ${busIndex + 1} seat ${row + 1}${letter}`}
                                  onClick={() => { setSeats((current) => current.map((currentBus, index) => index === busIndex ? currentBus.map((item, position) => position === seatIndex ? null : item) : currentBus)); setSelected(null) }}
                                >
                                  <X size={12} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ))}
          </div>
          <aside className="board-bus-people" aria-label="Available players and staff">
            <h2>
              Available{' '}
              <span>{available.length}</span>
            </h2>
            {selected && (
              <button type="button" className="board-bus-clear-selection" onClick={() => setSelected(null)}>
                Clear selection
              </button>
            )}
            {['staff', 'player'].map((kind) => (
              <section key={kind}>
                <h3>{kind === 'staff' ? 'Staff' : 'Players'}</h3>
                {available.filter((person) => person.kind === kind).map((person) => (
                  <button
                    type="button"
                    key={personKey(person)}
                    className={`board-bus-person${samePerson(person, selected) ? ' is-selected' : ''}`}
                    disabled={!canEdit || busy}
                    draggable={canEdit}
                    onDragStart={(dragEvent) => { setDragging(true); dragEvent.dataTransfer.setData('application/json', JSON.stringify({ kind: person.kind, id: person.id })) }}
                    onClick={() => setSelected(person)}
                  >
                    <UserRound size={16} aria-hidden="true" />
                    <span>
                      <strong>{person.first} {person.last}</strong>
                      <small>{person.detail}{person.grade ? ` | Grade ${person.grade}` : ''}</small>
                    </span>
                  </button>
                ))}
              </section>
            ))}
          </aside>
        </div>
      </section>
      {editing && (
        <ScheduleEventDialog
          api={api}
          initialEvent={{ ...event, kind: 'event' }}
          canEdit={canEdit}
          canCreateGame={false}
          canDelete={false}
          locationSuggestions={locationSuggestions}
          onCancel={() => setEditing(false)}
          onSave={async (values) => {
            const updated = await api.updateScheduleEvent(event.id, { name: values.name, eventType: values.eventType, eventDate: values.eventDate, startTime: values.startTime, endTime: values.endTime, location: values.location, notes: values.notes, gamePlanIds: values.gamePlanIds })
            setEvent(updated)
            onEventLoaded?.(updated)
            setEditing(false)
          }}
        />
      )}
    </main>
  )
}