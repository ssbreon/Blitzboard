/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
export const ScheduleView = Object.freeze({ WEEK: 'week', MONTH: 'month', QUARTER: 'quarter', YEAR: 'year' })
export const SIMPLE_SCHEDULE_EVENT_TYPES = Object.freeze(['Film Review', 'Team Meal', 'Team Meeting', 'Scrimmage', '7v7', 'Other'])

/** Return whether an event type uses the simple attendance-only detail view. */
export const isSimpleScheduleEvent = (eventType) => SIMPLE_SCHEDULE_EVENT_TYPES.includes(eventType)
/** Pad a date component to two digits. */
const pad = (value) => String(value).padStart(2, '0')
/** Format a local date as a calendar key. */
const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** Copy only the supported fields when duplicating a schedule event. */
export function duplicateScheduleEventPayload(event, name) {
  return {
    name,
    eventType: event.eventType,
    eventDate: event.eventDate,
    startTime: event.startTime || '',
    endTime: event.endTime || '',
    location: event.location || '',
    notes: event.notes || '',
    ...(event.eventType === 'Practice' && event.dress ? { dress: event.dress } : {}),
    ...((event.eventType === 'Scrimmage' || event.eventType === '7v7') && event.opponent ? { opponent: event.opponent } : {}),
    ...(event.gamePlanIds?.length ? { gamePlanIds: [...event.gamePlanIds] } : {}),
    ...(event.eventType === 'Practice' && event.practiceSheet ? { practiceSheet: structuredClone(event.practiceSheet) } : {}),
    ...(event.eventType === 'Board Bus' && event.busSeats ? { busSeats: structuredClone(event.busSeats) } : {}),
  }
}

/** Return the inclusive date window used to find games related to a practice. */
export function practiceGamePlanRange(practiceDate) {
  const firstGameDate = new Date(`${practiceDate}T00:00:00Z`)
  const lastGameDate = new Date(firstGameDate)
  lastGameDate.setUTCDate(lastGameDate.getUTCDate() + 7)
  return {
    start: firstGameDate.toISOString().slice(0, 10),
    end: lastGameDate.toISOString().slice(0, 10),
  }
}

/** Filter to active games scheduled between a practice and the following week. */
export function practiceGamePlans(practiceDate, gamePlans) {
  const { end } = practiceGamePlanRange(practiceDate)
  return gamePlans
    .filter((game) => game.gameDate >= practiceDate && game.gameDate <= end && game.recordStatus !== 'Archived')
}

/** Select a related game automatically only when the choice is unambiguous. */
export function defaultRelatedGameId(games) {
  return games.length === 1 ? games[0].id : ''
}

/** Build the dates shown in a week or month calendar grid. */
export function buildCalendarDays(date, mode) {
  if (mode === ScheduleView.WEEK) {
    const first = new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay())
    return Array.from({ length: 7 }, (_, index) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + index))
  }
  const first = new Date(date.getFullYear(), date.getMonth(), 1)
  const start = new Date(first.getFullYear(), first.getMonth(), -first.getDay() + 1)
  const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  const weekCount = Math.ceil((first.getDay() + daysInMonth) / 7)
  return Array.from({ length: weekCount * 7 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index))
}

/** Resolve the months represented by a calendar view. */
export function scheduleMonths(date, mode) {
  const year = date.getFullYear()
  const month = date.getMonth()
  return mode === ScheduleView.YEAR
    ? Array.from({ length: 12 }, (_, index) => new Date(year, index, 1))
    : (mode === ScheduleView.QUARTER ? [-1, 0, 1] : [0]).map((offset) => new Date(year, month + offset, 1))
}

/** Return the date bounds for the selected schedule period. */
export function schedulePeriod(date, mode) {
  if (mode === ScheduleView.WEEK) {
    const days = buildCalendarDays(date, mode)
    return { start: dateKey(days[0]), end: dateKey(days[6]) }
  }
  const months = scheduleMonths(date, mode)
  const last = months[months.length - 1]
  return { start: dateKey(months[0]), end: dateKey(new Date(last.getFullYear(), last.getMonth() + 1, 0)) }
}

/** Expand calendar loads to include adjacent days visible in the grid. */
export function scheduleLoadPeriod(date, mode, displayMode) {
  if (displayMode !== 'calendar' || mode === ScheduleView.WEEK || mode === ScheduleView.YEAR) return schedulePeriod(date, mode)
  const months = scheduleMonths(date, mode)
  const firstDays = buildCalendarDays(months[0], 'month')
  const lastDays = buildCalendarDays(months[months.length - 1], 'month')
  return { start: dateKey(firstDays[0]), end: dateKey(lastDays[lastDays.length - 1]) }
}

/** Move the selected schedule date by one view-sized interval. */
export function shiftScheduleDate(date, mode, direction) {
  if (mode === ScheduleView.WEEK) return new Date(date.getFullYear(), date.getMonth(), date.getDate() + direction * 7)
  if (mode === ScheduleView.YEAR) return new Date(date.getFullYear() + direction, date.getMonth(), 1)
  return new Date(date.getFullYear(), date.getMonth() + direction, 1)
}