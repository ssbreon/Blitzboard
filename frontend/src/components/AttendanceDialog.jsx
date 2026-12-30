/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useState } from 'react'
import { ArrowDown01, ArrowDownAZ, Check, UserCheck, X } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'

const STATUSES = [['present', 'Present', Check], ['absent', 'Absent', X]]

const playerName = (player) => `${player.last_name}, ${player.first_name}`

const compareNames = (a, b) => playerName(a).localeCompare(playerName(b))
// Players without a jersey number sort last.
const compareJerseys = (a, b) => (!a.jersey_number - !b.jersey_number) || (a.jersey_number || '').localeCompare(b.jersey_number || '', undefined, { numeric: true }) || compareNames(a, b)
const SORTS = [['name', 'Sort alphabetically', ArrowDownAZ, compareNames], ['jersey', 'Sort by jersey number', ArrowDown01, compareJerseys]]

/** Mark each roster player present or absent for a Practice. */
export function AttendanceDialog({ api, attendance, onSave, onClose }) {
  const [players, setPlayers] = useState(null)
  const [sort, setSort] = useState('name')
  const [entries, setEntries] = useState(() => ({ ...attendance?.entries }))
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [saveError, setSaveError] = useState(null)

  useEffect(() => {
    let active = true
    api.roster()
      .then(({ items }) => { if (active) setPlayers(items) })
      .catch((failure) => { if (active) setLoadError(failure) })
    return () => { active = false }
  }, [api])

  const unmarked = (players || []).filter((player) => !entries[player.id]).length
  const sortedPlayers = [...(players || [])].sort(SORTS.find(([value]) => value === sort)[3])
  const nextUnmarked = sortedPlayers.find((player) => !entries[player.id])

  function mark(playerId, status) {
    setEntries((current) => {
      const next = { ...current }
      if (next[playerId] === status) delete next[playerId]
      else next[playerId] = status
      return next
    })
    setChanged(true)
  }

  function markRemainingPresent() {
    setEntries((current) => ({ ...current, ...Object.fromEntries(players.filter((player) => !current[player.id]).map((player) => [player.id, 'present'])) }))
    setChanged(true)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || !players?.length) return
    setBusy(true)
    setSaveError(null)
    try {
      await onSave({ entries, complete: unmarked === 0 })
      onClose()
    } catch (failure) {
      setSaveError(failure)
      setBusy(false)
    }
  }

  return <div
    className="schedule-overlay"
    onKeyDown={(event) => {
      if (event.key === 'Escape' && !busy) onClose()
    }}
  >
    <form
      className="schedule-dialog practice-attendance-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="practice-attendance-title"
      aria-busy={busy}
      onSubmit={submit}
    >
      <header className="schedule-dialog-header">
        <div>
          <UserCheck size={20} aria-hidden="true" />
          <h2 id="practice-attendance-title">Take Attendance</h2>
        </div>
        <DialogCloseButton onClick={onClose} disabled={busy} />
      </header>
      <div className="schedule-dialog-body">
        <ErrorDialog error={loadError} message="We couldn't load the team roster." />
        <ErrorDialog
          error={saveError}
          message="We couldn't save attendance. Your marks are still here."
        />
        {!players && !loadError && <LoadingIndicator label="Loading roster..." />}
        {players && !players.length && (
          <p className="practice-sheet-empty">Add players to the team Roster to take attendance.</p>
        )}
        {Boolean(players?.length) && (
          <>
            <div className="practice-attendance-summary">
              <div className="practice-attendance-sort" role="group" aria-label="Sort players">
                {SORTS.map(([value, label, Icon]) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={label}
                    title={label}
                    aria-pressed={sort === value}
                    onClick={() => setSort(value)}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </button>
                ))}
              </div>
              <span role="status">
                {unmarked
                  ? `${unmarked} of ${players.length} unmarked`
                  : `All ${players.length} players marked`}
              </span>
            </div>
            <ul className="practice-attendance-list">
              {sortedPlayers.map((player) => (
                <li key={player.id}>
                  <span className="practice-attendance-number">{player.jersey_number}</span>
                  {nextUnmarked?.id === player.id ? (
                    <strong className="practice-attendance-name">{playerName(player)}</strong>
                  ) : (
                    <span className="practice-attendance-name">{playerName(player)}</span>
                  )}
                  <div
                    className="practice-attendance-toggle"
                    role="group"
                    aria-label={`Attendance for ${player.first_name} ${player.last_name}`}
                  >
                    {STATUSES.map(([value, label, Icon]) => (
                      <button
                        key={value}
                        type="button"
                        data-status={value}
                        aria-pressed={entries[player.id] === value}
                        disabled={busy}
                        onClick={() => mark(player.id, value)}
                      >
                        <Icon size={14} aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <footer className="schedule-dialog-actions">
        {Boolean(players?.length) && (
          <button
            type="button"
            className="secondary-button practice-attendance-mark-remaining"
            onClick={markRemainingPresent}
            disabled={busy || !unmarked}
          >
            Mark remaining Present
          </button>
        )}
        <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="submit"
          className="primary-button"
          disabled={busy || !changed || !players?.length}
        >
          {busy ? 'Saving...' : 'Save Attendance'}
        </button>
      </footer>
    </form>
  </div>
}
