/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { parseSimulatorRules } from './playerAssignments.js'
import { drawingAnchor as resolveDrawingAnchor, fieldZoneForCategory, flattenDrawings } from './playGeometry.js'

export const SIMULATOR_SCHEMA_VERSION = '1.0'

// Resolve chained drawings to their root player so Unity can group their paths.
function resolveDrawingRootAnchorId(drawing, drawings, seen = new Set()) {
  if (!drawing) return null
  if (drawing.anchorId) return drawing.anchorId
  if (drawing.id && seen.has(drawing.id)) return null
  const nextSeen = drawing.id ? new Set([...seen, drawing.id]) : seen

  if (drawing.blockId) {
    const parentBlock = (drawings?.block || []).find((item) => item.id === drawing.blockId)
    return resolveDrawingRootAnchorId(parentBlock, drawings, nextSeen)
  }
  if (drawing.motionId) {
    const parentMotion = (drawings?.motion || []).find((item) => item.id === drawing.motionId)
    return resolveDrawingRootAnchorId(parentMotion, drawings, nextSeen)
  }
  return null
}

/**
 * Builds the versioned JSON payload sent from PlayDesigner to the Unity WebGL simulator.
 * Coordinates remain in 0..100 field percentages alongside `losPercent` so Unity's
 * FieldCoordinateMapper can map them into 3D yard-space regardless of field windowing.
 */
export function buildSimulationPayload({
  record = {},
  category,
  fieldZone,
  perspective = '',
  losPercent = 60,
  losYards,
  fieldLengthYards,
  markers = [],
  drawings = {},
}) {
  const allDrawings = flattenDrawings(drawings)
  const pathsByMarkerId = new Map()

  for (const drawing of allDrawings) {
    const ownerAnchorId = resolveDrawingRootAnchorId(drawing, drawings)
    if (!ownerAnchorId) continue
    const anchor = resolveDrawingAnchor(drawing, drawings, markers)
    if (!anchor) continue
    const points = [
      { xPercent: anchor.x, yPercent: anchor.y },
      ...(drawing.points || []).map((p) => ({
        xPercent: anchor.x + p.dx,
        yPercent: anchor.y + p.dy,
      })),
    ]
    const list = pathsByMarkerId.get(ownerAnchorId) || []
    list.push({
      id: drawing.id,
      type: drawing.type,
      points,
    })
    pathsByMarkerId.set(ownerAnchorId, list)
  }

  const resolvedCategory = category ?? record.category ?? ''
  const resolvedFieldZone = fieldZoneForCategory(resolvedCategory, fieldZone ?? record.fieldZone)

  return {
    schemaVersion: SIMULATOR_SCHEMA_VERSION,
    playId: record.id || '',
    playName: record.name || '',
    parentCategory: record.parentCategory || '',
    category: resolvedCategory,
    fieldZone: resolvedFieldZone,
    perspective,
    losPercent,
    field: {
      widthYards: 53.33,
      ...(Number.isFinite(fieldLengthYards) && fieldLengthYards > 0 ? { lengthYards: fieldLengthYards } : {}),
      ...(Number.isFinite(losYards) ? { losYards } : {}),
    },
    players: (markers || []).map((marker) => {
      const simulatorRulesRaw = typeof marker.simulatorRules === 'string' ? marker.simulatorRules : ''
      return {
        id: marker.id,
        label: marker.label || '',
        team: marker.team || 'offense',
        alignment: typeof marker.alignment === 'string' ? marker.alignment : '',
        assignment: typeof marker.assignment === 'string' ? marker.assignment : '',
        simulatorRulesRaw,
        simulatorRules: parseSimulatorRules(simulatorRulesRaw),
        startPos: {
          xPercent: marker.x ?? 0,
          yPercent: marker.y ?? 0,
        },
        drawnPaths: pathsByMarkerId.get(marker.id) || [],
      }
    }),
  }
}
