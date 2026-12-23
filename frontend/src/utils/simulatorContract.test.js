/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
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

test('buildSimulationPayload exports chained dtb drawings attached via blockId under the root player', () => {
  const payload = buildSimulationPayload({
    record: { id: 'play-dtb', name: 'Double Team Climb', parentCategory: 'Offense' },
    perspective: 'Offense on bottom',
    losPercent: 60,
    markers: [
      {
        id: 'ol-lg',
        label: 'LG',
        team: 'offense',
        x: 46,
        y: 62,
        simulatorRules: 'OFF_BLOCK__ZONE_BLOCK_RIGHT',
      },
    ],
    drawings: {
      block: [
        {
          id: 'blk-1',
          anchorId: 'ol-lg',
          points: [{ dx: 2, dy: -3 }],
        },
      ],
      dtb: [
        {
          id: 'dtb-1',
          blockId: 'blk-1',
          points: [{ dx: 1, dy: -8 }],
        },
      ],
    },
  })

  assert.equal(payload.players.length, 1)
  assert.deepEqual(payload.players[0].drawnPaths, [
    {
      id: 'blk-1',
      type: 'block',
      points: [
        { xPercent: 46, yPercent: 62 },
        { xPercent: 48, yPercent: 59 },
      ],
    },
    {
      id: 'dtb-1',
      type: 'dtb',
      points: [
        { xPercent: 48, yPercent: 59 },
        { xPercent: 49, yPercent: 51 },
      ],
    },
  ])
})

test('buildSimulationPayload exports category, field.lengthYards, and coverage path anchored to motion', () => {
  const payload = buildSimulationPayload({
    record: { id: 'play-ko', name: 'Deep Kickoff', parentCategory: 'Special Teams', category: 'Kickoff' },
    perspective: 'Offense on bottom',
    losPercent: 81.25,
    fieldLengthYards: 80,
    markers: [
      {
        id: 'k-1',
        label: 'K',
        team: 'offense',
        x: 50,
        y: 87.5,
        simulatorRules: 'ST_KICK__KICKOFF|TRAJECTORY=HIGH',
      },
    ],
    drawings: {
      motion: [
        {
          id: 'mot-1',
          anchorId: 'k-1',
          points: [{ dx: 0, dy: -6.25 }],
        },
      ],
      coverage: [
        {
          id: 'cov-1',
          motionId: 'mot-1',
          points: [{ dx: -15, dy: -68.75 }],
        },
      ],
    },
  })

  assert.equal(payload.category, 'Kickoff')
  assert.equal(payload.field.lengthYards, 80)
  assert.deepEqual(payload.players[0].drawnPaths, [
    {
      id: 'mot-1',
      type: 'motion',
      points: [
        { xPercent: 50, yPercent: 87.5 },
        { xPercent: 50, yPercent: 81.25 },
      ],
    },
    {
      id: 'cov-1',
      type: 'coverage',
      points: [
        { xPercent: 50, yPercent: 81.25 },
        { xPercent: 35, yPercent: 12.5 },
      ],
    },
  ])
})

test('buildSimulationPayload exports fieldZone and field.losYards and enforces Gold Zone for PAT/FG', () => {
  const redZonePayload = buildSimulationPayload({
    record: { id: 'play-rz', name: 'Red Zone Fade', parentCategory: 'Offense', category: 'Pass', fieldZone: 'Red Zone' },
    perspective: 'Offense on bottom',
    losPercent: 71.43,
    losYards: 15,
    fieldLengthYards: 35,
  })
  assert.equal(redZonePayload.fieldZone, 'Red Zone')
  assert.equal(redZonePayload.field.losYards, 15)
  assert.equal(redZonePayload.field.lengthYards, 35)

  const fgPayload = buildSimulationPayload({
    record: { id: 'play-fg', name: 'FG Right', parentCategory: 'Special Teams', category: 'PAT/FG', fieldZone: 'Green Zone' },
    perspective: 'Offense on bottom',
    losPercent: 57.14,
    losYards: 5,
    fieldLengthYards: 35,
  })
  assert.equal(fgPayload.fieldZone, 'Gold Zone')
  assert.equal(fgPayload.field.losYards, 5)
})
