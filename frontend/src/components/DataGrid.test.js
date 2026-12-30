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

test('grid controls do not select or open their row', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))
  let opened = 0

  try {
    const { DataGrid } = await server.ssrLoadModule('/src/components/DataGrid.jsx')
    await act(async () => root.render(createElement(DataGrid, {
      title: 'Records',
      items: [{ id: 'one', name: 'First' }],
      columns: [{
        key: 'name', header: 'Name', render: (name) => createElement('div', null,
          createElement('span', { className: 'row-name' }, name),
          createElement('button', { type: 'button', className: 'native-control' }, 'Action'),
          createElement('div', { role: 'button', 'data-grid-no-select': '', className: 'custom-control' },
            createElement('span', null, 'Custom action'))),
      }],
      onRowClick: () => { opened += 1 },
      hideToolbar: true,
      hidePager: true,
    })))

    const row = document.querySelector('tbody tr')
    for (const selector of ['.native-control', '.custom-control span']) {
      await act(async () => document.querySelector(selector).click())
      assert.equal(row.getAttribute('aria-selected'), 'false')
      assert.equal(opened, 0)
    }
    await act(async () => document.querySelector('.row-name').click())
    assert.equal(row.getAttribute('aria-selected'), 'true')
    assert.equal(opened, 1)

    const items = Array.from({ length: 120 }, (_, index) => ({ id: String(index), name: `Record ${index}` }))
    await act(async () => root.render(createElement(DataGrid, {
      title: 'Records', items, columns: [{ key: 'name', header: 'Name' }], localSearchFields: ['name'], hideToolbarMenu: true,
    })))
    await act(async () => [...document.querySelectorAll('.data-grid-pager-controls button')].find((button) => button.textContent === 'Next').click())
    assert.match(document.querySelector('.data-grid-pager-summary').textContent, /Rows 51-100 of 120/)
    await act(async () => document.querySelector('tbody tr').click())
    assert.equal(document.querySelector('tbody tr').getAttribute('aria-selected'), 'true')
    const search = document.querySelector('[aria-label="Search by name"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(search, 'Record')
    await act(async () => search.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    assert.match(document.querySelector('.data-grid-pager-summary').textContent, /Rows 1-50 of 120/)
    assert.equal(document.querySelector('tbody tr').getAttribute('aria-selected'), 'false')
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})

test('duplicate dialog validates names, preserves failures, and closes after success or cancellation', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))
  const calls = []
  let cancelled = 0
  let fail = true

  try {
    const { DuplicateItemDialog } = await server.ssrLoadModule('/src/components/DuplicateItemDialog.jsx')
    const { ErrorDialogProvider } = await server.ssrLoadModule('/src/components/ErrorDialog.jsx')
    /** Create the duplicate dialog with its error provider. */
    const renderDialog = () => createElement(ErrorDialogProvider, null, createElement(DuplicateItemDialog, {
      onCancel: () => { cancelled += 1 },
      onDuplicate: async (name) => { calls.push(name); if (fail) throw new Error('Try again') },
    }))
    await act(async () => root.render(renderDialog()))
    const input = document.querySelector('input')
    const submit = document.querySelector('button[type="submit"]')
    assert.equal(submit.disabled, true)
    /** Update the duplicate name and dispatch its input event. */
    const setName = async (value) => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, value)
      await act(async () => input.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    }
    await setName('   ')
    assert.equal(submit.disabled, true)
    await setName('  New Name  ')
    assert.equal(submit.disabled, false)
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.deepEqual(calls, ['New Name'])
    assert.equal(cancelled, 0)
    assert.equal(input.value, '  New Name  ')
    assert.ok(document.querySelector('[role="alertdialog"]'))
    await act(async () => document.querySelector('.error-dialog-panel .dialog-create').click())
    fail = false
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.deepEqual(calls, ['New Name', 'New Name'])
    assert.equal(cancelled, 1)
    await act(async () => document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    assert.equal(cancelled, 2)
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})

test('data grid toolbar filters, per-row types, and new install dialog with optional practice link', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))
  const created = []

  try {
    const { DataGrid } = await server.ssrLoadModule('/src/components/DataGrid.jsx')
    const { NewCollectionDialog } = await server.ssrLoadModule('/src/components/NewCollectionDialog.jsx')
    const { BookOpen, BookOpenCheck } = await server.ssrLoadModule('lucide-react')
    let secondaryClicked = 0

    await act(async () => root.render(createElement(DataGrid, {
      title: 'Playbooks',
      items: [
        { id: 'pb-1', name: 'Base Offense', category: 'Offense' },
        { id: 'in-1', name: 'Spring Day 1', category: 'Offense', gameCardId: 'offense-installs' },
      ],
      columns: [{ key: 'name', header: 'Name' }],
      rowIcon: BookOpen,
      getRowIcon: (row) => row.gameCardId ? BookOpenCheck : BookOpen,
      rowType: 'Playbook',
      getRowType: (row) => row.gameCardId ? 'Install' : 'Playbook',
      onNew: () => {},
      newLabel: 'New Playbook',
      newIcon: BookOpen,
      newIconPlus: true,
      onSecondaryNew: () => { secondaryClicked += 1 },
      secondaryNewLabel: 'New Install',
      secondaryNewIcon: BookOpenCheck,
      secondaryNewIconPlus: true,
      toolbarFilters: createElement('div', { className: 'schedule-view-switch playbooks-type-filter' },
        createElement('button', { type: 'button', 'aria-pressed': true }, 'All')),
      hidePager: true,
    })))

    assert.ok(document.querySelector('.playbooks-type-filter'))
    assert.equal(document.querySelectorAll('.data-grid-toolbar .toolbar-icon-plus-badge').length, 2)
    const secondaryBtn = [...document.querySelectorAll('.data-grid-toolbar button')].find((b) => b.textContent.includes('New Install'))
    assert.ok(secondaryBtn)
    await act(async () => secondaryBtn.click())
    assert.equal(secondaryClicked, 1)
    const typeCells = [...document.querySelectorAll('.data-grid-type-cell')].map((cell) => cell.getAttribute('aria-label'))
    assert.deepEqual(typeCells, ['Playbook', 'Install'])

    const api = {
      listScheduleEvents: async () => ({
        items: [
          { id: 'prac-1', name: 'Spring Practice #1', eventType: 'Practice', eventDate: '2026-04-15' },
          { id: 'meal-1', name: 'Team Meal', eventType: 'Team Meal', eventDate: '2026-04-16' },
        ],
      }),
    }
    await act(async () => root.render(createElement(NewCollectionDialog, {
      title: 'Add New Install',
      api,
      showPracticeLink: true,
      errorLabel: 'install',
      onCancel: () => {},
      onCreate: async (payload) => { created.push(payload) },
    })))

    const practiceSelect = [...document.querySelectorAll('.dialog-field select')][1]
    assert.deepEqual([...practiceSelect.options].map((o) => o.value), ['', 'prac-1'])
    const nameInput = document.querySelector('.dialog-field input[type="text"]')
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(nameInput, 'Day 1 Base')
    await act(async () => nameInput.dispatchEvent(new dom.window.Event('input', { bubbles: true })))
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set.call(practiceSelect, 'prac-1')
    await act(async () => practiceSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true })))
    await act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.deepEqual(created, [{ name: 'Day 1 Base', category: 'Defense', year: new Date().getFullYear(), practiceEventIds: ['prac-1'] }])
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})
