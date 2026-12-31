/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ClipboardCheck, Clock } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'

const playerNameLabel = (player) => {
  const jersey = player.jersey_number ? `#${player.jersey_number} ` : ''
  return `${jersey}${player.last_name}, ${player.first_name}`
}

/** Render a player's name alongside a compact inline completion bar and percentage. */
function PlayerOptionContent({ player }) {
  const pct = player.completionPercent ?? 0
  return (
    <span className="player-review-option-row">
      <span className="player-review-option-name">{playerNameLabel(player)}</span>
      <span className="player-review-option-progress" aria-hidden="true">
        <span className="player-review-option-track">
          <span
            className={`player-review-option-fill${pct === 100 ? ' is-complete' : ''}`}
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className="player-review-option-pct">{pct}%</span>
      </span>
    </span>
  )
}

/** Display per-player slideshow review progress for a playbook or install. */
export function PlayerReviewDialog({ api, collection, collectionLabel, onClose }) {
  const [review, setReview] = useState(null)
  const [selectedPlayerId, setSelectedPlayerId] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const selectRef = useRef(null)
  const listboxId = useId()

  useEffect(() => {
    function handleOutsidePress(event) {
      if (selectRef.current && !selectRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsidePress)
    return () => document.removeEventListener('mousedown', handleOutsidePress)
  }, [])

  useEffect(() => {
    let active = true
    api.getPlayerReview(collection.id)
      .then((data) => {
        if (!active) return
        setReview(data)
        const sorted = [...(data.players || [])].sort((a, b) =>
          `${a.last_name}, ${a.first_name}`.localeCompare(`${b.last_name}, ${b.first_name}`),
        )
        const defaultPlayer = sorted.find((player) => player.shared) || sorted[0]
        setSelectedPlayerId(defaultPlayer?.id || '')
      })
      .catch((failure) => { if (active) setLoadError(failure) })
    return () => { active = false }
  }, [api, collection.id])

  const sortedPlayers = useMemo(() => (
    [...(review?.players || [])].sort((a, b) =>
      `${a.last_name}, ${a.first_name}`.localeCompare(`${b.last_name}, ${b.first_name}`),
    )
  ), [review])

  const selectedPlayer = useMemo(
    () => sortedPlayers.find((player) => player.id === selectedPlayerId) || sortedPlayers[0] || null,
    [sortedPlayers, selectedPlayerId],
  )

  const percent = selectedPlayer?.completionPercent ?? 0
  const viewedCount = selectedPlayer?.viewedCount ?? 0
  const totalPlays = selectedPlayer?.totalPlays ?? (review?.plays?.length || 0)
  const viewedMap = selectedPlayer?.viewedPlayIds || {}
  const totalPlayers = sortedPlayers.length
  const completedPlayers = sortedPlayers.filter((player) => player.totalPlays > 0 && player.viewedCount >= player.totalPlays).length
  const inProgressPlayers = sortedPlayers.filter((player) => player.totalPlays > 0 && player.viewedCount > 0 && player.viewedCount < player.totalPlays).length
  const sharedPlayers = sortedPlayers.filter((player) => player.shared).length
  const teamFinishedPercent = totalPlayers ? Math.round((completedPlayers / totalPlayers) * 100) : 0

  return (
    <div
      className="schedule-overlay"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          if (menuOpen) {
            event.stopPropagation()
            setMenuOpen(false)
          } else {
            onClose()
          }
        }
      }}
    >
      <section
        className="schedule-dialog player-review-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-review-title"
      >
        <header className="schedule-dialog-header">
          <div>
            <ClipboardCheck size={20} aria-hidden="true" />
            <h2 id="player-review-title">Player Review</h2>
          </div>
          <DialogCloseButton onClick={onClose} />
        </header>
        <div className="schedule-dialog-body">
          <p className="share-team-subtitle">
            <strong>{collection.name}</strong> ({collectionLabel})
          </p>
          {loadError?.status === 404 ? (
            <p className="practice-sheet-empty">Player review is available in Team workspaces.</p>
          ) : (
            <ErrorDialog error={loadError} message="We couldn't load player review progress." />
          )}
          {!review && !loadError && <LoadingIndicator label="Loading player review..." />}
          {review && !sortedPlayers.length && (
            <p className="practice-sheet-empty">Add players to the team Roster to track play review progress.</p>
          )}
          {review && Boolean(sortedPlayers.length) && (
            <>
              <div className="player-review-team-summary" aria-label="Team completion summary">
                <div className="player-review-progress-header">
                  <span>
                    <strong>{completedPlayers}</strong> of <strong>{totalPlayers}</strong> {totalPlayers === 1 ? 'player' : 'players'} finished
                  </span>
                  <span className="player-review-team-percent">{teamFinishedPercent}%</span>
                </div>
                <div
                  className="player-review-progress-bar"
                  role="progressbar"
                  aria-label="Team completion"
                  aria-valuenow={teamFinishedPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="player-review-progress-fill"
                    style={{ width: `${teamFinishedPercent}%` }}
                  />
                </div>
                <div className="player-review-team-stats">
                  <span>{inProgressPlayers} in progress</span>
                  <span>{sharedPlayers} of {totalPlayers} shared</span>
                </div>
              </div>
              <div className="schedule-field">
                <span id={`${listboxId}-label`}>Player</span>
                <div className="player-review-select-wrap" ref={selectRef}>
                  <button
                    type="button"
                    className="player-review-select-trigger"
                    aria-label="Select player"
                    aria-haspopup="listbox"
                    aria-expanded={menuOpen}
                    aria-controls={listboxId}
                    onClick={() => setMenuOpen((open) => !open)}
                  >
                    {selectedPlayer && <PlayerOptionContent player={selectedPlayer} />}
                    <ChevronDown size={16} className="player-review-select-chevron" aria-hidden="true" />
                  </button>
                  {menuOpen && (
                    <div
                      id={listboxId}
                      className="player-review-select-menu"
                      role="listbox"
                      aria-labelledby={`${listboxId}-label`}
                    >
                      {sortedPlayers.map((player) => {
                        const isSelected = player.id === selectedPlayer?.id
                        return (
                          <button
                            key={player.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className="player-review-select-option"
                            onClick={() => {
                              setSelectedPlayerId(player.id)
                              setMenuOpen(false)
                            }}
                          >
                            <span className="player-review-option-check" aria-hidden="true">
                              {isSelected && <Check size={14} />}
                            </span>
                            <PlayerOptionContent player={player} />
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>

              {selectedPlayer && (
                <div className="player-review-progress-card">
                  <div className="player-review-progress-header">
                    <span>
                      <strong>{viewedCount}</strong> of <strong>{totalPlays}</strong> {totalPlays === 1 ? 'play' : 'plays'} viewed
                    </span>
                    <span className="player-review-percent">{percent}%</span>
                  </div>
                  <div
                    className="player-review-progress-bar"
                    role="progressbar"
                    aria-label="Play review completion"
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="player-review-progress-fill"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <p className="player-review-share-meta">
                    {selectedPlayer.shared
                      ? `Shared${selectedPlayer.lastSharedAt ? ` on ${new Date(selectedPlayer.lastSharedAt).toLocaleDateString()}` : ''}`
                      : 'Not shared with this player yet'}
                  </p>
                </div>
              )}

              {!review.plays.length ? (
                <p className="practice-sheet-empty">
                  No active plays in this {collectionLabel.toLowerCase()}.
                </p>
              ) : (
                <div className="player-review-plays-wrap">
                  <table className="player-review-plays-table">
                    <thead>
                      <tr>
                        <th scope="col">Play</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {review.plays.map((play) => {
                        const viewedAt = viewedMap[play.id]
                        const isViewed = Boolean(viewedAt)
                        return (
                          <tr key={play.id}>
                            <td>
                              <div className="player-review-play-name">{play.name}</div>
                            </td>
                            <td className="player-review-status-cell">
                              <span
                                className={`player-review-badge ${isViewed ? 'is-viewed' : 'is-unviewed'}`}
                                title={viewedAt ? `Viewed ${new Date(viewedAt).toLocaleString()}` : 'Not viewed yet'}
                              >
                                {isViewed ? <Check size={14} aria-hidden="true" /> : <Clock size={14} aria-hidden="true" />}
                                {isViewed ? 'Viewed' : 'Not viewed'}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
        <footer className="schedule-dialog-actions">
          <button type="button" className="primary-button" onClick={onClose}>
            Close
          </button>
        </footer>
      </section>
    </div>
  )
}
