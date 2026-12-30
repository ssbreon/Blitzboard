/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyPlayer, exportRosterCsv, initialRosterMapping, parseRosterCsv, ROSTER_FIELDS, rosterCandidates, rosterErrors } from './rosterCsv.js'

test('canonical CSV round trips quoted fields, email, zeros, and independent positions', () => {
  const rows = [
    { ...emptyPlayer(), first_name: 'Jane, Jr.', last_name: 'Doe', email: 'jane@example.com', jersey_number: '00', offensive_position: 'QB', defensive_position: 'DB' },
    { ...emptyPlayer(), first_name: 'Alex', last_name: 'Smith', defensive_position: 'LB' },
  ]
  const csv = exportRosterCsv(rows)
  const parsed = parseRosterCsv(`\ufeff${csv}`)
  assert.deepEqual(parsed.headers, ROSTER_FIELDS.map(([key]) => key))
  assert.deepEqual(parsed.rows.map(({ cells }) => cells), rows.map((row) => ROSTER_FIELDS.map(([key]) => row[key])))
  assert.deepEqual(rosterErrors(rows[0]), [])
  assert.deepEqual(rosterErrors(rows[1]), [])
  assert.match(rosterErrors({ ...rows[0], email: 'invalid' }).join(), /email/i)
  assert.match(rosterErrors({ ...rows[0], first_name: ' ' }).join(), /first name/i)
})

test('generic mapping leaves ambiguous columns unmapped and matching ignores jersey numbers', () => {
  const mapping = initialRosterMapping(['First', 'Last', 'Email Address', 'Jersey #', 'Pos', 'Class'])
  assert.equal(mapping.first_name, 0)
  assert.equal(mapping.email, 2)
  assert.equal(mapping.jersey_number, 3)
  assert.equal(mapping.offensive_position, -1)
  assert.equal(mapping.graduation_year, -1)
  const player = { ...emptyPlayer(), first_name: 'A', last_name: 'B', jersey_number: '00' }
  assert.equal(rosterCandidates(player, [{ ...player, first_name: 'Other' }]).length, 0)
  assert.equal(rosterCandidates(player, [{ ...player, jersey_number: '2' }]).length, 1)
  assert.throws(() => parseRosterCsv('first_name,last_name\n"unterminated'), /CSV row/)
})