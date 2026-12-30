/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
export const DEFAULT_PRACTICE_PERIOD_COUNT = 10

export const createEmptyPracticeActivity = () => ({ id: crypto.randomUUID(), name: '', group: 'Team', coach: '' })

export const createEmptyPracticePeriod = (startTime = '', duration = '', name = '') => ({
  id: crypto.randomUUID(),
  name,
  startTime,
  duration,
  groupBreakdown: 'No',
  practiceScriptId: '',
  activities: [createEmptyPracticeActivity()],
})

const parsePracticeClockTime = (value) => /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value || '')

// Format a 24-hour clock value for display in the practice sheet.
export function practiceSheetTimeLabel(value) {
  const match = parsePracticeClockTime(value)
  return match ? new Date(2000, 0, 1, Number(match[1]), Number(match[2])).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : value || ''
}

// Format the event date for the practice sheet header.
export function practiceSheetDateLabel(value) {
  return value ? new Date(`${value}T00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : 'Date not set'
}

// Use the event start time or the standard afternoon practice start.
export function defaultPracticePeriodStart(value) {
  const match = parsePracticeClockTime(value)
  return match ? `${match[1]}:${match[2]}` : '15:30'
}

export const PRACTICE_PLAN_GRID_COLUMNS = [
  { key: 'start', header: 'Start' },
  { key: 'minutes', header: 'Minutes' },
  { key: 'period', header: 'Period' },
  {
    key: 'activities',
    header: 'Activities',
    render: (groups) => (
      <div className="practice-grid-activities">
        {groups.length ? (
          <div className="practice-grid-activity-list">
            {groups.map(({ group, activities }) => (
              <div className="practice-grid-activity-group" key={group}>
                <span className="practice-grid-activity-group-label">{group}</span>
                <div className="practice-grid-activity-items">
                  {activities.map((activity, index) => (
                    <div className="practice-grid-activity-item" key={`${activity.name}-${index}`}>
                      <span className="practice-grid-activity-name">{activity.name}</span>
                      {activity.coach && <span className="practice-grid-activity-coach">Coach {activity.coach}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <span className="practice-grid-activity-empty">—</span>
        )}
      </div>
    ),
  },
  { key: 'practiceScript', header: 'Practice Script', render: (value) => value || '—' },
]

export function reorderPracticeSheetAttachments(playbookIds, draggedId, targetId) {
  const sourceIndex = playbookIds.indexOf(draggedId)
  const targetIndex = playbookIds.indexOf(targetId)
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return playbookIds
  const reordered = [...playbookIds]
  reordered.splice(sourceIndex, 1)
  reordered.splice(reordered.indexOf(targetId), 0, draggedId)
  return reordered
}

// Normalize a period's group breakdown to the supported Yes or No values.
export function practicePeriodGroupBreakdown(period = {}) {
  return period.groupBreakdown === 'Yes' ? 'Yes' : 'No'
}

// Return true when a pre-exploded or cleared period row has no user-entered content.
export function isPracticePeriodBlank(period = {}) {
  const hasDuration = String(period.duration ?? '').trim() !== ''
  const hasName = Boolean(period.name?.trim())
  const hasGroupBreakdown = practicePeriodGroupBreakdown(period) === 'Yes'
  const hasPracticeScript = Boolean(period.practiceScriptId)
  const hasActivityContent = (period.activities || []).some(
    (activity) => Boolean(activity.name?.trim() || activity.coach?.trim() || (activity.group && activity.group !== 'Team'))
  )
  return !hasDuration && !hasName && !hasGroupBreakdown && !hasPracticeScript && !hasActivityContent
}

// Pre-explode empty rows so coaches have at least targetCount period lines ready to fill.
export function expandPracticePeriods(periods = [], defaultStartTime = '', targetCount = DEFAULT_PRACTICE_PERIOD_COUNT) {
  const next = periods.map((period) => ({ ...period }))
  while (next.length < targetCount) {
    const previous = next[next.length - 1]
    const startTime = next.length === 0
      ? defaultPracticePeriodStart(defaultStartTime)
      : practicePeriodEndTime(previous?.startTime, previous?.duration)
    next.push(createEmptyPracticePeriod(startTime))
  }
  return next
}

// Return the end time of a period, or an empty string when its timing is invalid.
export function practicePeriodEndTime(startTime, duration) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startTime || '')
  const minutes = Number(duration)
  if (!match || !Number.isInteger(minutes) || minutes < 1) return ''
  // Modulo keeps periods that cross midnight within the 24-hour clock.
  const total = (Number(match[1]) * 60 + Number(match[2]) + minutes) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

// Recalculate each period's start time from its predecessor, beginning at fromIndex.
export function cascadePracticePeriodStarts(periods, fromIndex = 1) {
  const next = periods.map((period) => ({ ...period }))
  // Keep the first period as the schedule anchor; derive each following start from its predecessor.
  for (let index = Math.max(1, fromIndex); index < next.length; index += 1) {
    next[index].startTime = practicePeriodEndTime(next[index - 1].startTime, next[index - 1].duration)
  }
  return next
}

// Move a period, preserve the schedule's first start time, and recalculate later starts.
export function reorderPracticePeriods(periods, fromIndex, toIndex) {
  if (fromIndex < 0 || fromIndex >= periods.length || toIndex < 0 || toIndex >= periods.length || fromIndex === toIndex) return periods
  const firstStartTime = periods[0]?.startTime || ''
  const reordered = [...periods]
  const [period] = reordered.splice(fromIndex, 1)
  reordered.splice(toIndex, 0, period)
  // Moving periods changes their sequence, so preserve the schedule anchor and recalculate later starts.
  if (reordered.length) reordered[0] = { ...reordered[0], startTime: firstStartTime }
  return cascadePracticePeriodStarts(reordered)
}

// Group activities by unit and order supported groups before custom groups.
export function groupPracticeActivities(activities = [], groupSuggestions = []) {
  const grouped = new Map()
  activities.forEach((activity) => {
    const group = activity.group || 'Team'
    if (!grouped.has(group)) grouped.set(group, [])
    grouped.get(group).push({ name: activity.name || 'Unnamed', coach: activity.coach || '' })
  })
  return [...grouped]
    .sort(([left], [right]) => {
      const leftOrder = groupSuggestions.indexOf(left)
      const rightOrder = groupSuggestions.indexOf(right)
      if (leftOrder < 0 && rightOrder < 0) return left.localeCompare(right)
      if (leftOrder < 0) return 1
      if (rightOrder < 0) return -1
      return leftOrder - rightOrder
    })
    .map(([group, items]) => ({ group, activities: items }))
}

// Convert grouped activities into a compact, printable text summary.
export function summarizePracticeActivities(activities = [], groupSuggestions = []) {
  return groupPracticeActivities(activities, groupSuggestions)
    .map(({ group, activities: items }) => `${group}: ${items.map(({ name, coach }) => `${name}${coach ? ` (${coach})` : ''}`).join(', ')}`)
    .join('\n') || '—'
}

// Map practice periods and linked scripts into rows for the plan grid.
export function practicePlanGridRows(periods = [], scripts = [], groupSuggestions = []) {
  return periods.map((period, periodIndex) => ({
    id: period.id || String(periodIndex),
    period: period.name || `Period ${periodIndex + 1}`,
    start: period.startTime || '',
    minutes: period.duration || '',
    activities: groupPracticeActivities(period.activities || [], groupSuggestions),
    practiceScript: scripts.find((script) => script.id === period.practiceScriptId)?.name || '',
  }))
}
