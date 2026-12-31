/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ClipboardList, RefreshCw, X } from 'lucide-react'
import { buildMarkersFromTemplate, DEFAULT_PLAY_TEMPLATE, findPlayTemplate } from '../utils/formations'
import { assignmentMarkerLabel, assignmentPlayers, assignmentTeam } from '../utils/playerAssignments'
import { defaultPlayPerspective, fieldWindowForPlay, fitMarkersToWindow } from '../utils/playGeometry'
import { loadSlideshowDetails, loadSlideshowRows } from '../utils/slideshow'
import { PlayFieldView } from './PlayFieldView'
import { LoadingIndicator } from './LoadingIndicator'

/** Present active plays and their adjustments one at a time. */
export function PlaybookSlideshow({ api, collection, onPlayViewed }) {
  const [plays, setPlays] = useState(null)
  const [index, setIndex] = useState(0)
  const [details, setDetails] = useState(null)
  const [adjustmentId, setAdjustmentId] = useState(null)
  const [error, setError] = useState(null)
  const [retry, setRetry] = useState(0)
  const [assignmentsOpen, setAssignmentsOpen] = useState(false)
  const recordedPlayIdsRef = useRef(new Set())
  const row = plays?.[index]

  useEffect(() => {
    recordedPlayIdsRef.current = new Set()
  }, [api, collection?.id])

  useEffect(() => {
    let active = true
    loadSlideshowRows(api, collection).then((items) => {
      if (active) {
        setPlays(items.filter((play) => play.rowType !== 'grouping' && play.recordStatus !== 'Archived'))
        setIndex(0)
      }
    }).catch((failure) => { if (active) setError(failure) })
    return () => {
      // Discard results if the collection changes or the slideshow closes.
      active = false
    }
  }, [api, collection, retry])

  useEffect(() => {
    if (!row) return undefined
    let active = true
    loadSlideshowDetails(api, collection, row)
      .then((result) => {
        if (!active) return
        setDetails(result)
        if (typeof onPlayViewed === 'function' && row.id && !recordedPlayIdsRef.current.has(row.id)) {
          recordedPlayIdsRef.current.add(row.id)
          Promise.resolve(onPlayViewed(row)).catch(() => {
            recordedPlayIdsRef.current.delete(row.id)
          })
        }
      })
      .catch((failure) => { if (active) setError(failure) })
    return () => {
      // Prevent details from an earlier play replacing the currently selected play.
      active = false
    }
  }, [api, collection, onPlayViewed, row])

  const adjustment = details?.adjustments.find((slide) => slide.id === adjustmentId)
  const play = details && {
    ...details.play,
    ...adjustment,
    markers: Array.isArray(adjustment?.markers) ? adjustment.markers : details.play.markers || fitMarkersToWindow(buildMarkersFromTemplate(findPlayTemplate(details.play.template) || DEFAULT_PLAY_TEMPLATE), fieldWindowForPlay(details.play)),
    drawings: adjustment?.drawings || details.play.drawings,
    textAnnotations: adjustment?.textAnnotations || details.play.textAnnotations,
    zones: adjustment?.zones || details.play.zones,
    theme: adjustment?.theme || details.play.theme,
    fieldDecoration: adjustment?.fieldDecoration || details.play.fieldDecoration,
    fieldOrientation: adjustment?.fieldOrientation || details.play.fieldOrientation,
    fieldZone: adjustment?.fieldZone || details.play.fieldZone,
    perspective: adjustment?.perspective || details.play.perspective || defaultPlayPerspective(collection.category),
  }

  const parentCategory = play?.parentCategory || collection?.category
  const effectivePerspective = play?.perspective || defaultPlayPerspective(collection?.category)
  const isPlaybookOrInstall = collection?.kind !== 'scoutPlay' && !collection?.gameCardId?.endsWith('-scout')
  const assignmentsAvailable = Boolean(
    isPlaybookOrInstall
    && !error
    && plays?.length > 0
    && assignmentTeam(parentCategory, effectivePerspective),
  )
  const showAssignmentsPanel = Boolean(assignmentsOpen && assignmentsAvailable && play)
  const assignmentRows = showAssignmentsPanel
    ? assignmentPlayers(play.markers, parentCategory, effectivePerspective)
    : []

  // Clear selection-specific state before changing the active play.
  function navigate(nextIndex) {
    setDetails(null)
    setAdjustmentId(null)
    setError(null)
    setIndex(nextIndex)
  }

  // Reset loading state and repeat the slideshow request after an error.
  function reload() {
    setPlays(null)
    navigate(0)
    setRetry(retry + 1)
  }

  return (
    <main className="playbook-slideshow" aria-label={`${collection.name} slideshow`}>
      <header className="slideshow-bar">
        <button
          type="button"
          className="slideshow-nav"
          title="Previous play"
          aria-label="Previous play"
          disabled={!plays?.length || index === 0}
          onClick={() => navigate(index - 1)}
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <div className="slideshow-heading" aria-live="polite">
          {details?.adjustments.length > 0 ? (
            <div className="slideshow-tabs" role="tablist" aria-label="Play adjustments">
              {[{ id: null, title: details.play.name }, ...details.adjustments].map(
                (slide, slideIndex) => (
                  <button
                    key={slide.id || 'base'}
                    id={`slideshow-tab-${slideIndex}`}
                    type="button"
                    role="tab"
                    aria-selected={adjustmentId === slide.id}
                    aria-controls="slideshow-field"
                    onClick={() => setAdjustmentId(slide.id)}
                  >
                    {slide.title || `Adjustment ${slideIndex}`}
                  </button>
                ),
              )}
            </div>
          ) : (
            <h1>{row?.name || 'Slideshow'}</h1>
          )}
          {plays?.length > 0 && (
            <span>
              {index + 1} / {plays.length}
            </span>
          )}
        </div>
        {assignmentsAvailable && (
          <button
            type="button"
            className="slideshow-assignments-toggle"
            aria-controls="slideshow-assignments"
            aria-expanded={assignmentsOpen}
            aria-pressed={assignmentsOpen}
            title={assignmentsOpen ? 'Hide Player Assignments' : 'Show Player Assignments'}
            onClick={() => setAssignmentsOpen((open) => !open)}
          >
            <ClipboardList size={14} aria-hidden="true" />
            <span>Player Assignments</span>
          </button>
        )}
        <button
          type="button"
          className="slideshow-nav"
          title="Next play"
          aria-label="Next play"
          disabled={!plays?.length || index === plays.length - 1}
          onClick={() => navigate(index + 1)}
        >
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      </header>
      {error ? (
        <div className="slideshow-status" role="alert">
          <p>We couldn't load this slideshow. Please try again.</p>
          <button type="button" onClick={reload}>
            <RefreshCw size={16} aria-hidden="true" /> Retry
          </button>
        </div>
      ) : plays?.length === 0 ? (
        <p className="slideshow-status" role="status">
          No active plays to present.
        </p>
      ) : !details ? (
        <LoadingIndicator className="slideshow-status" label="Loading play..." />
      ) : (
        <div className={`slideshow-stage${showAssignmentsPanel ? ' has-assignments' : ''}`}>
          <div
            className="slideshow-canvas"
            id="slideshow-field"
            role={details.adjustments.length ? 'tabpanel' : undefined}
            aria-labelledby={
              details.adjustments.length
                ? `slideshow-tab-${adjustment ? details.adjustments.indexOf(adjustment) + 1 : 0}`
                : undefined
            }
          >
            <PlayFieldView play={play} />
          </div>
          {showAssignmentsPanel && (
            <aside
              id="slideshow-assignments"
              className="slideshow-assignments"
              aria-label="Player assignments"
            >
              <header className="slideshow-assignments-header">
                <h2>
                  <ClipboardList size={15} aria-hidden="true" />
                  <span>Player Assignments</span>
                </h2>
                <button
                  type="button"
                  className="slideshow-assignments-close"
                  aria-label="Hide player assignments"
                  title="Hide Player Assignments"
                  onClick={() => setAssignmentsOpen(false)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </header>
              <div className="slideshow-assignments-body">
                <table className="slideshow-assignments-table" aria-label="Player Assignments">
                  <colgroup>
                    <col />
                    <col />
                    <col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Position</th>
                      <th scope="col">Alignment</th>
                      <th scope="col">Assignment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignmentRows.map((marker, markerIndex) => {
                      const label = assignmentMarkerLabel(marker, markerIndex)
                      const alignment =
                        typeof marker.alignment === 'string' && marker.alignment.trim()
                          ? marker.alignment.trimEnd()
                          : ''
                      const assignment =
                        typeof marker.assignment === 'string' && marker.assignment.trim()
                          ? marker.assignment.trimEnd()
                          : ''
                      return (
                        <tr key={marker.id || markerIndex}>
                          <th scope="row">{label}</th>
                          <td className={!alignment ? 'is-empty' : undefined}>{alignment || '—'}</td>
                          <td className={!assignment ? 'is-empty' : undefined}>{assignment || '—'}</td>
                        </tr>
                      )
                    })}
                    {assignmentRows.length === 0 && (
                      <tr>
                        <td colSpan={3} className="slideshow-assignments-empty">
                          No players on this play.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </aside>
          )}
        </div>
      )}
    </main>
  )
}