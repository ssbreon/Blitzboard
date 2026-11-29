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

const LEGACY_TRIGGER_ALIASES = {
  READ_RUN_PASS: 'DEF_READ_RUN_PASS',
  VS_RUN: 'DEF_VS_RUN',
  VS_PASS: 'DEF_VS_PASS',
  VS_PLAY_ACTION: 'DEF_VS_PLAY_ACTION',
  ON_BALL_THROWN: 'DEF_ON_BALL_THROWN',
}

const ACTION_TO_TRIGGER = {
  // Offense — Snap
  SNAP_BALL: 'OFF_SNAP',
  RECEIVE_SNAP: 'OFF_SNAP',
  // Offense — Blocking
  ZONE_BLOCK_RIGHT: 'OFF_BLOCK',
  ZONE_BLOCK_LEFT: 'OFF_BLOCK',
  DOWN_BLOCK_RIGHT: 'OFF_BLOCK',
  DOWN_BLOCK_LEFT: 'OFF_BLOCK',
  REACH_BLOCK_RIGHT: 'OFF_BLOCK',
  REACH_BLOCK_LEFT: 'OFF_BLOCK',
  KICKOUT_BLOCK_RIGHT: 'OFF_BLOCK',
  KICKOUT_BLOCK_LEFT: 'OFF_BLOCK',
  ISO_BLOCK: 'OFF_BLOCK',
  PASS_BLOCK: 'OFF_BLOCK',
  BLOCK_AND_RELEASE: 'OFF_BLOCK',
  // Offense — Backfield
  HANDOFF_BALL: 'OFF_BACKFIELD',
  FAKE_HANDOFF: 'OFF_BACKFIELD',
  TAKE_HANDOFF: 'OFF_BACKFIELD',
  // Offense — QB Read / Progression
  PASS_PROGRESSION: 'OFF_QB_READ',
  LOOK_FOR_PASS_AFTER_SECONDS: 'OFF_QB_READ',
  LOOK_FOR_PASS_AFTER_XX_SECONDS: 'OFF_QB_READ',
  // Special Teams
  KICK_FIELD_GOAL: 'ST_KICK',
  PUNT: 'ST_KICK',
  // Defense
  READ_STEP_FOOTWORK: 'DEF_READ_RUN_PASS',
  READPEDAL_FOOTWORK: 'DEF_READ_RUN_PASS',
  PRESS_MAN_FOOTWORK: 'DEF_READ_RUN_PASS',
  ZONE_SHUFFLE_FOOTWORK: 'DEF_READ_RUN_PASS',
  FIT_INSIDE_OUT_TACKLE: 'DEF_VS_RUN',
  FORCE_CONTAIN_TACKLE: 'DEF_VS_RUN',
  SPILL_CHASE: 'DEF_VS_RUN',
  WRONG_ARM_SQUEEZE: 'DEF_VS_RUN',
  SCRAPE_EXCHANGE: 'DEF_VS_RUN',
  UNDERNEATH_PASS_DROP: 'DEF_VS_PASS',
  HOOK_CURL_ZONE: 'DEF_VS_PASS',
  FLAT_ZONE: 'DEF_VS_PASS',
  DEEP_HALF_ZONE: 'DEF_VS_PASS',
  DEEP_THIRD_ZONE: 'DEF_VS_PASS',
  MAN_COVERAGE_TRAIL: 'DEF_VS_PASS',
  MAN_COVERAGE_PRESS: 'DEF_VS_PASS',
  RUSH_CONTAIN: 'DEF_VS_PASS',
  PASS_RUSH_SPEED: 'DEF_VS_PASS',
  // Shared
  FOLLOW_DRAWN_PATH: 'FALLBACK',
}

const LOOK_FOR_PASS_AFTER_RE = /^LOOK_FOR_PASS_AFTER_(\d+(?:\.\d+)?)_SECONDS$/

/**
 * Parses newline-delimited simulator rules into structured trigger/action/params objects.
 * Supports `<TRIGGER>__<ACTION>[|KEY=VALUE...]` directives (OFF_*, DEF_*, ST_*) and bare
 * action names whose unit trigger is inferred automatically.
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
      let action = (separatorIndex > 0 ? head.slice(separatorIndex + 2) : head).trim().toUpperCase()
      let trigger = separatorIndex > 0
        ? head.slice(0, separatorIndex).trim().toUpperCase()
        : (ACTION_TO_TRIGGER[action] || (LOOK_FOR_PASS_AFTER_RE.test(action) ? 'OFF_QB_READ' : 'CUSTOM'))
      trigger = LEGACY_TRIGGER_ALIASES[trigger] || trigger

      const params = {}
      for (const part of paramParts) {
        const eqIndex = part.indexOf('=')
        if (eqIndex <= 0) continue
        const key = part.slice(0, eqIndex).trim().toUpperCase()
        const value = part.slice(eqIndex + 1).trim()
        if (key) params[key] = value
      }

      const afterMatch = LOOK_FOR_PASS_AFTER_RE.exec(action)
      if (afterMatch) {
        action = 'LOOK_FOR_PASS_AFTER_SECONDS'
        if (!Object.hasOwn(params, 'SECONDS')) params.SECONDS = afterMatch[1]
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