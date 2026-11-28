import { PLAY_PERSPECTIVES } from './playGeometry.js'

export function assignmentTeam(parentCategory, perspective) {
  if (parentCategory === 'Offense') return 'offense'
  if (parentCategory === 'Defense') return 'defense'
  if (parentCategory === 'Special Teams' && perspective === PLAY_PERSPECTIVES[0]) return 'defense'
  if (parentCategory === 'Special Teams' && perspective === PLAY_PERSPECTIVES[1]) return 'offense'
  return null
}

export function assignmentPlayers(markers, parentCategory, perspective) {
  const team = assignmentTeam(parentCategory, perspective)
  if (!team) return []
  return (markers || []).filter((marker) => (marker.team || 'offense') === team)
}

function updatePlayerText(markers, markerId, property, value) {
  return markers.map((marker) => {
    if (marker.id !== markerId) return marker
    const updated = { ...marker }
    if (value) updated[property] = value
    else delete updated[property]
    return updated
  })
}

export function updatePlayerAssignment(markers, markerId, assignment) {
  return updatePlayerText(markers, markerId, 'assignment', assignment)
}

export function updatePlayerAlignment(markers, markerId, alignment) {
  return updatePlayerText(markers, markerId, 'alignment', alignment)
}

export function updatePlayerSimulatorRules(markers, markerId, simulatorRules) {
  return updatePlayerText(markers, markerId, 'simulatorRules', simulatorRules)
}

/**
 * Parses newline-delimited simulator rules into structured trigger/action/params objects.
 * Supports `<TRIGGER>__<ACTION>[|KEY=VALUE...]` directives while preserving unrecognized
 * lines under `trigger: 'CUSTOM'` so freeform rules never break serialization.
 */
export function parseSimulatorRules(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return []
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((line) => {
      const [head, ...paramParts] = line.split('|')
      const separatorIndex = head.indexOf('__')
      const trigger = separatorIndex > 0 ? head.slice(0, separatorIndex).trim().toUpperCase() : 'CUSTOM'
      const action = separatorIndex > 0 ? head.slice(separatorIndex + 2).trim().toUpperCase() : head.trim()
      const params = {}
      for (const part of paramParts) {
        const eqIndex = part.indexOf('=')
        if (eqIndex <= 0) continue
        const key = part.slice(0, eqIndex).trim().toUpperCase()
        const value = part.slice(eqIndex + 1).trim()
        if (key) params[key] = value
      }
      return { trigger, action, params, raw: line }
    })
}

export function assignmentPrintPages(markers, parentCategory, { width, height }) {
  const charactersPerLine = Math.max(12, Math.floor((width - 160) / 8))
  const linesPerPage = Math.max(4, Math.floor((height - 110) / 18))
  const pages = []
  let rows = []
  let remaining = linesPerPage
  for (const [index, marker] of assignmentPlayers(markers, parentCategory).entries()) {
    if (typeof marker.assignment !== 'string' || !marker.assignment.trim()) continue
    const lines = marker.assignment.replace(/\r\n?/g, '\n').split('\n').flatMap((line) => {
      const characters = Array.from(line)
      if (characters.length === 0) return ['']
      const wrapped = []
      for (let offset = 0; offset < characters.length; offset += charactersPerLine) {
        wrapped.push(characters.slice(offset, offset + charactersPerLine).join(''))
      }
      return wrapped
    })
    let offset = 0
    while (offset < lines.length) {
      if (remaining < 2) {
        pages.push(rows)
        rows = []
        remaining = linesPerPage
      }
      const count = Math.min(lines.length - offset, remaining - 1)
      rows.push({ id: `${marker.id}-${offset}`, label: marker.label || `Player ${index + 1}`, text: lines.slice(offset, offset + count).join('\n'), continued: offset > 0 })
      offset += count
      remaining -= count + 1
    }
  }
  if (rows.length) pages.push(rows)
  return pages
}

export function assignmentPanelPosition(position, panel, viewport) {
  return {
    x: Math.max(12, Math.min(position.x, viewport.width - panel.width - 12)),
    y: Math.max(12, Math.min(position.y, viewport.height - panel.height - 12)),
  }
}