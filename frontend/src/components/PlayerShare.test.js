/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { act, createElement } from 'react'
import { createServer } from 'vite'
import { JSDOM } from 'jsdom'

function setupDom(url = 'http://localhost/') {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.MutationObserver = dom.window.MutationObserver
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  dom.window.HTMLElement.prototype.checkVisibility = () => true
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  return dom
}

function teardownDom(dom) {
  dom.window.close()
  delete globalThis.window
  delete globalThis.document
  delete globalThis.MutationObserver
  delete globalThis.ResizeObserver
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
}

test('ShareWithTeamDialog pre-checks emailable players, disables missing emails, and submits selected IDs', async () => {
  const dom = setupDom()
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  const root = createRoot(document.getElementById('root'))
  const players = [
    { id: 'p1', first_name: 'Alex', last_name: 'Adams', jersey_number: '12', offensive_position: 'QB', email: 'alex@example.com' },
    { id: 'p2', first_name: 'Blair', last_name: 'Baker', jersey_number: '22', defensive_position: 'CB', email: '' },
    { id: 'p3', first_name: 'Casey', last_name: 'Clark', jersey_number: '88', offensive_position: 'WR', email: 'casey@example.com' },
  ]
  let sharedPayload = null
  let closed = false
  const api = {
    roster: async () => ({ items: players }),
    sharePlaybook: async (id, playerIds) => { sharedPayload = { id, playerIds }; return { sharedCount: playerIds.length } },
  }
  try {
    const { ShareWithTeamDialog } = await server.ssrLoadModule('/src/components/ShareWithTeamDialog.jsx')
    await act(async () => root.render(createElement(ShareWithTeamDialog, {
      api,
      collection: { id: 'book-1', name: 'Base Offense' },
      collectionLabel: 'Playbook',
      onClose: () => { closed = true },
    })))

    const alexCheckbox = document.querySelector('input[aria-label="Select Alex Adams"]')
    const blairCheckbox = document.querySelector('input[aria-label="Select Blair Baker"]')
    const caseyCheckbox = document.querySelector('input[aria-label="Select Casey Clark"]')
    assert.equal(alexCheckbox.checked, true)
    assert.equal(blairCheckbox.checked, false)
    assert.equal(blairCheckbox.disabled, true)
    assert.equal(caseyCheckbox.checked, true)
    assert.ok(document.body.textContent.includes('No email'))

    await act(async () => alexCheckbox.click())
    assert.equal(alexCheckbox.checked, false)

    await act(async () => document.querySelector('button[type="submit"]').click())
    assert.deepEqual(sharedPayload, { id: 'book-1', playerIds: ['p3'] })
    assert.equal(closed, true)
  } finally {
    await act(async () => root.unmount())
    await server.close()
    teardownDom(dom)
  }
})

test('PlayerReviewDialog displays player selector, progress percentage bar, and viewed play statuses', async () => {
  const dom = setupDom()
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  const root = createRoot(document.getElementById('root'))
  const reviewData = {
    collection: { id: 'book-1', name: 'Base Offense', kind: 'playbook' },
    plays: [
      { id: 'play-1', name: 'Power Right', formation: 'I-Form', category: 'Run', groupingName: 'Run Game' },
      { id: 'play-2', name: 'Mesh', formation: 'Spread', category: 'Pass', groupingName: 'Pass Game' },
    ],
    players: [
      {
        id: 'p1',
        first_name: 'Alex',
        last_name: 'Adams',
        jersey_number: '12',
        shared: true,
        lastSharedAt: '2026-10-01T12:00:00Z',
        viewedPlayIds: { 'play-1': '2026-10-01T13:00:00Z' },
        viewedCount: 1,
        totalPlays: 2,
        completionPercent: 50,
      },
      {
        id: 'p2',
        first_name: 'Casey',
        last_name: 'Clark',
        jersey_number: '88',
        shared: true,
        lastSharedAt: '2026-10-01T12:00:00Z',
        viewedPlayIds: { 'play-1': '2026-10-01T13:00:00Z', 'play-2': '2026-10-01T13:05:00Z' },
        viewedCount: 2,
        totalPlays: 2,
        completionPercent: 100,
      },
    ],
  }
  const api = { getPlayerReview: async () => reviewData }
  try {
    const { PlayerReviewDialog } = await server.ssrLoadModule('/src/components/PlayerReviewDialog.jsx')
    await act(async () => root.render(createElement(PlayerReviewDialog, {
      api,
      collection: { id: 'book-1', name: 'Base Offense' },
      collectionLabel: 'Playbook',
      onClose: () => {},
    })))

    const teamSummary = document.querySelector('.player-review-team-summary')
    assert.ok(teamSummary.textContent.includes('1 of 2 players finished'))
    assert.ok(teamSummary.textContent.includes('50%'))
    assert.ok(teamSummary.textContent.includes('1 in progress'))
    assert.ok(teamSummary.textContent.includes('2 of 2 shared'))

    const progressbar = document.querySelector('[aria-label="Play review completion"]')
    assert.equal(progressbar.getAttribute('aria-valuenow'), '50')
    assert.ok(document.body.textContent.includes('1 of 2 plays viewed'))
    const badges = [...document.querySelectorAll('.player-review-badge')].map((el) => el.textContent.trim())
    assert.deepEqual(badges, ['Viewed', 'Not viewed'])

    const trigger = document.querySelector('button[aria-label="Select player"]')
    await act(async () => trigger.click())
    const options = [...document.querySelectorAll('[role="option"]')]
    assert.equal(options.length, 2)
    assert.equal(options[0].querySelector('.player-review-option-fill').style.width, '50%')
    assert.equal(options[1].querySelector('.player-review-option-fill').style.width, '100%')

    await act(async () => options[1].click())
    assert.equal(document.querySelector('[aria-label="Play review completion"]').getAttribute('aria-valuenow'), '100')
    assert.deepEqual(
      [...document.querySelectorAll('.player-review-badge')].map((el) => el.textContent.trim()),
      ['Viewed', 'Viewed'],
    )
  } finally {
    await act(async () => root.unmount())
    await server.close()
    teardownDom(dom)
  }
})

test('DataGrid renders menu separators in hamburger dropdown', async () => {
  const dom = setupDom()
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  const root = createRoot(document.getElementById('root'))
  try {
    const { DataGrid } = await server.ssrLoadModule('/src/components/DataGrid.jsx')
    await act(async () => root.render(createElement(DataGrid, {
      title: 'Plays',
      columns: [{ key: 'name', header: 'Name' }],
      items: [{ id: '1', name: 'Power' }],
      menuItems: [
        { label: 'Slideshow', onClick: () => {} },
        { type: 'separator', key: 'sep-1' },
        { label: 'Share...', onClick: () => {} },
        { label: 'Player Review', onClick: () => {} },
        { type: 'separator', key: 'sep-2' },
        { label: 'Print Playbook...', onClick: () => {} },
      ],
    })))

    await act(async () => document.querySelector('.hamburger-button').click())
    const menuChildren = [...document.querySelector('.toolbar-dropdown').children].map((el) => el.getAttribute('role'))
    assert.deepEqual(menuChildren, ['menuitem', 'menuitem', 'separator', 'menuitem', 'menuitem', 'separator', 'menuitem'])
  } finally {
    await act(async () => root.unmount())
    await server.close()
    teardownDom(dom)
  }
})

test('PlayerShareView verifies OTP, renders Slideshow, and records viewed plays', async () => {
  const dom = setupDom('http://localhost/')
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  const root = createRoot(document.getElementById('root'))
  const viewedPlayIds = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, options = {}) => {
    const path = String(url)
    if (path.endsWith('/api/player-shares/preview')) {
      return new Response(JSON.stringify({
        teamName: 'Wildcats',
        collectionName: 'Base Offense',
        collectionKind: 'playbook',
        playerName: 'Alex Adams',
        maskedEmail: 'a***@example.com',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    if (path.endsWith('/api/player-shares/verification')) {
      return new Response(JSON.stringify({ sent: true, maskedEmail: 'a***@example.com' }), { status: 200 })
    }
    if (path.endsWith('/api/player-shares/verify')) {
      return new Response(JSON.stringify({
        sessionToken: 'session-token-1234567890123456',
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        collection: { id: 'book-1', name: 'Base Offense', category: 'Offense', kind: 'playbook' },
      }), { status: 200 })
    }
    if (path.endsWith('/api/player-shares/session/slideshow')) {
      return new Response(JSON.stringify({
        rows: [{ id: 'play-1', name: 'Power Right' }, { id: 'play-2', name: 'Mesh' }],
      }), { status: 200 })
    }
    if (path.endsWith('/api/player-shares/session/plays/play-1')) {
      return new Response(JSON.stringify({ play: { id: 'play-1', name: 'Power Right', markers: [] }, adjustments: [] }), { status: 200 })
    }
    if (path.endsWith('/api/player-shares/session/plays/play-2')) {
      return new Response(JSON.stringify({ play: { id: 'play-2', name: 'Mesh', markers: [] }, adjustments: [] }), { status: 200 })
    }
    if (path.endsWith('/api/player-shares/session/views')) {
      viewedPlayIds.push(JSON.parse(options.body).playId)
      return new Response(JSON.stringify({ recorded: true }), { status: 200 })
    }
    return new Response('{}', { status: 404 })
  }
  try {
    const { ErrorDialogProvider } = await server.ssrLoadModule('/src/components/ErrorDialog.jsx')
    const { PlayerShareView } = await server.ssrLoadModule('/src/components/PlayerShareView.jsx')
    await act(async () => root.render(createElement(ErrorDialogProvider, null, createElement(PlayerShareView, { token: 'share-token-1234567890123456' }))))

    assert.ok(document.body.textContent.includes('Wildcats'))
    assert.ok(document.body.textContent.includes('a***@example.com'))

    await act(async () => document.querySelector('button.secondary-button').click())
    const codeInput = document.querySelector('input[autocomplete="one-time-code"]')
    assert.ok(codeInput)
    const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
    await act(async () => {
      setValue.call(codeInput, '123456')
      codeInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await act(async () => document.querySelector('button[type="submit"]').click())

    assert.ok(document.querySelector('.playbook-slideshow'))
    assert.deepEqual(viewedPlayIds, ['play-1'])

    await act(async () => document.querySelector('button[aria-label="Next play"]').click())
    assert.deepEqual(viewedPlayIds, ['play-1', 'play-2'])
  } finally {
    globalThis.fetch = originalFetch
    await act(async () => root.unmount())
    await server.close()
    teardownDom(dom)
  }
})
