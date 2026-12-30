/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { assignmentPlayers, assignmentPrintPages } from './playerAssignments.js'

/** Classify scouting reports across current and legacy record shapes. */
export function isScoutingReport(item, collection) {
  return item?.kind === 'scoutPlay' || item?.entityType === 'scoutPlays' || collection?.kind === 'gamePlan'
}

/** Keep only populated tendency rows for the print view. */
export function scoutingTendenciesForPrint(item) {
  return Array.isArray(item?.scoutingTendencies)
    ? item.scoutingTendencies.filter((row) => row && (
      (typeof row.tendency === 'string' && row.tendency.trim())
      || (typeof row.notes === 'string' && row.notes.trim())
    ))
    : []
}

/** Determine which optional assignment and tendency sections have content. */
export function printContentOptions(items, collection) {
  /** Resolve the category used to select assignment players. */
  const assignmentsCategory = (item) => item.parentCategory || item.unit || collection?.category
  return {
    hasAssignments: items.some((item) => (
      !isScoutingReport(item, collection)
      && assignmentPlayers(item.markers, assignmentsCategory(item))
        .some((marker) => typeof marker.assignment === 'string' && marker.assignment.trim())
    )),
    hasTendencies: items.some((item) => (
      isScoutingReport(item, collection) && scoutingTendenciesForPrint(item).length > 0
    )),
  }
}

/** Append requested assignment and tendency pages after each play page. */
export function appendPrintContentPages(pages, collection, { includeAssignments, includeTendencies, sheet }) {
  /** Resolve the category used to select assignment players. */
  const assignmentsCategory = (item) => item.parentCategory || item.unit || collection?.category
  return pages.flatMap((page) => {
    if (page.type !== 'plays') return [page]
    const additionalPages = page.plays.flatMap((item) => [
      ...(!isScoutingReport(item, collection) && includeAssignments
        ? assignmentPrintPages(item.markers, assignmentsCategory(item), sheet).map((rows) => ({ type: 'assignments', play: item, rows }))
        : []),
      ...(isScoutingReport(item, collection) && includeTendencies && scoutingTendenciesForPrint(item).length
        ? [{ type: 'tendencies', play: item, rows: scoutingTendenciesForPrint(item) }]
        : []),
    ])
    return [page, ...additionalPages]
  })
}
