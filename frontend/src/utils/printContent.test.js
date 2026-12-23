/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { appendPrintContentPages, printContentOptions } from './printContent.js'
import { defaultPrintOrientation, printFieldHeight } from './printLayout.js'
import { KICKING_PLAY_CATEGORIES } from './playGeometry.js'

const sheet = { width: 720, height: 960 }

test('elongated kicking fields default to portrait without changing standard or mixed selections', () => {
  for (const category of KICKING_PLAY_CATEGORIES) {
    assert.equal(defaultPrintOrientation([{ category }]), 'portrait')
  }
  for (const category of ['Offense', 'Defense', 'PAT/FG', 'PAT/FG Block']) {
    assert.equal(defaultPrintOrientation([{ category }]), 'landscape')
  }
  assert.equal(defaultPrintOrientation([{ category: 'Kickoff' }, { category: 'Offense' }]), 'landscape')
  assert.equal(defaultPrintOrientation([{ rowType: 'grouping' }, { category: 'Punt' }]), 'portrait')
  assert.equal(defaultPrintOrientation([]), 'landscape')
})

test('single elongated fields use the available portrait height on each paper size', () => {
  for (const height of [960, 1248, 1026.24]) {
    for (const category of KICKING_PLAY_CATEGORIES) {
      assert.equal(printFieldHeight({ ...sheet, height }, 'portrait', 1, true, { category }), height - 60)
      assert.equal(printFieldHeight({ ...sheet, height }, 'portrait', 1, false, { category }), height - 28)
    }
  }
})

test('standard fields and multi-play layouts retain their height budgets', () => {
  assert.equal(printFieldHeight(sheet, 'portrait', 1, true, { category: 'Offense' }), 420)
  assert.equal(printFieldHeight(sheet, 'landscape', 1, true, { category: 'Kickoff' }), 640)
  assert.equal(printFieldHeight(sheet, 'portrait', 2, true, { category: 'Kickoff' }), 418)
  assert.equal(printFieldHeight(sheet, 'portrait', 4, true, { category: 'Kickoff' }), 188)
})

test('scouting reports expose tendency printing instead of player assignment printing', () => {
  const report = {
    kind: 'scoutPlay',
    unit: 'Offense',
    markers: [{ id: 'player', team: 'offense', assignment: 'Block the edge' }],
    scoutingTendencies: [{ id: 'formation-1', tendency: 'Trips Right', notes: 'Run strength' }],
  }
  assert.deepEqual(printContentOptions([report]), { hasAssignments: false, hasTendencies: true })
  assert.deepEqual(appendPrintContentPages([{ type: 'plays', plays: [report] }], null, {
    includeAssignments: true,
    includeTendencies: true,
    sheet,
  }).map((page) => page.type), ['plays', 'tendencies'])
})

test('normal and practice-script plays expose assignment printing after the graphic', () => {
  const play = {
    kind: 'play',
    parentCategory: 'Offense',
    markers: [{ id: 'player', team: 'offense', label: 'X', assignment: 'Block the edge' }],
  }
  assert.deepEqual(printContentOptions([play]), { hasAssignments: true, hasTendencies: false })
  assert.deepEqual(appendPrintContentPages([{ type: 'plays', plays: [play] }], null, {
    includeAssignments: true,
    includeTendencies: true,
    sheet,
  }).map((page) => page.type), ['plays', 'assignments'])
})

test('scouting report collections are classified even when records omit a kind', () => {
  const report = { entityType: 'scoutPlays', scoutingTendencies: [{ tendency: 'Cover 3', notes: '' }] }
  assert.deepEqual(printContentOptions([report], { kind: 'gamePlan' }), { hasAssignments: false, hasTendencies: true })
})
