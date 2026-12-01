import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { createServer } from 'vite'

test('drawing history controls follow undoable and redoable paths after saving', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))

  try {
    const { PlayDesigner } = await server.ssrLoadModule('/src/components/PlayDesigner.jsx')
    await act(async () => root.render(createElement(PlayDesigner, {
      record: { id: 'play', parentId: 'playbook', kind: 'play', name: 'Test play', parentCategory: 'Offense' },
      api: { listSlides: async () => ({ items: [] }), updatePlay: async () => ({ _etag: 'saved' }) },
    })))

    const undo = document.querySelector('button[aria-label="Undo"]')
    const redo = document.querySelector('button[aria-label="Redo"]')
    const field = document.querySelector('#play-designer-field')
    field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 })
    const click = async (element) => act(async () => element.click())
    const fieldEvent = async (type, x, y) => act(async () => field.dispatchEvent(new dom.window.MouseEvent(type, {
      bubbles: true, cancelable: true, clientX: x, clientY: y,
    })))

    assert.equal(undo.disabled, true)
    assert.equal(redo.disabled, true)
    await click(document.querySelector('button[aria-label="Add Line"]'))
    await fieldEvent('click', 20, 20)
    await fieldEvent('contextmenu', 40, 40)
    assert.equal(undo.disabled, false)
    assert.equal(redo.disabled, true)
    await click(undo)
    assert.equal(undo.disabled, true)
    assert.equal(redo.disabled, false)
    await click(redo)
    assert.equal(undo.disabled, false)
    assert.equal(redo.disabled, true)
    await click(document.querySelector('.play-designer-save'))
    assert.equal(undo.disabled, false)
    assert.equal(redo.disabled, true)
    await click(undo)
    assert.equal(undo.disabled, true)
    assert.equal(redo.disabled, false)

    await click(document.querySelector('button[aria-label="Add Line"]'))
    await fieldEvent('click', 20, 20)
    await fieldEvent('contextmenu', 40, 40)
    assert.ok(document.querySelector('[aria-label="Appearance for Line path"]'))
    await click(document.querySelector('.play-designer-field-frame'))
    assert.equal(document.querySelector('[aria-label="Appearance for Line path"]'), null)
    assert.equal(document.querySelector('button[aria-label="Select"]').getAttribute('aria-pressed'), 'true')

    await click(document.querySelector('button[aria-label="Add Line"]'))
    await click(document.querySelector('.play-designer-field-frame'))
    assert.equal(document.querySelector('button[aria-label="Add Line"]').getAttribute('aria-pressed'), 'true')
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
    delete globalThis.ResizeObserver
  }
})

test('arrow keys navigate between a player and its anchored path chain', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))

  try {
    const { PlayDesigner } = await server.ssrLoadModule('/src/components/PlayDesigner.jsx')
    await act(async () => root.render(createElement(PlayDesigner, {
      record: {
        id: 'play', parentId: 'playbook', kind: 'play', name: 'Test play', parentCategory: 'Offense',
        initialMarkers: [
          { id: 'player', label: 'QB', x: 50, y: 50 },
          { id: 'blocker', label: 'OL', x: 30, y: 50 },
        ],
        initialDrawings: {
          motion: [{ id: 'motion', anchorId: 'player', points: [{ dx: 10, dy: 0 }] }],
          block: [
            { id: 'block', motionId: 'motion', points: [{ dx: 0, dy: -10 }] },
            { id: 'direct-block', anchorId: 'blocker', points: [{ dx: 0, dy: -10 }] },
          ],
          route: [{ id: 'route', blockId: 'block', points: [{ dx: 0, dy: -10 }] }],
        },
      },
      api: { listSlides: async () => ({ items: [] }) },
    })))

    const field = document.querySelector('#play-designer-field')
    const marker = document.querySelector('[data-marker-id="player"]')
    marker.setPointerCapture = () => {}
    await act(async () => marker.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0 })))
    assert.equal(document.activeElement, field)
    const press = async (key) => {
      const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      await act(async () => document.activeElement.dispatchEvent(event))
      return event.defaultPrevented
    }
    assert.equal(await press('ArrowUp'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for Motion or Pre-snap movement path"]'))
    assert.equal(await press('ArrowUp'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for Block path"]'))
    assert.equal(await press('ArrowUp'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for Run Path or Pass Route path"]'))
    assert.equal(await press('ArrowUp'), false)
    assert.equal(await press('ArrowDown'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for Block path"]'))
    assert.equal(await press('ArrowDown'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for Motion or Pre-snap movement path"]'))
    assert.equal(await press('ArrowDown'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for QB"]'))
    assert.equal(await press('ArrowDown'), false)

    const blocker = document.querySelector('[data-marker-id="blocker"]')
    blocker.setPointerCapture = () => {}
    await act(async () => blocker.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0 })))
    assert.equal(await press('ArrowUp'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for Block path"]'))
    assert.equal(await press('ArrowDown'), true)
    assert.ok(document.querySelector('[aria-label="Appearance for OL"]'))
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
    delete globalThis.ResizeObserver
  }
})

test('rule cheat sheet reflects the selected player and updated simulator rules', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  dom.window.matchMedia = () => ({ matches: true })
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))

  try {
    const { PlayerAssignments } = await server.ssrLoadModule('/src/components/PlayerAssignments.jsx')
    const markers = [
      { id: 'first', label: 'QB', simulatorRules: 'OFF_SNAP__RECEIVE_SNAP' },
      { id: 'second', label: 'QB' },
    ]
    const sectionRef = { current: null }
    const anchorRef = { current: null }
    let update
    const render = (selectedMarkerId) => root.render(createElement(PlayerAssignments, {
      id: 'assignments', sectionRef, anchorRef, open: true, undocked: true,
      markers, selectedMarkerId, parentCategory: 'Offense',
      onSimulatorRulesChange: (id, value) => { update = { id, value } },
    }))
    const item = () => [...document.querySelectorAll('.play-assignments-cheatsheet-item')]
      .find((button) => button.querySelector('code').textContent === 'OFF_SNAP__RECEIVE_SNAP')

    await act(async () => render('first'))
    await act(async () => document.querySelector('[aria-label="Toggle Simulator Rules cheat sheet"]').click())
    assert.ok(item().classList.contains('is-applied'))
    assert.match(item().getAttribute('aria-label'), /\(applied\)$/)
    assert.equal(item().getAttribute('aria-checked'), 'true')

    await act(async () => render('second'))
    assert.ok(!item().classList.contains('is-applied'))
    await act(async () => item().click())
    assert.deepEqual(update, { id: 'second', value: 'OFF_SNAP__RECEIVE_SNAP' })
    markers[1].simulatorRules = update.value
    await act(async () => render('second'))
    assert.ok(item().classList.contains('is-applied'))
    await act(async () => item().click())
    assert.deepEqual(update, { id: 'second', value: '' })
    markers[1].simulatorRules = update.value
    await act(async () => render('second'))
    assert.ok(!item().classList.contains('is-applied'))
    assert.equal(item().getAttribute('aria-checked'), 'false')
    await act(async () => document.querySelector('[aria-label="Close Rule Cheat Sheet"]').click())
    assert.equal(document.querySelector('[aria-label="Simulator Rules Cheat Sheet"]'), null)
    assert.equal(document.activeElement.getAttribute('aria-label'), 'Toggle Simulator Rules cheat sheet')
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})