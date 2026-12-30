/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { appendSimulatorRule, appliedSimulatorRules, assignmentMarkerLabel, assignmentPanelPosition, assignmentPlayers, assignmentPopoverPlayers, assignmentPrintPages, assignmentTeam, parseSimulatorRules, removeSimulatorRule, simulatorRulesForContext, updatePlayerAlignment, updatePlayerAssignment, updatePlayerSimulatorRules } from './playerAssignments.js'

const markers = [
  { id: 'receiver', label: 'X', team: 'offense', x: 10, y: 50 },
  { id: 'corner-left', label: 'C', team: 'defense' },
  { id: 'corner-right', label: 'C', team: 'defense' },
  { id: 'legacy', label: 'Q' },
]

test('assignment labels use the original position when the field label is hidden', () => {
  const marker = { id: 'lineman', label: '', originalLabel: 'LT', team: 'offense', assignment: 'Block' }
  assert.equal(assignmentMarkerLabel(marker, 0), 'LT')
  assert.equal(assignmentMarkerLabel({ ...marker, label: 'T' }, 0), 'T')
  assert.equal(assignmentMarkerLabel({ label: '' }, 1), 'Player 2')
  assert.equal(assignmentPrintPages([marker], 'Offense', { width: 720, height: 960 })[0][0].label, 'LT')
  assert.equal(simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: marker }).role, 'OL')
})

test('floating assignment panels stay within the viewport after dragging or resizing', () => {
  const panel = { width: 560, height: 480 }
  const viewport = { width: 1440, height: 900 }
  assert.deepEqual(assignmentPanelPosition({ x: -100, y: -50 }, panel, viewport), { x: 12, y: 12 })
  assert.deepEqual(assignmentPanelPosition({ x: 2000, y: 2000 }, panel, viewport), { x: 868, y: 408 })
  assert.deepEqual(assignmentPanelPosition({ x: 300, y: 100 }, panel, viewport), { x: 300, y: 100 })
  assert.deepEqual(assignmentPanelPosition({ x: 2000, y: 2000 }, { width: 288, height: 400 }, { width: 312, height: 500 }), { x: 12, y: 88 })
})

test('assignment rows follow the parent collection side, including legacy offense markers', () => {
  assert.deepEqual(assignmentPlayers(markers, 'Offense').map((marker) => marker.id), ['receiver', 'legacy'])
  assert.deepEqual(assignmentPlayers(markers, 'Defense').map((marker) => marker.id), ['corner-left', 'corner-right'])
  assert.deepEqual(assignmentPlayers(markers, 'Special Teams'), [])
  assert.deepEqual(assignmentPlayers(markers, 'Special Teams', 'Offense on Top').map((marker) => marker.id), ['corner-left', 'corner-right'])
  assert.deepEqual(assignmentPlayers(markers, 'Special Teams', 'Offense on bottom').map((marker) => marker.id), ['receiver', 'legacy'])
  assert.deepEqual(assignmentPlayers(markers, undefined), [])
  assert.deepEqual(assignmentPlayers(undefined, 'Offense'), [])
  assert.equal(assignmentTeam('Special Teams'), null)
  assert.equal(assignmentTeam('Special Teams', 'Offense on Top'), 'defense')
  assert.equal(assignmentTeam('Special Teams', 'Offense on bottom'), 'offense')
  assert.deepEqual(assignmentPopoverPlayers(markers, 'Offense').map((marker) => marker.id), ['receiver', 'legacy', 'corner-left', 'corner-right'])
  assert.deepEqual(assignmentPopoverPlayers(markers, 'Defense').map((marker) => marker.id), ['corner-left', 'corner-right', 'receiver', 'legacy'])
})

test('assignments follow marker IDs without changing labels, coordinates or other players', () => {
  const updated = updatePlayerAssignment(markers, 'corner-right', 'Deep third\nRead the quarterback')
  assert.equal(updated[1].assignment, undefined)
  assert.equal(updated[2].assignment, 'Deep third\nRead the quarterback')
  assert.equal(markers[2].assignment, undefined)
  assert.equal(updated[0], markers[0])
  assert.equal(updated[2].label, 'C')
  const reloaded = JSON.parse(JSON.stringify({ markers: updated, showAssignments: false }))
  assert.equal(reloaded.markers[2].assignment, updated[2].assignment)
  assert.equal(reloaded.showAssignments, false)
  const cleared = updatePlayerAssignment(updated, 'corner-right', '')
  assert.equal(Object.hasOwn(cleared[2], 'assignment'), false)
})

test('alignment notes follow marker IDs and clear without changing other marker data', () => {
  const updated = updatePlayerAlignment(markers, 'corner-right', 'Outside shade')
  assert.equal(updated[1].alignment, undefined)
  assert.equal(updated[2].alignment, 'Outside shade')
  assert.equal(markers[2].alignment, undefined)
  assert.equal(updated[0], markers[0])
  assert.equal(updated[2].assignment, undefined)
  const cleared = updatePlayerAlignment(updated, 'corner-right', '')
  assert.equal(Object.hasOwn(cleared[2], 'alignment'), false)
})

test('simulator rules follow marker IDs and parse trigger/action/params directives', () => {
  const lbRules = [
    '# Linebacker read/fit rules',
    'READ_RUN_PASS__READ_STEP_FOOTWORK',
    'VS_RUN__FIT_INSIDE_OUT_TACKLE|GAP=B|KEY=RB',
    'VS_PASS__UNDERNEATH_PASS_DROP',
  ].join('\n')
  const updated = updatePlayerSimulatorRules(markers, 'corner-right', lbRules)
  assert.equal(updated[2].simulatorRules, lbRules)
  assert.equal(markers[2].simulatorRules, undefined)
  assert.deepEqual(parseSimulatorRules(lbRules), [
    { trigger: 'DEF_READ_RUN_PASS', action: 'READ_STEP_FOOTWORK', params: {}, raw: 'READ_RUN_PASS__READ_STEP_FOOTWORK' },
    { trigger: 'DEF_VS_RUN', action: 'FIT_INSIDE_OUT_TACKLE', params: { GAP: 'B', KEY: 'RB' }, raw: 'VS_RUN__FIT_INSIDE_OUT_TACKLE|GAP=B|KEY=RB' },
    { trigger: 'DEF_VS_PASS', action: 'UNDERNEATH_PASS_DROP', params: {}, raw: 'VS_PASS__UNDERNEATH_PASS_DROP' },
  ])
  assert.deepEqual(parseSimulatorRules([
    'SNAP_BALL',
    'OFF_BLOCK__ZONE_BLOCK_RIGHT',
    'STALK_BLOCK',
    'BOX',
    'SPILL',
    'DEF_BLOCK_DESTRUCT__DENT',
    'POWER_STEP_FOOTWORK',
    'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H',
    'OFF_QB_READ__TIMED_PASS|TARGET=Z|SECONDS=1.5',
    'LOOK_FOR_PASS_AFTER_SECONDS|SECONDS=1.2',
    'KICK_FIELD_GOAL',
    'ST_KICK__KICKOFF|trajectory=high',
    'ST_KICK__KICKOFF|trajectory=low',
    'ST_KICK__PUNT|hangtime=4',
    'ST_RETURN_KICK',
    'PRE_SNAP__FG_HOLDER_STANCE',
  ].join('\n')), [
    { trigger: 'OFF_SNAP', action: 'SNAP_BALL', params: {}, raw: 'SNAP_BALL' },
    { trigger: 'OFF_BLOCK', action: 'ZONE_BLOCK_RIGHT', params: {}, raw: 'OFF_BLOCK__ZONE_BLOCK_RIGHT' },
    { trigger: 'OFF_BLOCK', action: 'STALK_BLOCK', params: {}, raw: 'STALK_BLOCK' },
    { trigger: 'DEF_BLOCK_DESTRUCT', action: 'BOX', params: {}, raw: 'BOX' },
    { trigger: 'DEF_BLOCK_DESTRUCT', action: 'SPILL', params: {}, raw: 'SPILL' },
    { trigger: 'DEF_BLOCK_DESTRUCT', action: 'DENT', params: {}, raw: 'DEF_BLOCK_DESTRUCT__DENT' },
    { trigger: 'DEF_READ_RUN_PASS', action: 'POWER_STEP_FOOTWORK', params: {}, raw: 'POWER_STEP_FOOTWORK' },
    { trigger: 'OFF_QB_READ', action: 'PASS_PROGRESSION', params: { ORDER: 'Z,Y,X,H' }, raw: 'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H' },
    { trigger: 'OFF_QB_READ', action: 'TIMED_PASS', params: { TARGET: 'Z', SECONDS: '1.5' }, raw: 'OFF_QB_READ__TIMED_PASS|TARGET=Z|SECONDS=1.5' },
    { trigger: 'OFF_QB_READ', action: 'LOOK_FOR_PASS_AFTER_SECONDS', params: { SECONDS: '1.2' }, raw: 'LOOK_FOR_PASS_AFTER_SECONDS|SECONDS=1.2' },
    { trigger: 'ST_KICK', action: 'KICK_FIELD_GOAL', params: {}, raw: 'KICK_FIELD_GOAL' },
    { trigger: 'ST_KICK', action: 'KICKOFF', params: { TRAJECTORY: 'high' }, raw: 'ST_KICK__KICKOFF|trajectory=high' },
    { trigger: 'ST_KICK', action: 'KICKOFF', params: { TRAJECTORY: 'low' }, raw: 'ST_KICK__KICKOFF|trajectory=low' },
    { trigger: 'ST_KICK', action: 'PUNT', params: { HANGTIME: '4' }, raw: 'ST_KICK__PUNT|hangtime=4' },
    { trigger: 'ST_RETURN', action: 'RETURN_KICK', params: {}, raw: 'ST_RETURN_KICK' },
    { trigger: 'PRE_SNAP', action: 'FG_HOLDER_STANCE', params: {}, raw: 'PRE_SNAP__FG_HOLDER_STANCE' },
  ])
  assert.deepEqual(parseSimulatorRules('CUSTOM_NOTE'), [
    { trigger: 'CUSTOM', action: 'CUSTOM_NOTE', params: {}, raw: 'CUSTOM_NOTE' },
  ])
  assert.deepEqual(parseSimulatorRules(''), [])
  const cleared = updatePlayerSimulatorRules(updated, 'corner-right', '')
  assert.equal(Object.hasOwn(cleared[2], 'simulatorRules'), false)
})

test('simulatorRulesForContext filters by unit and player position and appendSimulatorRule avoids duplicates', () => {
  const qb = simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'QB' } })
  assert.equal(qb.unit, 'offense')
  assert.equal(qb.role, 'QB')
  assert.ok(qb.rules.some((r) => r.rule.includes('PASS_PROGRESSION')))
  assert.ok(!qb.rules.some((r) => r.unit === 'defense'))

  const wr = simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'X' } })
  assert.equal(wr.unit, 'offense')
  assert.equal(wr.role, 'WR')
  assert.ok(wr.rules.some((r) => r.rule === 'OFF_BLOCK__STALK_BLOCK'))

  const mlb = simulatorRulesForContext({ parentCategory: 'Defense', selectedMarker: { label: 'MLB' } })
  assert.equal(mlb.unit, 'defense')
  assert.equal(mlb.role, 'LB')
  assert.ok(mlb.rules.some((r) => r.rule.includes('HOOK_CURL_ZONE')))
  assert.ok(!mlb.rules.some((r) => r.unit === 'offense'))

  const opposingCb = simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'CB', team: 'defense' } })
  assert.equal(opposingCb.unit, 'defense')
  assert.equal(opposingCb.role, 'DB')
  assert.ok(opposingCb.rules.some((r) => r.rule.includes('MAN_COVERAGE_TRAIL')))

  const punter = simulatorRulesForContext({ parentCategory: 'Special Teams', selectedMarker: { label: 'P' } })
  assert.equal(punter.unit, 'specialTeams')
  assert.equal(punter.role, 'P')
  assert.ok(punter.rules.some((r) => r.rule === 'ST_KICK__PUNT|HANGTIME=4'))
  assert.ok(punter.rules.some((r) => r.rule === 'PRE_SNAP__ATHLETIC_STANCE'))

  const first = appendSimulatorRule('', 'OFF_SNAP__RECEIVE_SNAP')
  assert.equal(first, 'OFF_SNAP__RECEIVE_SNAP')
  const second = appendSimulatorRule(first, 'OFF_BACKFIELD__HANDOFF_BALL')
  assert.equal(second, 'OFF_SNAP__RECEIVE_SNAP\nOFF_BACKFIELD__HANDOFF_BALL')
  assert.equal(appendSimulatorRule(second, 'OFF_BACKFIELD__HANDOFF_BALL'), second)
})

test('defensive cheat sheet groups positions and excludes rules outside each group', () => {
  const groups = [
    {
      role: 'LB', labels: ['S', 'M', 'W', 'J', 'MLB'], included: 'DEF_READ_RUN_PASS__READ_STEP_FOOTWORK',
      excluded: ['DEF_READ_RUN_PASS__READPEDAL_FOOTWORK', 'DEF_READ_RUN_PASS__PRESS_MAN_FOOTWORK', 'DEF_VS_PASS__DEEP_THIRD_ZONE|DEPTH=22', 'DEF_VS_PASS__DEEP_HALF_ZONE|SIDE=FIELD|DEPTH=18'],
    },
    {
      role: 'DB', labels: ['C', 'CB', 'FS', 'SS'], included: 'DEF_VS_PASS__DEEP_THIRD_ZONE|DEPTH=22',
      excluded: ['PRE_SNAP__LINEMAN_STANCE', 'DEF_READ_RUN_PASS__POWER_STEP_FOOTWORK', 'DEF_BLOCK_DESTRUCT__BOX', 'DEF_BLOCK_DESTRUCT__SPILL', 'DEF_BLOCK_DESTRUCT__DENT', 'DEF_VS_RUN__SCRAPE_EXCHANGE', 'DEF_VS_PASS__RUSH_CONTAIN', 'DEF_VS_PASS__PASS_RUSH_SPEED'],
    },
    {
      role: 'DL', labels: ['E', 'DE', 'T', 'DT'], included: 'DEF_READ_RUN_PASS__POWER_STEP_FOOTWORK',
      excluded: ['DEF_READ_RUN_PASS__READPEDAL_FOOTWORK', 'DEF_READ_RUN_PASS__READ_STEP_FOOTWORK', 'DEF_READ_RUN_PASS__PRESS_MAN_FOOTWORK', 'DEF_READ_RUN_PASS__ZONE_SHUFFLE_FOOTWORK', 'DEF_VS_RUN__SCRAPE_EXCHANGE', 'DEF_VS_PASS__UNDERNEATH_PASS_DROP|PATH=DRAWN', 'DEF_VS_PASS__HOOK_CURL_ZONE|PATH=DRAWN', 'DEF_VS_PASS__FLAT_ZONE|SIDE=FIELD', 'DEF_VS_PASS__DEEP_HALF_ZONE|SIDE=FIELD|DEPTH=18', 'DEF_VS_PASS__DEEP_THIRD_ZONE|DEPTH=22', 'DEF_VS_PASS__MAN_COVERAGE_TRAIL|MAN=Z', 'DEF_VS_PASS__MAN_COVERAGE_DEEP|MAN=Z', 'DEF_VS_PASS__MAN_COVERAGE_PRESS'],
    },
  ]
  for (const { role, labels, included, excluded } of groups) {
    for (const label of labels) {
      const context = { parentCategory: 'Defense', selectedMarker: { label } }
      const filtered = simulatorRulesForContext(context)
      assert.equal(filtered.role, role, label)
      assert.ok(filtered.rules.some((entry) => entry.rule === included), label)
      for (const rule of excluded) assert.ok(!filtered.rules.some((entry) => entry.rule === rule), `${label}: ${rule}`)
      const all = simulatorRulesForContext({ ...context, filterByPosition: false })
      for (const rule of excluded) assert.ok(all.rules.some((entry) => entry.rule === rule), `show all ${label}: ${rule}`)
    }
  }
  assert.equal(simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'C' } }).role, 'OL')
  assert.equal(simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'OC' } }).role, 'OL')
  assert.equal(simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'T' } }).role, 'OL')
  assert.equal(simulatorRulesForContext({ parentCategory: 'Special Teams', selectedMarker: { label: 'C', team: 'defense' } }).role, 'C')
})

test('offensive cheat sheet groups C into OL, filters OL/WR/QB rules, and combines OL+WR for Y/TE', () => {
  const olExcluded = [
    'PRE_SNAP__ATHLETIC_STANCE',
    'PRE_SNAP__LEFT_STANCE',
    'PRE_SNAP__RIGHT_STANCE',
    'PRE_SNAP__IDLE_STANCE',
    'OFF_SNAP__RECEIVE_SNAP',
    'OFF_BLOCK__STALK_BLOCK',
    'OFF_BACKFIELD__HANDOFF_BALL',
    'OFF_BACKFIELD__FAKE_HANDOFF',
    'OFF_BACKFIELD__FAKE_PASS',
    'OFF_BACKFIELD__TAKE_HANDOFF',
    'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H',
    'OFF_QB_READ__TIMED_PASS|TARGET=Z|SECONDS=1.5',
    'OFF_QB_READ__LOOK_FOR_PASS_AFTER_SECONDS|SECONDS=1.2',
    'OFF_QB_READ__LOOK_FOR_PASS_AFTER_CUT',
  ]
  const wrExcluded = [
    'PRE_SNAP__ATHLETIC_STANCE',
    'PRE_SNAP__LINEMAN_STANCE',
    'PRE_SNAP__IDLE_STANCE',
    'OFF_SNAP__SNAP_BALL',
    'OFF_SNAP__RECEIVE_SNAP',
    'OFF_BLOCK__ZONE_BLOCK_RIGHT',
    'OFF_BLOCK__ZONE_BLOCK_LEFT',
    'OFF_BLOCK__DOWN_BLOCK_RIGHT',
    'OFF_BLOCK__DOWN_BLOCK_LEFT',
    'OFF_BLOCK__REACH_BLOCK_RIGHT',
    'OFF_BLOCK__REACH_BLOCK_LEFT',
    'OFF_BLOCK__PASS_BLOCK',
    'OFF_BLOCK__SLIDE_PROTECT_RIGHT',
    'OFF_BLOCK__SLIDE_PROTECT_LEFT',
    'OFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE',
    'OFF_BLOCK__BLOCK_AND_RELEASE|SECONDS=0.9',
    'OFF_BACKFIELD__HANDOFF_BALL',
    'OFF_BACKFIELD__FAKE_HANDOFF',
    'OFF_BACKFIELD__FAKE_PASS',
    'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H',
    'OFF_QB_READ__TIMED_PASS|TARGET=Z|SECONDS=1.5',
  ]
  const qbExcluded = [
    'PRE_SNAP__LINEMAN_STANCE',
    'OFF_SNAP__SNAP_BALL',
    'OFF_BLOCK__ZONE_BLOCK_RIGHT',
    'OFF_BLOCK__ZONE_BLOCK_LEFT',
    'OFF_BLOCK__DOWN_BLOCK_RIGHT',
    'OFF_BLOCK__DOWN_BLOCK_LEFT',
    'OFF_BLOCK__REACH_BLOCK_RIGHT',
    'OFF_BLOCK__REACH_BLOCK_LEFT',
    'OFF_BLOCK__KICKOUT_BLOCK_RIGHT',
    'OFF_BLOCK__KICKOUT_BLOCK_LEFT',
    'OFF_BLOCK__ISO_BLOCK',
    'OFF_BLOCK__PASS_BLOCK',
    'OFF_BLOCK__SLIDE_PROTECT_RIGHT',
    'OFF_BLOCK__SLIDE_PROTECT_LEFT',
    'OFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE',
    'OFF_BLOCK__BLOCK_AND_RELEASE|SECONDS=0.9',
    'OFF_BLOCK__STALK_BLOCK',
    'OFF_BACKFIELD__TAKE_HANDOFF',
    'OFF_QB_READ__LOOK_FOR_PASS_AFTER_SECONDS|SECONDS=1.2',
    'OFF_QB_READ__LOOK_FOR_PASS_AFTER_CUT',
  ]

  const rbExcluded = [
    'PRE_SNAP__LINEMAN_STANCE',
    'OFF_SNAP__SNAP_BALL',
    'OFF_SNAP__RECEIVE_SNAP',
    'OFF_BLOCK__ZONE_BLOCK_RIGHT',
    'OFF_BLOCK__ZONE_BLOCK_LEFT',
    'OFF_BLOCK__DOWN_BLOCK_RIGHT',
    'OFF_BLOCK__DOWN_BLOCK_LEFT',
    'OFF_BLOCK__REACH_BLOCK_RIGHT',
    'OFF_BLOCK__REACH_BLOCK_LEFT',
    'OFF_BLOCK__SLIDE_PROTECT_RIGHT',
    'OFF_BLOCK__SLIDE_PROTECT_LEFT',
    'OFF_BACKFIELD__HANDOFF_BALL',
    'OFF_BACKFIELD__FAKE_HANDOFF',
    'OFF_BACKFIELD__FAKE_PASS',
    'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H',
    'OFF_QB_READ__TIMED_PASS|TARGET=Z|SECONDS=1.5',
  ]

  const groups = [
    {
      role: 'OL',
      labels: ['C', 'OC', 'LT', 'LG', 'RG', 'RT', 'OL'],
      included: ['PRE_SNAP__LINEMAN_STANCE', 'OFF_SNAP__SNAP_BALL', 'OFF_BLOCK__ZONE_BLOCK_RIGHT', 'OFF_BLOCK__PASS_BLOCK', 'OFF_BLOCK__SLIDE_PROTECT_RIGHT', 'OFF_BLOCK__SLIDE_PROTECT_LEFT'],
      excluded: olExcluded,
    },
    {
      role: 'WR',
      labels: ['WR', 'X', 'Z', 'SL', 'SR'],
      included: ['PRE_SNAP__LEFT_STANCE', 'PRE_SNAP__RIGHT_STANCE', 'OFF_BLOCK__STALK_BLOCK', 'OFF_BACKFIELD__TAKE_HANDOFF', 'OFF_QB_READ__LOOK_FOR_PASS_AFTER_CUT'],
      excluded: wrExcluded,
    },
    {
      role: 'RB',
      labels: ['RB', 'HB', 'TB', 'FB', 'H', 'F'],
      included: [
        'PRE_SNAP__ATHLETIC_STANCE',
        'PRE_SNAP__LEFT_STANCE',
        'PRE_SNAP__RIGHT_STANCE',
        'PRE_SNAP__IDLE_STANCE',
        'OFF_BLOCK__KICKOUT_BLOCK_RIGHT',
        'OFF_BLOCK__KICKOUT_BLOCK_LEFT',
        'OFF_BLOCK__ISO_BLOCK',
        'OFF_BLOCK__PASS_BLOCK',
        'OFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE',
        'OFF_BLOCK__BLOCK_AND_RELEASE|SECONDS=0.9',
        'OFF_BLOCK__STALK_BLOCK',
        'OFF_BACKFIELD__TAKE_HANDOFF',
        'OFF_QB_READ__LOOK_FOR_PASS_AFTER_SECONDS|SECONDS=1.2',
        'OFF_QB_READ__LOOK_FOR_PASS_AFTER_CUT',
        'FALLBACK__FOLLOW_DRAWN_PATH',
      ],
      excluded: rbExcluded,
    },
    {
      role: 'QB',
      labels: ['Q', 'QB'],
      included: ['PRE_SNAP__ATHLETIC_STANCE', 'PRE_SNAP__IDLE_STANCE', 'OFF_SNAP__RECEIVE_SNAP', 'OFF_BACKFIELD__HANDOFF_BALL', 'OFF_BACKFIELD__FAKE_HANDOFF', 'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H'],
      excluded: qbExcluded,
    },
  ]

  for (const { role, labels, included, excluded } of groups) {
    for (const label of labels) {
      const context = { parentCategory: 'Offense', selectedMarker: { label } }
      const filtered = simulatorRulesForContext(context)
      assert.equal(filtered.role, role, label)
      for (const rule of included) assert.ok(filtered.rules.some((entry) => entry.rule === rule), `${label} missing ${rule}`)
      for (const rule of excluded) assert.ok(!filtered.rules.some((entry) => entry.rule === rule), `${label} should exclude ${rule}`)
      const all = simulatorRulesForContext({ ...context, filterByPosition: false })
      for (const rule of excluded) assert.ok(all.rules.some((entry) => entry.rule === rule), `show all ${label}: ${rule}`)
    }
  }

  const olRuleSet = new Set(simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'OL' } }).rules.map((r) => r.rule))
  const wrRuleSet = new Set(simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'WR' } }).rules.map((r) => r.rule))
  for (const label of ['Y', 'TE']) {
    const te = simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label } })
    assert.equal(te.role, 'TE', label)
    const teRuleSet = new Set(te.rules.map((r) => r.rule))
    for (const rule of olRuleSet) assert.ok(teRuleSet.has(rule), `${label} missing OL rule ${rule}`)
    for (const rule of wrRuleSet) assert.ok(teRuleSet.has(rule), `${label} missing WR rule ${rule}`)
    assert.ok(!teRuleSet.has('PRE_SNAP__ATHLETIC_STANCE'), `${label} should exclude PRE_SNAP__ATHLETIC_STANCE`)
    assert.ok(!teRuleSet.has('PRE_SNAP__IDLE_STANCE'), `${label} should exclude PRE_SNAP__IDLE_STANCE`)
  }
  assert.equal(simulatorRulesForContext({ parentCategory: 'Special Teams', selectedMarker: { label: 'H' } }).role, 'H')
})

test('special teams cheat sheets split Kickoff/Onside/Return/Hands Team and PAT/FG roles properly', () => {
  for (const category of ['Kickoff', 'Onside Kick', 'Kickoff Return', 'Hands Team']) {
    const kickerRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'K', team: 'offense' },
    }).rules.map((r) => r.rule)
    assert.ok(kickerRules.includes('ST_KICK__KICKOFF|TRAJECTORY=HIGH'), category)
    assert.ok(kickerRules.includes('ST_KICK__KICKOFF|TRAJECTORY=LOW'), category)
    assert.ok(kickerRules.includes('ST_KICK__KICK_FIELD_GOAL'), category)

    const coverageRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'L3', team: 'offense' },
    }).rules.map((r) => r.rule)
    assert.ok(coverageRules.includes('DEF_BLOCK_DESTRUCT__SPILL'), category)
    assert.ok(coverageRules.includes('DEF_VS_RUN__FIT_INSIDE_OUT_TACKLE'), category)
    assert.ok(!coverageRules.includes('ST_KICK__KICKOFF|TRAJECTORY=HIGH'), category)

    const returnerRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'R1', team: 'defense' },
    }).rules.map((r) => r.rule)
    assert.ok(returnerRules.includes('ST_RETURN__RETURN_KICK'), category)
    assert.ok(returnerRules.includes('OFF_BLOCK__ISO_BLOCK'), category)

    const returnBlockerRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'T', team: 'defense' },
    }).rules.map((r) => r.rule)
    assert.ok(returnBlockerRules.includes('PRE_SNAP__ATHLETIC_STANCE'), category)
    assert.ok(returnBlockerRules.includes('ST_RETURN__RETURN_KICK'), category)
    assert.ok(returnBlockerRules.includes('OFF_BLOCK__ZONE_BLOCK_RIGHT'), category)
  }

  for (const category of ['PAT/FG', 'PAT/FG Block']) {
    const holderRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'H', team: 'offense' },
    }).rules.map((r) => r.rule)
    assert.ok(holderRules.includes('ST_SNAP__RECEIVE_SNAP'), category)
    assert.ok(holderRules.includes('PRE_SNAP__FG_HOLDER_STANCE'), category)

    const fgKickerRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'K', team: 'offense' },
    }).rules.map((r) => r.rule)
    assert.ok(fgKickerRules.includes('ST_KICK__KICK_FIELD_GOAL'), category)

    const fgLineRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'LG', team: 'offense' },
    }).rules.map((r) => r.rule)
    assert.ok(fgLineRules.includes('ST_BLOCK__PASS_BLOCK'), category)
    assert.ok(fgLineRules.includes('OFF_BLOCK__DOWN_BLOCK_RIGHT'), category)

    const blockRushRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'E', team: 'defense' },
    }).rules.map((r) => r.rule)
    assert.ok(blockRushRules.includes('DEF_VS_PASS__PASS_RUSH_SPEED'), category)
    assert.ok(blockRushRules.includes('DEF_BLOCK_DESTRUCT__BOX'), category)
  }

  for (const category of ['Punt', 'Punt Return']) {
    const punterRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'P', team: 'offense' },
    }).rules.map((r) => r.rule)
    assert.ok(punterRules.includes('ST_SNAP__RECEIVE_SNAP'), category)
    assert.ok(punterRules.includes('ST_KICK__PUNT|HANGTIME=4'), category)
    assert.ok(!punterRules.some((r) => r.includes('KICKOFF') || r.includes('KICK_FIELD_GOAL')), category)

    const puntCoverRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'LT', team: 'offense' },
    }).rules.map((r) => r.rule)
    assert.ok(puntCoverRules.includes('ST_BLOCK__BLOCK_AND_RELEASE|SECONDS=1.5'), category)
    assert.ok(puntCoverRules.includes('ST_BLOCK__PASS_BLOCK'), category)
    assert.ok(puntCoverRules.includes('ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE'), category)
    assert.ok(puntCoverRules.includes('DEF_BLOCK_DESTRUCT__SPILL'), category)
    assert.ok(puntCoverRules.includes('DEF_VS_RUN__FIT_INSIDE_OUT_TACKLE'), category)
    assert.ok(!puntCoverRules.some((r) => r.includes('KICKOFF') || r.includes('KICK_FIELD_GOAL')), category)

    const puntRusherRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'E', team: 'defense' },
    }).rules.map((r) => r.rule)
    assert.ok(puntRusherRules.includes('DEF_VS_PASS__PASS_RUSH_SPEED'), category)
    assert.ok(puntRusherRules.includes('OFF_BLOCK__ISO_BLOCK'), category)
    assert.ok(!puntRusherRules.some((r) => r.includes('KICKOFF') || r.includes('KICK_FIELD_GOAL')), category)

    const puntReturnerRules = simulatorRulesForContext({
      parentCategory: 'Special Teams',
      category,
      selectedMarker: { label: 'R', team: 'defense' },
    }).rules.map((r) => r.rule)
    assert.ok(puntReturnerRules.includes('ST_RETURN__RETURN_KICK'), category)
    assert.ok(!puntReturnerRules.some((r) => r.includes('KICKOFF') || r.includes('KICK_FIELD_GOAL')), category)
  }

  assert.ok(!simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'RB' }, filterByPosition: false }).rules.some((r) => r.rule === 'PRE_SNAP__FG_HOLDER_STANCE'))
  assert.ok(!simulatorRulesForContext({ parentCategory: 'Special Teams', category: 'Punt', selectedMarker: { label: 'P' }, filterByPosition: false }).rules.some((r) => r.rule === 'PRE_SNAP__FG_HOLDER_STANCE'))
  assert.ok(!simulatorRulesForContext({ parentCategory: 'Special Teams', category: 'Kickoff', selectedMarker: { label: 'K' }, filterByPosition: false }).rules.some((r) => r.rule === 'PRE_SNAP__FG_HOLDER_STANCE'))
})

test('applied simulator rules recognize edited parameters and distinguish catalog variants', () => {
  const entries = simulatorRulesForContext({ parentCategory: 'Offense', filterByPosition: false }).rules
  const applied = appliedSimulatorRules([
    '# OFF_SNAP__RECEIVE_SNAP',
    ' off_qb_read__timed_pass | target=X | seconds=2 ',
    'OFF_BLOCK__PASS_BLOCK|AFTER_PATH=true',
    'ST_BLOCK__PASS_BLOCK',
  ].join('\r\n'), entries)
  assert.ok(applied.has('OFF_QB_READ__TIMED_PASS|TARGET=Z|SECONDS=1.5'))
  assert.ok(applied.has('OFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE'))
  assert.ok(!applied.has('OFF_BLOCK__PASS_BLOCK'))
  assert.ok(!applied.has('OFF_SNAP__RECEIVE_SNAP'))
  assert.ok(appliedSimulatorRules('PASS_BLOCK', entries).has('OFF_BLOCK__PASS_BLOCK'))
  const linemanRules = simulatorRulesForContext({ parentCategory: 'Offense', selectedMarker: { label: 'OL' } }).rules
  assert.ok(!appliedSimulatorRules('OFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE', linemanRules).has('OFF_BLOCK__PASS_BLOCK'))
  assert.equal(appliedSimulatorRules('', entries).size, 0)

  const stRules = simulatorRulesForContext({ parentCategory: 'Special Teams', category: 'Punt', selectedMarker: { label: 'PP', team: 'offense' } }).rules
  const stApplied = appliedSimulatorRules('ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE', stRules)
  assert.ok(stApplied.has('ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE'))
  assert.ok(!stApplied.has('ST_BLOCK__PASS_BLOCK'))
  assert.equal(removeSimulatorRule('ST_BLOCK__PASS_BLOCK\nST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE', 'ST_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE'), 'ST_BLOCK__PASS_BLOCK\n')
})

test('removing an applied rule preserves comments, other rules and pass-block variants', () => {
  const rules = '# Keep this\r\nOFF_BLOCK__PASS_BLOCK\r\n pass_block | after_path=true \r\nOFF_SNAP__RECEIVE_SNAP\r\nOFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE'
  assert.equal(removeSimulatorRule(rules, 'OFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE'), '# Keep this\r\nOFF_BLOCK__PASS_BLOCK\r\nOFF_SNAP__RECEIVE_SNAP\r\n')
  assert.equal(removeSimulatorRule(rules, 'OFF_BLOCK__PASS_BLOCK'), '# Keep this\r\n pass_block | after_path=true \r\nOFF_SNAP__RECEIVE_SNAP\r\nOFF_BLOCK__PASS_BLOCK|AFTER_PATH=TRUE')
  assert.equal(removeSimulatorRule('VS_PASS__FLAT_ZONE|SIDE=BOUNDARY', 'DEF_VS_PASS__FLAT_ZONE|SIDE=FIELD'), '')
  assert.equal(removeSimulatorRule(undefined, 'OFF_SNAP__RECEIVE_SNAP'), '')
})

test('print pages omit blank and opposing assignments and split long entries without losing text', () => {
  const assigned = markers.map((marker) => ({ ...marker, assignment: marker.team === 'defense' ? 'Defend' : ' ' }))
  assert.deepEqual(assignmentPrintPages(assigned, 'Offense', { width: 720, height: 960 }), [])
  assert.deepEqual(assignmentPrintPages(assigned, 'Special Teams', { width: 720, height: 960 }), [])
  assert.equal(assignmentPrintPages(assigned, 'Defense', { width: 720, height: 960 })[0].length, 2)
  const text = `${'Read the quarterback. '.repeat(60)}\n${'Deep third\n'.repeat(60)}`
  const pages = assignmentPrintPages(updatePlayerAssignment(markers, 'receiver', text), 'Offense', { width: 720, height: 600 })
  assert.ok(pages.length > 1)
  assert.ok(pages[1][0].continued)
  assert.equal(pages.flat().map((row) => row.text).join('').replace(/\n/g, ''), text.replace(/\n/g, ''))
  for (const rows of pages) {
    assert.ok(rows.reduce((total, row) => total + row.text.split('\n').length + 1, 0) <= Math.floor((600 - 110) / 18))
    assert.ok(rows.every((row) => row.text.split('\n').every((line) => Array.from(line).length <= 70)))
  }
})

test('designer renders primary side on top, disables opposing alignment/assignment, and prevents read-only edits', async () => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  try {
    const { PlayDesigner } = await server.ssrLoadModule('/src/components/PlayDesigner.jsx')
    /** Render the designer with overridable record and component properties. */
    const render = (overrides = {}, props = {}) => renderToStaticMarkup(createElement(PlayDesigner, {
      record: { kind: 'play', name: 'Assignments test', parentCategory: 'Offense', initialMarkers: markers, showAssignments: true, ...overrides },
      ...props,
    }))
    const offense = render()
    assert.ok(offense.includes('Player Assignments'))
    assert.ok(offense.includes('aria-label="Open player assignments"'))
    assert.ok(offense.includes('aria-expanded="false"'))
    assert.ok(offense.includes('aria-label="Dock player assignments" title="Keep assignments docked in the play" aria-pressed="true"'))
    assert.ok(offense.includes('>Dock</span>'))
    assert.ok(offense.includes('aria-label="Pop out player assignments" title="Open assignments as a movable panel" aria-pressed="false"'))
    assert.ok(offense.includes('>Pop out</span>'))
    assert.equal((offense.match(/<textarea/g) || []).length, 12)
    assert.ok(offense.includes('scope="col">Alignment</th>'))
    assert.ok(offense.includes('scope="col">Simulator Rules (AI)</th>'))
    assert.ok(offense.includes('Rule Cheat Sheet'))
    assert.ok(offense.includes('>X</label>'))
    assert.ok(offense.includes('>Q</label>'))
    assert.ok(offense.includes('>C</label>'))
    const hiddenLabel = render({ initialMarkers: [{ id: 'hidden', label: '', originalLabel: 'LT', team: 'offense' }] })
    assert.ok(hiddenLabel.includes('>LT</label>'))
    assert.ok(hiddenLabel.includes('aria-label="LT alignment rules"'))
    assert.ok(hiddenLabel.includes('aria-label="LT simulator rules"'))
    assert.ok(offense.indexOf('>X</label>') < offense.indexOf('>C</label>'))
    assert.ok(offense.includes('Defense — Simulator Rules Only'))
    assert.equal((offense.match(/<textarea[^>]*disabled=""/g) || []).length, 4)

    const specialTeamsDefense = render({ parentCategory: 'Special Teams', perspective: 'Offense on Top' })
    assert.ok(specialTeamsDefense.includes('Player Assignments'))
    assert.ok(specialTeamsDefense.includes('>C</label>'))
    assert.ok(specialTeamsDefense.includes('>X</label>'))
    assert.ok(specialTeamsDefense.indexOf('>C</label>') < specialTeamsDefense.indexOf('>X</label>'))

    const specialTeamsOffense = render({ parentCategory: 'Special Teams', perspective: 'Offense on bottom' })
    assert.ok(specialTeamsOffense.includes('Player Assignments'))
    assert.ok(specialTeamsOffense.includes('>X</label>'))
    assert.ok(specialTeamsOffense.includes('>C</label>'))
    assert.ok(specialTeamsOffense.indexOf('>X</label>') < specialTeamsOffense.indexOf('>C</label>'))

    const defense = render({ parentCategory: 'Defense' })
    assert.equal((defense.match(/<textarea/g) || []).length, 12)
    assert.ok(defense.indexOf('>C</label>') < defense.indexOf('>X</label>'))
    assert.ok(defense.includes('Offense — Simulator Rules Only'))
    assert.equal((defense.match(/<textarea[^>]*disabled=""/g) || []).length, 4)

    const specialTeamsDefault = render({ parentCategory: 'Special Teams' })
    assert.ok(specialTeamsDefault.includes('Player Assignments'))
    assert.ok(specialTeamsDefault.includes('Open player assignments'))
    assert.ok(specialTeamsDefault.includes('>C</label>'))
    assert.ok(specialTeamsDefault.includes('>X</label>'))
    assert.ok(render({ showAssignments: false }).includes('Player Assignments'))
    assert.ok(render({ showAssignments: false }).includes('Open player assignments'))
    const readOnly = render({}, { readOnly: true })
    assert.equal((readOnly.match(/readOnly=""/g) || []).length, 12)
    const assigned = render({ initialMarkers: updatePlayerAssignment(markers, 'receiver', '<script>not executable</script>') })
    assert.ok(assigned.includes('&lt;script&gt;not executable&lt;/script&gt;'))
    const aligned = render({ initialMarkers: updatePlayerAlignment(markers, 'receiver', 'Slot left') })
    assert.ok(aligned.includes('Slot left</textarea>'))
    const scouting = render({ kind: 'scoutPlay', initialScoutingTendencies: [{ id: 'formation-1', tendency: 'Trips Right', notes: '' }] })
    assert.ok(scouting.includes('play-designer-slides'))
    assert.ok(scouting.includes('play-designer has-adjustment-tabs'))
    assert.ok(scouting.includes('class="play-designer-scouting-toggle"'))
    assert.ok(scouting.includes('aria-label="Open Scouting Tendencies"'))
    assert.ok(scouting.includes('scope="col">Tendency</th>'))
    assert.ok(scouting.includes('scope="col">Notes</th>'))
    assert.ok(scouting.includes('>Trips Right</textarea>'))
    assert.ok(!scouting.includes('Player Assignments'))
  } finally {
    await server.close()
  }
})