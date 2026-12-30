/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { createServer } from 'vite'

test('perspective changes rotate the existing design on both axes and preserve player labels', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver = class {
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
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
  const initialMarkers = [
    { id: 'offense-0', team: 'offense', label: 'LT', originalLabel: 'LT', x: 54, y: 30, assignment: 'Protect' },
    { id: 'defense-0', team: 'defense', label: 'M', originalLabel: 'M', x: 48, y: 60, assignment: 'Read QB' },
  ]
  const route = { id: 'route', anchorId: 'offense-0', points: [{ dx: 5, dy: 12 }] }
  const line = { id: 'line', origin: { x: 20, y: 25 }, points: [{ dx: 10, dy: 15 }] }
  let saved
  /** Click a designer control and flush React updates. */
  const click = async (element) => act(async () => element.click())
  /** Select a field perspective by its label. */
  const choosePerspective = async (label) => {
    if (!document.querySelector('[aria-label="Field layout"]')) await click(document.querySelector('button[aria-label="Layout"]'))
    const column = document.querySelector('[role="group"][aria-label="Perspective"]')
    await click([...column.querySelectorAll('button')].find((button) => button.textContent === label))
  }

  try {
    const { PlayDesigner } = await server.ssrLoadModule('/src/components/PlayDesigner.jsx')
    await act(async () => root.render(createElement(PlayDesigner, {
      record: {
        id: 'play', parentId: 'playbook', kind: 'play', name: 'Defensive play', parentCategory: 'Defense',
        category: 'Front', perspective: 'Offense on Top', initialMarkers,
        initialDrawings: { route: [route], line: [line] },
        initialTextAnnotations: [{ id: 'note', text: 'Read', x: 25, y: 20 }],
        initialZones: [{ id: 'zone', x: 70, y: 65, width: 20, height: 14 }],
      },
      api: {
        listSlides: async () => ({ items: [] }),
        updatePlay: async (...args) => { saved = args.find((value) => value?.markers); return { _etag: 'saved' } },
      },
    })))
    /** Find a field marker by ID. */
    const marker = (id) => document.querySelector(`[data-marker-id="${id}"]`)
    const originalLos = document.querySelector('.play-designer-los-line').style.top
    await choosePerspective('Offense on Top')
    assert.equal(marker('offense-0').style.top, '30%')
    assert.equal(document.querySelector('.play-designer-save').disabled, true)
    await choosePerspective('Offense on bottom')
    assert.equal(marker('offense-0').style.top, '70%')
    assert.equal(marker('defense-0').style.top, '40%')
    assert.equal(marker('offense-0').style.left, '46%')
    assert.equal(marker('defense-0').style.left, '52%')
    assert.equal(marker('offense-0').textContent, 'LT')
    assert.equal(marker('defense-0').textContent, 'M')
    assert.notEqual(document.querySelector('.play-designer-los-line').style.top, originalLos)
    assert.equal(document.querySelector('.play-designer-text-annotation-wrap').style.top, '80%')
    assert.equal(document.querySelector('.play-designer-text-annotation-wrap').style.left, '75%')
    await choosePerspective('Offense on bottom')
    assert.equal(marker('offense-0').style.top, '70%')
    assert.equal(marker('offense-0').style.left, '46%')
    await click(document.querySelector('.play-designer-save'))
    assert.equal(saved.perspective, 'Offense on bottom')
    assert.deepEqual(saved.markers, initialMarkers.map((item) => ({ ...item, x: 100 - item.x, y: 100 - item.y })))
    assert.deepEqual(saved.drawings.route[0], { ...route, points: [{ dx: -5, dy: -12 }] })
    assert.deepEqual(saved.drawings.line[0], { ...line, origin: { x: 80, y: 75 }, points: [{ dx: -10, dy: -15 }] })
    assert.equal(saved.zones[0].x, 30)
    assert.equal(saved.zones[0].y, 35)
    assert.equal(saved.textAnnotations[0].x, 75)
    assert.equal(saved.textAnnotations[0].y, 80)
    await choosePerspective('Offense on Top')
    assert.equal(marker('offense-0').style.top, '30%')
    assert.equal(marker('defense-0').style.top, '60%')
    assert.equal(marker('offense-0').style.left, '54%')
    assert.equal(marker('defense-0').style.left, '48%')
    assert.equal(document.querySelector('.play-designer-los-line').style.top, originalLos)
    await click(document.querySelector('.play-designer-save'))
    assert.equal(saved.perspective, 'Offense on Top')
    assert.deepEqual(saved.markers, initialMarkers)
    assert.deepEqual(saved.drawings.route[0], route)
    assert.deepEqual(saved.drawings.line[0], line)
    assert.equal(saved.zones[0].x, 70)
    assert.equal(saved.zones[0].y, 65)
    assert.equal(saved.textAnnotations[0].x, 25)
    assert.equal(saved.textAnnotations[0].y, 20)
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

test('drawing history controls follow undoable and redoable paths after saving', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver = class {
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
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
    assert.equal(document.querySelector('button[aria-label="Simulate 3D"] .play-designer-tab-sim-label')?.textContent, '3D')
    const field = document.querySelector('#play-designer-field')
    field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 })
    /** Click a designer control and flush React updates. */
    const click = async (element) => act(async () => element.click())
    /** Dispatch a mouse event at field coordinates. */
    const fieldEvent = async (type, x, y) => act(async () => field.dispatchEvent(new dom.window.MouseEvent(type, {
      bubbles: true, cancelable: true, clientX: x, clientY: y,
    })))

    const actionsButton = document.querySelector('button[aria-label="More play actions"]')
    actionsButton.getBoundingClientRect = () => ({ right: 800, bottom: 200 })
    await click(actionsButton)
    const actionsMenu = document.querySelector('[aria-label="Play options"]')
    actionsMenu.getBoundingClientRect = () => ({ width: 440 })
    await act(async () => window.dispatchEvent(new dom.window.Event('resize')))
    assert.equal(actionsMenu.style.left, '360px')
    assert.equal(actionsMenu.style.top, '208px')
    window.innerWidth = 320
    actionsButton.getBoundingClientRect = () => ({ right: 110, bottom: 200 })
    actionsMenu.getBoundingClientRect = () => ({ width: 280 })
    await act(async () => window.dispatchEvent(new dom.window.Event('resize')))
    assert.equal(actionsMenu.style.left, '12px')
    await click(actionsButton)

    const toolsToggle = document.querySelector('button[aria-label="Drawing tool options"]')
    const select = document.querySelector('button[aria-label="Select"]')
    await click(toolsToggle)
    assert.equal(toolsToggle.getAttribute('aria-expanded'), 'true')
    await click(document.querySelector('button[aria-label="Block"]'))
    assert.equal(toolsToggle.getAttribute('aria-expanded'), 'false')
    assert.equal(select.getAttribute('aria-pressed'), 'false')
    await click(select)
    assert.equal(select.getAttribute('aria-pressed'), 'true')
    await click(toolsToggle)
    await click(select)
    assert.equal(toolsToggle.getAttribute('aria-expanded'), 'false')
    await click(toolsToggle)
    await act(async () => toolsToggle.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    assert.equal(toolsToggle.getAttribute('aria-expanded'), 'false')
    assert.equal(document.activeElement, toolsToggle)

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
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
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
    /** Dispatch a key press and report whether it was prevented. */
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
    /** Render assignments for the selected marker. */
    const render = (selectedMarkerId) => root.render(createElement(PlayerAssignments, {
      id: 'assignments', sectionRef, anchorRef, open: true, undocked: true,
      markers, selectedMarkerId, parentCategory: 'Offense',
      onSimulatorRulesChange: (id, value) => { update = { id, value } },
    }))
    /** Find the receive-snap rule in the cheat sheet. */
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

test('holding Shift isolates pointer and handle interactions to the currently selected item', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver = class {
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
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
        id: 'play', parentId: 'playbook', kind: 'play', name: 'Shift lock test', parentCategory: 'Offense',
        initialMarkers: [
          { id: 'blocker', label: 'OL', x: 40, y: 60 },
          { id: 'defender', label: 'DL', team: 'defense', x: 40, y: 45 },
        ],
        initialDrawings: {
          block: [{ id: 'blk-1', anchorId: 'blocker', points: [{ dx: 0, dy: -15 }] }],
          route: [{ id: 'rt-1', anchorId: 'defender', points: [{ dx: 10, dy: 0 }] }],
        },
        initialZones: [{ id: 'zn-1', x: 60, y: 40, width: 20, height: 14, shape: 'oval', fill: 'rgba(59,130,246,0.2)', border: true }],
        initialTextAnnotations: [{ id: 'txt-1', text: 'Read', x: 70, y: 70 }],
      },
      api: { listSlides: async () => ({ items: [] }) },
    })))

    const field = document.querySelector('#play-designer-field')
    field.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 })

    // Select the blocking path.
    assert.equal(document.querySelector('.play-designer-appearance-hints'), null)
    const pathHits = [...document.querySelectorAll('.play-designer-path-hit')]
    pathHits.forEach((el) => { el.setPointerCapture = () => {} })
    await act(async () => pathHits[0].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })))
    assert.ok(document.querySelector('[aria-label="Appearance for Block path"]'))
    assert.match(document.querySelector('.play-designer-appearance-hints').textContent, /Hold Shift to isolate selection/)
    assert.match(document.querySelector('.play-designer-appearance-hints').textContent, /Use Up\/Dn Arrows to navigate segments/)
    assert.equal(field.classList.contains('shift-lock'), false)

    // Hold Shift -> shift-lock activates and blocks nearby/overlapping items.
    await act(async () => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, bubbles: true })))
    assert.equal(field.classList.contains('shift-lock'), true)

    const defender = document.querySelector('[data-marker-id="defender"]')
    const zoneShape = document.querySelector('.play-designer-zone-shape')
    const textInput = document.querySelector('.play-designer-text-annotation')
    ;[defender, zoneShape, textInput].forEach((el) => { el.setPointerCapture = () => {} })

    await act(async () => defender.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0, shiftKey: true })))
    await act(async () => defender.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, shiftKey: true })))
    await act(async () => zoneShape.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0, shiftKey: true })))
    await act(async () => textInput.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0, shiftKey: true })))
    await act(async () => pathHits[1].dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, shiftKey: true })))
    await act(async () => field.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, shiftKey: true })))
    assert.ok(document.querySelector('[aria-label="Appearance for Block path"]'))

    // Dragging the selected blocking path's sizing handle while holding Shift still works.
    const endHandle = document.querySelector('[aria-label="Reshape block point 2"]')
    endHandle.setPointerCapture = () => {}
    assert.equal(endHandle.style.top, '45%')
    await act(async () => endHandle.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 40, clientY: 45, shiftKey: true })))
    await act(async () => field.dispatchEvent(new dom.window.MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 35, shiftKey: true })))
    await act(async () => field.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true, shiftKey: true })))
    assert.equal(endHandle.style.left, '50%')
    assert.equal(endHandle.style.top, '35%')
    assert.ok(document.querySelector('[aria-label="Appearance for Block path"]'))

    // Release Shift -> shift-lock turns off and normal selection resumes.
    await act(async () => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keyup', { key: 'Shift', shiftKey: false, bubbles: true })))
    assert.equal(field.classList.contains('shift-lock'), false)
    await act(async () => defender.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0 })))
    assert.ok(document.querySelector('[aria-label="Appearance for DL"]'))
    assert.match(document.querySelector('.play-designer-appearance-hints').textContent, /Hold Shift to isolate selection/)
    assert.match(document.querySelector('.play-designer-appearance-hints').textContent, /Use Up\/Dn Arrows to navigate segments/)

    // Selecting a zone shows only the Shift isolate selection hint.
    await act(async () => zoneShape.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, button: 0 })))
    assert.ok(document.querySelector('[aria-label="Zone appearance"]'))
    assert.match(document.querySelector('.play-designer-appearance-hints').textContent, /Hold Shift to isolate selection/)
    assert.doesNotMatch(document.querySelector('.play-designer-appearance-hints').textContent, /navigate segments/)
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