import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSimulationPayload, SIMULATOR_SCHEMA_VERSION } from './simulatorContract.js'

test('buildSimulationPayload serializes players, simulatorRules, and drawn paths', () => {
  const payload = buildSimulationPayload({
    record: { id: 'play-1', name: 'Cover 2 Read', parentCategory: 'Defense' },
    perspective: 'Offense on bottom',
    losPercent: 60,
    markers: [
      {
        id: 'cb-1',
        label: 'CB',
        team: 'defense',
        x: 82,
        y: 52,
        alignment: '7 yds off',
        assignment: 'Force / Deep Half',
        simulatorRules: [
          'READ_RUN_PASS__READPEDAL_FOOTWORK',
          'VS_RUN__FORCE_CONTAIN_TACKLE',
          'VS_PASS__DEEP_HALF_ZONE',
        ].join('\n'),
      },
    ],
    drawings: {
      routes: [
        {
          id: 'r-1',
          type: 'route',
          anchorId: 'cb-1',
          points: [{ dx: 0, dy: -12 }],
        },
      ],
    },
  })

  assert.equal(payload.schemaVersion, SIMULATOR_SCHEMA_VERSION)
  assert.equal(payload.playId, 'play-1')
  assert.equal(payload.losPercent, 60)
  assert.equal(payload.players.length, 1)
  assert.deepEqual(payload.players[0].startPos, { xPercent: 82, yPercent: 52 })
  assert.equal(payload.players[0].simulatorRules.length, 3)
  assert.equal(payload.players[0].simulatorRules[0].trigger, 'DEF_READ_RUN_PASS')
  assert.equal(payload.players[0].simulatorRules[0].action, 'READPEDAL_FOOTWORK')
  assert.deepEqual(payload.players[0].drawnPaths, [
    {
      id: 'r-1',
      type: 'routes',
      points: [
        { xPercent: 82, yPercent: 52 },
        { xPercent: 82, yPercent: 40 },
      ],
    },
  ])
})
