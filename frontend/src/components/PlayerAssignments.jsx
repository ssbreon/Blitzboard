/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Check, ChevronDown, ClipboardList, ExternalLink, GripVertical, PanelBottom, Plus, X } from 'lucide-react'
import { appendSimulatorRule, appliedSimulatorRules, assignmentMarkerLabel, assignmentPanelPosition, assignmentPopoverPlayers, assignmentTeam, removeSimulatorRule, simulatorRulesForContext } from '../utils/playerAssignments'

// Provide example simulator rules that match the selected unit and play category.
function simulatorRulesPlaceholder(parentCategory, category, markerTeam) {
  if (parentCategory === 'Special Teams') {
    if (['Kickoff', 'Onside Kick', 'Kickoff Return', 'Hands Team'].includes(category)) {
      return markerTeam === 'defense'
        ? 'ST_RETURN__RETURN_KICK\nOFF_BLOCK__ISO_BLOCK\nOFF_BLOCK__KICKOUT_BLOCK_RIGHT'
        : 'ST_KICK__KICKOFF|TRAJECTORY=HIGH\nDEF_BLOCK_DESTRUCT__SPILL\nDEF_VS_RUN__FIT_INSIDE_OUT_TACKLE'
    }
    if (['PAT/FG', 'PAT/FG Block'].includes(category)) {
      return markerTeam === 'defense'
        ? 'DEF_VS_PASS__PASS_RUSH_SPEED\nDEF_VS_PASS__RUSH_CONTAIN\nDEF_BLOCK_DESTRUCT__BOX'
        : 'ST_SNAP__SNAP_BALL\nST_SNAP__RECEIVE_SNAP\nST_KICK__KICK_FIELD_GOAL'
    }
    if (['Punt', 'Punt Return'].includes(category)) {
      return markerTeam === 'defense'
        ? 'ST_RETURN__RETURN_KICK\nDEF_VS_PASS__PASS_RUSH_SPEED\nOFF_BLOCK__ISO_BLOCK'
        : 'ST_SNAP__SNAP_BALL\nST_BLOCK__BLOCK_AND_RELEASE|SECONDS=1.5\nDEF_VS_RUN__FIT_INSIDE_OUT_TACKLE'
    }
    return 'ST_SNAP__SNAP_BALL\nST_KICK__PUNT|HANGTIME=4\nST_BLOCK__PASS_BLOCK'
  }
  const effectiveTeam = markerTeam || (parentCategory === 'Defense' ? 'defense' : 'offense')
  if (effectiveTeam === 'offense') {
    return 'OFF_SNAP__RECEIVE_SNAP\nOFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H\nOFF_BLOCK__ZONE_BLOCK_RIGHT'
  }
  return 'DEF_READ_RUN_PASS__READ_STEP_FOOTWORK\nDEF_VS_RUN__FIT_INSIDE_OUT_TACKLE\nDEF_VS_PASS__UNDERNEATH_PASS_DROP'
}

/** Edit player assignments in a docked popover or movable panel. */
export function PlayerAssignments({
  id,
  sectionRef,
  anchorRef,
  fieldHeight,
  open,
  markers,
  selectedMarkerId,
  parentCategory,
  category,
  perspective,
  readOnly,
  saving,
  undocked,
  onUndockedChange,
  onOpenChange,
  onSelectMarker,
  onChange,
  onAlignmentChange,
  onSimulatorRulesChange,
}) {
  const [position, setPosition] = useState({ x: 12, y: 12 })
  const [popoverPosition, setPopoverPosition] = useState({ left: 12, top: 12, pointerX: 32, pointerSide: 'bottom' })
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false)
  const [filterByPosition, setFilterByPosition] = useState(true)
  const dragRef = useRef(null)
  const wasUndockedRef = useRef(false)
  const cheatSheetRef = useRef(null)
  const cheatSheetToggleRef = useRef(null)

  useEffect(() => {
    if (!cheatSheetOpen) return undefined

    // Close the rules cheat sheet when the user clicks outside its control.
    function handlePointerDown(event) {
      if (cheatSheetRef.current && !cheatSheetRef.current.contains(event.target)) {
        setCheatSheetOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [cheatSheetOpen])

  const activeTeam = assignmentTeam(parentCategory, perspective)
  const rows = assignmentPopoverPlayers(markers, parentCategory, perspective)
  const selectedMarker = rows.find((marker) => marker.id === selectedMarkerId) || rows[0] || null
  const cheatSheet = simulatorRulesForContext({ parentCategory, category, perspective, selectedMarker, filterByPosition })
  const appliedRules = appliedSimulatorRules(selectedMarker?.simulatorRules, cheatSheet.rules)

  useLayoutEffect(() => {
    if (!open || !selectedMarkerId) return
    const row = Array.from(sectionRef.current?.querySelectorAll('[data-assignment-marker-id]') || [])
      .find((element) => element.dataset.assignmentMarkerId === selectedMarkerId)
    if (!row) return
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    row.scrollIntoView?.({ block: 'nearest', behavior })
  }, [open, selectedMarkerId, undocked, sectionRef])

  // Clamp a requested panel position to the current viewport.
  function boundedPosition(next) {
    const panel = sectionRef.current?.getBoundingClientRect()
    return panel ? assignmentPanelPosition(next, panel, { width: window.innerWidth, height: window.innerHeight }) : next
  }

  useLayoutEffect(() => {
    if (open && (undocked || wasUndockedRef.current)) {
      sectionRef.current?.querySelector(undocked ? '.play-assignments-drag-handle' : '[aria-label="Docked"]')?.focus({ preventScroll: true })
    }
    wasUndockedRef.current = undocked
  }, [open, undocked, sectionRef])

  useLayoutEffect(() => {
    if (!open || undocked) return undefined
    const panel = sectionRef.current
    const anchor = anchorRef.current
    if (!panel || !anchor) return undefined

    function placePopover() {
      const panelRect = panel.getBoundingClientRect()
      const anchorRect = anchor.getBoundingClientRect()
      const aboveTop = anchorRect.top - panelRect.height - 12
      const pointerSide = aboveTop >= 12 ? 'bottom' : 'top'
      const top = (pointerSide === 'bottom'
        ? aboveTop
        : Math.min(anchorRect.bottom + 12, window.innerHeight - panelRect.height - 12)) + 1
      const left = Math.max(12, window.innerWidth - panelRect.width - 12)
      const pointerX = Math.max(12, Math.min(anchorRect.left + anchorRect.width / 2 - left, panelRect.width - 12))
      setPopoverPosition((current) => (
        current.left === left && current.top === top && current.pointerX === pointerX && current.pointerSide === pointerSide
          ? current
          : { left, top, pointerX, pointerSide }
      ))
    }

    placePopover()
    window.addEventListener('resize', placePopover)
    window.addEventListener('scroll', placePopover, true)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(placePopover)
    observer?.observe(panel)
    observer?.observe(anchor)
    return () => {
      window.removeEventListener('resize', placePopover)
      window.removeEventListener('scroll', placePopover, true)
      observer?.disconnect()
    }
  }, [anchorRef, fieldHeight, open, sectionRef, undocked])

  useLayoutEffect(() => {
    if (!undocked) return undefined
    function keepInViewport() {
      const panel = sectionRef.current?.getBoundingClientRect()
      if (!panel) return
      setPosition((current) => assignmentPanelPosition(current, panel, { width: window.innerWidth, height: window.innerHeight }))
    }
    keepInViewport()
    window.addEventListener('resize', keepInViewport)
    return () => window.removeEventListener('resize', keepInViewport)
  }, [undocked, sectionRef])

  // Place the floating panel near the right edge before switching layouts.
  function undock() {
    const width = Math.min(640, window.innerWidth - 24)
    setPosition({ x: Math.max(12, window.innerWidth - width - 24), y: Math.min(120, Math.max(12, window.innerHeight / 5)) })
    onUndockedChange(true)
  }

  // Capture the pointer offset so dragging does not jump to the cursor.
  function startDrag(event) {
    if (event.button !== 0) return
    const panel = sectionRef.current?.getBoundingClientRect()
    if (!panel) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { pointerId: event.pointerId, x: event.clientX - panel.left, y: event.clientY - panel.top }
  }

  // Update the floating panel while keeping it within the viewport.
  function moveDrag(event) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    setPosition(boundedPosition({ x: event.clientX - drag.x, y: event.clientY - drag.y }))
  }

  // Release drag state and pointer capture when movement ends.
  function endDrag(event) {
    if (dragRef.current?.pointerId !== event.pointerId) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  // Move the panel with arrow keys, using Shift for a larger step.
  function moveWithKeyboard(event) {
    const offsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const offset = offsets[event.key]
    if (!offset) return
    event.preventDefault()
    const step = event.shiftKey ? 40 : 10
    setPosition(boundedPosition({ x: position.x + offset[0] * step, y: position.y + offset[1] * step }))
  }

  const section = (
    <section
      className={`play-assignments${undocked ? ' is-undocked' : open ? ` is-popover pointer-${popoverPosition.pointerSide}` : ''}`}
      id={id}
      ref={sectionRef}
      role={open ? 'dialog' : undefined}
      aria-modal={open ? false : undefined}
      aria-label="Player assignments"
      tabIndex={open ? -1 : undefined}
      hidden={!open}
      style={
        undocked
          ? { left: position.x, top: position.y }
          : open
            ? {
                left: popoverPosition.left,
                top: popoverPosition.top,
                height: `min(${Math.max(0, fieldHeight - 6)}px, calc(100dvh - 24px))`,
                maxHeight: 'none',
                '--assignment-pointer-x': `${popoverPosition.pointerX}px`,
              }
            : undefined
      }
      onKeyDown={
        open
          ? (event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                onOpenChange(false)
                anchorRef.current?.focus({ preventScroll: true })
              }
            }
          : undefined
      }
    >
      <header className="play-assignments-header">
        {undocked ? (
          <button
            type="button"
            className="play-assignments-drag-handle"
            aria-label="Move player assignments"
            title="Move player assignments"
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={() => {
              dragRef.current = null
            }}
            onKeyDown={moveWithKeyboard}
          >
            <GripVertical size={16} aria-hidden="true" />
            <span>Player Assignments</span>
          </button>
        ) : (
          <h2>
            <ClipboardList size={16} aria-hidden="true" />
            Player Assignments
          </h2>
        )}
        <div className="play-assignments-dock-tools" role="toolbar" aria-label="Assignments docking">
          <div className="play-assignments-cheatsheet-wrap" ref={cheatSheetRef}>
            <button
              type="button"
              ref={cheatSheetToggleRef}
              aria-label="Toggle Simulator Rules cheat sheet"
              title="Show/hide Simulator Rules cheat sheet"
              aria-expanded={cheatSheetOpen}
              aria-pressed={cheatSheetOpen}
              onClick={() => setCheatSheetOpen((current) => !current)}
            >
              <BookOpen size={16} aria-hidden="true" />
              <span>Rule Cheat Sheet</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {cheatSheetOpen && (
              <div
                className="play-assignments-cheatsheet play-assignments-cheatsheet-dropdown"
                role="menu"
                aria-label="Simulator Rules Cheat Sheet"
              >
                <div className="play-assignments-cheatsheet-bar">
                  <span>
                    <strong>
                      {cheatSheet.unit === 'specialTeams'
                        ? 'Special Teams'
                        : cheatSheet.unit === 'defense'
                          ? 'Defense'
                          : 'Offense'}
                    </strong>
                    {selectedMarker
                      ? ` · Add to ${selectedMarker.label || selectedMarker.originalLabel || 'selected player'}`
                      : ' · Select a player row'}
                  </span>
                  {cheatSheet.role && (
                    <button
                      type="button"
                      className="play-assignments-cheatsheet-filter"
                      onClick={() => setFilterByPosition((current) => !current)}
                    >
                      {filterByPosition
                        ? `Showing ${cheatSheet.role} (Show all)`
                        : `Showing all (Filter to ${cheatSheet.role})`}
                    </button>
                  )}
                  <button
                    type="button"
                    className="play-assignments-cheatsheet-close"
                    aria-label="Close Rule Cheat Sheet"
                    title="Close Rule Cheat Sheet"
                    onClick={() => {
                      setCheatSheetOpen(false)
                      cheatSheetToggleRef.current?.focus()
                    }}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
                <div className="play-assignments-cheatsheet-list">
                  {cheatSheet.rules.map((entry) => (
                    <button
                      key={entry.rule}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={appliedRules.has(entry.rule)}
                      className={`play-assignments-cheatsheet-item${appliedRules.has(entry.rule) ? ' is-applied' : ''}`}
                      disabled={readOnly || saving || !selectedMarker}
                      aria-label={`${entry.rule}: ${entry.description}${appliedRules.has(entry.rule) ? ' (applied)' : ''}`}
                      title={`${entry.description}${appliedRules.has(entry.rule) ? ' (applied)' : ''}`}
                      onClick={() => {
                        if (!selectedMarker || readOnly || saving) return
                        const nextRules = appliedRules.has(entry.rule)
                          ? removeSimulatorRule(selectedMarker.simulatorRules, entry.rule)
                          : appendSimulatorRule(selectedMarker.simulatorRules, entry.rule)
                        onSimulatorRulesChange?.(selectedMarker.id, nextRules)
                      }}
                    >
                      {appliedRules.has(entry.rule) ? (
                        <Check size={12} aria-hidden="true" />
                      ) : (
                        <Plus size={12} aria-hidden="true" />
                      )}
                      <code>{entry.rule}</code>
                      <span>{entry.description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Dock player assignments"
            title="Keep assignments docked in the play"
            aria-pressed={!undocked}
            onClick={() => onUndockedChange(false)}
          >
            <PanelBottom size={16} aria-hidden="true" />
            <span>Dock</span>
          </button>
          <button
            type="button"
            aria-label="Pop out player assignments"
            title="Open assignments as a movable panel"
            aria-pressed={undocked}
            onClick={undock}
          >
            <ExternalLink size={16} aria-hidden="true" />
            <span>Pop out</span>
          </button>
          <button
            className="play-assignments-close"
            type="button"
            aria-label="Close player assignments"
            title="Close assignments"
            onClick={() => anchorRef.current?.click()}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="play-assignments-body">
        <table className="play-assignments-table" aria-label="Player Assignments">
          <colgroup>
            <col />
            <col />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Position</th>
              <th scope="col">Alignment</th>
              <th scope="col">Assignment</th>
              <th scope="col">Simulator Rules (AI)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((marker, index) => {
              const markerTeam = marker.team || 'offense'
              const label = assignmentMarkerLabel(marker, index)
              const isPrimarySide = !activeTeam || markerTeam === activeTeam
              const prevMarkerTeam = index > 0 ? rows[index - 1].team || 'offense' : null
              const showOpposingHeader =
                !isPrimarySide && (index === 0 || (activeTeam && prevMarkerTeam === activeTeam))
              return (
                <Fragment key={marker.id}>
                  {showOpposingHeader && (
                    <tr className="play-assignments-section-row">
                      <th colSpan={4} scope="colgroup">
                        {markerTeam === 'defense' ? 'Defense' : 'Offense'} — Simulator Rules Only
                      </th>
                    </tr>
                  )}
                  <tr
                    data-assignment-marker-id={marker.id}
                    className={!isPrimarySide ? 'is-opposing-side' : undefined}
                  >
                    <th
                      className={
                        (undocked || open) && marker.id === selectedMarkerId
                          ? 'is-selected'
                          : undefined
                      }
                      scope="row"
                      onClick={() => onSelectMarker(marker.id)}
                    >
                      <label htmlFor={`${id}-${marker.id}`}>{label}</label>
                    </th>
                    <td>
                      <textarea
                        id={`${id}-${marker.id}-alignment`}
                        aria-label={`${label} alignment rules`}
                        value={typeof marker.alignment === 'string' ? marker.alignment : ''}
                        rows={2}
                        maxLength={500}
                        readOnly={readOnly}
                        disabled={saving || !isPrimarySide}
                        onChange={(event) => onAlignmentChange(marker.id, event.target.value)}
                      />
                    </td>
                    <td>
                      <textarea
                        id={`${id}-${marker.id}`}
                        value={typeof marker.assignment === 'string' ? marker.assignment : ''}
                        rows={2}
                        maxLength={2000}
                        readOnly={readOnly}
                        disabled={saving || !isPrimarySide}
                        onChange={(event) => onChange(marker.id, event.target.value)}
                      />
                    </td>
                    <td>
                      <textarea
                        id={`${id}-${marker.id}-simulator-rules`}
                        aria-label={`${label} simulator rules`}
                        placeholder={simulatorRulesPlaceholder(parentCategory, category, markerTeam)}
                        value={typeof marker.simulatorRules === 'string' ? marker.simulatorRules : ''}
                        rows={3}
                        maxLength={2000}
                        readOnly={readOnly}
                        disabled={saving}
                        onFocus={() => onSelectMarker?.(marker.id)}
                        onChange={(event) => onSimulatorRulesChange?.(marker.id, event.target.value)}
                      />
                    </td>
                  </tr>
                </Fragment>
              )
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4}>No players on this play.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )

  return open || undocked ? createPortal(section, document.body) : section
}