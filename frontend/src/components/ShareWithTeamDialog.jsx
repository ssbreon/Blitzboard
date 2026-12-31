/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown01, ArrowDownAZ, Share2 } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'

const playerName = (player) => `${player.last_name}, ${player.first_name}`
const compareNames = (a, b) => playerName(a).localeCompare(playerName(b))
const compareJerseys = (a, b) =>
  (!a.jersey_number - !b.jersey_number)
  || (a.jersey_number || '').localeCompare(b.jersey_number || '', undefined, { numeric: true })
  || compareNames(a, b)

const SORTS = [
  ['name', 'Sort alphabetically', ArrowDownAZ, compareNames],
  ['jersey', 'Sort by jersey number', ArrowDown01, compareJerseys],
]

/** Let a coach select roster players and email them a share link for a playbook or install. */
export function ShareWithTeamDialog({ api, collection, collectionLabel, onClose }) {
  const [players, setPlayers] = useState(null)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [sort, setSort] = useState('name')
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [sendError, setSendError] = useState(null)
  const selectAllRef = useRef(null)

  useEffect(() => {
    let active = true
    api.roster()
      .then(({ items = [] }) => {
        if (!active) return
        setPlayers(items)
        setSelectedIds(new Set(items.filter((player) => Boolean((player.email || '').trim())).map((player) => player.id)))
      })
      .catch((failure) => { if (active) setLoadError(failure) })
    return () => { active = false }
  }, [api])

  const sortedPlayers = useMemo(() => {
    const comparator = SORTS.find(([value]) => value === sort)[3]
    return [...(players || [])].sort(comparator)
  }, [players, sort])

  const selectablePlayers = useMemo(
    () => (players || []).filter((player) => Boolean((player.email || '').trim())),
    [players],
  )
  const allSelected = selectablePlayers.length > 0 && selectablePlayers.every((player) => selectedIds.has(player.id))
  const someSelected = selectablePlayers.some((player) => selectedIds.has(player.id))

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected
    }
  }, [allSelected, someSelected])

  function togglePlayer(playerId) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(playerId)) next.delete(playerId)
      else next.add(playerId)
      return next
    })
  }

  function toggleAll() {
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(selectablePlayers.map((player) => player.id)))
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || selectedIds.size === 0) return
    setBusy(true)
    setSendError(null)
    try {
      await api.sharePlaybook(collection.id, [...selectedIds])
      onClose()
    } catch (failure) {
      setSendError(failure)
      setBusy(false)
    }
  }

  return (
    <div
      className="schedule-overlay"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy) onClose()
      }}
    >
      <form
        className="schedule-dialog share-team-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-team-title"
        aria-busy={busy}
        onSubmit={submit}
      >
        <header className="schedule-dialog-header">
          <div>
            <Share2 size={20} aria-hidden="true" />
            <h2 id="share-team-title">Share With Team</h2>
          </div>
          <DialogCloseButton onClick={onClose} disabled={busy} />
        </header>
        <div className="schedule-dialog-body">
          <p className="share-team-subtitle">
            Send a view-only slideshow link for <strong>{collection.name}</strong> ({collectionLabel}) to the selected players.
          </p>
          {loadError?.status === 404 ? (
            <p className="practice-sheet-empty">Team roster sharing is available in Team workspaces.</p>
          ) : (
            <ErrorDialog error={loadError} message="We couldn't load the team roster." />
          )}
          <ErrorDialog error={sendError} message="We couldn't share with the selected players. Please try again." />
          {!players && !loadError && <LoadingIndicator label="Loading roster..." />}
          {players && !players.length && (
            <p className="practice-sheet-empty">Add players with email addresses to the team Roster before sharing.</p>
          )}
          {Boolean(players?.length) && (
            <>
              <div className="share-team-toolbar">
                <div className="practice-attendance-sort" role="group" aria-label="Sort players">
                  {SORTS.map(([value, label, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={label}
                      title={label}
                      aria-pressed={sort === value}
                      disabled={busy}
                      onClick={() => setSort(value)}
                    >
                      <Icon size={16} aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <span className="share-team-count" role="status">
                  {selectedIds.size} of {selectablePlayers.length} emailable players selected
                </span>
              </div>
              <div className="share-team-table-wrap">
                <table className="share-team-table">
                  <thead>
                    <tr>
                      <th className="share-team-check-col" scope="col">
                        <input
                          ref={selectAllRef}
                          type="checkbox"
                          checked={allSelected}
                          disabled={busy || selectablePlayers.length === 0}
                          aria-label="Select all players with email"
                          onChange={toggleAll}
                        />
                      </th>
                      <th scope="col">#</th>
                      <th scope="col">Player</th>
                      <th scope="col">Position</th>
                      <th scope="col">Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedPlayers.map((player) => {
                      const email = (player.email || '').trim()
                      const hasEmail = Boolean(email)
                      const checked = hasEmail && selectedIds.has(player.id)
                      const position = [player.offensive_position, player.defensive_position].filter(Boolean).join(' / ') || '—'
                      return (
                        <tr
                          key={player.id}
                          className={!hasEmail ? 'is-disabled' : undefined}
                          onClick={(event) => {
                            if (!hasEmail || busy || event.target.tagName === 'INPUT') return
                            togglePlayer(player.id)
                          }}
                        >
                          <td className="share-team-check-col">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!hasEmail || busy}
                              aria-label={`Select ${player.first_name} ${player.last_name}`}
                              onChange={() => togglePlayer(player.id)}
                            />
                          </td>
                          <td className="share-team-jersey">{player.jersey_number || '—'}</td>
                          <td className="share-team-name">{playerName(player)}</td>
                          <td>{position}</td>
                          <td>
                            {hasEmail ? email : <span className="share-team-no-email">No email</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <footer className="schedule-dialog-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={busy || !players?.length || selectedIds.size === 0}
          >
            <Share2 size={16} aria-hidden="true" />
            {busy ? 'Sharing...' : 'Share'}
          </button>
        </footer>
      </form>
    </div>
  )
}
