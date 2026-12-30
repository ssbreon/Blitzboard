/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { JSDOM } from 'jsdom'
import { ScheduleView, defaultRelatedGameId, duplicateScheduleEventPayload, practiceGamePlans, practiceGamePlanRange, scheduleMonths, schedulePeriod, scheduleLoadPeriod, shiftScheduleDate, buildCalendarDays } from '../utils/scheduleCalendar.js'
import { buildGamePlanCards, gamePreparation, generatedPracticeScriptPayload, linkableGamePlanActivities, moveGamePlanCard, nextPreparationActivity, reorderGamePlanCards, scoutPlayName } from '../utils/gamePlanWorkspace.js'

test('Board Bus basic event dialog and duplication use seat assignments', async () => {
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
  const saved = []
  try {
    const { ScheduleEventDialog, TeamSchedule } = await server.ssrLoadModule('/src/components/TeamSchedule.jsx')
    const api = { listGamePlans: async () => ({ items: [] }) }
    const event = { id: 'bus', kind: 'event', eventType: 'Board Bus', name: 'Board Bus', eventDate: '2026-11-10', busRosters: ['Coach Adams\nPlayer One', '', ''], busSeats: Array.from({ length: 3 }, () => Array(56).fill(null)) }
    const props = { api, initialEvent: event, canEdit: true, onCancel: () => {}, onSave: async (value) => saved.push(value) }
    await act(async () => root.render(createElement(ScheduleEventDialog, props)))
    assert.ok(!document.body.textContent.includes('Add Bus Rosters?'))
    assert.equal(document.querySelector('aside'), null)
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.equal(saved[0].eventType, 'Board Bus')
    assert.equal(saved[0].busRosters, undefined)
    const copy = duplicateScheduleEventPayload(event, 'Second Bus')
    assert.equal(copy.busRosters, undefined)
    assert.equal(copy.addBusRosters, undefined)
    assert.deepEqual(copy.busSeats, event.busSeats)
    assert.notEqual(copy.busSeats[0], event.busSeats[0])
    await act(async () => root.render(createElement(ScheduleEventDialog, { ...props, key: 'other', initialEvent: { ...event, eventType: 'Other' } })))
    assert.ok(!document.body.textContent.includes('Add Bus Rosters?'))
    assert.equal(document.querySelector('aside'), null)
    const created = []
    const scheduleApi = {
      breadcrumbCache: { subscribe: () => () => {}, getSnapshot: () => 0 },
      listGamePlans: async () => ({ items: [] }),
      listScheduleEvents: async () => ({ items: [] }),
      createScheduleEvent: async (value) => { created.push(value); return { ...value, id: 'created' } },
    }
    await act(async () => root.render(createElement(TeamSchedule, { api: scheduleApi, canEdit: true, displayMode: 'calendar' })))
    await act(async () => [...document.querySelectorAll('button')].find((button) => button.textContent.includes('New Event')).click())
    const typeSelect = [...document.querySelectorAll('label')].find((label) => label.textContent.includes('Event type')).querySelector('select')
    await act(async () => { typeSelect.value = 'Board Bus'; typeSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true })) })
    const nameInput = [...document.querySelectorAll('label')].find((label) => label.textContent.includes('Event name')).querySelector('input')
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(nameInput, 'Travel')
      nameInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.equal(created[0].eventType, 'Board Bus')
    assert.equal(created[0].busRosters, undefined)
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

test('game overview links and unlinks installs independently of practices', async () => {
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
  const game = { id: 'game', name: 'Falcons' }
  const practice = { id: 'p1', name: 'Practice', eventType: 'Practice', eventDate: '2026-10-13', gamePlanIds: ['game', 'other-game'] }
  const books = [
    { id: 'existing', name: 'Existing Install', gameCardId: 'offense-installs', category: 'Offense', practiceEventIds: ['p1'] },
    { id: 'camp', name: 'Camp Install', gameCardId: 'defense-installs', category: 'Defense', practiceEventIds: ['camp-practice'] },
    { id: 'other', name: 'Other Game Install', gameCardId: 'offense-installs', category: 'Offense', gamePlanId: 'other-game' },
    { id: 'archived', name: 'Archived Install', gameCardId: 'offense-installs', recordStatus: 'Archived' },
    { id: 'book', name: 'Playbook', category: 'Offense' },
  ]
  const gameUpdates = []
  const playbookUpdates = []
  const api = {
    listPlaybooks: async () => ({ items: books }),
    listScoutPlays: async () => ({ items: [] }),
    listScheduleEvents: async () => ({ items: [practice] }),
    getGamePlan: async () => ({ ...game }),
    updateGamePlan: async (_, payload) => { gameUpdates.push(payload); Object.assign(game, payload); return { ...game } },
    updatePlaybook: async (...args) => { playbookUpdates.push(args) },
  }
  try {
    const { GamePlanWorkspace } = await server.ssrLoadModule('/src/components/GamePlanWorkspace.jsx')
    let editRequests = 0
    const props = { api, game, cards: [], onOpen: () => {}, onSlideshow: () => {}, onOpenReport: () => {}, onEditEvent: () => { editRequests += 1 } }
    await act(async () => root.render(createElement(GamePlanWorkspace, props)))
    await act(async () => document.querySelector('.gp-header .primary-button.gp-edit-event').click())
    assert.equal(editRequests, 1)
    const sidebar = document.querySelector('.gp-installs-section')
    assert.ok(sidebar.textContent.includes('Existing Install'))
    const linkInstallButton = [...sidebar.querySelectorAll('button')].find((button) => button.textContent.includes('Link Install'))
    await act(async () => linkInstallButton.click())
    let dialog = document.querySelector('[role="dialog"][aria-labelledby="link-game-plan-install-title"]')
    assert.ok(dialog)
    assert.ok(dialog.contains(document.activeElement))
    assert.equal(dialog.querySelector('button[type="submit"]').disabled, true)
    await act(async () => document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    assert.equal(document.querySelector('[aria-labelledby="link-game-plan-install-title"]'), null)
    assert.equal(document.activeElement, linkInstallButton)
    await act(async () => linkInstallButton.click())
    dialog = document.querySelector('[role="dialog"][aria-labelledby="link-game-plan-install-title"]')
    const options = [...dialog.querySelectorAll('.practice-sheet-attachment-option')]
    assert.deepEqual(options.map((option) => option.querySelector('strong').textContent), ['Camp Install', 'Other Game Install'])
    for (const option of options) await act(async () => option.querySelector('input').click())
    await act(async () => dialog.querySelector('button[type="submit"]').click())
    assert.deepEqual(gameUpdates[0], { installPlaybookIds: ['existing', 'camp', 'other'] })
    assert.ok(sidebar.textContent.includes('Camp Install'))
    assert.ok(sidebar.textContent.includes('Other Game Install'))
    await act(async () => root.render(createElement(GamePlanWorkspace, { ...props, reloadToken: 1 })))
    assert.ok(sidebar.textContent.includes('Camp Install'))
    await act(async () => linkInstallButton.click())
    const emptyDialog = document.querySelector('[aria-labelledby="link-game-plan-install-title"]')
    assert.ok(emptyDialog.textContent.includes('No unlinked installs are available.'))
    assert.equal(emptyDialog.querySelector('button[type="submit"]').disabled, true)
    await act(async () => [...emptyDialog.querySelectorAll('button')].find((button) => button.textContent === 'Cancel').click())
    await act(async () => sidebar.querySelector('[aria-label="Actions for Existing Install"]').click())
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Unlink from Game')).click())
    assert.deepEqual(gameUpdates[1], { installPlaybookIds: ['camp', 'other'] })
    assert.ok(!sidebar.textContent.includes('Existing Install'))
    assert.deepEqual(books[0].practiceEventIds, ['p1'])
    assert.deepEqual(playbookUpdates, [])
    await act(async () => root.render(createElement(GamePlanWorkspace, { ...props, reloadToken: 2 })))
    assert.ok(!sidebar.textContent.includes('Existing Install'))
    assert.ok(gamePreparation('other-game', books, [practice], []).installs.some((item) => item.id === 'existing'))
    await act(async () => root.render(createElement(GamePlanWorkspace, { ...props, readOnly: true, reloadToken: 2 })))
    assert.ok(![...sidebar.querySelectorAll('button')].some((button) => button.textContent.includes('Link Install')))
    await act(async () => sidebar.querySelector('[aria-label="Actions for Camp Install"]').click())
    assert.ok(![...document.querySelectorAll('[role="menuitem"]')].some((item) => item.textContent.includes('Unlink from Game')))
    const { ErrorDialogProvider } = await server.ssrLoadModule('/src/components/ErrorDialog.jsx')
    api.updateGamePlan = async () => { throw new Error('Unable to save install links') }
    await act(async () => root.render(createElement(ErrorDialogProvider, null, createElement(GamePlanWorkspace, props))))
    await act(async () => [...document.querySelectorAll('.gp-installs-section button')].find((button) => button.textContent.includes('Link Install')).click())
    const retryDialog = document.querySelector('[aria-labelledby="link-game-plan-install-title"]')
    await act(async () => retryDialog.querySelector('input').click())
    await act(async () => retryDialog.querySelector('button[type="submit"]').click())
    assert.ok(document.querySelector('[role="alertdialog"]').textContent.includes('Unable to save install links'))
    assert.ok(retryDialog.querySelector('input').checked)
    assert.deepEqual(game.installPlaybookIds, ['camp', 'other'])
    await act(async () => [...document.querySelectorAll('[role="alertdialog"] button')].find((button) => button.textContent === 'OK').click())
    await act(async () => [...retryDialog.querySelectorAll('button')].find((button) => button.textContent === 'Cancel').click())
    api.getGamePlan = async () => { throw new Error('Unable to load current game') }
    await act(async () => root.render(createElement(ErrorDialogProvider, null, createElement(GamePlanWorkspace, { ...props, key: 'load-failure' }))))
    assert.ok(document.querySelector('[role="alertdialog"]').textContent.includes('Unable to load current game'))
    assert.equal(document.querySelector('.gp-installs-section'), null)
    assert.equal(gameUpdates.length, 2)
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

test('game overview keeps installs in the sidebar with their actions and practice links', async () => {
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
  const updates = []
  const links = []
  const opened = []
  const openedReports = []
  const game = { id: 'game', name: 'Falcons', cardOrder: ['installs:i1', 'scoutingReports:r1', 'installs:i2', 'scoutingReports:r2'] }
  const practices = [
    { id: 'p1', name: 'Tuesday Practice', eventType: 'Practice', eventDate: '2026-10-13', gamePlanIds: [game.id] },
    { id: 'p2', name: 'Wednesday Practice', eventType: 'Practice', eventDate: '2026-10-14', gamePlanIds: [game.id] },
  ]
  const installs = [
    { id: 'i1', name: 'Base Install', gameCardId: 'offense-installs', category: 'Offense', practiceEventIds: ['p1'] },
    { id: 'i2', name: 'Pressure Install', gameCardId: 'defense-installs', category: 'Defense', practiceEventIds: ['p1'] },
  ]
  const reports = [
    { id: 'r1', name: 'Offense Report', unit: 'Offense', scoutingTendencies: [
      { id: 't1', tendency: 'Trips Right', notes: 'Run strength\nWatch motion' },
      { id: 't2', tendency: 42, notes: 'Notes only' },
      { id: 'empty', tendency: ' ', notes: '' },
    ] },
    { id: 'r2', name: 'Defense Report', unit: 'Defense' },
  ]
  const api = {
    listPlaybooks: async () => ({ items: installs }),
    listScoutPlays: async () => ({ items: reports }),
    listScheduleEvents: async () => ({ items: practices }),
    getGamePlan: async () => game,
    updateGamePlan: async (_, payload) => { updates.push(payload) },
    updatePlaybook: async (id, payload) => { links.push({ id, payload }) },
  }
  try {
    const { GamePlanWorkspace, GamePlanCardBoard } = await server.ssrLoadModule('/src/components/GamePlanWorkspace.jsx')
    const workspaceProps = {
      api, game, cards: [{ id: 'offense-installs' }, { id: 'defense-installs' }],
      onOpen: (_, item) => opened.push(item.id), onOpenReport: (item) => openedReports.push(item.id), reportActions: () => [],
    }
    await act(async () => root.render(createElement(GamePlanWorkspace, workspaceProps)))
    const summary = document.querySelector('.gp-summary-section')
    const sidebar = document.querySelector('.gp-overview-sidebar')
    assert.ok(summary.textContent.includes('Offense Report'))
    assert.equal(summary.querySelector('.gp-item-type-scoutingReports'), null)
    const reportGrip = summary.querySelector('[aria-label="Scouting Report: Offense Report"].is-draggable .gp-item-card-grip')
    assert.ok(reportGrip)
    assert.ok(summary.querySelector('[aria-label="Scouting Report: Offense Report"] .gp-event-icon .lucide-scan-search'))
    assert.ok(summary.querySelector('[aria-label="Scouting Report: Offense Report"] .gp-item-card-footer .gp-item-card-badges .category-badge'))
    const reportTendencies = summary.querySelector('[aria-label="Scouting Report: Offense Report"] .gp-card-tendencies')
    assert.ok(reportTendencies.textContent.includes('Trips Right'))
    assert.ok(reportTendencies.textContent.includes('Run strength\nWatch motion'))
    assert.ok(reportTendencies.textContent.includes('Notes only'))
    assert.equal(reportTendencies.querySelectorAll('li').length, 2)
    assert.equal(summary.querySelector('[aria-label="Scouting Report: Defense Report"] .gp-card-tendencies'), null)
    assert.ok(!summary.textContent.includes('Base Install'))
    assert.ok(sidebar.querySelector('.gp-installs-section').textContent.includes('Base Install'))
    assert.equal(sidebar.querySelector('.gp-item-type-installs'), null)
    assert.ok(sidebar.querySelector('[aria-label="Install: Base Install"] .gp-event-icon .lucide-book-open-check'))
    assert.ok(sidebar.querySelector('[aria-label="Install: Base Install"] .gp-item-card-footer .gp-item-card-badges .category-badge'))
    assert.ok(sidebar.querySelector('[aria-label="Install: Base Install"] .gp-item-card-header .gp-item-card-title'))
    const installGrip = sidebar.querySelector('[aria-label="Install: Base Install"].is-draggable .gp-item-card-grip')
    assert.ok(installGrip)
    assert.ok(!sidebar.querySelector('.gp-installs-section').textContent.includes('Offense Report'))
    assert.ok(sidebar.textContent.includes('Tuesday Practice'))
    assert.ok(sidebar.querySelector('.gp-schedule-event.schedule-event-practice .lucide-sport-shoe'))
    assert.equal(document.querySelector('.gp-item-card-open'), null)
    await act(async () => reportGrip.click())
    assert.deepEqual(openedReports, [])
    await act(async () => summary.querySelector('[aria-label="Scouting Report: Offense Report"]').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    assert.deepEqual(openedReports, ['r1'])
    await act(async () => installGrip.click())
    assert.deepEqual(opened, [])
    await act(async () => sidebar.querySelector('[aria-label="Install: Base Install"]').click())
    assert.deepEqual(opened, ['i1'])
    await act(async () => sidebar.querySelector('[aria-label="Actions for Base Install"]').click())
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Move Later')).click())
    assert.deepEqual(updates[0].cardOrder, ['installs:i2', 'scoutingReports:r1', 'installs:i1', 'scoutingReports:r2'])
    const reportDrag = new dom.window.Event('dragstart', { bubbles: true, cancelable: true })
    Object.defineProperty(reportDrag, 'dataTransfer', { value: { setData: () => {} } })
    await act(async () => reportGrip.dispatchEvent(reportDrag))
    await act(async () => summary.querySelector('[aria-label="Scouting Report: Defense Report"]').dispatchEvent(new dom.window.Event('drop', { bubbles: true, cancelable: true })))
    assert.deepEqual(updates[1].cardOrder, ['installs:i2', 'scoutingReports:r2', 'installs:i1', 'scoutingReports:r1'])
    assert.equal(sidebar.querySelector('.gp-item-link-button'), null)
    await act(async () => sidebar.querySelector('[aria-label="Actions for Base Install"]').click())
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Link Event')).click())
    const linkDialog = document.querySelector('[role="dialog"][aria-label="Link Base Install to practice"]')
    assert.ok(linkDialog)
    assert.ok(linkDialog.contains(document.activeElement))
    const practiceOption = [...linkDialog.querySelectorAll('.gp-item-link-option')].find((option) => option.textContent.includes('Wednesday Practice'))
    await act(async () => practiceOption.querySelector('input').click())
    assert.deepEqual(links[0], { id: 'i1', payload: { practiceEventIds: ['p1', 'p2'] } })
    await act(async () => document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    assert.equal(document.querySelector('[aria-label="Link Base Install to practice"]'), null)
    assert.equal(document.activeElement.getAttribute('aria-label'), 'Actions for Base Install')
    await act(async () => [...summary.querySelectorAll('.category-filter-badge')].find((button) => button.textContent === 'Defense').click())
    assert.ok(!summary.textContent.includes('Offense Report'))
    assert.ok(summary.textContent.includes('Defense Report'))
    assert.ok(sidebar.textContent.includes('Base Install'))
    api.listPlaybooks = async () => ({ items: [installs[0]] })
    await act(async () => root.render(createElement(GamePlanWorkspace, { ...workspaceProps, reloadToken: 1 })))
    const installCard = sidebar.querySelector('[aria-label="Install: Base Install"]')
    assert.equal(installCard.draggable, true)
    const dragStart = new dom.window.Event('dragstart', { bubbles: true, cancelable: true })
    Object.defineProperty(dragStart, 'dataTransfer', { value: { setData: () => {} } })
    await act(async () => installCard.querySelector('.gp-item-card-grip').dispatchEvent(dragStart))
    const practiceCard = [...sidebar.querySelectorAll('.gp-schedule-event')].find((item) => item.textContent.includes('Wednesday Practice'))
    await act(async () => practiceCard.dispatchEvent(new dom.window.Event('drop', { bubbles: true, cancelable: true })))
    assert.deepEqual(links[1], { id: 'i1', payload: { practiceEventIds: ['p1', 'p2'] } })
    await act(async () => root.render(createElement(GamePlanWorkspace, { ...workspaceProps, readOnly: true, reloadToken: 1 })))
    assert.equal(sidebar.querySelector('[aria-label="Install: Base Install"] .gp-item-card-grip'), null)
    assert.equal(sidebar.querySelector('[aria-label="Install: Base Install"].is-draggable'), null)
    assert.equal(summary.querySelector('.gp-item-card-grip'), null)
    assert.equal(summary.querySelector('.gp-item-card.is-draggable'), null)
    await act(async () => sidebar.querySelector('[aria-label="Actions for Base Install"]').click())
    assert.ok(![...document.querySelectorAll('[role="menuitem"]')].some((item) => item.textContent.includes('Link Event')))
    let openLinkEvents = 0
    const standaloneInstall = { ...installs[0], gamePlanGroup: 'installs', cardKey: 'installs:i1', unit: 'Offense', linkedEventIds: [] }
    await act(async () => root.render(createElement(GamePlanCardBoard, {
      group: 'installs', cards: [standaloneInstall], visibleCards: [standaloneInstall], practices: [], eventsById: new Map(),
      cardActions: () => [{ key: 'open', label: 'Open', onClick: () => {} }], onOpenLinkEvents: () => { openLinkEvents += 1 },
    })))
    await act(async () => document.querySelector('[aria-label="Actions for Base Install"]').click())
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Link Event')).click())
    assert.equal(openLinkEvents, 1)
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

test('practice script breadcrumb restores through its practice and returns to the sheet', async () => {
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
  const practice = { id: 'practice-1', name: 'Tuesday Practice', eventType: 'Practice', eventDate: '2026-10-13', gamePlanIds: ['game-1'], practiceSheet: { periods: [] } }
  const script = { id: 'script-1', name: 'Team Script', gameCardId: 'offense-scout', category: 'Offense', practiceEventIds: [practice.id] }
  const game = { id: 'game-1', name: 'Falcons', gameDate: '2026-10-16' }
  const api = new Proxy({
    getPlaybook: async () => script,
    getGamePlan: async () => game,
    getScheduleEvent: async () => practice,
    listPlaybooks: async () => ({ items: [script] }),
    listScheduleEvents: async () => ({ items: [practice] }),
    search: async () => ({ items: [{ ...script, entityType: 'playbooks', type: 'Practice Script' }] }),
    breadcrumbCache: { subscribe: () => () => {}, getSnapshot: () => 0, setOwner: () => {} },
  }, { get: (target, key) => key in target ? target[key] : async () => ({ items: [] }) })
  api.breadcrumbs = api
  sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({
    view: 'teamSchedule', parent: null, practice: { id: practice.id, name: practice.name, source: 'schedule' },
    gameCardId: script.gameCardId, cardPlaybookId: script.id,
  }))
  try {
    const { WorkspaceApp } = await server.ssrLoadModule('/src/App.jsx')
    const workspaceProps = {
      authUser: { userId: 'coach', name: 'Coach', preferences: {} },
      workspace: { id: 'workspace-1', name: 'Team', kind: 'individual', capabilities: { edit: true }, subscription: { kind: 'individual' }, usage: {}, limits: {} },
      api, requestLeave: (action) => action(), onGuardChange: () => {}, onWorkspaceUpdated: () => {},
    }
    await act(async () => root.render(createElement(WorkspaceApp, workspaceProps)))
    let breadcrumbs = document.querySelector('.responsive-breadcrumbs') || document.querySelector('nav[aria-label="Breadcrumb"]')
    assert.ok(breadcrumbs)
    assert.match(breadcrumbs.textContent, /Team Schedule.*Tuesday Practice.*Team Script/)
    const practiceButton = [...breadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Tuesday Practice'))
    assert.ok(practiceButton)
    await act(async () => practiceButton.click())
    assert.ok(!breadcrumbs.textContent.includes('Team Script'))
    assert.ok(document.querySelector('.practice-sheet'))
    await act(async () => document.querySelector('button[title="Open Practice Script: Team Script"]').click())
    assert.match(breadcrumbs.textContent, /Team Schedule.*Tuesday Practice.*Team Script/)
    /** Right-click a breadcrumb and choose a menu action. */
    const chooseCrumbAction = async (crumb, label) => {
      const item = [...breadcrumbs.querySelectorAll('li')].find((entry) => entry.textContent.includes(crumb))
      await act(async () => item.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
      await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((button) => button.textContent === label).click())
    }
    await chooseCrumbAction('Tuesday Practice', 'Pin')
    assert.match(breadcrumbs.textContent, /Tuesday Practice.*Team Schedule.*Team Script/)
    await chooseCrumbAction('Team Script', 'Close')
    await chooseCrumbAction('Tuesday Practice', 'Unpin')
    assert.match(breadcrumbs.textContent, /Team Schedule.*Tuesday Practice/)
    await chooseCrumbAction('Tuesday Practice', 'Pin')
    await act(async () => [...breadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Team Schedule')).click())
    assert.match(breadcrumbs.textContent, /Tuesday Practice.*Team Schedule/)
    await act(async () => breadcrumbs.querySelector('.breadcrumb-pinned button').click())
    assert.ok(document.querySelector('.practice-sheet'))
    assert.equal(breadcrumbs.textContent.match(/Tuesday Practice/g).length, 1)
    await act(async () => root.render(null))
    sessionStorage.clear()
    await act(async () => root.render(createElement(WorkspaceApp, workspaceProps)))
    breadcrumbs = document.querySelector('nav[aria-label="Breadcrumb"]')
    await act(async () => breadcrumbs.querySelector('.breadcrumb-pinned button').click())
    assert.ok(document.querySelector('.practice-sheet'))
    await chooseCrumbAction('Tuesday Practice', 'Close')
    assert.ok(!breadcrumbs.textContent.includes('Tuesday Practice'))
    await act(async () => root.render(null))
    sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({
      view: 'teamSchedule', parent: { kind: 'gamePlan', id: game.id },
      practice: { id: practice.id, name: practice.name, source: 'game' },
      gameCardId: script.gameCardId, cardPlaybookId: script.id,
    }))
    await act(async () => root.render(createElement(WorkspaceApp, workspaceProps)))
    const gameBreadcrumbs = document.querySelector('nav[aria-label="Breadcrumb"]')
    assert.match(gameBreadcrumbs.textContent, /Team Schedule.*Falcons.*Tuesday Practice.*Team Script/)
    await act(async () => [...gameBreadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Tuesday Practice')).click())
    assert.ok(!gameBreadcrumbs.textContent.includes('Team Script'))
    assert.ok(document.querySelector('.practice-sheet'))
    const search = document.querySelector('input[aria-label="Global search"]')
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(search, 'Team Script')
      search.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 450)) })
    await act(async () => document.querySelector('.global-search-results tbody tr').click())
    assert.match(gameBreadcrumbs.textContent, /Team Schedule.*Tuesday Practice.*Team Script/)
    assert.ok(!gameBreadcrumbs.textContent.includes('Falcons'))
    const install = { id: 'install-1', name: 'Unlinked Install', gameCardId: 'offense-installs', category: 'Offense', gamePlanId: game.id, practiceEventIds: [practice.id] }
    api.getPlaybook = async () => install
    api.getGamePlan = async () => { throw new Error('Unlinked install must not open the old game') }
    api.search = async () => ({ items: [{ ...install, entityType: 'playbooks', type: 'Install', gamePlanContexts: [] }] })
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(search, 'Unlinked Install')
      search.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 450)) })
    await act(async () => document.querySelector('.global-search-results tbody tr').click())
    assert.match(gameBreadcrumbs.textContent, /Playbooks.*Unlinked Install/)
    assert.ok(!gameBreadcrumbs.textContent.includes('Falcons'))
    await act(async () => root.render(null))
    sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({
      view: 'teamSchedule', parent: null, practice: { id: practice.id, name: practice.name, source: 'schedule' },
    }))
    api.getGamePlan = async () => ({ ...game, installPlaybookIds: [] })
    api.listPlaybooks = async () => ({ items: [script, install] })
    await act(async () => root.render(createElement(WorkspaceApp, workspaceProps)))
    await act(async () => document.querySelector('button[title="Open Install: Unlinked Install"]').click())
    const installBreadcrumbs = document.querySelector('nav[aria-label="Breadcrumb"]')
    assert.match(installBreadcrumbs.textContent, /Playbooks.*Unlinked Install/)
    assert.ok(!installBreadcrumbs.textContent.includes('Falcons'))
    await act(async () => document.querySelector('button[title="Open Tuesday Practice"]').click())
    assert.match(installBreadcrumbs.textContent, /Playbooks.*Unlinked Install.*Tuesday Practice/)
    assert.ok(document.querySelector('.practice-sheet'))
    await act(async () => [...installBreadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Unlinked Install')).click())
    assert.match(installBreadcrumbs.textContent, /Playbooks.*Unlinked Install/)
    assert.ok(!installBreadcrumbs.textContent.includes('Tuesday Practice'))
    breadcrumbs = installBreadcrumbs
    await chooseCrumbAction('Unlinked Install', 'Pin')
    await chooseCrumbAction('Unlinked Install', 'Edit')
    assert.ok(document.querySelector('.dialog-panel'))
    await chooseCrumbAction('Unlinked Install', 'Unpin')
    assert.ok(document.querySelector('.breadcrumb-view:not([hidden]) .schedule-install-library'))
    await act(async () => root.render(null))
    sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({
      view: 'teamSchedule', parent: null, practice: { id: practice.id, name: practice.name, source: 'schedule' },
    }))
    api.getGamePlan = async () => { const error = new Error('Game not found'); error.status = 404; throw error }
    await act(async () => root.render(createElement(WorkspaceApp, workspaceProps)))
    await act(async () => document.querySelector('button[title="Open Install: Unlinked Install"]').click())
    assert.match(document.querySelector('nav[aria-label="Breadcrumb"]').textContent, /Playbooks.*Unlinked Install/)

    await act(async () => root.render(null))
    game.installPlaybookIds = [install.id]
    const copies = []
    api.getGamePlan = async () => ({ ...game })
    api.listPlaybooks = async () => ({ items: [install, ...copies] })
    api.createPlaybook = async (payload) => { const copy = { ...payload, id: 'install-copy' }; copies.push(copy); return copy }
    api.updateGamePlan = async (_, payload) => { Object.assign(game, payload); return { ...game } }
    sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({
      view: 'teamSchedule', parent: { kind: 'gamePlan', id: game.id }, gamePlanTab: 'installs',
      gameCardId: 'offense-installs', cardPlaybookId: install.id,
    }))
    await act(async () => root.render(createElement(WorkspaceApp, workspaceProps)))
    const gamePlanInstallBreadcrumbs = document.querySelector('nav[aria-label="Breadcrumb"]')
    assert.match(gamePlanInstallBreadcrumbs.textContent, /Team Schedule.*Falcons.*Unlinked Install/)
    await act(async () => document.querySelector('button[title="Open Tuesday Practice"]').click())
    assert.match(gamePlanInstallBreadcrumbs.textContent, /Team Schedule.*Falcons.*Unlinked Install.*Tuesday Practice/)
    assert.ok(document.querySelector('.practice-sheet'))
    await act(async () => [...gamePlanInstallBreadcrumbs.querySelectorAll('button')].find((button) => button.textContent.includes('Unlinked Install')).click())
    assert.match(gamePlanInstallBreadcrumbs.textContent, /Team Schedule.*Falcons.*Unlinked Install/)
    assert.ok(!gamePlanInstallBreadcrumbs.textContent.includes('Tuesday Practice'))
    assert.ok(document.querySelector('.breadcrumb-view:not([hidden]) .schedule-install-library'))
    await act(async () => root.render(null))
    sessionStorage.setItem('blitzboard:breadcrumb:workspace-1', JSON.stringify({ view: 'teamSchedule', parent: { kind: 'gamePlan', id: game.id } }))
    await act(async () => root.render(createElement(WorkspaceApp, workspaceProps)))
    await act(async () => document.querySelector('[aria-label="Actions for Unlinked Install"]').click())
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Duplicate')).click())
    const duplicateDialog = document.querySelector('[role="dialog"][aria-labelledby="duplicate-item-title"]')
    const duplicateName = duplicateDialog.querySelector('input')
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(duplicateName, 'Copied Install')
      duplicateName.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    await act(async () => duplicateDialog.querySelector('button[type="submit"]').click())
    assert.deepEqual(game.installPlaybookIds, [install.id, 'install-copy'])
    assert.ok(document.querySelector('.gp-installs-section').textContent.includes('Copied Install'))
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

test('practice sheet cancel delegates unsaved changes to the shared guard', async () => {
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
  let loads = 0
  let guard
  let leaveRequest
  let editedEvent
  let savedPayloads = []
  let reloadSavedSheet = false
  const api = {
    members: async () => ({ items: [{ name: 'Coach Smith-Price' }, { name: 'Coach Heck' }, { name: 'Coach Heck' }] }),
    workspace: async () => ({ id: 'team', kind: 'team', name: 'Varsity Eagles' }),
    workspaceLogo: async () => new Blob(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], { type: 'image/svg+xml' }),
    getScheduleEvent: async () => { loads += 1; return { name: 'Practice', startTime: '15:30', ...(reloadSavedSheet ? { practiceSheet: savedPayloads.at(-1).practiceSheet } : {}) } },
    updateScheduleEvent: async (_, payload) => { savedPayloads.push(payload); return { name: 'Practice', startTime: '15:30', practiceSheet: payload.practiceSheet } },
  }

  try {
    const { PracticeSheet } = await server.ssrLoadModule('/src/components/PracticeSheet.jsx')
    await act(async () => root.render(createElement(PracticeSheet, {
      api, eventId: 'practice', canEdit: true, playbooks: [], activityGroupSuggestions: ['Team', 'QB', 'Custom'],
      onGuardChange: (value) => { guard = value },
      requestLeave: (action, title) => { leaveRequest = { action, title } },
      onEditEvent: (event) => { editedEvent = event },
    })))
    assert.equal(guard.dirty, false)
    await act(async () => document.querySelector('.practice-sheet-header .primary-button.practice-sheet-edit-event').click())
    assert.equal(leaveRequest.title, 'Edit Event')
    await act(async () => leaveRequest.action())
    assert.equal(editedEvent.name, 'Practice')
    assert.ok(document.querySelector('.practice-sheet-header .practice-sheet-print-logo')?.getAttribute('src'))
    assert.equal(document.querySelector('.practice-sheet-header .practice-sheet-print-team-name')?.textContent, 'Varsity Eagles')
    assert.deepEqual([...document.querySelectorAll('.practice-period-columns-header > span')].map((el) => el.textContent).filter(Boolean), ['#', 'Start', 'Minutes', 'Period', 'Group Breakdown', 'Practice Script'])
    assert.equal(document.querySelectorAll('.practice-period').length, 10)
    assert.equal(document.querySelector('input[aria-label="Period 1 start"]').value, '15:30')
    assert.ok(document.querySelector('.practice-plan-controls .practice-add-period'))
    assert.equal(document.querySelector('.practice-add-period-row'), null)
    await act(async () => document.querySelector('.practice-plan-controls .practice-add-period').click())
    assert.equal(guard.dirty, true)
    assert.equal(document.querySelectorAll('.practice-period').length, 11)
    const coachInput = document.querySelector('input[aria-label="Coach for period 1 activity 1"]')
    assert.deepEqual([...coachInput.list.options].map((option) => option.value), ['Coach Smith-Price', 'Coach Heck'])
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(coachInput, 'Guest Coach')
    await act(async () => coachInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    assert.equal(coachInput.value, 'Guest Coach')
    await act(async () => [...document.querySelectorAll('.practice-plan-controls button')].find((button) => button.textContent === 'Cancel').click())
    assert.equal(leaveRequest.title, 'Refresh Practice Sheet')
    assert.equal(loads, 1)
    assert.equal(document.querySelectorAll('.practice-period').length, 11)
    await act(async () => leaveRequest.action())
    assert.equal(loads, 2)
    assert.equal(document.querySelectorAll('.practice-period').length, 10)
    assert.equal(guard.dirty, false)

    // Filling only period 1 and saving strips blank pre-exploded rows from the persisted payload.
    const minutesInput = document.querySelector('input[aria-label="Period 1 minutes"]')
    const nameInput = document.querySelector('input[aria-label="Period 1 name"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(minutesInput, '15')
    await act(async () => minutesInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(nameInput, 'Stretch')
    await act(async () => nameInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    assert.equal(document.querySelector('input[aria-label="Period 2 start"]').value, '15:45')
    await act(async () => [...document.querySelectorAll('.practice-plan-controls button')].find((button) => button.textContent.includes('Save Sheet')).click())
    assert.equal(savedPayloads.length, 1)
    assert.equal(savedPayloads[0].practiceSheet.periods.length, 1)
    assert.equal(savedPayloads[0].practiceSheet.periods[0].name, 'Stretch')
    assert.equal(savedPayloads[0].practiceSheet.periods[0].duration, '15')
    assert.equal(guard.dirty, false)
    assert.ok(document.querySelector('.practice-sheet-header .practice-sheet-print-logo')?.getAttribute('src'))
    assert.equal(document.querySelector('.practice-sheet-header .practice-sheet-print-team-name')?.textContent, 'Varsity Eagles')
    assert.deepEqual([...document.querySelectorAll('.practice-period-columns-header > span')].map((el) => el.textContent).filter(Boolean), ['#', 'Start', 'Minutes', 'Period', 'Group Breakdown', 'Practice Script'])
    assert.equal(document.querySelectorAll('.practice-period').length, 10)

    // Toggling Group Breakdown reveals peer activity rows, auto-focuses the first empty Activity field, and shows saved counts when collapsed.
    const breakdownToggle = document.querySelector('button[aria-label="Group Breakdown for period 1"]')
    assert.equal(breakdownToggle.getAttribute('aria-expanded'), 'false')
    assert.equal(breakdownToggle.querySelector('.practice-group-toggle-text').textContent, 'Split')
    await act(async () => breakdownToggle.click())
    assert.equal(breakdownToggle.getAttribute('aria-expanded'), 'true')
    assert.equal(breakdownToggle.querySelector('.practice-group-toggle-text').textContent, '1 Group')
    assert.equal(document.querySelector('#practice-period-content-0').hidden, false)
    assert.equal(document.activeElement, document.querySelector('input[aria-label="Activity for period 1 row 1"]'))
    assert.equal(document.querySelectorAll('#practice-period-content-0 .practice-activity-row').length, 1)
    const groupInput = document.querySelector('input[aria-label="Group for period 1 activity 1"]')
    assert.deepEqual([...groupInput.list.options].map((option) => option.value), ['Team', 'QB', 'Custom'])
    assert.equal(groupInput.value, 'Team')
    for (const value of ['', 'C', 'Cu', 'Cus', 'Custom', '']) {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(groupInput, value)
      await act(async () => groupInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
      assert.equal(groupInput.value, value)
    }
    await act(async () => [...document.querySelectorAll('.practice-plan-controls button')].find((button) => button.textContent.includes('Save Sheet')).click())
    assert.equal(savedPayloads.at(-1).practiceSheet.periods[0].activities[0].group, '')
    await act(async () => document.querySelector('#practice-period-content-0 .practice-add-activity').click())
    assert.equal(document.querySelectorAll('#practice-period-content-0 .practice-activity-row').length, 2)
    assert.equal(breakdownToggle.querySelector('.practice-group-toggle-text').textContent, '2 Groups')
    const activity2Input = document.querySelector('input[aria-label="Activity for period 1 row 2"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(activity2Input, 'Route Tree')
    await act(async () => activity2Input.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    await act(async () => document.querySelector('button[aria-label="Move period 1 activity 2 up"]').click())
    assert.equal(document.querySelector('input[aria-label="Activity for period 1 row 1"]').value, 'Route Tree')
    await act(async () => breakdownToggle.click())
    assert.equal(breakdownToggle.getAttribute('aria-expanded'), 'false')
    assert.equal(document.querySelector('#practice-period-content-0').hidden, true)
    assert.equal(document.querySelector('.practice-period .practice-group-saved-count').textContent, '(1)')

    // Deleting a populated period uses DeleteConfirmationDialog rather than window.confirm.
    await act(async () => document.querySelector('button[aria-label="Delete period 1"]').click())
    const confirmDialog = document.querySelector('[role="alertdialog"]')
    assert.ok(confirmDialog)
    assert.ok(confirmDialog.textContent.includes('Stretch'))
    await act(async () => confirmDialog.querySelector('.dialog-cancel').click())
    assert.equal(document.querySelector('[role="alertdialog"]'), null)
    assert.equal(document.querySelectorAll('.practice-period').length, 10)
    await act(async () => document.querySelector('button[aria-label="Delete period 1"]').click())
    await act(async () => document.querySelector('[role="alertdialog"] .dialog-delete').click())
    assert.equal(document.querySelector('[role="alertdialog"]'), null)
    assert.equal(document.querySelectorAll('.practice-period').length, 9)
    reloadSavedSheet = true
    await act(async () => root.render(createElement(PracticeSheet, {
      key: 'reopened', api, eventId: 'practice', canEdit: true, playbooks: [],
      onGuardChange: (value) => { guard = value },
    })))
    assert.equal(document.querySelector('button[aria-label="Group Breakdown for period 1"]').getAttribute('aria-expanded'), 'true')
    assert.equal(document.querySelector('input[aria-label="Group for period 1 activity 1"]').value, '')
    assert.equal(guard.dirty, false)
    delete savedPayloads.at(-1).practiceSheet.periods[0].activities[0].group
    await act(async () => root.render(createElement(PracticeSheet, {
      key: 'legacy', api, eventId: 'practice', canEdit: true, playbooks: [],
      onGuardChange: (value) => { guard = value },
    })))
    assert.equal(document.querySelector('input[aria-label="Group for period 1 activity 1"]').value, 'Team')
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

test('game preparation counts only scripts linked to its practices', () => {
  const events = [
    { id: 'unlinked', eventType: 'Practice', eventDate: '2026-11-10', startTime: '15:00' },
    { id: 'practice', eventType: 'Practice', eventDate: '2026-11-11', startTime: '15:00', gamePlanIds: ['game'] },
    { id: 'practice-two', eventType: 'Practice', eventDate: '2026-11-12', startTime: '15:00', gamePlanIds: ['game'] },
    { id: 'film', eventType: 'Film Review', eventDate: '2026-11-12', gamePlanIds: ['game'] },
  ]
  const books = [
    { id: 'install', gamePlanId: 'game', gameCardId: 'offense-installs' },
    { id: 'shared-install', gameCardId: 'defense-installs', practiceEventIds: ['practice'] },
    { id: 'offseason-install', gameCardId: 'offense-installs', practiceEventIds: ['unlinked'] },
    { id: 'legacy', gamePlanId: 'game', gameCardId: 'offense-scout' },
    { id: 'shared', gamePlanId: 'other', practiceEventId: 'practice', gameCardId: 'defense-scout' },
    { id: 'unrelated', gamePlanId: 'game', practiceEventId: 'unlinked', gameCardId: 'offense-scout' },
    { id: 'multi-practice', gameCardId: 'offense-scout', practiceEventIds: ['practice', 'practice-two'] },
  ]
  const prep = gamePreparation('game', books, events, [])
  assert.deepEqual(prep.scripts.map((item) => item.id), ['shared', 'multi-practice'])
  assert.deepEqual(prep.installs.map((item) => item.id), ['install', 'shared-install'])
  assert.deepEqual(gamePreparation('game', books, events, [], ['offseason-install']).installs.map((item) => item.id), ['offseason-install'])
  assert.deepEqual(gamePreparation('game', books, events, [], []).installs, [])
  assert.equal(nextPreparationActivity(prep.activities, new Date('2026-11-11T12:00')).id, 'practice')
  assert.equal(nextPreparationActivity(prep.activities, new Date('2026-11-13T12:00')), null)
  const practice = { id: 'practice-id', name: 'Wednesday Practice', eventDate: '2026-11-11' }
  assert.deepEqual(generatedPracticeScriptPayload(practice, 'Offense'), {
    name: 'Wednesday Practice - Offense Script', category: 'Offense', year: 2026,
    gameCardId: 'offense-scout', practiceEventIds: ['practice-id'],
  })
  assert.equal(generatedPracticeScriptPayload(practice, 'Defense').gameCardId, 'defense-scout')
  assert.equal(generatedPracticeScriptPayload(practice, 'Special Teams').gameCardId, 'special-teams-scout')
  assert.equal(generatedPracticeScriptPayload(practice, 'No'), null)
})

test('events can relate to active Game Plans on the same day and in the following seven days', () => {
  assert.deepEqual(practiceGamePlanRange('2026-11-11'), { start: '2026-11-11', end: '2026-11-18' })
  const games = practiceGamePlans('2026-11-11', [
    { id: 'same-day', gameDate: '2026-11-11' },
    { id: 'next-day', gameDate: '2026-11-12' },
    { id: 'day-seven', gameDate: '2026-11-18' },
    { id: 'day-eight', gameDate: '2026-11-19' },
    { id: 'archived', gameDate: '2026-11-14', recordStatus: 'Archived' },
  ])
  assert.deepEqual(games.map((game) => game.id), ['same-day', 'next-day', 'day-seven'])
  assert.equal(defaultRelatedGameId(games), '')
  assert.equal(defaultRelatedGameId([games[0]]), 'same-day')
  assert.equal(defaultRelatedGameId([]), '')
})

test('schedule periods, navigation and shared calendar rendering', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), define: { 'import.meta.env.DEV': true, 'import.meta.env.VITE_AUTH_MODE': JSON.stringify('development'), 'import.meta.env.VITE_DEV_AUTH_SECRET': JSON.stringify('test-secret') }, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  try {
    const { MonthCalendar, YearCalendar, ScheduleEventDialog } = await server.ssrLoadModule('/src/components/TeamSchedule.jsx')
    const { CategoryBadge } = await server.ssrLoadModule('/src/components/CategoryBadge.jsx')
    const { getCategoryBadgeStyle } = await server.ssrLoadModule('/src/utils/categoryBadge.js')
    const { GamePlanCardBoard, GamePlanHeader, GamePlanUnitFilter, GamePlanWorkspace } = await server.ssrLoadModule('/src/components/GamePlanWorkspace.jsx')
    const { PracticeSheet } = await server.ssrLoadModule('/src/components/PracticeSheet.jsx')
    const { DEFAULT_PRACTICE_PERIOD_COUNT, PRACTICE_PLAN_GRID_COLUMNS, practicePeriodEndTime, practicePeriodGroupBreakdown, cascadePracticePeriodStarts, expandPracticePeriods, isPracticePeriodBlank, reorderPracticePeriods, reorderPracticeSheetAttachments, groupPracticeActivities, summarizePracticeActivities, practicePlanGridRows, practiceSheetTimeLabel, practiceSheetDateLabel, defaultPracticePeriodStart } = await server.ssrLoadModule('/src/utils/practiceSheet.jsx')
    const { PracticeScriptPlayGrid } = await server.ssrLoadModule('/src/components/PracticeScriptPlayGrid.jsx')
    const { DataGrid } = await server.ssrLoadModule('/src/components/DataGrid.jsx')
    assert.deepEqual(getCategoryBadgeStyle('Game - Away'), getCategoryBadgeStyle('Game'))
    assert.deepEqual(getCategoryBadgeStyle('Team Meal'), getCategoryBadgeStyle('Team Meeting'))
    assert.ok(renderToStaticMarkup(createElement(CategoryBadge, { value: 'Game - Away' })).includes('>Game - Away</span>'))
    assert.equal(scoutPlayName({ offFormation: 'ACE HAIL', offPlay: 'GAMECOCKS LEFT', defFront: '4-2-5', defStunt: 'TEX', defCoverage: 'C2' }), 'ACE HAIL GAMECOCKS LEFT vs 4-2-5 TEX C2')
    assert.equal(scoutPlayName({ offFormation: 'ACE HAIL' }), 'ACE HAIL')
    assert.equal(practiceSheetDateLabel('2026-11-18'), new Date('2026-11-18T00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))
    assert.equal(practiceSheetTimeLabel('15:40'), new Date(2000, 0, 1, 15, 40).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }))
    assert.equal(defaultPracticePeriodStart('15:40'), '15:40')
    assert.equal(defaultPracticePeriodStart('15:40:00'), '15:40')
    assert.equal(defaultPracticePeriodStart(''), '15:30')
    assert.equal(DEFAULT_PRACTICE_PERIOD_COUNT, 10)
    const expandedEmpty = expandPracticePeriods([], '15:45')
    assert.equal(expandedEmpty.length, 10)
    assert.equal(expandedEmpty[0].startTime, '15:45')
    assert.equal(expandedEmpty[1].startTime, '')
    assert.equal(isPracticePeriodBlank(expandedEmpty[0]), true)
    assert.equal(isPracticePeriodBlank({ startTime: '15:45', duration: '10', name: '', groupBreakdown: 'No', activities: [] }), false)
    assert.equal(isPracticePeriodBlank({ startTime: '15:45', duration: '', name: 'Stretch', groupBreakdown: 'No', activities: [] }), false)
    assert.equal(isPracticePeriodBlank({ startTime: '15:45', duration: '', name: '', groupBreakdown: 'No', practiceScriptId: 'scr-1', activities: [] }), false)
    const expandedPartial = expandPracticePeriods([{ id: 'p1', startTime: '15:30', duration: '15', name: 'Stretch', groupBreakdown: 'No', activities: [] }], '15:30')
    assert.equal(expandedPartial.length, 10)
    assert.equal(expandedPartial[1].startTime, '15:45')
    const scoutPlayGrid = renderToStaticMarkup(createElement(PracticeScriptPlayGrid, {
      api: {}, playbookId: 'script', title: 'Scout Plays', fetchRows: () => Promise.resolve([]), reloadToken: null,
      canEdit: true, suggestionLists: {
        offFormation: ['Trips Right'], offPlay: ['24 Zone'], defFront: ['Even Front'], defStunt: ['TEX'], defCoverage: ['Cover 3'],
      },
    }))
    for (const [field, value] of Object.entries({ offFormation: 'Trips Right', offPlay: '24 Zone', defFront: 'Even Front', defStunt: 'TEX', defCoverage: 'Cover 3' })) {
      assert.ok(scoutPlayGrid.includes(`id="scout-${field}-suggestions"`))
      assert.ok(scoutPlayGrid.includes(`<option value="${value}"></option>`))
    }
    assert.ok(scoutPlayGrid.indexOf('DEF Front') < scoutPlayGrid.indexOf('DEF Stunt'))
    assert.ok(scoutPlayGrid.indexOf('DEF Stunt') < scoutPlayGrid.indexOf('DEF Coverage'))
    const printViewStart = scoutPlayGrid.indexOf('class="practice-script-print-view"')
    const printViewEnd = scoutPlayGrid.indexOf('</div>', printViewStart)
    const printViewMarkup = scoutPlayGrid.slice(printViewStart, printViewEnd)
    assert.ok(printViewMarkup.includes('<h2>Scout Plays</h2>'))
    assert.ok(printViewMarkup.includes('<th scope="col">DEF Stunt</th>'))
    assert.ok(!printViewMarkup.includes('Play Thumbnail'))
    const defaultActivityGroups = ['Team', 'QB', 'RB', 'WR', 'OL', 'DB', 'LB', 'DLINE']
    assert.equal(summarizePracticeActivities([{ group: 'QB', name: 'Team Period', coach: 'Smith' }, { group: 'Team', name: 'Dynamic' }, { group: 'QB', name: 'Dropback' }], defaultActivityGroups), 'Team: Dynamic\nQB: Team Period (Smith), Dropback')
    assert.equal(summarizePracticeActivities([]), '—')
    assert.deepEqual(groupPracticeActivities([{ group: 'QB', name: 'Dropback', coach: 'Smith' }, { group: 'Team', name: 'Dynamic' }], defaultActivityGroups), [
      { group: 'Team', activities: [{ name: 'Dynamic', coach: '' }] },
      { group: 'QB', activities: [{ name: 'Dropback', coach: 'Smith' }] },
    ])
    assert.equal(practicePeriodGroupBreakdown(), 'No')
    assert.equal(practicePeriodGroupBreakdown({}), 'No')
    assert.equal(practicePeriodGroupBreakdown({ groupBreakdown: 'Yes' }), 'Yes')
    assert.deepEqual(reorderPracticeSheetAttachments(['install-a', 'script-b', 'install-c'], 'install-c', 'install-a'), ['install-c', 'install-a', 'script-b'])
    assert.deepEqual(reorderPracticeSheetAttachments(['install-a', 'script-b'], 'missing', 'install-a'), ['install-a', 'script-b'])
    assert.deepEqual(PRACTICE_PLAN_GRID_COLUMNS.map((column) => column.header), ['Start', 'Minutes', 'Period', 'Activities', 'Practice Script'])
    const practiceGridRows = practicePlanGridRows([
      { id: 'offense', name: 'Offense', startTime: '15:30', duration: '20', practiceScriptId: 'script-1', activities: [{ group: 'QB', name: 'Dropback', coach: 'Smith' }] },
      { id: 'defense', name: 'Defense', startTime: '15:50', duration: '10', activities: [{ group: 'LB', name: 'Pursuit' }] },
    ], [{ id: 'script-1', name: 'Team Offense Script' }])
    assert.deepEqual(practiceGridRows.map(({ start, minutes, period, activities, practiceScript }) => ({ start, minutes, period, activities, practiceScript })), [
      { start: '15:30', minutes: '20', period: 'Offense', activities: [{ group: 'QB', activities: [{ name: 'Dropback', coach: 'Smith' }] }], practiceScript: 'Team Offense Script' },
      { start: '15:50', minutes: '10', period: 'Defense', activities: [{ group: 'LB', activities: [{ name: 'Pursuit', coach: '' }] }], practiceScript: '' },
    ])
    assert.equal(practicePeriodEndTime('15:30', '20'), '15:50')
    assert.equal(practicePeriodEndTime('23:50', '20'), '00:10')
    assert.equal(practicePeriodEndTime('15:30', ''), '')
    assert.deepEqual(cascadePracticePeriodStarts([
      { startTime: '15:30', duration: '30' },
      { startTime: '15:50', duration: '15' },
      { startTime: '16:05', duration: '10' },
    ]).map((period) => period.startTime), ['15:30', '16:00', '16:15'])
    assert.deepEqual(cascadePracticePeriodStarts([
      { startTime: '16:00', duration: '20' },
      { startTime: '16:20', duration: '15' },
      { startTime: '16:35', duration: '10' },
    ]).map((period) => period.startTime), ['16:00', '16:20', '16:35'])
    assert.deepEqual(reorderPracticePeriods([
      { id: 'one', startTime: '15:30', duration: '20' },
      { id: 'two', startTime: '15:50', duration: '15' },
      { id: 'three', startTime: '16:05', duration: '10' },
    ], 2, 0).map(({ id, startTime }) => ({ id, startTime })), [
      { id: 'three', startTime: '15:30' },
      { id: 'one', startTime: '15:40' },
      { id: 'two', startTime: '16:00' },
    ])
    const loadingPractice = renderToStaticMarkup(createElement(PracticeSheet, { api: {}, eventId: 'practice', canEdit: true }))
    assert.ok(loadingPractice.includes('Loading practice'))
    assert.ok(!loadingPractice.includes('>Back</button>'))
    const workspaceMarkup = renderToStaticMarkup(createElement(GamePlanWorkspace, {
      api: {}, game: { id: 'game', opponent: 'Falcons <test>', gameDate: '2026-11-13' },
      readOnly: true, cards: [],
    }))
    assert.ok(workspaceMarkup.includes('Falcons &lt;test&gt;'))
    assert.ok(!workspaceMarkup.includes('gp-tabs'))
    assert.ok(!workspaceMarkup.includes('gp-filters'))
    assert.ok(!workspaceMarkup.includes('game-plan-folder-tree'))
    assert.ok(!workspaceMarkup.includes('>Install</button>'))
    assert.ok(!workspaceMarkup.includes('82%'))
    const samplePrep = {
      installs: [
        { id: 'inst-1', name: 'Test Offense Install', category: 'Offense', gameCardId: 'offense-installs', installPlays: [1, 2, 3, 4], practiceEventIds: ['prac-2'], ownerName: 'Coach S', updatedAt: '2026-12-23T12:00:00Z' },
        { id: 'inst-arch', name: 'Archived Install', category: 'Offense', recordStatus: 'Archived', gameCardId: 'offense-installs' },
      ],
      scripts: [
        { id: 'scr-1', name: 'Offense Practice Script for Test', category: 'Offense', gameCardId: 'offense-scout', playCount: 9, practiceEventIds: ['prac-1'], ownerName: 'Coach S', updatedAt: '2026-12-23T12:00:00Z' },
      ],
      reports: [
        { id: 'rep-1', name: 'Offense Scouting Report for Test', unit: 'Offense', template: 'Pro Set vs 4-3 Over', ownerName: 'Coach S', updatedAt: '2026-12-23T12:00:00Z' },
      ],
    }
    const builtCards = buildGamePlanCards(samplePrep, ['scoutingReports:rep-1', 'installs:inst-1'])
    assert.deepEqual(builtCards.map((card) => card.cardKey), ['scoutingReports:rep-1', 'installs:inst-1'])
    assert.deepEqual(reorderGamePlanCards(builtCards, 'installs:inst-1', 'scoutingReports:rep-1'), ['installs:inst-1', 'scoutingReports:rep-1'])
    assert.deepEqual(moveGamePlanCard(builtCards, 'installs:inst-1', -1), ['installs:inst-1', 'scoutingReports:rep-1'])
    const boardProps = {
      practices: [
        { id: 'prac-1', name: 'PRACTICE', eventDate: '2026-12-22', startTime: '15:30', eventType: 'Practice' },
        { id: 'prac-2', name: 'Pre-Game Walkthrough', eventDate: '2026-12-24', startTime: '15:30', eventType: 'Practice' },
      ],
      eventsById: new Map([
        ['prac-1', { id: 'prac-1', name: 'PRACTICE', eventDate: '2026-12-22', startTime: '15:30', eventType: 'Practice' }],
        ['prac-2', { id: 'prac-2', name: 'Pre-Game Walkthrough', eventDate: '2026-12-24', startTime: '15:30', eventType: 'Practice' }],
      ]),
      selectedType: 'all',
      onSelectType: () => {},
      selectedUnits: [],
      onToggleUnit: () => {},
      readOnly: false,
      busy: false,
      canCreate: true,
      onAddScript: () => {},
      onNewReport: () => {},
      canNewReport: true,
      onOpenCard: () => {},
      cardActions: () => [{ key: 'open', label: 'Open', onClick: () => {} }],
      onTogglePracticeLink: () => {},
      onOpenLinkEvents: () => {},
      onReorderCards: () => {},
      draggedCardKey: null,
      onDragCardChange: () => {},
    }
    const reportCards = builtCards.filter((card) => card.gamePlanGroup === 'scoutingReports')
    const installCards = builtCards.filter((card) => card.gamePlanGroup === 'installs')
    const boardMarkup = renderToStaticMarkup(createElement(GamePlanCardBoard, { ...boardProps, cards: reportCards, visibleCards: reportCards }))
    const installsMarkup = renderToStaticMarkup(createElement(GamePlanCardBoard, { ...boardProps, group: 'installs', cards: installCards, visibleCards: installCards }))
    assert.ok(boardMarkup.includes('class="data-grid-toolbar gp-summary-toolbar"'))
    assert.ok(!boardMarkup.includes('>Install</button>'))
    assert.ok(!boardMarkup.includes('>Practice Script</button>'))
    assert.ok(boardMarkup.includes('class="primary-button"'))
    assert.ok(!boardMarkup.includes('class="schedule-view-switch gp-type-filter"'))
    assert.ok(boardMarkup.includes('class="gp-card-board"'))
    assert.ok(!boardMarkup.includes('Test Offense Install'))
    assert.ok(installsMarkup.includes('Test Offense Install'))
    assert.ok(installsMarkup.includes('4 play entries'))
    assert.ok(!installsMarkup.includes('Offense Scouting Report for Test'))
    assert.ok(!boardMarkup.includes('9 play entries'))
    assert.ok(boardMarkup.includes('Pro Set vs 4-3 Over'))
    const expectedShortPracticeDate = new Date('2026-12-24T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    assert.ok(installsMarkup.includes(`${expectedShortPracticeDate} · Pre-Game Walkthrough`))
    assert.ok(!installsMarkup.includes('gp-item-link-button'))
    assert.ok(boardMarkup.includes('class="row-actions-button"'))
    assert.ok(!boardMarkup.includes('gp-summary-grid'))
    assert.ok(!boardMarkup.includes('gp-tabs'))
    assert.ok(!boardMarkup.includes('gp-filters'))
    const gamePlanHeader = renderToStaticMarkup(createElement(GamePlanHeader, {
      game: { opponent: 'Falcons', gameDate: '2020-11-13', gameSite: 'Away', location: 'Stadium', result: 'W 37-12' },
      onBack: () => {},
      onEditEvent: () => {},
    }))
    assert.ok(gamePlanHeader.includes('gp-header'))
    assert.ok(gamePlanHeader.includes('@ Falcons'))
    assert.ok(gamePlanHeader.includes('W 37-12'))
    assert.ok(gamePlanHeader.includes('Back to Game Plan'))
    assert.ok(gamePlanHeader.includes('class="primary-button gp-edit-event"'))
    assert.ok(gamePlanHeader.includes('Edit Event'))
    const createPracticeDialog = renderToStaticMarkup(createElement(ScheduleEventDialog, {
      api: {}, initialDate: '2026-11-10', canEdit: true, canCreateGame: false, canDelete: false,
      locationSuggestions: ['Marcal Paper Field', 'Kish Bank Field'],
      onCancel: () => {}, onSave: () => {},
    }))
    assert.ok(createPracticeDialog.includes('Related Game'))
    assert.ok(createPracticeDialog.includes('Generate Practice Script?'))
    assert.ok(createPracticeDialog.includes('Offense (Scout Defense)'))
    assert.ok(createPracticeDialog.includes('Defense (Scout Offense)'))
    assert.ok(createPracticeDialog.includes('Special Teams'))
    assert.ok(createPracticeDialog.includes('list="schedule-location-suggestions"'))
    assert.ok(createPracticeDialog.includes('<option value="Marcal Paper Field"></option>'))
    assert.ok(createPracticeDialog.includes('<option value="Kish Bank Field"></option>'))
    assert.ok(createPracticeDialog.includes('Dress'))
    assert.ok(createPracticeDialog.includes('Full Pads'))
    assert.ok(createPracticeDialog.includes('Half Pads'))
    assert.ok(createPracticeDialog.includes('Uppers'))
    assert.ok(createPracticeDialog.includes('Helmets'))
    assert.ok(createPracticeDialog.includes('<option value="Athletic">Athletic</option>'))
    assert.ok(createPracticeDialog.includes('<option value="Team Meal">Team Meal</option>'))
    const teamMealDialog = renderToStaticMarkup(createElement(ScheduleEventDialog, {
      initialEvent: { id: 'meal-id', kind: 'event', eventType: 'Team Meal', name: 'Team Dinner', eventDate: '2026-11-10', location: 'Cafeteria', notes: 'Bring the team', gamePlanIds: ['game-id'] },
      canEdit: true, canCreateGame: false, canDelete: false, onCancel: () => {}, onSave: () => {},
    }))
    assert.ok(teamMealDialog.includes('<option value="Team Meal" selected="">Team Meal</option>'))
    assert.ok(teamMealDialog.includes('>End</span>'))
    assert.ok(teamMealDialog.includes('>Location</span>'))
    assert.ok(teamMealDialog.includes('>Notes</span>'))
    assert.ok(teamMealDialog.includes('>Related Game</span>'))
    const editPracticeDialog = renderToStaticMarkup(createElement(ScheduleEventDialog, {
      initialEvent: { id: 'practice-id', kind: 'event', eventType: 'Practice', name: 'Practice', eventDate: '2026-11-10', dress: 'Half Pads', gamePlanIds: ['game-id'] },
      canEdit: true, canCreateGame: false, canDelete: false, onCancel: () => {}, onSave: () => {},
    }))
    assert.ok(!editPracticeDialog.includes('Generate Practice Script?'))
    assert.ok(editPracticeDialog.includes('Related Game'))
    assert.ok(editPracticeDialog.includes('<option value="game-id" selected="">Current linked game</option>'))
    assert.ok(editPracticeDialog.includes('<option value="Half Pads" selected="">Half Pads</option>'))
    const editOtherDialog = renderToStaticMarkup(createElement(ScheduleEventDialog, {
      initialEvent: { id: 'other-id', kind: 'event', eventType: 'Other', name: 'Team Activity', eventDate: '2026-11-10', gamePlanIds: ['game-id'] },
      canEdit: true, canCreateGame: false, canDelete: false, onCancel: () => {}, onSave: () => {},
    }))
    assert.ok(editOtherDialog.includes('Related Game'))
    assert.ok(editOtherDialog.includes('<option value="game-id" selected="">Current linked game</option>'))
    assert.ok(!editOtherDialog.includes('Generate Practice Script?'))
    assert.deepEqual(duplicateScheduleEventPayload({
      id: 'event-1', name: 'Film Review', eventType: 'Film Review', eventDate: '2026-11-12',
      startTime: '15:30', endTime: '16:00', location: 'Film Room', notes: 'Third down', gamePlanIds: ['game-1'],
    }, 'Defense Film'), {
      name: 'Defense Film', eventType: 'Film Review', eventDate: '2026-11-12',
      startTime: '15:30', endTime: '16:00', location: 'Film Room', notes: 'Third down', gamePlanIds: ['game-1'],
    })
    assert.equal(duplicateScheduleEventPayload({ name: 'Practice', eventType: 'Practice', eventDate: '2026-11-12', dress: 'Uppers' }, 'New Practice').dress, 'Uppers')
    const unitFilter = renderToStaticMarkup(createElement(GamePlanUnitFilter, { selectedUnits: ['Offense'], onToggle: () => {} }))
    assert.ok(unitFilter.includes('data-grid-category-filter gp-unit-filter'))
    assert.ok(unitFilter.includes('Offense'))
    assert.ok(unitFilter.includes('aria-pressed="true"'))
    assert.ok(unitFilter.includes('aria-pressed="false"'))
    assert.ok(unitFilter.includes('--badge-hue:142'))
    const summaryGrid = renderToStaticMarkup(createElement(DataGrid, {
      className: 'editable-data-grid',
      title: 'Game Plan Status', columns: [{ key: 'name', header: 'Content' }],
      items: [
        { id: 'group-installs', name: 'Installs', rowType: 'grouping', description: '1 item' },
        { id: 'install-1', name: 'Install A' },
        { id: 'group-scripts', name: 'Practice Scripts', rowType: 'grouping', description: '1 item' },
        { id: 'script-1', name: 'Script A' },
      ],
      hidePager: true,
      toolbarContent: createElement('div', { className: 'data-grid-toolbar-actions' }, createElement('button', { type: 'button' }, 'Install')),
      menuItems: [{ label: 'Link Activity', onClick: () => {} }],
      rowActions: (row) => row.rowType === 'grouping' ? [] : [{ key: 'open', label: 'Open', onClick: () => {} }],
    }))
    assert.ok(summaryGrid.includes('class="data-grid editable-data-grid"'))
    assert.ok(summaryGrid.includes('<th>Content</th>'))
    assert.ok(summaryGrid.includes('class="data-grid-toolbar"'))
    assert.ok(summaryGrid.includes('Install'))
    assert.ok(summaryGrid.includes('aria-label="More actions"'))
    assert.ok(!summaryGrid.includes('Search by name'))
    assert.ok(!summaryGrid.includes('data-grid-pager'))
    assert.ok(summaryGrid.includes('aria-expanded="true"'))
    assert.ok(summaryGrid.includes('Install A'))
    assert.ok(summaryGrid.includes('Script A'))
    assert.equal((summaryGrid.match(/class="row-actions-button"/g) || []).length, 2)
    assert.ok(!summaryGrid.includes('data-grid-grouping-content-row'))
    const { GlobalSearch } = await server.ssrLoadModule('/src/components/GlobalSearch.jsx')
    const globalSearch = renderToStaticMarkup(createElement(GlobalSearch, { api: {} }))
    assert.ok(globalSearch.includes('aria-label="Global search"'))
    assert.ok(!globalSearch.includes('global-search-scope'))
    assert.deepEqual(Object.values(ScheduleView), ['week', 'month', 'quarter', 'year'])
    const january = new Date(2026, 0, 31)
    assert.deepEqual(scheduleMonths(january, 'quarter').map((date) => [date.getFullYear(), date.getMonth()]), [[2025, 11], [2026, 0], [2026, 1]])
    assert.deepEqual(schedulePeriod(january, 'quarter'), { start: '2025-12-01', end: '2026-02-28' })
    assert.deepEqual(schedulePeriod(new Date(2028, 1, 15), 'month'), { start: '2028-02-01', end: '2028-02-29' })
    assert.deepEqual(schedulePeriod(january, 'year'), { start: '2026-01-01', end: '2026-12-31' })
    assert.deepEqual(schedulePeriod(new Date(2026, 0, 1), 'week'), { start: '2025-12-28', end: '2026-01-03' })
    assert.deepEqual(scheduleLoadPeriod(january, 'month', 'calendar'), { start: '2025-12-28', end: '2026-01-31' })
    assert.deepEqual(scheduleLoadPeriod(january, 'quarter', 'calendar'), { start: '2025-11-30', end: '2026-02-28' })
    assert.deepEqual(scheduleLoadPeriod(january, 'quarter', 'grid'), { start: '2025-12-01', end: '2026-02-28' })
    assert.deepEqual(scheduleLoadPeriod(january, 'year', 'calendar'), { start: '2026-01-01', end: '2026-12-31' })
    assert.equal(shiftScheduleDate(january, 'quarter', 1).getMonth(), 1)
    assert.equal(shiftScheduleDate(january, 'quarter', -1).getFullYear(), 2025)
    assert.equal(shiftScheduleDate(january, 'year', 1).getFullYear(), 2027)
    assert.equal(shiftScheduleDate(january, 'week', 1).getDate(), 7)
    assert.equal(buildCalendarDays(new Date(2026, 1, 1), 'month').length, 28)
    const eventsByDate = new Map([['2026-01-15', [
      { id: 'practice', kind: 'event', eventType: 'Practice', name: 'Practice <test>', startTime: '16:30', notes: 'Bring indoor shoes' },
      { id: 'film-review', kind: 'event', eventType: 'Film Review', name: 'Film Review', notes: 'Review red-zone coverage' },
      { id: 'meal', kind: 'event', eventType: 'Team Meal', name: 'Team Dinner' },
      { id: 'meeting', kind: 'event', eventType: 'Team Meeting', name: 'Team Meeting' },
      { id: 'other', kind: 'event', eventType: 'Other', name: 'Team Activity', notes: 'Bring equipment' },
      { id: 'game', kind: 'game', eventType: 'Game', opponent: 'Northern York', name: 'Game vs. Northern York', startTime: '19:00', location: 'North Gym', result: 'W 37-12' },
    ]]])
    const month = renderToStaticMarkup(createElement(MonthCalendar, { month: january, eventsByDate, showHeading: true, highlightCurrent: true, canEdit: true }))
    assert.ok(month.includes('schedule-centered-month'))
    assert.ok(month.includes('Practice &lt;test&gt;'))
    assert.match(month, /schedule-event-practice[\s\S]*?lucide-sport-shoe[\s\S]*?Practice &lt;test&gt;/)
    assert.match(month, /schedule-event-film-review[\s\S]*?lucide-video[\s\S]*?Film Review/)
    assert.match(month, /schedule-event-team-meal[\s\S]*?lucide-utensils-crossed[\s\S]*?Team Dinner/)
    assert.match(month, /schedule-event-team-meeting[\s\S]*?lucide-users-round[\s\S]*?Team Meeting/)
    assert.match(month, /class="schedule-event-label"><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<span class="schedule-event-name">Practice &lt;test&gt;<\/span>/)
    assert.ok(month.includes('class="schedule-event-notes" title="Bring indoor shoes">Bring indoor shoes</span>'))
    assert.ok(month.includes('class="schedule-event-notes" title="Review red-zone coverage">Review red-zone coverage</span>'))
    assert.ok(month.includes('class="schedule-event-notes" title="Bring equipment">Bring equipment</span>'))
    assert.ok(month.includes('vs. Northern York'))
    assert.ok(month.includes('class="schedule-event-location" title="North Gym">North Gym</span>'))
    assert.ok(month.includes('class="schedule-game-result is-win">W 37-12</span>'))
    assert.ok(month.includes('Drag Northern York'))
    assert.ok(month.includes('Add event 2026-01-15'))
    const year = renderToStaticMarkup(createElement(YearCalendar, { date: january, eventsByDate }))
    assert.equal((year.match(/class="schedule-mini-month"/g) || []).length, 12)
    assert.ok(year.includes('Open January 2026'))
    assert.ok(year.includes('aria-label="1 Practice"'))
    assert.ok(year.includes('aria-label="1 Game"'))
    assert.ok(!year.includes('schedule-event-content'))
    const { createApi, signIn, signOut } = await server.ssrLoadModule('/src/api/client.js')
    const originalFetch = globalThis.fetch
    const paths = []
    globalThis.fetch = async (path) => {
      paths.push(path)
      return { ok: true, status: 200, json: async () => ({ items: [] }) }
    }
    try {
      signIn('free')
      const api = createApi()
      await api.listScheduleEvents({ start: '2026-01-01', end: '2026-12-31', summary: true })
      await api.listGamePlans('Offense', 'Falcons', true, { start: '2026-01-01', end: '2026-12-31', summary: true })
      await api.listGamePlans()
      await api.search('jet motion')
      await api.getScheduleEvent('practice-id')
      const eventQuery = new URL(paths[0], 'http://localhost').searchParams
      assert.equal(eventQuery.get('start'), '2026-01-01')
      assert.equal(eventQuery.get('end'), '2026-12-31')
      assert.equal(eventQuery.get('scheduleSummary'), 'true')
      const gameQuery = new URL(paths[1], 'http://localhost').searchParams
      assert.equal(gameQuery.get('category'), 'Offense')
      assert.equal(gameQuery.get('namePrefix'), 'Falcons')
      assert.equal(gameQuery.get('summary'), 'true')
      assert.equal(gameQuery.get('scheduleSummary'), 'true')
      assert.equal(new URL(paths[2], 'http://localhost').search, '')
      const searchQuery = new URL(paths[3], 'http://localhost').searchParams
      assert.equal(searchQuery.get('q'), 'jet motion')
      assert.equal(searchQuery.has('scope'), false)
      assert.equal(searchQuery.has('gamePlanId'), false)
      assert.equal(paths[4].endsWith('/schedule-events/practice-id'), true)
    } finally {
      signOut()
      globalThis.fetch = originalFetch
    }
  } finally {
    await server.close()
  }
})

test('duplicating a practice preserves an independent copy of its sheet', () => {
  const practiceSheet = { periods: [{ name: 'Team', activities: [{ name: 'Install' }] }] }
  const copy = duplicateScheduleEventPayload({ name: 'Practice', eventType: 'Practice', eventDate: '2026-11-10', practiceSheet }, 'New Practice')
  assert.equal(copy.name, 'New Practice')
  assert.deepEqual(copy.practiceSheet, practiceSheet)
  copy.practiceSheet.periods[0].activities[0].name = 'Changed'
  assert.equal(practiceSheet.periods[0].activities[0].name, 'Install')
})

test('Game Plan activity links show the fourteen days before the game date and sort newest first', () => {
  const events = [
    { id: 'outside', eventDate: '2026-11-04', startTime: '18:00', name: 'Outside window' },
    { id: 'cutoff', eventDate: '2026-11-05', startTime: '08:00', name: 'Cutoff day' },
    { id: 'game-day-late', eventDate: '2026-11-19', startTime: '18:00', name: 'Game day late' },
    { id: 'game-day-early', eventDate: '2026-11-19', startTime: '08:00', name: 'Game day early' },
    { id: 'future', eventDate: '2026-11-20', startTime: '12:00', name: 'Future' },
    { id: 'already-linked', eventDate: '2026-11-19', startTime: '20:00', name: 'Already linked', gamePlanIds: ['game'] },
    { id: 'linked-elsewhere', eventDate: '2026-11-19', startTime: '19:00', name: 'Linked elsewhere', gamePlanIds: ['other-game'] },
  ]
  assert.deepEqual(linkableGamePlanActivities('2026-11-19', events).map((event) => event.id), ['game-day-late', 'game-day-early', 'cutoff'])
  assert.deepEqual(linkableGamePlanActivities('2026-11-20', events).map((event) => event.id), ['future', 'game-day-late', 'game-day-early'])
})

test('practice script play grid renders thumbnails in aside panel and uses dedicated Save and Cancel buttons', async () => {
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
  let guard
  const updates = []
  const creates = []
  const reorders = []
  let fetchCount = 0
  let newGroupings = 0
  let resolveUpdate
  let resolveCreate
  let currentReloadToken = 1
  const initialGrouping = { id: 'group-1', rowType: 'grouping', name: 'Base Run', description: 'Inside zone reads' }
  const initialPlay = { id: 'play-1', name: 'ACE 24 Zone', hash: 'M', offFormation: 'ACE', offPlay: '24 Zone', defFront: 'Even', defStunt: '', defCoverage: 'C3', notes: '', _etag: 'etag-1' }
  const api = {
    getPlay: async () => initialPlay,
    updatePlay: (_, id, payload) => {
      updates.push({ id, payload })
      if (!resolveUpdate) return Promise.resolve({ ...initialPlay, ...payload, id, _etag: 'etag-2' })
      return new Promise((resolve) => {
        const fn = resolveUpdate
        resolveUpdate = null
        fn.complete = () => resolve({ ...initialPlay, ...payload, id, _etag: 'etag-2' })
      })
    },
    createPlay: (_, payload) => {
      creates.push(payload)
      if (!resolveCreate) return Promise.resolve({ id: 'play-2', ...payload, _etag: 'etag-new' })
      return new Promise((resolve) => {
        const fn = resolveCreate
        resolveCreate = null
        fn.complete = () => resolve({ id: 'play-2', ...payload, _etag: 'etag-new' })
      })
    },
  }

  try {
    const { PracticeScriptPlayGrid } = await server.ssrLoadModule('/src/components/PracticeScriptPlayGrid.jsx')
    /** Return the initial script rows and count fetches. */
    const fetchRows = async () => {
      fetchCount += 1
      return [initialGrouping, initialPlay]
    }
    /** Create the practice script grid with its test handlers. */
    const renderGrid = (reloadToken = currentReloadToken) => createElement(PracticeScriptPlayGrid, {
      api,
      playbookId: 'script-1',
      title: 'Plays',
      fetchRows,
      reloadToken,
      canEdit: true,
      onReorder: async (ids) => { reorders.push(ids) },
      onNewGrouping: () => { newGroupings += 1 },
      onGuardChange: (value) => { guard = value },
    })
    await act(async () => root.render(renderGrid(1)))
    assert.equal(guard.dirty, false)
    assert.equal(document.querySelector('.editable-data-grid .data-grid-name-filter'), null)
    assert.equal(document.querySelector('.practice-script-add-row'), null)
    assert.ok(document.querySelector('.data-grid-toolbar .practice-script-add-play'))
    const addGroupingButton = document.querySelector('.data-grid-toolbar .practice-script-add-grouping')
    assert.ok(addGroupingButton)
    assert.equal(addGroupingButton.textContent, 'New Scout Grouping')
    await act(async () => addGroupingButton.click())
    assert.equal(newGroupings, 1)
    const groupingRow = document.querySelector('.editable-data-grid tr.is-grouping-row')
    assert.ok(groupingRow)
    assert.equal(groupingRow.getAttribute('aria-expanded'), 'true')
    await act(async () => groupingRow.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true })))
    assert.equal(groupingRow.getAttribute('aria-expanded'), 'false')
    assert.equal(document.querySelectorAll('.editable-data-grid tbody tr').length, 1)
    await act(async () => groupingRow.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true })))
    assert.equal(groupingRow.getAttribute('aria-expanded'), 'true')
    assert.equal(document.querySelectorAll('.editable-data-grid tbody tr').length, 2)
    const groupingActionsButton = groupingRow.querySelector('.row-actions-button')
    assert.ok(groupingActionsButton)
    await act(async () => groupingActionsButton.click())
    const addScoutAction = [...document.querySelectorAll('.row-actions-dropdown [role="menuitem"]')].find((item) => item.textContent.includes('Add Scout Play'))
    assert.ok(addScoutAction)
    await act(async () => groupingActionsButton.click())
    assert.equal([...document.querySelectorAll('.editable-data-grid thead th')].some((th) => th.textContent === 'Play Thumbnail'), false)
    assert.equal(document.querySelectorAll('.practice-script-thumbnails-sidebar .practice-script-thumbnail-card').length, 1)
    assert.equal(document.querySelectorAll('.practice-script-thumbnails-sidebar .practice-script-play-thumbnail').length, 1)
    for (const label of ['OFF Formation', 'OFF Play', 'DEF Front', 'DEF Stunt', 'DEF Coverage', 'Notes']) {
      const input = document.querySelector(`input[aria-label="${label} for play-1"]`)
      assert.ok(input)
      assert.equal(input.hasAttribute('placeholder'), false)
    }

    /** Find the practice script save control. */
    const saveButton = () => document.querySelector('.practice-script-save-button')
    /** Find the practice script cancel control. */
    const cancelButton = () => [...document.querySelectorAll('.data-grid-toolbar button')].find((button) => button.textContent === 'Cancel')
    assert.equal(saveButton().disabled, true)
    assert.equal(cancelButton().disabled, true)

    // Editing a field and blurring stages the edit without auto-saving.
    const playInput = document.querySelector('input[aria-label="OFF Play for play-1"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(playInput, '26 Power')
    await act(async () => playInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    await act(async () => playInput.dispatchEvent(new dom.window.FocusEvent('blur', { bubbles: true })))
    assert.equal(updates.length, 0)
    assert.equal(guard.dirty, true)
    assert.equal(saveButton().disabled, false)
    assert.equal(cancelButton().disabled, false)

    // Cancel discards staged edits and restores baseline.
    await act(async () => cancelButton().click())
    assert.equal(document.querySelector('input[aria-label="OFF Play for play-1"]').value, '24 Zone')
    assert.equal(guard.dirty, false)

    // Edit saved row + add a draft row from the ghost row, then click Save.
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(playInput, '26 Power')
    await act(async () => playInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    await act(async () => document.querySelector('.practice-script-add-play').click())
    assert.equal(document.querySelectorAll('.practice-script-thumbnails-sidebar .practice-script-thumbnail-card').length, 2)
    assert.equal(document.querySelectorAll('.practice-script-thumbnails-sidebar .practice-script-create-play').length, 1)
    const draftPlayInput = [...document.querySelectorAll('.editable-data-grid tbody tr')][2].querySelector('input[aria-label^="OFF Play for draft-"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(draftPlayInput, 'Mesh')
    await act(async () => draftPlayInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))

    const updatePending = {}
    const createPending = {}
    resolveUpdate = updatePending
    resolveCreate = createPending
    const fetchesBeforeSave = fetchCount

    let savePromise
    await act(async () => {
      savePromise = saveButton().click()
    })
    assert.equal(saveButton().textContent, 'Saving 0%')
    assert.equal(saveButton().querySelector('.practice-script-save-progress').style.width, '0%')
    assert.ok(document.querySelector('.editable-data-grid'))

    await act(async () => {
      updatePending.complete()
      await Promise.resolve()
    })
    // Simulate cacheVersion incrementing mid-save without unmounting or reloading the grid.
    currentReloadToken += 1
    await act(async () => root.render(renderGrid(currentReloadToken)))
    assert.ok(document.querySelector('.editable-data-grid'))
    assert.equal(fetchCount, fetchesBeforeSave)
    assert.equal(saveButton().textContent, 'Saving 33%')
    assert.equal(saveButton().querySelector('.practice-script-save-progress').style.width, '33%')

    await act(async () => {
      createPending.complete()
      await savePromise
    })
    assert.equal(updates.length, 1)
    assert.equal(updates[0].payload.offPlay, '26 Power')
    assert.equal(creates.length, 1)
    assert.equal(creates[0].offPlay, 'Mesh')
    assert.deepEqual(reorders, [['group-1', 'play-1', 'play-2']])
    assert.equal(guard.dirty, false)
    assert.equal(document.querySelectorAll('.practice-script-thumbnails-sidebar .practice-script-play-thumbnail').length, 2)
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

test('practice sheet allows attaching off-season installs without a game plan', async () => {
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
  const playbookUpdates = []
  const api = {
    members: async () => ({ items: [] }),
    workspace: async () => ({ id: 'team', kind: 'team', name: 'Varsity Eagles' }),
    workspaceLogo: async () => null,
    getScheduleEvent: async () => ({ id: 'camp-1', name: 'Spring Practice', eventType: 'Practice', startTime: '15:30', gamePlanIds: [], practiceSheet: { periods: [] } }),
    updateScheduleEvent: async (_, payload) => ({ id: 'camp-1', name: 'Spring Practice', eventType: 'Practice', startTime: '15:30', gamePlanIds: [], practiceSheet: payload.practiceSheet }),
    listPlaybooks: async () => ({
      items: [
        { id: 'inst-offseason', name: 'Spring Base Install', category: 'Offense', gameCardId: 'offense-installs' },
        { id: 'scr-other', name: 'Week 1 Script', category: 'Offense', gameCardId: 'offense-scout', practiceEventIds: ['another-practice'] },
      ],
    }),
    updatePlaybook: async (id, payload) => {
      playbookUpdates.push({ id, payload })
      return { id, ...payload }
    },
  }

  try {
    const { PracticeSheet } = await server.ssrLoadModule('/src/components/PracticeSheet.jsx')
    await act(async () => root.render(createElement(PracticeSheet, {
      api, eventId: 'camp-1', canEdit: true,
    })))
    await act(async () => document.querySelector('.practice-sheet-attach-button').click())
    const options = [...document.querySelectorAll('.practice-sheet-attachment-option')].map((el) => el.textContent)
    assert.equal(options.length, 2)
    assert.ok(options[0].includes('Spring Base Install'))
    assert.ok(options[1].includes('Week 1 Script'))
    await act(async () => document.querySelector('.practice-sheet-attachment-option input').click())
    await act(async () => document.querySelector('.practice-sheet-attachment-dialog button[type="submit"]').click())
    assert.deepEqual(playbookUpdates, [{ id: 'inst-offseason', payload: { practiceEventIds: ['camp-1'] } }])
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

test('practice sheet period Practice Script column links existing scripts and creates new scripts', async () => {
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
  const createdPlaybooks = []
  const savedSheets = []
  const openedScripts = []
  const playbookUpdates = []
  const deletedPlaybooks = []
  let persistedEvent = {
    id: 'prac-1',
    name: 'Tuesday Practice',
    eventType: 'Practice',
    eventDate: '2026-10-13',
    startTime: '15:30',
    gamePlanIds: ['game-1'],
    practiceSheet: {
      periods: [
        { id: 'per-1', name: 'Team Run', startTime: '15:30', duration: '15', groupBreakdown: 'No', activities: [{ id: 'act-1', name: '', group: 'Team', coach: '' }] },
        { id: 'per-2', name: '7 on 7', startTime: '15:45', duration: '20', groupBreakdown: 'No', activities: [{ id: 'act-2', name: '', group: 'Team', coach: '' }] },
      ],
    },
  }
  const playbooks = [
    { id: 'scr-linked', name: 'Linked Offense Script', category: 'Offense', gameCardId: 'offense-scout', practiceEventIds: ['prac-1', 'prac-other'] },
    { id: 'scr-unlinked', name: 'Other Practice Script', category: 'Offense', gameCardId: 'offense-scout', practiceEventIds: ['prac-other'] },
    { id: 'inst-linked', name: 'Linked Install', category: 'Offense', gameCardId: 'offense-installs', gamePlanId: 'game-1', practiceEventIds: ['prac-1'] },
  ]
  const api = {
    members: async () => ({ items: [] }),
    workspace: async () => ({ id: 'team', kind: 'team', name: 'Varsity Eagles' }),
    workspaceLogo: async () => null,
    getScheduleEvent: async () => persistedEvent,
    updateScheduleEvent: async (_, payload) => {
      savedSheets.push(payload.practiceSheet)
      persistedEvent = { ...persistedEvent, practiceSheet: payload.practiceSheet }
      return persistedEvent
    },
    listPlaybooks: async () => ({ items: [...playbooks, ...createdPlaybooks] }),
    createPlaybook: async (payload) => {
      const created = { id: 'scr-new-1', ...payload }
      createdPlaybooks.push(created)
      return created
    },
    updatePlaybook: async (id, payload) => {
      playbookUpdates.push({ id, payload })
      return { id, ...payload }
    },
    deletePlaybook: async (id) => { deletedPlaybooks.push(id) },
  }

  try {
    const { PracticeSheet } = await server.ssrLoadModule('/src/components/PracticeSheet.jsx')
    await act(async () => root.render(createElement(PracticeSheet, {
      api,
      eventId: 'prac-1',
      canEdit: true,
      canDelete: true,
      onOpenScript: (script) => openedScripts.push(script),
    })))

    const headers = [...document.querySelectorAll('.practice-period-columns-header > span')].map((el) => el.textContent).filter(Boolean)
    assert.deepEqual(headers, ['#', 'Start', 'Minutes', 'Period', 'Group Breakdown', 'Practice Script'])

    // Only Practice Scripts already linked to this Practice (plus None and + New Practice Script...) are listed.
    const period1Select = document.querySelector('select[aria-label="Practice Script for period 1"]')
    const period1OptionLabels = [...period1Select.options].map((option) => option.textContent)
    assert.deepEqual(period1OptionLabels, ['None', 'Linked Offense Script', '+ New Practice Script...'])
    assert.equal(period1OptionLabels.includes('Other Practice Script'), false)
    assert.equal(period1OptionLabels.includes('Linked Install'), false)

    // Attach an existing Practice Script linked to the Practice to Period 1.
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(period1Select, 'scr-linked')
    await act(async () => period1Select.dispatchEvent(new dom.window.Event('change', { bubbles: true })))
    assert.equal(period1Select.value, 'scr-linked')

    const openPeriod1Btn = document.querySelector('button[aria-label="Open Practice Script Linked Offense Script"]')
    assert.ok(openPeriod1Btn)
    await act(async () => openPeriod1Btn.click())
    assert.equal(openedScripts.length, 1)
    assert.equal(openedScripts[0].id, 'scr-linked')

    // Create a New Practice Script directly from Period 2's Practice Script column.
    const period2Select = document.querySelector('select[aria-label="Practice Script for period 2"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(period2Select, '__create_new_practice_script__')
    await act(async () => period2Select.dispatchEvent(new dom.window.Event('change', { bubbles: true })))
    const newScriptDialog = document.querySelector('.practice-sheet-new-script-dialog')
    assert.ok(newScriptDialog)
    const unitSelect = newScriptDialog.querySelector('select')
    const nameInput = newScriptDialog.querySelector('input')
    assert.equal(nameInput.value, '7 on 7 - Offense Script')
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(unitSelect, 'Defense')
    await act(async () => unitSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true })))
    assert.equal(nameInput.value, '7 on 7 - Defense Script')
    await act(async () => newScriptDialog.querySelector('button[type="submit"]').click())

    assert.equal(document.querySelector('.practice-sheet-new-script-dialog'), null)
    assert.equal(createdPlaybooks.length, 1)
    assert.deepEqual(createdPlaybooks[0], {
      id: 'scr-new-1',
      name: '7 on 7 - Defense Script',
      category: 'Defense',
      year: 2026,
      gameCardId: 'defense-scout',
      practiceEventIds: ['prac-1'],
    })
    assert.equal(period2Select.value, 'scr-new-1')
    assert.ok([...document.querySelectorAll('.practice-attachment-card')].some((el) => el.textContent.includes('7 on 7 - Defense Script')))

    // Save the Practice Sheet and confirm both period practiceScriptId values persist across reload.
    await act(async () => [...document.querySelectorAll('.practice-plan-controls button')].find((button) => button.textContent.includes('Save Sheet')).click())
    assert.equal(savedSheets.length, 1)
    assert.equal(savedSheets[0].periods[0].practiceScriptId, 'scr-linked')
    assert.equal(savedSheets[0].periods[1].practiceScriptId, 'scr-new-1')

    // Re-mount PracticeSheet and verify persisted period scripts remain attached without pre-filling 10 period rows.
    await act(async () => root.render(createElement(PracticeSheet, {
      api,
      eventId: 'prac-1',
      canEdit: true,
      canDelete: true,
      onOpenScript: (script) => openedScripts.push(script),
    })))
    assert.equal(document.querySelectorAll('.practice-period').length, 2)
    assert.equal(document.querySelector('select[aria-label="Practice Script for period 1"]').value, 'scr-linked')
    assert.equal(document.querySelector('select[aria-label="Practice Script for period 2"]').value, 'scr-new-1')

    // Unattaching a script from the Practice clears its period link as well without pre-filling 10 period rows.
    await act(async () => document.querySelector('.practice-sheet-attach-button').click())
    const newCheckbox = [...document.querySelectorAll('.practice-sheet-attachment-option')].find((el) => el.textContent.includes('7 on 7 - Defense Script')).querySelector('input')
    assert.equal(newCheckbox.disabled, true)
    const linkedCheckbox = [...document.querySelectorAll('.practice-sheet-attachment-option')].find((el) => el.textContent.includes('Linked Offense Script')).querySelector('input')
    await act(async () => linkedCheckbox.click())
    await act(async () => document.querySelector('.practice-sheet-attachment-dialog button[type="submit"]').click())
    assert.deepEqual(playbookUpdates, [{ id: 'scr-linked', payload: { practiceEventIds: ['prac-other'] } }])
    assert.equal(document.querySelectorAll('.practice-period').length, 2)
    assert.equal(document.querySelector('select[aria-label="Practice Script for period 1"]').value, '')
    assert.equal(document.querySelector('select[aria-label="Practice Script for period 2"]').value, 'scr-new-1')
    await act(async () => document.querySelector('.practice-sheet-attach-button').click())
    await act(async () => document.querySelector('button[aria-label="Delete 7 on 7 - Defense Script"]').click())
    await act(async () => document.querySelector('.delete-confirmation-panel .dialog-delete').click())
    assert.deepEqual(deletedPlaybooks, ['scr-new-1'])
    assert.equal(persistedEvent.practiceSheet.periods[1].practiceScriptId, '')
    assert.ok(!document.querySelector('.practice-sheet-attachment-options').textContent.includes('7 on 7 - Defense Script'))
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

test('practice sheet defaults 10 period rows only on initial add and not when reopening', async () => {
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
  let persistedEvent = { id: 'prac-new', name: 'Wednesday Practice', eventType: 'Practice', startTime: '15:30' }
  const api = {
    members: async () => ({ items: [] }),
    workspace: async () => ({ id: 'team', kind: 'team', name: 'Varsity Eagles' }),
    workspaceLogo: async () => null,
    getScheduleEvent: async () => persistedEvent,
    updateScheduleEvent: async (_, payload) => {
      persistedEvent = { ...persistedEvent, practiceSheet: payload.practiceSheet }
      return persistedEvent
    },
  }

  try {
    const { PracticeSheet } = await server.ssrLoadModule('/src/components/PracticeSheet.jsx')

    // Initial add of the practice sheet defaults 10 period rows.
    await act(async () => root.render(createElement(PracticeSheet, {
      key: 'open-1', api, eventId: 'prac-new', canEdit: true, playbooks: [],
    })))
    assert.equal(document.querySelectorAll('.practice-period-list .practice-period').length, 10)

    // Save 1 populated period and reopen the practice sheet.
    const minutesInput = document.querySelector('input[aria-label="Period 1 minutes"]')
    const nameInput = document.querySelector('input[aria-label="Period 1 name"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(minutesInput, '15')
    await act(async () => minutesInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(nameInput, 'Stretch')
    await act(async () => nameInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    await act(async () => [...document.querySelectorAll('.practice-plan-controls button')].find((button) => button.textContent.includes('Save Sheet')).click())

    await act(async () => root.render(createElement(PracticeSheet, {
      key: 'open-2', api, eventId: 'prac-new', canEdit: true, playbooks: [],
    })))
    assert.equal(document.querySelectorAll('.practice-period-list .practice-period').length, 1)
    assert.equal(document.querySelector('input[aria-label="Period 1 name"]').value, 'Stretch')

    // Delete the saved period, save the empty sheet, and reopen without pre-filling 10 rows.
    await act(async () => document.querySelector('button[aria-label="Delete period 1"]').click())
    await act(async () => document.querySelector('[role="alertdialog"] .dialog-delete').click())
    await act(async () => [...document.querySelectorAll('.practice-plan-controls button')].find((button) => button.textContent.includes('Save Sheet')).click())

    await act(async () => root.render(createElement(PracticeSheet, {
      key: 'open-3', api, eventId: 'prac-new', canEdit: true, playbooks: [],
    })))
    assert.equal(document.querySelectorAll('.practice-period-list .practice-period').length, 0)
    assert.equal(document.querySelector('.practice-period-list .practice-sheet-empty')?.textContent, 'No periods added.')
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