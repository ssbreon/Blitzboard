/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { PLAY_PERSPECTIVES } from './playGeometry.js'

/** Return the display label preserved for a player marker. */
export function assignmentMarkerLabel(marker, index) {
  return marker.label || marker.originalLabel || `Player ${index + 1}`
}

/** Resolve the team whose assignments apply to the current field perspective. */
export function assignmentTeam(parentCategory, perspective) {
  if (parentCategory === 'Offense') return 'offense'
  if (parentCategory === 'Defense') return 'defense'
  if (parentCategory === 'Special Teams' && perspective === PLAY_PERSPECTIVES[0]) return 'defense'
  if (parentCategory === 'Special Teams' && perspective === PLAY_PERSPECTIVES[1]) return 'offense'
  return null
}

/** Select markers belonging to the active offense or defense. */
export function assignmentPlayers(markers, parentCategory, perspective) {
  const team = assignmentTeam(parentCategory, perspective)
  if (!team) return []
  return (markers || []).filter((marker) => (marker.team || 'offense') === team)
}

/** Order the active team's markers first in the assignments panel. */
export function assignmentPopoverPlayers(markers, parentCategory, perspective) {
  const list = Array.isArray(markers) ? markers : []
  const primaryTeam = assignmentTeam(parentCategory, perspective)
  if (!primaryTeam) return list
  const primary = []
  const secondary = []
  for (const marker of list) {
    if ((marker.team || 'offense') === primaryTeam) primary.push(marker)
    else secondary.push(marker)
  }
  return [...primary, ...secondary]
}

// Store empty assignment values as absent properties to preserve compact records.
function updatePlayerText(markers, markerId, property, value) {
  return markers.map((marker) => {
    if (marker.id !== markerId) return marker
    const updated = { ...marker }
    if (value) updated[property] = value
    else delete updated[property]
    return updated
  })
}

/** Update one marker's player assignment. */
export function updatePlayerAssignment(markers, markerId, assignment) {
  return updatePlayerText(markers, markerId, 'assignment', assignment)
}

/** Update one marker's blocking or coverage alignment. */
export function updatePlayerAlignment(markers, markerId, alignment) {
  return updatePlayerText(markers, markerId, 'alignment', alignment)
}

/** Update one marker's serialized simulator rules. */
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
  SLIDE_PROTECT_RIGHT: 'OFF_BLOCK',
  SLIDE_PROTECT_LEFT: 'OFF_BLOCK',
  BLOCK_AND_RELEASE: 'OFF_BLOCK',
  STALK_BLOCK: 'OFF_BLOCK',
  // Offense — Backfield
  HANDOFF_BALL: 'OFF_BACKFIELD',
  FAKE_HANDOFF: 'OFF_BACKFIELD',
  TAKE_HANDOFF: 'OFF_BACKFIELD',
  FAKE_PASS: 'OFF_BACKFIELD',
  // Offense — QB Read / Progression
  PASS_PROGRESSION: 'OFF_QB_READ',
  TIMED_PASS: 'OFF_QB_READ',
  LOOK_FOR_PASS_AFTER_SECONDS: 'OFF_QB_READ',
  LOOK_FOR_PASS_AFTER_CUT: 'OFF_QB_READ',
  // Special Teams
  KICK_FIELD_GOAL: 'ST_KICK',
  KICKOFF: 'ST_KICK',
  PUNT: 'ST_KICK',
  RETURN_KICK: 'ST_RETURN',
  ST_RETURN_KICK: 'ST_RETURN',
  // Defense
  READ_STEP_FOOTWORK: 'DEF_READ_RUN_PASS',
  POWER_STEP_FOOTWORK: 'DEF_READ_RUN_PASS',
  READPEDAL_FOOTWORK: 'DEF_READ_RUN_PASS',
  PRESS_MAN_FOOTWORK: 'DEF_READ_RUN_PASS',
  ZONE_SHUFFLE_FOOTWORK: 'DEF_READ_RUN_PASS',
  FIT_INSIDE_OUT_TACKLE: 'DEF_VS_RUN',
  FORCE_CONTAIN_TACKLE: 'DEF_VS_RUN',
  SCRAPE_EXCHANGE: 'DEF_VS_RUN',
  BOX: 'DEF_BLOCK_DESTRUCT',
  SPILL: 'DEF_BLOCK_DESTRUCT',
  DENT: 'DEF_BLOCK_DESTRUCT',
  UNDERNEATH_PASS_DROP: 'DEF_VS_PASS',
  HOOK_CURL_ZONE: 'DEF_VS_PASS',
  FLAT_ZONE: 'DEF_VS_PASS',
  DEEP_HALF_ZONE: 'DEF_VS_PASS',
  DEEP_THIRD_ZONE: 'DEF_VS_PASS',
  MAN_COVERAGE_TRAIL: 'DEF_VS_PASS',
  MAN_COVERAGE_DEEP: 'DEF_VS_PASS',
  MAN_COVERAGE_PRESS: 'DEF_VS_PASS',
  RUSH_CONTAIN: 'DEF_VS_PASS',
  PASS_RUSH_SPEED: 'DEF_VS_PASS',
  // Shared
  FOLLOW_DRAWN_PATH: 'FALLBACK',
  ATHLETIC_STANCE: 'PRE_SNAP',
  LINEMAN_STANCE: 'PRE_SNAP',
  LEFT_STANCE: 'PRE_SNAP',
  RIGHT_STANCE: 'PRE_SNAP',
  IDLE_STANCE: 'PRE_SNAP',
  FG_HOLDER_STANCE: 'PRE_SNAP',
}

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
      const rawAction = (separatorIndex > 0 ? head.slice(separatorIndex + 2) : head).trim().toUpperCase()
      const action = rawAction === 'ST_RETURN_KICK' ? 'RETURN_KICK' : rawAction
      let trigger = separatorIndex > 0
        ? head.slice(0, separatorIndex).trim().toUpperCase()
        : (ACTION_TO_TRIGGER[rawAction] || ACTION_TO_TRIGGER[action] || 'CUSTOM')
      trigger = LEGACY_TRIGGER_ALIASES[trigger] || trigger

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

export const SIMULATOR_RULE_CATALOG = [
  // --- Pre-Snap Stances (shown first) ---
  { unit: 'shared', category: 'Pre-Snap', roles: [], excludeRoles: ['OL', 'WR', 'TE'], rule: 'PRE_SNAP__ATHLETIC_STANCE', description: 'Athletic two-point pre-snap stance' },
  { unit: 'shared', category: 'Pre-Snap', roles: ['OL', 'C', 'G', 'T', 'DL', 'DE', 'DT'], rule: 'PRE_SNAP__LINEMAN_STANCE', description: 'Three-point lineman pre-snap stance' },
  { unit: 'shared', category: 'Pre-Snap', roles: ['WR', 'RB', 'TE', 'CB', 'S'], rule: 'PRE_SNAP__LEFT_STANCE', description: 'Left-foot-forward split stance' },
  { unit: 'shared', category: 'Pre-Snap', roles: ['WR', 'RB', 'TE', 'CB', 'S'], rule: 'PRE_SNAP__RIGHT_STANCE', description: 'Right-foot-forward split stance' },
  { unit: 'shared', category: 'Pre-Snap', roles: [], excludeRoles: ['OL', 'WR', 'TE'], rule: 'PRE_SNAP__IDLE_STANCE', description: 'Upright standard idle stance' },
  { unit: 'shared', category: 'Pre-Snap', roles: ['H'], patFgOnly: true, rule: 'PRE_SNAP__FG_HOLDER_STANCE', description: 'Kneeling field goal / PAT holder stance (turned 90° left)' },
  // --- Offense: Snap ---
  { unit: 'offense', category: 'Snap', roles: ['OL', 'C', 'LS'], rule: 'OFF_SNAP__SNAP_BALL', description: 'Snap the football to the RECEIVE_SNAP player' },
  { unit: 'offense', category: 'Snap', roles: ['QB', 'P', 'H'], rule: 'OFF_SNAP__RECEIVE_SNAP', description: 'Receive the snap before starting next phase' },
  // --- Offense: Blocking ---
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__ZONE_BLOCK_RIGHT', description: 'Zone step & drive playside right' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__ZONE_BLOCK_LEFT', description: 'Zone step & drive playside left' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__DOWN_BLOCK_RIGHT', description: 'Angle down-block inside right' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__DOWN_BLOCK_LEFT', description: 'Angle down-block inside left' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__REACH_BLOCK_RIGHT', description: 'Bucket-step reach block outside right' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__REACH_BLOCK_LEFT', description: 'Bucket-step reach block outside left' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'G', 'T', 'RB', 'FB', 'TE'], rule: 'OFF_BLOCK__KICKOUT_BLOCK_RIGHT', description: 'Pull/trap kickout block right' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'G', 'T', 'RB', 'FB', 'TE'], rule: 'OFF_BLOCK__KICKOUT_BLOCK_LEFT', description: 'Pull/trap kickout block left' },
  { unit: 'offense', category: 'Blocking', roles: ['FB', 'RB', 'TE'], rule: 'OFF_BLOCK__ISO_BLOCK', description: 'Lead block through the hole (or drawn path)' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE', 'RB', 'FB'], rule: 'OFF_BLOCK__PASS_BLOCK', description: 'Kick-slide pass set and anchor' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__SLIDE_PROTECT_RIGHT', description: 'Pass-set giving slight ground while sliding and pushing defenders right' },
  { unit: 'offense', category: 'Blocking', roles: ['OL', 'C', 'G', 'T', 'TE'], rule: 'OFF_BLOCK__SLIDE_PROTECT_LEFT', description: 'Pass-set giving slight ground while sliding and pushing defenders left' },
  { unit: 'offense', category: 'Blocking', roles: ['RB', 'FB', 'TE'], rule: 'OFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE', description: 'Follow drawn path to LOS/edge, then pass block' },
  { unit: 'offense', category: 'Blocking', roles: ['TE', 'RB', 'FB'], rule: 'OFF_BLOCK__BLOCK_AND_RELEASE|SECONDS=0.9', description: 'Chip/pass block, then release on drawn route' },
  { unit: 'offense', category: 'Blocking', roles: ['WR', 'RB', 'TE'], rule: 'OFF_BLOCK__STALK_BLOCK', description: 'Run drawn path at half speed, then mirror-block nearest defender' },
  // --- Offense: Backfield ---
  { unit: 'offense', category: 'Backfield', roles: ['QB'], rule: 'OFF_BACKFIELD__HANDOFF_BALL', description: 'Mesh & hand off to RB, then carry out fake' },
  { unit: 'offense', category: 'Backfield', roles: ['QB'], rule: 'OFF_BACKFIELD__FAKE_HANDOFF', description: 'Play-action mesh fake, then transition to pass read' },
  { unit: 'offense', category: 'Backfield', roles: ['QB'], rule: 'OFF_BACKFIELD__FAKE_PASS', description: 'Pump-fake pass (half Throw Pass animation), then continue' },
  { unit: 'offense', category: 'Backfield', roles: ['RB', 'HB', 'FB', 'WR'], rule: 'OFF_BACKFIELD__TAKE_HANDOFF', description: 'Take handoff at mesh point and follow drawn path' },
  // --- Offense: QB Read & Routes ---
  { unit: 'offense', category: 'QB Read', roles: ['QB'], rule: 'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H', description: 'Drop back and scan receivers in ORDER' },
  { unit: 'offense', category: 'QB Read', roles: ['QB'], rule: 'OFF_QB_READ__TIMED_PASS|TARGET=Z|SECONDS=1.5', description: 'Drop back and throw to TARGET at SECONDS' },
  { unit: 'offense', category: 'QB Read', roles: ['WR', 'TE', 'RB', 'FB'], rule: 'OFF_QB_READ__LOOK_FOR_PASS_AFTER_SECONDS|SECONDS=1.2', description: 'Turn eyes to QB after SECONDS' },
  { unit: 'offense', category: 'QB Read', roles: ['WR', 'TE', 'RB', 'FB'], rule: 'OFF_QB_READ__LOOK_FOR_PASS_AFTER_CUT', description: 'Run route to break/cut, then look for pass from QB' },
  // --- Defense: Read ---
  { unit: 'defense', category: 'Read Run/Pass', roles: ['LB', 'S'], rule: 'DEF_READ_RUN_PASS__READ_STEP_FOOTWORK', description: 'Controlled read-step before run/pass react' },
  { unit: 'defense', category: 'Read Run/Pass', roles: ['DL', 'LB'], rule: 'DEF_READ_RUN_PASS__POWER_STEP_FOOTWORK', description: 'Short downhill power-step read in squatted push stance' },
  { unit: 'defense', category: 'Read Run/Pass', roles: ['CB', 'S'], rule: 'DEF_READ_RUN_PASS__READPEDAL_FOOTWORK', description: 'Read-pedal footwork keeping cushion' },
  { unit: 'defense', category: 'Read Run/Pass', roles: ['CB', 'S'], rule: 'DEF_READ_RUN_PASS__PRESS_MAN_FOOTWORK', description: 'Press-man mirror footwork at LOS' },
  { unit: 'defense', category: 'Read Run/Pass', roles: ['LB', 'CB', 'S'], rule: 'DEF_READ_RUN_PASS__ZONE_SHUFFLE_FOOTWORK', description: 'Lateral zone shuffle while reading QB' },
  // --- Defense: Vs Run ---
  { unit: 'defense', category: 'Vs Run', roles: ['LB', 'DL'], rule: 'DEF_VS_RUN__FIT_INSIDE_OUT_TACKLE', description: 'Fit inside-out leverage to ball carrier' },
  { unit: 'defense', category: 'Vs Run', roles: ['CB', 'LB', 'S', 'DL'], rule: 'DEF_VS_RUN__FORCE_CONTAIN_TACKLE', description: 'Set edge & force ball back inside' },
  { unit: 'defense', category: 'Vs Run', roles: ['LB'], rule: 'DEF_VS_RUN__SCRAPE_EXCHANGE', description: 'Fit inside-out, or scrape outside on SPILL/DENT' },
  // --- Defense: Block Destruct ---
  { unit: 'defense', category: 'Block Destruct', roles: ['DL', 'LB'], rule: 'DEF_BLOCK_DESTRUCT__BOX', description: 'Attack puller outside shoulder staying square to LOS' },
  { unit: 'defense', category: 'Block Destruct', roles: ['DL', 'LB'], rule: 'DEF_BLOCK_DESTRUCT__SPILL', description: 'Wrong-arm puller inside to spill run outside' },
  { unit: 'defense', category: 'Block Destruct', roles: ['DL', 'LB'], rule: 'DEF_BLOCK_DESTRUCT__DENT', description: 'Attack puller inside shoulder staying square to LOS' },
  // --- Defense: Vs Pass ---
  { unit: 'defense', category: 'Vs Pass', roles: ['LB', 'S'], rule: 'DEF_VS_PASS__UNDERNEATH_PASS_DROP|PATH=DRAWN', description: 'Drop to underneath zone (drawn path or depth)' },
  { unit: 'defense', category: 'Vs Pass', roles: ['LB'], rule: 'DEF_VS_PASS__HOOK_CURL_ZONE|PATH=DRAWN', description: 'Drop to hook/curl zone keeping eyes on QB' },
  { unit: 'defense', category: 'Vs Pass', roles: ['CB', 'LB'], rule: 'DEF_VS_PASS__FLAT_ZONE|SIDE=FIELD', description: 'Cover flat zone (FIELD or BOUNDARY)' },
  { unit: 'defense', category: 'Vs Pass', roles: ['CB', 'S'], rule: 'DEF_VS_PASS__DEEP_HALF_ZONE|SIDE=FIELD|DEPTH=18', description: 'Cover deep half zone' },
  { unit: 'defense', category: 'Vs Pass', roles: ['CB', 'S'], rule: 'DEF_VS_PASS__DEEP_THIRD_ZONE|DEPTH=22', description: 'Cover deep third zone' },
  { unit: 'defense', category: 'Vs Pass', roles: ['CB', 'S', 'LB'], rule: 'DEF_VS_PASS__MAN_COVERAGE_TRAIL|MAN=Z', description: 'Trail man coverage slightly behind target receiver' },
  { unit: 'defense', category: 'Vs Pass', roles: ['CB', 'S', 'LB'], rule: 'DEF_VS_PASS__MAN_COVERAGE_DEEP|MAN=Z', description: 'Deep man coverage staying in front of target receiver' },
  { unit: 'defense', category: 'Vs Pass', roles: ['CB'], rule: 'DEF_VS_PASS__MAN_COVERAGE_PRESS', description: 'Press man coverage at LOS' },
  { unit: 'defense', category: 'Vs Pass', roles: ['DL', 'LB'], rule: 'DEF_VS_PASS__RUSH_CONTAIN', description: 'Contain pass rush on QB edge' },
  { unit: 'defense', category: 'Vs Pass', roles: ['DL', 'LB'], rule: 'DEF_VS_PASS__PASS_RUSH_SPEED', description: 'Speed rush upfield toward QB' },
  // --- Special Teams ---
  { unit: 'specialTeams', category: 'Special Teams', roles: ['C', 'LS'], rule: 'ST_SNAP__SNAP_BALL', description: 'Long snap to punter or holder' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['P', 'H'], rule: 'ST_SNAP__RECEIVE_SNAP', description: 'Catch long snap for punt or hold' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['K'], rule: 'ST_KICK__KICKOFF|TRAJECTORY=HIGH', description: 'Kickoff approach & high-arcing deep kick' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['K'], rule: 'ST_KICK__KICKOFF|TRAJECTORY=LOW', description: 'Kickoff approach & low line-drive / onside kick' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['K'], rule: 'ST_KICK__KICK_FIELD_GOAL', description: 'Approach & kick field goal / PAT (or kickoff)' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['P'], rule: 'ST_KICK__PUNT|HANGTIME=4', description: 'Receive snap, punt high arc along coverage path (HANGTIME in seconds)' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['R', 'R1', 'R2', 'KR', 'PR', 'RB', 'FB', 'WR'], rule: 'ST_RETURN__RETURN_KICK', description: 'Track kick landing spot, catch kickoff, and return upfield' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['OL', 'C', 'G', 'T', 'TE', 'FB', 'LU', 'RU', 'PP', 'X', 'Z', 'WR'], rule: 'ST_BLOCK__BLOCK_AND_RELEASE|SECONDS=1.5', description: 'Protect for SECONDS, then release downfield into coverage' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['OL', 'C', 'G', 'T', 'TE', 'FB'], rule: 'ST_BLOCK__PASS_BLOCK', description: 'Protection wall pass-set' },
  { unit: 'specialTeams', category: 'Special Teams', roles: ['OL', 'C', 'G', 'T', 'TE', 'FB', 'PP', 'LU', 'RU'], rule: 'ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE', description: 'Follow drawn path, then protection wall pass-set' },
  // --- Shared ---
  { unit: 'shared', category: 'Shared', roles: [], rule: 'FALLBACK__FOLLOW_DRAWN_PATH', description: 'Follow PlayDesigner drawn route/path' },
]

/** Map position labels to the simulator role used for the selected unit. */
function normalizePositionRole(label, unit) {
  const upper = (label || '').trim().toUpperCase()
  if (!upper) return ''
  if (unit === 'defense') {
    if (['S', 'M', 'W', 'J', 'LB', 'MLB', 'SLB', 'WLB', 'OLB', 'ILB', 'SAM', 'MIKE', 'WILL', 'JACK'].includes(upper)) return 'LB'
    if (['C', 'CB', 'LCB', 'RCB', 'DB', 'NB', 'FS', 'SS'].includes(upper)) return 'DB'
    if (['E', 'DE', 'T', 'DT', 'NT', 'NG', 'DL'].includes(upper)) return 'DL'
  }
  if (unit === 'offense') {
    if (['C', 'OC', 'LT', 'LG', 'RG', 'RT', 'T', 'OT', 'G', 'OG', 'OL'].includes(upper)) return 'OL'
    if (['Q', 'QB'].includes(upper)) return 'QB'
    if (['RB', 'HB', 'TB', 'H', 'FB', 'F'].includes(upper)) return 'RB'
    if (['TE', 'Y'].includes(upper)) return 'TE'
    if (['WR', 'X', 'Z', 'SL', 'SR'].includes(upper)) return 'WR'
  }
  if (upper === 'C' || upper === 'OC') return 'C'
  if (upper === 'LS') return 'LS'
  if (['LT', 'LG', 'RG', 'RT', 'T', 'OT', 'G', 'OG', 'OL'].includes(upper)) return 'OL'
  if (['Q', 'QB'].includes(upper)) return 'QB'
  if (['RB', 'HB', 'TB'].includes(upper)) return 'RB'
  if (['FB', 'F'].includes(upper)) return 'FB'
  if (['TE', 'Y'].includes(upper)) return 'TE'
  if (['WR', 'X', 'Z', 'SL', 'SR'].includes(upper)) return 'WR'
  if (['DE', 'DT', 'NT', 'NG', 'DL', 'E'].includes(upper)) return 'DL'
  if (['LB', 'MLB', 'SLB', 'WLB', 'OLB', 'ILB', 'SAM', 'MIKE', 'WILL', 'JACK'].includes(upper)) return 'LB'
  if (['CB', 'LCB', 'RCB', 'DB', 'NB'].includes(upper)) return 'CB'
  if (['S', 'FS', 'SS'].includes(upper)) return 'S'
  if (['K', 'PK'].includes(upper)) return 'K'
  if (['P'].includes(upper)) return 'P'
  if (['H'].includes(upper)) return 'H'
  return upper
}

const KICKOFF_CATEGORIES = new Set(['Kickoff', 'Onside Kick', 'Kickoff Return', 'Hands Team'])
const PAT_FG_CATEGORIES = new Set(['PAT/FG', 'PAT/FG Block'])
const PUNT_CATEGORIES = new Set(['Punt', 'Punt Return'])

/** Select special teams rules for the play, side, and player role. */
function filterSpecialTeamsCatalog({ category, markerTeam, role, filterByPosition }) {
  /** Include shared rules when they apply to the selected category. */
  const isShared = (entry) => entry.unit === 'shared' && (!entry.patFgOnly || PAT_FG_CATEGORIES.has(category))
  /** Check whether an entry is one of the permitted snap or kick rules. */
  const isSnapOrKick = (entry, allowedRules) => allowedRules.includes(entry.rule)

  if (KICKOFF_CATEGORIES.has(category)) {
    if (markerTeam === 'defense') {
      // Return team turns into Offense after the kick: return rule + blocking assignments.
      const returnPool = SIMULATOR_RULE_CATALOG.filter((entry) => (
        entry.rule === 'ST_RETURN__RETURN_KICK'
        || entry.unit === 'offense' && entry.category === 'Blocking'
        || entry.rule === 'ST_BLOCK__PASS_BLOCK'
        || entry.rule === 'ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE'
        || isShared(entry)
      ))
      if (!filterByPosition || !role) return returnPool
      const isReturnSpecialist = ['R', 'R1', 'R2', 'KR', 'PR', 'RB', 'FB', 'WR'].includes(role)
      if (isReturnSpecialist) return returnPool
      return returnPool.filter((entry) => entry.rule !== 'PRE_SNAP__LINEMAN_STANCE')
    }

    // Kicking team: K gets ST_KICK__KICKOFF* / ST_KICK__KICK_FIELD_GOAL, all coverage players get Defense assignments.
    const kickingAllowed = ['ST_KICK__KICKOFF|TRAJECTORY=HIGH', 'ST_KICK__KICKOFF|TRAJECTORY=LOW', 'ST_KICK__KICK_FIELD_GOAL']
    const kickingPool = SIMULATOR_RULE_CATALOG.filter((entry) => (
      isSnapOrKick(entry, kickingAllowed)
      || entry.unit === 'defense'
      || isShared(entry)
    ))
    if (!filterByPosition || !role) return kickingPool
    if (role === 'K') {
      return kickingPool.filter((entry) => (
        isSnapOrKick(entry, kickingAllowed)
        || entry.category === 'Vs Run'
        || entry.category === 'Pre-Snap' && !entry.excludeRoles?.includes('K')
        || entry.unit === 'shared'
      ))
    }
    return kickingPool.filter((entry) => !isSnapOrKick(entry, kickingAllowed))
  }

  if (PAT_FG_CATEGORIES.has(category)) {
    if (markerTeam === 'defense') {
      // PAT/FG Block side: defensive rush, block destruct, run/tackle assignments.
      const blockDefensePool = SIMULATOR_RULE_CATALOG.filter((entry) => entry.unit === 'defense' || isShared(entry))
      if (!filterByPosition || !role) return blockDefensePool
      const mappedRole = role === 'B' ? 'LB' : ['E', 'T', 'NT', 'NG', 'DE', 'DT', 'DL'].includes(role) ? 'DL' : ['C', 'CB', 'FS', 'SS', 'S', 'DB'].includes(role) ? 'DB' : role
      const matchingRoles = mappedRole === 'DB' ? ['CB', 'S'] : [mappedRole]
      const matches = blockDefensePool.filter((entry) => {
        if (entry.excludeRoles?.some((excluded) => matchingRoles.includes(excluded))) return false
        return entry.roles.length === 0 || matchingRoles.some((matchingRole) => entry.roles.includes(matchingRole))
      })
      return matches.length > 0 ? matches : blockDefensePool
    }

    // PAT/FG kicking team: snap, hold, kick field goal, plus Offense blocking assignments.
    const patAllowed = ['ST_SNAP__SNAP_BALL', 'ST_SNAP__RECEIVE_SNAP', 'ST_KICK__KICK_FIELD_GOAL', 'ST_BLOCK__PASS_BLOCK', 'ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE']
    const patPool = SIMULATOR_RULE_CATALOG.filter((entry) => (
      isSnapOrKick(entry, patAllowed)
      || (entry.unit === 'offense' && entry.category === 'Blocking')
      || isShared(entry)
    ))
    if (!filterByPosition || !role) return patPool
    if (role === 'K') {
      return patPool.filter((entry) => entry.rule === 'ST_KICK__KICK_FIELD_GOAL' || entry.category === 'Pre-Snap' || entry.category === 'Shared')
    }
    if (role === 'H') {
      return patPool.filter((entry) => entry.rule === 'ST_SNAP__RECEIVE_SNAP' || entry.rule === 'PRE_SNAP__FG_HOLDER_STANCE' || entry.category === 'Pre-Snap' || entry.category === 'Shared')
    }
    if (role === 'C' || role === 'LS') {
      return patPool.filter((entry) => entry.rule === 'ST_SNAP__SNAP_BALL' || entry.rule === 'ST_BLOCK__PASS_BLOCK' || entry.unit === 'offense' && entry.roles.includes('C') || entry.rule === 'PRE_SNAP__LINEMAN_STANCE' || entry.category === 'Shared')
    }
    const matchingRoles = role === 'TE' ? ['TE', 'OL', 'WR'] : role === 'F' ? ['FB', 'RB'] : [role]
    return patPool.filter((entry) => {
      if (entry.rule === 'ST_KICK__KICK_FIELD_GOAL' || entry.rule === 'ST_SNAP__RECEIVE_SNAP' || entry.rule === 'ST_SNAP__SNAP_BALL') return false
      if (entry.excludeRoles?.some((excluded) => matchingRoles.includes(excluded))) return false
      return entry.roles.length === 0 || matchingRoles.some((matchingRole) => entry.roles.includes(matchingRole))
    })
  }

  if (PUNT_CATEGORIES.has(category)) {
    const puntBlockedOffenseActions = new Set([
      'OFF_BLOCK__PASS_BLOCK',
      'OFF_BLOCK__SLIDE_PROTECT_RIGHT',
      'OFF_BLOCK__SLIDE_PROTECT_LEFT',
      'OFF_BLOCK__DOWN_BLOCK_RIGHT',
      'OFF_BLOCK__DOWN_BLOCK_LEFT',
      'OFF_BLOCK__ZONE_BLOCK_RIGHT',
      'OFF_BLOCK__ZONE_BLOCK_LEFT',
    ])

    if (markerTeam === 'defense') {
      // Punt Return team: returners catch/return, rushers rush punter (DEF_VS_PASS__*),
      // gunners/jammers hold up or drop, and everyone can block post-catch.
      const returnRushRules = new Set([
        'DEF_VS_PASS__PASS_RUSH_SPEED',
        'DEF_VS_PASS__RUSH_CONTAIN',
        'DEF_VS_PASS__MAN_COVERAGE_PRESS',
        'DEF_VS_PASS__MAN_COVERAGE_TRAIL|MAN=Z',
        'DEF_VS_PASS__UNDERNEATH_PASS_DROP|PATH=DRAWN',
        'DEF_VS_PASS__HOOK_CURL_ZONE|PATH=DRAWN',
        'DEF_VS_PASS__FLAT_ZONE|SIDE=FIELD',
      ])
      const returnBlockRules = new Set([
        'OFF_BLOCK__ISO_BLOCK',
        'OFF_BLOCK__KICKOUT_BLOCK_RIGHT',
        'OFF_BLOCK__KICKOUT_BLOCK_LEFT',
        'OFF_BLOCK__STALK_BLOCK',
        'OFF_BLOCK__ZONE_BLOCK_RIGHT',
        'OFF_BLOCK__ZONE_BLOCK_LEFT',
      ])
      const puntReturnPool = SIMULATOR_RULE_CATALOG.filter((entry) => (
        entry.rule === 'ST_RETURN__RETURN_KICK'
        || returnRushRules.has(entry.rule)
        || returnBlockRules.has(entry.rule)
        || isShared(entry)
      ))
      if (!filterByPosition || !role) return puntReturnPool
      if (['R', 'R1', 'R2', 'PR', 'KR'].includes(role)) {
        return puntReturnPool.filter((entry) => (
          entry.rule === 'ST_RETURN__RETURN_KICK'
          || entry.rule === 'PRE_SNAP__ATHLETIC_STANCE'
          || entry.rule === 'PRE_SNAP__IDLE_STANCE'
          || entry.unit === 'shared' && entry.category === 'Shared'
        ))
      }
      if (['E', 'T', 'DE', 'DT', 'NT', 'NG', 'DL'].includes(role)) {
        return puntReturnPool.filter((entry) => (
          entry.rule === 'DEF_VS_PASS__PASS_RUSH_SPEED'
          || entry.rule === 'DEF_VS_PASS__RUSH_CONTAIN'
          || returnBlockRules.has(entry.rule) && entry.rule !== 'OFF_BLOCK__STALK_BLOCK'
          || entry.rule === 'PRE_SNAP__LINEMAN_STANCE'
          || entry.rule === 'PRE_SNAP__ATHLETIC_STANCE'
          || entry.unit === 'shared' && entry.category === 'Shared'
        ))
      }
      if (['B', 'LB', 'MLB', 'SLB', 'WLB', 'OLB', 'ILB', 'SAM', 'MIKE', 'WILL', 'JACK'].includes(role)) {
        return puntReturnPool.filter((entry) => (
          entry.rule === 'DEF_VS_PASS__PASS_RUSH_SPEED'
          || entry.rule === 'DEF_VS_PASS__RUSH_CONTAIN'
          || entry.rule === 'DEF_VS_PASS__UNDERNEATH_PASS_DROP|PATH=DRAWN'
          || entry.rule === 'DEF_VS_PASS__HOOK_CURL_ZONE|PATH=DRAWN'
          || returnBlockRules.has(entry.rule) && entry.rule !== 'OFF_BLOCK__STALK_BLOCK'
          || entry.rule === 'PRE_SNAP__ATHLETIC_STANCE'
          || entry.unit === 'shared' && entry.category === 'Shared'
        ))
      }
      // DBs / Safeties (C, CB, SS, FS)
      return puntReturnPool.filter((entry) => (
        (role === 'SS' || role === 'S' || role === 'FS' ? true : entry.rule !== 'ST_RETURN__RETURN_KICK')
        && !['DEF_VS_PASS__PASS_RUSH_SPEED', 'DEF_VS_PASS__RUSH_CONTAIN', 'PRE_SNAP__LINEMAN_STANCE'].includes(entry.rule)
      ))
    }

    // Punt team: snap, punt, block-and-release / pass protect, then turn into Defense (DEF_BLOCK_DESTRUCT__* & DEF_VS_RUN__*) to tackle downfield.
    const puntSpecialRules = new Set([
      'ST_SNAP__SNAP_BALL',
      'ST_SNAP__RECEIVE_SNAP',
      'ST_KICK__PUNT|HANGTIME=4',
      'ST_BLOCK__BLOCK_AND_RELEASE|SECONDS=1.5',
      'ST_BLOCK__PASS_BLOCK',
      'ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE',
    ])
    const puntPool = SIMULATOR_RULE_CATALOG.filter((entry) => (
      puntSpecialRules.has(entry.rule)
      || puntBlockedOffenseActions.has(entry.rule)
      || (entry.unit === 'defense' && (entry.category === 'Block Destruct' || entry.category === 'Vs Run'))
      || isShared(entry)
    ))
    if (!filterByPosition || !role) return puntPool
    if (role === 'P') {
      return puntPool.filter((entry) => (
        entry.rule === 'ST_SNAP__RECEIVE_SNAP'
        || entry.rule === 'ST_KICK__PUNT|HANGTIME=4'
        || entry.unit === 'defense' && entry.category === 'Vs Run'
        || ['PRE_SNAP__ATHLETIC_STANCE', 'PRE_SNAP__IDLE_STANCE', 'FALLBACK__FOLLOW_DRAWN_PATH'].includes(entry.rule)
      ))
    }
    if (role === 'C' || role === 'LS') {
      return puntPool.filter((entry) => (
        entry.rule !== 'ST_SNAP__RECEIVE_SNAP'
        && entry.rule !== 'ST_KICK__PUNT|HANGTIME=4'
        && !['PRE_SNAP__LEFT_STANCE', 'PRE_SNAP__RIGHT_STANCE', 'PRE_SNAP__ATHLETIC_STANCE', 'PRE_SNAP__IDLE_STANCE'].includes(entry.rule)
      ))
    }
    const isLine = ['OL', 'G', 'T', 'LT', 'LG', 'RG', 'RT'].includes(role)
    return puntPool.filter((entry) => {
      if (['ST_SNAP__SNAP_BALL', 'ST_SNAP__RECEIVE_SNAP', 'ST_KICK__PUNT|HANGTIME=4'].includes(entry.rule)) return false
      if (isLine && ['PRE_SNAP__LEFT_STANCE', 'PRE_SNAP__RIGHT_STANCE', 'PRE_SNAP__ATHLETIC_STANCE', 'PRE_SNAP__IDLE_STANCE'].includes(entry.rule)) return false
      if (!isLine && entry.rule === 'PRE_SNAP__LINEMAN_STANCE') return false
      return true
    })
  }

  return null
}

/**
 * Returns Simulator Rule cheat-sheet entries filtered by unit (Offense / Defense / Special Teams)
 * and optionally narrowed to rules relevant to the selected player's position label.
 */
export function simulatorRulesForContext({ parentCategory, category, perspective, selectedMarker, filterByPosition = true } = {}) {
  let unit = 'offense'
  if (parentCategory === 'Special Teams') {
    unit = 'specialTeams'
  } else if (selectedMarker?.team === 'defense' || selectedMarker?.team === 'offense') {
    unit = selectedMarker.team
  } else if (parentCategory === 'Defense') {
    unit = 'defense'
  } else if (parentCategory !== 'Offense') {
    const inferredTeam = assignmentTeam(parentCategory, perspective)
    unit = inferredTeam === 'defense' ? 'defense' : 'offense'
  }

  const role = normalizePositionRole(selectedMarker?.label || selectedMarker?.originalLabel, unit)

  if (unit === 'specialTeams' && category) {
    const markerTeam = selectedMarker?.team === 'defense' || selectedMarker?.team === 'offense'
      ? selectedMarker.team
      : (assignmentTeam(parentCategory, perspective) || 'offense')
    const specialTeamsRules = filterSpecialTeamsCatalog({ category, markerTeam, role, filterByPosition })
    if (specialTeamsRules) {
      return { unit, role, rules: specialTeamsRules }
    }
  }

  const unitRules = SIMULATOR_RULE_CATALOG.filter((entry) => !entry.patFgOnly && (entry.unit === unit || entry.unit === 'shared'))
  if (!filterByPosition || !role) return { unit, role, rules: unitRules }

  const matchingRoles = role === 'DB' && unit === 'defense'
    ? ['CB', 'S']
    : role === 'TE' && unit === 'offense'
      ? ['TE', 'OL', 'WR']
      : [role]
  const roleMatches = unitRules.filter((entry) => {
    if (entry.excludeRoles?.some((excluded) => matchingRoles.includes(excluded))) return false
    return entry.roles.length === 0 || matchingRoles.some((matchingRole) => entry.roles.includes(matchingRole))
  })
  return {
    unit,
    role,
    rules: roleMatches.length > 0 ? roleMatches : unitRules,
  }
}

/** Append a simulator rule unless it already exists. */
export function appendSimulatorRule(currentValue, rule) {
  const existing = typeof currentValue === 'string' ? currentValue.trimEnd() : ''
  if (!existing) return rule
  const lines = existing.split(/\r?\n/).map((line) => line.trim())
  if (lines.includes(rule)) return existing
  return `${existing}\n${rule}`
}

// Match parameterized variants by their parameter keys and values.
function simulatorRuleMatcher(rule) {
  const entry = parseSimulatorRules(rule)[0]
  if (!entry) return () => false
  const catalog = SIMULATOR_RULE_CATALOG.map((entry) => ({ rule: entry.rule, ...parseSimulatorRules(entry.rule)[0] }))
  const variants = catalog.filter((other) => other.trigger === entry.trigger && other.action === entry.action)
  const variantKeys = variants.length > 1 ? new Set(variants.flatMap((variant) => Object.keys(variant.params))) : []
  return (assigned) => assigned.trigger === entry.trigger && assigned.action === entry.action
    && [...variantKeys].every((key) => assigned.params[key]?.toUpperCase() === entry.params[key]?.toUpperCase())
}

/** Return catalog rules that are already present in a marker's saved text. */
export function appliedSimulatorRules(currentValue, entries) {
  const assigned = parseSimulatorRules(currentValue)
  return new Set(entries.filter((entry) => assigned.some(simulatorRuleMatcher(entry.rule))).map((entry) => entry.rule))
}

/** Remove the selected rule while preserving unrelated rule lines. */
export function removeSimulatorRule(currentValue, rule) {
  if (typeof currentValue !== 'string') return ''
  const matches = simulatorRuleMatcher(rule)
  return currentValue.replace(/[^\r\n]*(?:\r\n|\r|\n|$)/g, (line) => {
    const parsed = parseSimulatorRules(line)[0]
    return parsed && matches(parsed) ? '' : line
  })
}

/** Split player assignments into printable pages sized for the current sheet. */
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
      rows.push({
        id: `${marker.id}-${offset}`,
        label: assignmentMarkerLabel(marker, index),
        text: lines.slice(offset, offset + count).join('\n'),
        continued: offset > 0,
      })
      offset += count
      remaining -= count + 1
    }
  }
  if (rows.length) pages.push(rows)
  return pages
}

/** Clamp a floating assignments panel position to the visible viewport. */
export function assignmentPanelPosition(position, panel, viewport) {
  return {
    x: Math.max(12, Math.min(position.x, viewport.width - panel.width - 12)),
    y: Math.max(12, Math.min(position.y, viewport.height - panel.height - 12)),
  }
}