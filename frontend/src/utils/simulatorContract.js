import { parseSimulatorRules } from './playerAssignments.js'
import { drawingAnchor as resolveDrawingAnchor, flattenDrawings } from './playGeometry.js'

export const SIMULATOR_SCHEMA_VERSION = '1.0'

/**
 * Builds the versioned JSON payload sent from PlayDesigner to the Unity WebGL simulator.
 * Coordinates remain in 0..100 field percentages alongside `losPercent` so Unity's
 * FieldCoordinateMapper can map them into 3D yard-space regardless of field windowing.
 */
export function buildSimulationPayload({
  record = {},
  perspective = '',
  losPercent = 60,
  markers = [],
  drawings = {},
}) {
  const allDrawings = flattenDrawings(drawings)
  const pathsByMarkerId = new Map()

  for (const drawing of allDrawings) {
    if (!drawing?.anchorId) continue
    const anchor = resolveDrawingAnchor(drawing, drawings, markers)
    if (!anchor) continue
    const points = [
      { xPercent: anchor.x, yPercent: anchor.y },
      ...(drawing.points || []).map((p) => ({
        xPercent: anchor.x + p.dx,
        yPercent: anchor.y + p.dy,
      })),
    ]
    const list = pathsByMarkerId.get(drawing.anchorId) || []
    list.push({
      id: drawing.id,
      type: drawing.type,
      points,
    })
    pathsByMarkerId.set(drawing.anchorId, list)
  }

  return {
    schemaVersion: SIMULATOR_SCHEMA_VERSION,
    playId: record.id || '',
    playName: record.name || '',
    parentCategory: record.parentCategory || '',
    perspective,
    losPercent,
    field: {
      widthYards: 53.33,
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
