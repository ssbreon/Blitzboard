/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useId, useRef, useState } from 'react'
import { getTheme } from '../utils/themes'
import {
  DEFAULT_PLAY_PERSPECTIVE,
  BLITZ_FIRST_SEGMENT_DASH,
  DRAWING_TOOLS,
  TBAR_THICKNESS_PX,
  arrowCapPoints,
  drawingPoints,
  endZoneBandsForWindow,
  fixedSizeEllipse,
  goalLinePositionsForWindow,
  fieldWindowForPlay,
  fieldWindowStyle,
  flattenDrawings,
  hashMarkXPositions,
  hashMarkYPositionsForWindow,
  markerStyleVars,
  normalizeDrawings,
  normalizeTextAnnotations,
  normalizeZones,
  motionPathPoints,
  pathData,
  tbarCapPoints,
  textAnnotationStyle,
  textAnnotationWidth,
  toolColor,
  toolDash,
  yardNumberXPositions,
  yardNumbersForWindow,
  zoneBoxStyle,
  zoneFillColor,
} from '../utils/playGeometry'

/** Read-only rendering of a play's field, markers, drawings and text. Used for print output. */
export function PlayFieldView({ play, className = '', drawingSizeScale = 1, thumbnail = false }) {
  const drawingMaskId = useId()
  const fieldRef = useRef(null)
  const [fieldPxSize, setFieldPxSize] = useState({ width: 100, height: 100, markerRadius: 14, fontSize: null, fontFamily: null })
  const renderDrawingSizeScale = drawingSizeScale * (thumbnail ? 0.6 : 1)

  useEffect(() => {
    const el = fieldRef.current
    if (!el) return
    // Measure the responsive field so diagram caps and labels retain their intended pixel size.
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const marker = el.querySelector('.play-designer-marker')
      const markerRadius = marker ? parseFloat(getComputedStyle(marker).width) / 2 : 14
      const computed = getComputedStyle(el)
      if (width > 0 && height > 0) setFieldPxSize({ width, height, markerRadius, fontSize: computed.fontSize, fontFamily: computed.fontFamily })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const markers = play.markers || []
  const drawings = normalizeDrawings(play.drawings)
  const textAnnotations = normalizeTextAnnotations(play.textAnnotations)
  const zones = normalizeZones(play.zones)
  const theme = getTheme(play.theme)
  const themeClass = theme.fieldClass ? ` ${theme.fieldClass}` : ''
  const fieldDecoration = thumbnail ? 'None' : play.fieldDecoration
  const noFieldDecoration = !fieldDecoration || fieldDecoration === 'None'
  const fieldDecorationClass = noFieldDecoration ? ' no-field-decoration' : ''
  const perspective = play.perspective || DEFAULT_PLAY_PERSPECTIVE
  const showHashMarks = Boolean(fieldDecoration) && fieldDecoration !== 'None'
  const showYardNumbers = fieldDecoration === 'Hash Marks and Numbers'
  const xPositions = hashMarkXPositions(play.fieldOrientation)
  const fieldWindow = fieldWindowForPlay(play, perspective)
  const yPositions = hashMarkYPositionsForWindow(fieldWindow, perspective)
  const yardNumbers = showYardNumbers ? yardNumbersForWindow(fieldWindow, perspective) : []
  const yardNumberX = yardNumberXPositions(play.fieldOrientation)
  const endZoneBands = showYardNumbers ? endZoneBandsForWindow(fieldWindow, perspective) : []
  const goalLinePositions = showYardNumbers ? goalLinePositionsForWindow(fieldWindow, perspective) : []
  const losPercent = fieldWindow.losPercent
  const windowStyle = fieldWindowStyle(fieldWindow)

  return (
    <div
      ref={fieldRef}
      className={`play-designer-field play-field-view${themeClass}${fieldDecorationClass}${thumbnail ? ' play-thumbnail-field' : ''} zone-windowed ${className}`.trim()}
      style={{ '--drawing-size-scale': renderDrawingSizeScale, ...windowStyle }}
    >
      <span className="play-designer-los-line" style={{ top: `${losPercent}%` }} aria-hidden="true" />
      {endZoneBands.map((band) => (
        <div
          key={`${band.top}-${band.height}`}
          className="play-designer-end-zone"
          style={{ top: `${band.top}%`, height: `${band.height}%` }}
          aria-hidden="true"
        />
      ))}
      {goalLinePositions.map((top) => (
        <span key={top} className="play-designer-goal-line" style={{ top: `${top}%` }} aria-hidden="true" />
      ))}
      {showHashMarks && (
        <div className="play-designer-hash-marks" aria-hidden="true">
          {yPositions.flatMap((top) =>
            xPositions.map((left, index) => (
              <span
                key={`${top}-${left}`}
                className={`play-designer-hash-mark${index === 0 || index === xPositions.length - 1 ? ' sideline' : ''}`}
                style={{ left: `${left}%`, top: `${top}%` }}
              />
            )),
          )}
        </div>
      )}
      {showYardNumbers &&
        yardNumbers.map((number) =>
          yardNumberX.map((left, side) => (
            <span key={`${number.yard}-${left}`}>
              <span
                className={`play-designer-yard-number ${side === 0 ? 'left' : 'right'}`}
                style={{ left: `${left}%`, top: `${number.percent}%` }}
                aria-hidden="true"
              >
                {number.label}
              </span>
              {number.arrow && (
                <span
                  className={`play-designer-yard-arrow ${number.arrow}`}
                  style={{ left: `${left}%`, top: `${number.percent}%` }}
                  aria-hidden="true"
                >
                  {number.arrow === 'up' ? '▲' : '▼'}
                </span>
              )}
            </span>
          )),
        )}
      {zones.map((zone) => (
        <div key={zone.id} className="play-designer-zone" style={zoneBoxStyle(zone)} aria-hidden="true">
          <div
            className={`play-designer-zone-shape${zone.shape === 'rectangle' ? ' rectangle' : ''}${zone.border === false ? ' no-border' : ''}`}
            style={{ background: zoneFillColor(zone) }}
          />
        </div>
      ))}
      {textAnnotations.map((annotation) => (
        <div
          key={annotation.id}
          className="play-designer-text-annotation-wrap"
          style={{ left: `${annotation.x}%`, top: `${annotation.y}%` }}
        >
          <span
            className={`play-designer-text-annotation${annotation.box ? ' boxed' : ''}`}
            style={{ width: `${textAnnotationWidth(annotation, fieldPxSize.fontFamily ? fieldPxSize : null)}px`, ...textAnnotationStyle(annotation) }}
          >
            {annotation.text}
          </span>
        </div>
      ))}
      <svg className="play-designer-routes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {flattenDrawings(drawings).map((drawing) => {
          const points = drawingPoints(drawing, drawings, markers)
          if (!points) return null
          const tool = DRAWING_TOOLS.find((t) => t.id === drawing.type)
          const color = drawing.color || toolColor(tool, theme)
          const renderedPoints = tool.id === 'motion' ? motionPathPoints(points, fieldPxSize) : points
          const playerStart = drawing.anchorId && !drawing.blockId && !drawing.motionId && !drawing.origin
            ? fixedSizeEllipse(points[0], fieldPxSize, fieldPxSize.markerRadius)
            : null
          const maskId = `${drawingMaskId}-${drawing.id}`
          const cap = tool.endCap === 'tbar' ? tbarCapPoints(points, fieldPxSize, renderDrawingSizeScale) : null
          const arrow = tool.arrow ? arrowCapPoints(points, fieldPxSize, renderDrawingSizeScale) : null
          const motionCap = tool.id === 'motion' ? fixedSizeEllipse(points.at(-1), fieldPxSize, 3.5 * renderDrawingSizeScale) : null
          return (
            <g key={drawing.id} mask={playerStart ? `url(#${maskId})` : undefined}>
              {playerStart && (
                <defs>
                  <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100" style={{ maskType: 'luminance' }}>
                    <rect width="100" height="100" fill="white" />
                    <ellipse {...playerStart} fill="black" />
                  </mask>
                </defs>
              )}
              <path
                className={`play-designer-route${tool.id === 'coverage' ? ' coverage' : ''}`}
                d={pathData(tool.id === 'blitz' ? renderedPoints.slice(0, 2) : renderedPoints)}
                stroke={color}
                strokeDasharray={tool.id === 'blitz' ? BLITZ_FIRST_SEGMENT_DASH : toolDash(tool, theme, drawing) || undefined}
                strokeLinecap={tool.id === 'dtb' || (tool.id === 'line' && drawing.lineStyle === 'dotted') ? 'round' : undefined}
                strokeLinejoin={tool.id === 'line' ? 'round' : undefined}
              />
              {tool.id === 'blitz' && points.length > 2 && (
                <path className="play-designer-route" d={pathData(points.slice(1))} stroke={color} />
              )}
              {cap && (
                <line
                  className="play-designer-block-cap"
                  x1={cap.x1}
                  y1={cap.y1}
                  x2={cap.x2}
                  y2={cap.y2}
                  stroke={color}
                  strokeWidth={TBAR_THICKNESS_PX * renderDrawingSizeScale}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {arrow && <polygon points={arrow} fill={color} />}
              {motionCap && <ellipse {...motionCap} fill={color} stroke="#fff" strokeWidth={1.5 * renderDrawingSizeScale} vectorEffect="non-scaling-stroke" />}
            </g>
          )
        })}
      </svg>
      {markers.map((marker) => (
        <span
          key={marker.id}
          className={`play-designer-marker ${marker.team || 'offense'} ${marker.decoration || 'solid'}${marker.shape === 'rectangle' ? ' rectangle' : ''}${marker.color ? ' color-override' : ''}${themeClass}`}
          style={markerStyleVars(marker, theme.id)}
        >
          {marker.label}
        </span>
      ))}
    </div>
  )
}
