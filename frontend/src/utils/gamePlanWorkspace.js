/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
export const GAME_UNITS = ['Offense', 'Defense', 'Special Teams']
export const GAME_PLAN_CARD_TYPES = [
  { id: 'all', label: 'All' },
  { id: 'installs', label: 'Installs' },
  { id: 'practiceScripts', label: 'Practice Scripts' },
  { id: 'scoutingReports', label: 'Scouting Reports' },
]

export const PRACTICE_SCRIPT_CARD_IDS = {
  Offense: 'offense-scout',
  Defense: 'defense-scout',
  'Special Teams': 'special-teams-scout',
}

export const INSTALL_CARD_IDS = {
  Offense: 'offense-installs',
  Defense: 'defense-installs',
  'Special Teams': 'special-teams-installs',
}

/** Return whether a playbook record represents a play Install collection. */
export function isInstallRecord(record) {
  return Boolean(record?.gameCardId?.endsWith('-installs'))
}

/** Resolve the Practice Script card ID for a unit, defaulting to Offense. */
export function practiceScriptCardIdForUnit(unit) {
  return PRACTICE_SCRIPT_CARD_IDS[unit] || PRACTICE_SCRIPT_CARD_IDS.Offense
}

/** Resolve the Install card ID for a unit, defaulting to Offense. */
export function installCardIdForUnit(unit) {
  return INSTALL_CARD_IDS[unit] || INSTALL_CARD_IDS.Offense
}

/** Build the initial playbook payload for a generated practice script. */
export function generatedPracticeScriptPayload(event, unit) {
  const gameCardId = PRACTICE_SCRIPT_CARD_IDS[unit]
  if (!event?.id || !gameCardId) return null
  return {
    name: `${event.name} - ${unit} Script`,
    category: unit,
    year: Number(event.eventDate.slice(0, 4)),
    gameCardId,
    practiceEventIds: [event.id],
  }
}

/** Read current multi-practice links, falling back to the legacy single link. */
export function linkedPracticeEventIds(record) {
  if (Array.isArray(record?.practiceEventIds)) return record.practiceEventIds
  return record?.practiceEventId ? [record.practiceEventId] : []
}

/** Find unlinked activities within the two-week window preceding a game. */
export function linkableGamePlanActivities(gameDate, events) {
  const [year, month, day] = (gameDate || '').split('-').map(Number)
  const cutoff = gameDate ? new Date(year, month - 1, day - 14) : null
  const cutoffDate = cutoff ? `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}` : ''
  return events
    .filter((event) => (
      (!gameDate || event.eventDate <= gameDate)
      && (!cutoffDate || event.eventDate >= cutoffDate)
      && !event.gamePlanIds?.length
    ))
    .sort((left, right) => {
      const leftDateTime = `${left.eventDate}T${left.startTime || ''}`
      const rightDateTime = `${right.eventDate}T${right.startTime || ''}`
      return rightDateTime.localeCompare(leftDateTime) || (left.name || '').localeCompare(right.name || '')
    })
}

/** Group a game's linked activities, installs, scripts, and scouting reports. */
export function gamePreparation(gameId, books, events, reports) {
  const activities = events.filter((event) => event.gamePlanIds?.includes(gameId))
    .sort((left, right) => `${left.eventDate}T${left.startTime || '23:59'}`.localeCompare(`${right.eventDate}T${right.startTime || '23:59'}`))
  const practiceIds = new Set(activities.filter((event) => event.eventType === 'Practice').map((event) => event.id))
  return {
    activities,
    installs: books.filter((book) => isInstallRecord(book) && (linkedPracticeEventIds(book).length
      ? linkedPracticeEventIds(book).some((eventId) => practiceIds.has(eventId)) : book.gamePlanId === gameId)),
    scripts: books.filter((book) => book.gameCardId?.endsWith('-scout') && (linkedPracticeEventIds(book).length
      ? linkedPracticeEventIds(book).some((eventId) => practiceIds.has(eventId)) : book.gamePlanId === gameId)),
    reports,
  }
}

/** Return the first upcoming activity, or null when the schedule is complete. */
export function nextPreparationActivity(activities, now = new Date()) {
  return activities.find((event) => new Date(`${event.eventDate}T${event.startTime || '23:59'}`) >= now) || null
}

/** Count entries represented by either a normal playbook or an install list. */
export function playEntryCount(record) {
  return isInstallRecord(record) ? record.installPlays?.length || 0 : record.playCount || 0
}

/** Build a scout-play name from its populated offensive and defensive fields. */
export function scoutPlayName(row) {
  const offense = [row.offFormation, row.offPlay]
    .map((value) => value?.trim())
    .filter(Boolean)
  const defense = [row.defFront, row.defStunt, row.defCoverage]
    .map((value) => value?.trim())
    .filter(Boolean)
  const nameParts = [...offense]
  if (offense.length && defense.length) nameParts.push('vs')
  nameParts.push(...defense)
  return nameParts.join(' ') || 'New Scout Play'
}

/** Build a stable key distinguishing Game Plan cards across item collections. */
export function gamePlanCardKey(item) {
  return `${item.gamePlanGroup}:${item.id}`
}

/** Flatten active installs, scripts, and scouting reports into ordered free-flow cards. */
export function buildGamePlanCards({ installs = [], scripts = [], reports = [] }, savedOrder = [], defaultUnit = '') {
  const active = (items, group) => items
    .filter((item) => item.recordStatus !== 'Archived')
    .map((item) => ({
      ...item,
      gamePlanGroup: group,
      cardKey: `${group}:${item.id}`,
      unit: item.unit || item.category || defaultUnit || 'Unit not set',
      linkedEventIds: group === 'scoutingReports' ? [] : linkedPracticeEventIds(item),
    }))

  const cards = [
    ...active(installs, 'installs'),
    ...active(scripts, 'practiceScripts'),
    ...active(reports, 'scoutingReports'),
  ]
  if (!Array.isArray(savedOrder) || !savedOrder.length) return cards

  const orderIndex = new Map(savedOrder.map((key, index) => [key, index]))
  const ordered = []
  const unpositioned = []
  for (const card of cards) {
    if (orderIndex.has(card.cardKey)) ordered.push(card)
    else unpositioned.push(card)
  }
  ordered.sort((left, right) => orderIndex.get(left.cardKey) - orderIndex.get(right.cardKey))
  // Surface newly created cards at the front so they are immediately visible on the board.
  return [...unpositioned, ...ordered]
}

/** Return the updated card-key order after dragging sourceKey onto targetKey. */
export function reorderGamePlanCards(cards, sourceKey, targetKey) {
  if (!sourceKey || !targetKey || sourceKey === targetKey) return cards.map((card) => card.cardKey)
  const keys = cards.map((card) => card.cardKey)
  const fromIndex = keys.indexOf(sourceKey)
  const toIndex = keys.indexOf(targetKey)
  if (fromIndex < 0 || toIndex < 0) return keys
  const next = [...keys]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

/** Return the updated card-key order after shifting cardKey by delta positions. */
export function moveGamePlanCard(cards, cardKey, delta) {
  const keys = cards.map((card) => card.cardKey)
  const fromIndex = keys.indexOf(cardKey)
  const toIndex = fromIndex + delta
  if (fromIndex < 0 || toIndex < 0 || toIndex >= keys.length || fromIndex === toIndex) return keys
  const next = [...keys]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}