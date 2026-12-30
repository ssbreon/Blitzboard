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

test('bus seats support drag, click, removal, saving and reopening', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div><div id="breadcrumb"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.MutationObserver = dom.window.MutationObserver
  globalThis.ResizeObserver = class {
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
    disconnect() {}
  }
  dom.window.HTMLElement.prototype.checkVisibility = () => true
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  const root = createRoot(document.getElementById('root'))
  let record = { id: 'bus', name: 'Away trip', eventType: 'Board Bus', eventDate: '2026-12-29', startTime: '15:30', notes: 'Use the west entrance', busRosters: ['Old list', '', ''] }
  let guard
  const api = {
    getScheduleEvent: async () => structuredClone(record),
    members: async () => ({ items: [{ userId: 'coach', name: 'Alex Smith', coachingTitle: 'Coach' }] }),
    roster: async () => ({ items: [{ id: 'player', first_name: 'Jane', last_name: 'Smith', jersey_number: '00', grade: '11' }, { id: 'other', first_name: 'Sam', last_name: 'Jones' }] }),
    updateScheduleEvent: async (_id, payload) => { record = { ...record, ...structuredClone(payload), busSeatsRevision: payload.busSeatsRevision + 1 }; return structuredClone(record) },
  }
  try {
    const { BoardBusView } = await server.ssrLoadModule('/src/components/BoardBusView.jsx')
    const props = { api, eventId: 'bus', workspaceKind: 'team', canEdit: true, breadcrumbSettingsTarget: document.getElementById('breadcrumb'), onGuardChange: (value) => { guard = value }, requestLeave: (action) => action() }
    await act(async () => root.render(createElement(BoardBusView, props)))
    assert.deepEqual([...document.querySelector('.board-bus-view > section.board-bus-section').children].map((element) => element.classList[0]), ['practice-sheet-header', 'board-bus-toolbar', 'board-bus-content'])
    assert.equal(document.querySelectorAll('.board-bus-card').length, 3)
    assert.equal(document.querySelectorAll('.board-bus-card:not(:has(.board-bus-seat.is-occupied))').length, 3)
    assert.equal(document.querySelectorAll('.board-bus-seat').length, 168)
    assert.ok(document.querySelector('.board-bus-header .primary-button.practice-sheet-edit-event'))
    assert.equal(document.querySelector('#breadcrumb button'), null)
    assert.ok(document.querySelector('.board-bus-header .practice-sheet-header-meta-overlay .practice-sheet-meta'))
    assert.ok(document.querySelector('.board-bus-header .practice-sheet-meta').textContent.includes(new Date('2026-12-29T00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })))
    assert.ok(document.querySelector('.board-bus-header .practice-sheet-meta').textContent.includes(new Date(2000, 0, 1, 15, 30).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })))
    assert.equal(document.querySelector('.board-bus-header .practice-sheet-event-notes').textContent, 'NotesUse the west entrance')
    assert.equal(document.querySelector('.board-bus-legacy'), null)
    assert.doesNotMatch(document.querySelector('.board-bus-view').textContent, /Old list/)
    const player = [...document.querySelectorAll('.board-bus-person')].find((button) => button.textContent.includes('Jane Smith'))
    assert.match(player.textContent, /#00 \| Grade 11/)
    assert.doesNotMatch([...document.querySelectorAll('.board-bus-person')].find((button) => button.textContent.includes('Sam Jones')).textContent, /Grade/)
    assert.doesNotMatch([...document.querySelectorAll('.board-bus-person')].find((button) => button.textContent.includes('Alex Smith')).textContent, /Grade/)
    const seat = document.querySelector('[aria-label="Bus 1 seat 1A: Empty"]')
    const transfer = {
      value: '',
      /** Store the dragged seat occupant. */
      setData(_type, value) { this.value = value },
      /** Return the stored drag payload. */
      getData() { return this.value },
    }
    const drag = new dom.window.Event('dragstart', { bubbles: true })
    Object.defineProperty(drag, 'dataTransfer', { value: transfer })
    const drop = new dom.window.Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(drop, 'dataTransfer', { value: transfer })
    const hover = new dom.window.Event('dragover', { bubbles: true, cancelable: true })
    await act(async () => player.dispatchEvent(drag))
    await act(async () => seat.dispatchEvent(hover))
    assert.ok(seat.classList.contains('is-drop-target'))
    await act(async () => seat.parentElement.dispatchEvent(new dom.window.MouseEvent('dragleave', { bubbles: true, relatedTarget: seat })))
    assert.ok(seat.classList.contains('is-drop-target'))
    await act(async () => seat.parentElement.dispatchEvent(new dom.window.MouseEvent('dragleave', { bubbles: true, relatedTarget: document.body })))
    assert.ok(!seat.classList.contains('is-drop-target'))
    await act(async () => seat.dispatchEvent(hover))
    await act(async () => seat.parentElement.dispatchEvent(drop))
    assert.ok(!document.querySelector('.is-drop-target'))
    assert.ok(document.querySelector('[aria-label="Bus 1 seat 1A: J. Smith"]'))
    const occupiedSeat = document.querySelector('[aria-label="Bus 1 seat 1A: J. Smith"]')
    await act(async () => occupiedSeat.dispatchEvent(drag))
    await act(async () => occupiedSeat.dispatchEvent(hover))
    assert.ok(occupiedSeat.classList.contains('is-drop-target'))
    await act(async () => occupiedSeat.dispatchEvent(new dom.window.Event('dragend', { bubbles: true })))
    assert.ok(!document.querySelector('.is-drop-target'))
    assert.equal(guard.dirty, true)
    await act(async () => [...document.querySelectorAll('.board-bus-person')].find((button) => button.textContent.includes('Alex Smith')).click())
    await act(async () => document.querySelector('[aria-label="Bus 2 seat 14D: Empty"]').click())
    assert.ok(document.querySelector('[aria-label="Bus 2 seat 14D: A. Smith"]'))
    assert.deepEqual([...document.querySelectorAll('.board-bus-card:not(:has(.board-bus-seat.is-occupied))')].map((bus) => bus.getAttribute('aria-label')), ['Bus 3'])
    await act(async () => assert.equal(await guard.save(), true))
    assert.equal(record.busSeats[0][0].id, 'player')
    assert.equal(record.busSeats[1][55].id, 'coach')
    assert.equal(record.busSeatsRevision, 1)
    await act(async () => root.render(createElement(BoardBusView, { ...props, key: 'reopened' })))
    assert.ok(document.querySelector('[aria-label="Bus 1 seat 1A: J. Smith"]'))
    await act(async () => document.querySelector('[aria-label="Remove J. Smith from bus 1 seat 1A"]').click())
    assert.ok([...document.querySelectorAll('.board-bus-person')].some((button) => button.textContent.includes('Jane Smith')))
    assert.deepEqual([...document.querySelectorAll('.board-bus-card:not(:has(.board-bus-seat.is-occupied))')].map((bus) => bus.getAttribute('aria-label')), ['Bus 1', 'Bus 3'])
    assert.equal(guard.dirty, true)
    let printed = 0
    window.print = () => { printed += 1 }
    /** Open the Board Bus menu and choose an action. */
    const chooseMenuItem = async (label) => {
      await act(async () => document.querySelector('[aria-label="Board Bus options"]').click())
      await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === label).click())
    }
    await chooseMenuItem('Print')
    assert.equal(printed, 1)
    await chooseMenuItem('Refresh')
    assert.ok(document.querySelector('[aria-label="Bus 1 seat 1A: J. Smith"]'))
    assert.equal(guard.dirty, false)

    let range
    /** Build bus seating with optional occupants in the first seats. */
    const seats = (...occupants) => [0, 1, 2].map((bus) => Array.from({ length: 56 }, (_, seat) => seat === 0 ? occupants[bus] || null : null))
    /** Create a previous Board Bus event for import tests. */
    const trip = (id, eventDate, busSeats) => ({ id, name: id, eventType: 'Board Bus', eventDate, busSeats })
    api.listScheduleEvents = async (value) => {
      range = value
      return { items: [
        trip('older', '2026-11-01', seats({ kind: 'player', id: 'player' })),
        trip('recent', '2026-12-01', seats({ kind: 'player', id: 'departed' }, { kind: 'player', id: 'other' }, { kind: 'staff', id: 'coach' })),
        trip('empty', '2026-12-20', seats()),
      ] }
    }
    await chooseMenuItem('Import Previous Rosters')
    assert.deepEqual(range, { start: '2026-10-29', end: '2026-12-29' })
    assert.ok(document.querySelector('[aria-label="Bus 1 seat 1A: Empty"]'))
    assert.ok(document.querySelector('[aria-label="Bus 2 seat 1A: Jones"]'))
    assert.ok(document.querySelector('[aria-label="Bus 3 seat 1A: A. Smith"]'))
    assert.match(document.querySelector('[role="status"]').textContent, /Imported 2 from recent.*Skipped 1/)
    assert.equal(guard.dirty, true)
    await chooseMenuItem('Empty Seats')
    assert.equal(document.querySelectorAll('.board-bus-seat.is-occupied').length, 0)
    assert.deepEqual([...document.querySelectorAll('.board-bus-person strong')].map((person) => person.textContent.trim()).sort(), ['Alex Smith', 'Jane Smith', 'Sam Jones'])
    assert.equal(guard.dirty, true)
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.MutationObserver
    delete globalThis.ResizeObserver
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})

test('Board Bus restores its breadcrumb, edits event details and returns to schedule', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.sessionStorage = dom.window.sessionStorage
  globalThis.MutationObserver = dom.window.MutationObserver
  globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window)
  globalThis.ResizeObserver = class {
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
    disconnect() {}
  }
  dom.window.scrollTo = () => {}
  dom.window.HTMLElement.prototype.checkVisibility = () => true
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  const root = createRoot(document.getElementById('root'))
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  let event = { id: 'bus', name: 'Away trip', eventType: 'Board Bus', eventDate: today }
  const api = new Proxy({
    getScheduleEvent: async () => event,
    listScheduleEvents: async () => ({ items: [event] }),
    listGamePlans: async () => ({ items: [] }),
    members: async () => ({ items: [] }),
    roster: async () => ({ items: [] }),
    updateScheduleEvent: async (_id, payload) => { event = { ...event, ...payload }; return event },
    breadcrumbCache: { subscribe: () => () => {}, getSnapshot: () => 0, setOwner: () => {}, clear: () => {} },
  }, { get: (target, key) => key in target ? target[key] : async () => ({ items: [] }) })
  api.breadcrumbs = api
  sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({ view: 'teamSchedule', parent: null, boardBus: { id: 'bus', name: 'Away trip' } }))
  try {
    const { WorkspaceApp } = await server.ssrLoadModule('/src/App.jsx')
    const props = { authUser: { userId: 'coach', name: 'Coach', preferences: {} }, workspace: { id: 'workspace-1', name: 'Team', kind: 'team', capabilities: { edit: true }, subscription: { kind: 'team' }, usage: {}, limits: {} }, api, requestLeave: (action) => action(), onGuardChange: () => {}, onWorkspaceUpdated: () => {} }
    await act(async () => root.render(createElement(WorkspaceApp, props)))
    const breadcrumbs = document.querySelector('nav[aria-label="Breadcrumb"]')
    assert.match(breadcrumbs.textContent, /Team Schedule.*Away trip/)
    assert.ok(document.querySelector('.breadcrumb-view:not([hidden]) .board-bus-view'))
    await act(async () => document.querySelector('.board-bus-header .practice-sheet-edit-event').click())
    const nameInput = [...document.querySelectorAll('.schedule-dialog label')].find((label) => label.textContent.includes('Event name')).querySelector('input')
    await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(nameInput, 'Updated trip'); nameInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })) })
    await act(async () => document.querySelector('.schedule-dialog').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.match(breadcrumbs.textContent, /Updated trip/)
    await act(async () => [...breadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Team Schedule')).click())
    assert.ok(!breadcrumbs.textContent.includes('Updated trip'))
    assert.ok(document.querySelector('.breadcrumb-view:not([hidden]) .team-schedule'))
    await act(async () => document.querySelector('[aria-label="Schedule view options"]').click())
    await act(async () => [...document.querySelectorAll('[role="menuitemradio"]')].find((item) => item.textContent.includes('Grid View')).click())
    await act(async () => document.querySelector('.schedule-grid-view tbody tr').dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true })))
    assert.match(breadcrumbs.textContent, /Team Schedule.*Updated trip/)
    assert.ok(document.querySelector('.breadcrumb-view:not([hidden]) .board-bus-view'))
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.sessionStorage
    delete globalThis.MutationObserver
    delete globalThis.getComputedStyle
    delete globalThis.ResizeObserver
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})