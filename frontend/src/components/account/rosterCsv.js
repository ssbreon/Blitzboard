/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import Papa from 'papaparse'

export const ROSTER_FIELDS = [
  ['player_id', 'Player ID'], ['first_name', 'First name'], ['last_name', 'Last name'],
  ['email', 'Email'], ['jersey_number', 'Jersey number'], ['offensive_position', 'Offense'],
  ['defensive_position', 'Defense'], ['grade', 'Grade'], ['graduation_year', 'Graduation year'],
  ['height', 'Height'], ['weight', 'Weight'], ['status', 'Status'],
]

/** Create a blank player record with all supported roster fields. */
export const emptyPlayer = () => Object.fromEntries(ROSTER_FIELDS.map(([key]) => [key, '']))

/** Parse roster CSV data and retain the original row numbers. */
export function parseRosterCsv(text) {
  const parsed = Papa.parse(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' })
  if (parsed.errors.length) throw new Error(`CSV row ${(parsed.errors[0].row ?? 0) + 1}: ${parsed.errors[0].message}`)
  if (!parsed.data.length || !parsed.data[0].some((header) => header.trim())) throw new Error('CSV must have a header row')
  return { headers: parsed.data[0], rows: parsed.data.slice(1).map((cells, index) => ({ cells, rowNumber: index + 2 })) }
}

/** Match CSV headers and recognized aliases to roster fields. */
export function initialRosterMapping(headers) {
  const aliases = { first: 'first_name', last: 'last_name', 'email address': 'email', 'jersey #': 'jersey_number' }
  return Object.fromEntries(ROSTER_FIELDS.map(([key]) => [key, headers.findIndex((header) => {
    const name = header.trim().toLowerCase()
    return name === key || aliases[name] === key
  })]))
}

/** Return validation errors for an imported player record. */
export function rosterErrors(player) {
  const errors = []
  if (!player.first_name?.trim()) errors.push('First name is required')
  if (!player.last_name?.trim()) errors.push('Last name is required')
  if (player.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(player.email.trim())) errors.push('Invalid email')
  if (player.grade && !/^\d+$/.test(player.grade.trim())) errors.push('Grade must be a number')
  if (player.graduation_year && !/^\d{4}$/.test(player.graduation_year.trim())) errors.push('Graduation year must be four digits')
  if (player.weight && (!Number.isFinite(Number(player.weight)) || Number(player.weight) <= 0 || Number(player.weight) >= 2000)) errors.push('Weight must be a positive number')
  if (ROSTER_FIELDS.some(([key]) => (player[key] || '').length > 254)) errors.push('Fields must be at most 254 characters')
  return errors
}

/** Serialize roster records using the canonical field order. */
export function exportRosterCsv(rows) {
  return Papa.unparse({ fields: ROSTER_FIELDS.map(([key]) => key), data: rows.map((row) => ROSTER_FIELDS.map(([key]) => row[key] || '')) }, { newline: '\r\n' })
}

/** Find existing roster entries matching a player ID or full name. */
export function rosterCandidates(player, roster) {
  return roster.filter((item) => (player.player_id && item.player_id && player.player_id === item.player_id)
    || (player.first_name.trim() && player.last_name.trim() && player.first_name.trim().toLowerCase() === item.first_name.trim().toLowerCase() && player.last_name.trim().toLowerCase() === item.last_name.trim().toLowerCase()))
}