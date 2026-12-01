import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { appendSimulatorRule, assignmentPanelPosition, assignmentPlayers, assignmentPopoverPlayers, assignmentPrintPages, assignmentTeam, parseSimulatorRules, simulatorRulesForContext, updatePlayerAlignment, updatePlayerAssignment, updatePlayerSimulatorRules } from './playerAssignments.js'

const markers = [
  { id: 'receiver', label: 'X', team: 'offense', x: 10, y: 50 },
  { id: 'corner-left', label: 'C', team: 'defense' },
  { id: 'corner-right', label: 'C', team: 'defense' },
  { id: 'legacy', label: 'Q' },
]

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
    'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H',
    'LOOK_FOR_PASS_AFTER_2.5_SECONDS',
    'KICK_FIELD_GOAL',
  ].join('\n')), [
    { trigger: 'OFF_SNAP', action: 'SNAP_BALL', params: {}, raw: 'SNAP_BALL' },
    { trigger: 'OFF_BLOCK', action: 'ZONE_BLOCK_RIGHT', params: {}, raw: 'OFF_BLOCK__ZONE_BLOCK_RIGHT' },
    { trigger: 'OFF_BLOCK', action: 'STALK_BLOCK', params: {}, raw: 'STALK_BLOCK' },
    { trigger: 'OFF_QB_READ', action: 'PASS_PROGRESSION', params: { ORDER: 'Z,Y,X,H' }, raw: 'OFF_QB_READ__PASS_PROGRESSION|ORDER=Z,Y,X,H' },
    { trigger: 'OFF_QB_READ', action: 'LOOK_FOR_PASS_AFTER_SECONDS', params: { SECONDS: '2.5' }, raw: 'LOOK_FOR_PASS_AFTER_2.5_SECONDS' },
    { trigger: 'ST_KICK', action: 'KICK_FIELD_GOAL', params: {}, raw: 'KICK_FIELD_GOAL' },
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
  assert.equal(opposingCb.role, 'CB')
  assert.ok(opposingCb.rules.some((r) => r.rule.includes('MAN_COVERAGE_TRAIL')))

  const punter = simulatorRulesForContext({ parentCategory: 'Special Teams', selectedMarker: { label: 'P' } })
  assert.equal(punter.unit, 'specialTeams')
  assert.equal(punter.role, 'P')
  assert.ok(punter.rules.some((r) => r.rule === 'ST_KICK__PUNT'))
  assert.ok(punter.rules.some((r) => r.rule === 'PRE_SNAP__ATHLETIC_STANCE'))

  const first = appendSimulatorRule('', 'OFF_SNAP__RECEIVE_SNAP')
  assert.equal(first, 'OFF_SNAP__RECEIVE_SNAP')
  const second = appendSimulatorRule(first, 'OFF_BACKFIELD__HANDOFF_BALL')
  assert.equal(second, 'OFF_SNAP__RECEIVE_SNAP\nOFF_BACKFIELD__HANDOFF_BALL')
  assert.equal(appendSimulatorRule(second, 'OFF_BACKFIELD__HANDOFF_BALL'), second)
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
    assert.ok(offense.includes('scope="col">Simulator Rules</th>'))
    assert.ok(offense.includes('Rule Cheat Sheet'))
    assert.ok(offense.includes('>X</label>'))
    assert.ok(offense.includes('>Q</label>'))
    assert.ok(offense.includes('>C</label>'))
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