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

const EVENT_CASES = [
  { id: 'film-1', eventType: 'Film Review', slug: 'film-review', name: 'Red Zone Film', location: 'Film Room', startTime: '15:30', endTime: '16:15', notes: 'Bring notebooks' },
  { id: 'meal-1', eventType: 'Team Meal', slug: 'team-meal', name: 'Pre-Game Dinner', location: 'Cafeteria', startTime: '17:00', endTime: '18:00', notes: 'Pasta night' },
  { id: 'meet-1', eventType: 'Team Meeting', slug: 'team-meeting', name: 'Captains Meeting', location: 'Auditorium', startTime: '14:45', endTime: '15:15', notes: 'Leadership review' },
  { id: 'scrim-1', eventType: 'Scrimmage', slug: 'scrimmage', name: 'Blue-Gold Scrimmage', opponent: 'North Tigers', location: 'Main Field', startTime: '18:00', endTime: '19:30', notes: 'Full pads' },
  { id: '7v7-1', eventType: '7v7', slug: '7v7', name: 'Passing League 7v7', opponent: 'West Panthers', location: 'Turf Field', startTime: '16:30', endTime: '17:30', notes: 'Helmets only' },
  { id: 'other-1', eventType: 'Other', slug: 'other', name: 'Equipment Check', location: 'Fieldhouse', startTime: '13:00', endTime: '13:45', notes: 'Helmets and pads' },
]

test('ScheduleEventView renders header, meta overlay, Edit Event, and Take Attendance for all four event types', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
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

  const records = new Map(EVENT_CASES.map((item) => [item.id, { ...item, eventDate: '2026-12-29' }]))
  const api = {
    getScheduleEvent: async (id) => structuredClone(records.get(id)),
    updateScheduleEvent: async (id, payload) => {
      const next = { ...records.get(id), ...structuredClone(payload) }
      records.set(id, next)
      return structuredClone(next)
    },
    listGamePlans: async () => ({ items: [] }),
    roster: async () => ({
      items: [
        { id: 'p1', first_name: 'Jane', last_name: 'Smith', jersey_number: '12' },
        { id: 'p2', first_name: 'Sam', last_name: 'Jones', jersey_number: '24' },
      ],
    }),
  }

  try {
    const { ScheduleEventView } = await server.ssrLoadModule('/src/components/ScheduleEventView.jsx')
    for (const item of EVENT_CASES) {
      await act(async () => root.render(createElement(ScheduleEventView, {
        key: item.id,
        api,
        eventId: item.id,
        workspaceKind: 'team',
        canEdit: true,
        requestLeave: (action) => action(),
      })))
      const section = document.querySelector(`.schedule-event-view > section.schedule-event-section.schedule-event-view-${item.slug}`)
      assert.ok(section, `missing section for ${item.eventType}`)
      const header = section.querySelector(`header.practice-sheet-header.schedule-event-header.schedule-event-header-${item.slug}`)
      assert.ok(header, `missing header for ${item.eventType}`)
      assert.equal(header.querySelector('.practice-sheet-eyebrow').textContent, item.eventType)
      assert.equal(header.querySelector('h1').textContent, item.name)
      const metaOverlay = header.querySelector('.practice-sheet-header-meta-overlay')
      assert.ok(metaOverlay)
      assert.ok(metaOverlay.textContent.includes(item.location))
      if (item.opponent) assert.ok(metaOverlay.textContent.includes(`Opponent${item.opponent}`))
      assert.equal(header.querySelector('.practice-sheet-event-notes').textContent, `Notes${item.notes}`)
      assert.ok(header.querySelector('.primary-button.practice-sheet-edit-event'))
      const attendanceButton = section.querySelector('.schedule-event-body button.schedule-event-attendance-button')
      assert.ok(attendanceButton)
      assert.match(attendanceButton.textContent, /Take Attendance/)
    }

    // Take Attendance on Film Review and verify badge and reopen.
    await act(async () => root.render(createElement(ScheduleEventView, {
      key: 'attendance-flow',
      api,
      eventId: 'film-1',
      workspaceKind: 'team',
      canEdit: true,
      requestLeave: (action) => action(),
    })))
    await act(async () => document.querySelector('.schedule-event-attendance-button').click())
    const dialog = document.querySelector('[role="dialog"][aria-labelledby="practice-attendance-title"]')
    assert.ok(dialog)
    await act(async () => dialog.querySelector('[aria-label="Attendance for Jane Smith"] [data-status="present"]').click())
    await act(async () => dialog.querySelector('[aria-label="Attendance for Sam Jones"] [data-status="absent"]').click())
    await act(async () => dialog.querySelector('button[type="submit"]').click())
    assert.equal(document.querySelector('[aria-labelledby="practice-attendance-title"]'), null)
    const badge = document.querySelector('.schedule-event-header button.practice-attendance-badge')
    assert.ok(badge)
    assert.match(badge.textContent, /Attendance taken: 1 present, 1 absent/)
    await act(async () => badge.click())
    assert.ok(document.querySelector('[role="dialog"][aria-labelledby="practice-attendance-title"]'))
    await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find((button) => button.textContent === 'Cancel').click())

    // Individual workspace and read-only mode do not allow editing or taking attendance.
    await act(async () => root.render(createElement(ScheduleEventView, {
      key: 'individual',
      api,
      eventId: 'film-1',
      workspaceKind: 'individual',
      canEdit: true,
      requestLeave: (action) => action(),
    })))
    assert.equal(document.querySelector('.schedule-event-attendance-button'), null)
    assert.ok(document.querySelector('.practice-sheet-edit-event'))
    assert.ok(document.querySelector('.schedule-event-header span.practice-attendance-badge'))

    await act(async () => root.render(createElement(ScheduleEventView, {
      key: 'readonly',
      api,
      eventId: 'film-1',
      workspaceKind: 'team',
      canEdit: false,
      requestLeave: (action) => action(),
    })))
    assert.equal(document.querySelector('.schedule-event-attendance-button'), null)
    assert.equal(document.querySelector('.practice-sheet-edit-event'), null)
    assert.ok(document.querySelector('.schedule-event-header span.practice-attendance-badge'))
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

test('Team Calendar drills into Film Review, Team Meal, Team Meeting, and Other breadcrumb views and restores state', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.sessionStorage = dom.window.sessionStorage
  globalThis.localStorage = dom.window.localStorage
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
  const events = new Map(EVENT_CASES.map((item) => [item.id, { ...item, eventDate: today }]))
  const api = new Proxy({
    getScheduleEvent: async (id) => structuredClone(events.get(id)),
    listScheduleEvents: async () => ({ items: [...events.values()].map((item) => structuredClone(item)) }),
    listGamePlans: async () => ({ items: [] }),
    roster: async () => ({ items: [{ id: 'p1', first_name: 'Jane', last_name: 'Smith', jersey_number: '12' }] }),
    updateScheduleEvent: async (id, payload) => {
      const next = { ...events.get(id), ...structuredClone(payload) }
      events.set(id, next)
      return structuredClone(next)
    },
    breadcrumbCache: { subscribe: () => () => {}, getSnapshot: () => 0, setOwner: () => {}, clear: () => {} },
  }, { get: (target, key) => key in target ? target[key] : async () => ({ items: [] }) })
  api.breadcrumbs = api

  sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({ view: 'teamSchedule' }))

  try {
    const { WorkspaceApp } = await server.ssrLoadModule('/src/App.jsx')
    const props = {
      authUser: { userId: 'coach', name: 'Coach', preferences: {} },
      workspace: { id: 'workspace-1', name: 'Team', kind: 'team', capabilities: { edit: true, delete: false }, subscription: { kind: 'team' }, usage: {}, limits: {} },
      api,
      requestLeave: (action) => action(),
      onGuardChange: () => {},
      onWorkspaceUpdated: () => {},
    }
    await act(async () => root.render(createElement(WorkspaceApp, props)))
    const breadcrumbs = document.querySelector('nav[aria-label="Breadcrumb"]')

    for (const item of EVENT_CASES) {
      const pill = [...document.querySelectorAll(`.schedule-event-${item.slug} .schedule-event-content`)].find((button) => button.textContent.includes(item.name))
      assert.ok(pill, `calendar pill missing for ${item.eventType}`)
      await act(async () => pill.click())
      assert.match(breadcrumbs.textContent, new RegExp(`Team Schedule.*${item.name}`))
      assert.ok(document.querySelector(`.breadcrumb-view:not([hidden]) > .schedule-event-view > section.schedule-event-view-${item.slug} > header.schedule-event-header-${item.slug}`))
      assert.ok(document.querySelector('.breadcrumb-view:not([hidden]) .schedule-event-attendance-button'))

      await act(async () => [...breadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Team Schedule')).click())
      assert.ok(document.querySelector('.breadcrumb-view:not([hidden]) > .team-schedule'))
    }

    // Edit Event from Team Meal breadcrumb view updates both header and breadcrumb name.
    await act(async () => [...document.querySelectorAll('.schedule-event-team-meal .schedule-event-content')].find((button) => button.textContent.includes('Pre-Game Dinner')).click())
    await act(async () => document.querySelector('.schedule-event-header .practice-sheet-edit-event').click())
    const nameInput = [...document.querySelectorAll('.schedule-dialog label')].find((label) => label.textContent.includes('Event name')).querySelector('input')
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(nameInput, 'Thursday Team Dinner')
      nameInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await act(async () => document.querySelector('.schedule-dialog').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.match(breadcrumbs.textContent, /Thursday Team Dinner/)
    assert.equal(document.querySelector('.schedule-event-header h1').textContent, 'Thursday Team Dinner')

    // Scrimmage and 7v7 omit Related Game in Add/Edit Event dialogs while Other keeps it.
    await act(async () => [...breadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Team Schedule')).click())
    await act(async () => [...document.querySelectorAll('button')].find((button) => button.textContent.includes('New Event')).click())
    const typeSelect = [...document.querySelectorAll('.schedule-dialog label')].find((label) => label.textContent.includes('Event type')).querySelector('select')
    for (const type of ['Scrimmage', '7v7']) {
      await act(async () => {
        typeSelect.value = type
        typeSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
      })
      assert.equal([...document.querySelectorAll('.schedule-dialog label')].some((label) => label.textContent.includes('Related Game')), false, `Related Game should be hidden for ${type}`)
      assert.equal([...document.querySelectorAll('.schedule-dialog label')].some((label) => label.textContent.includes('Opponent')), true, `Opponent should be shown for ${type}`)
    }
    await act(async () => {
      typeSelect.value = 'Other'
      typeSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    })
    assert.equal([...document.querySelectorAll('.schedule-dialog label')].some((label) => label.textContent.includes('Related Game')), true)
    assert.equal([...document.querySelectorAll('.schedule-dialog label')].some((label) => label.textContent.includes('Opponent')), false)
    await act(async () => [...document.querySelectorAll('.schedule-dialog button')].find((button) => button.textContent === 'Cancel').click())

    // Editing an existing Scrimmage or 7v7 shows Opponent, omits Related Game, and updates calendar + header.
    for (const [slug, name, opponent, nextOpponent] of [['scrimmage', 'Blue-Gold Scrimmage', 'North Tigers', 'East Lions'], ['7v7', 'Passing League 7v7', 'West Panthers', 'South Hawks']]) {
      const card = [...document.querySelectorAll(`.schedule-event-${slug} .schedule-event-content`)].find((button) => button.textContent.includes(name))
      assert.ok(card.textContent.includes(`vs. ${opponent}`))
      await act(async () => card.click())
      await act(async () => document.querySelector('.schedule-event-header .practice-sheet-edit-event').click())
      assert.equal([...document.querySelectorAll('.schedule-dialog label')].some((label) => label.textContent.includes('Related Game')), false)
      const opponentInput = [...document.querySelectorAll('.schedule-dialog label')].find((label) => label.textContent.includes('Opponent')).querySelector('input')
      assert.equal(opponentInput.value, opponent)
      await act(async () => {
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(opponentInput, nextOpponent)
        opponentInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
      })
      await act(async () => document.querySelector('.schedule-dialog').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
      assert.ok(document.querySelector('.schedule-event-header .practice-sheet-header-meta-overlay').textContent.includes(`Opponent${nextOpponent}`))
      await act(async () => [...breadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Team Schedule')).click())
    }
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.sessionStorage
    delete globalThis.localStorage
    delete globalThis.MutationObserver
    delete globalThis.getComputedStyle
    delete globalThis.ResizeObserver
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})
