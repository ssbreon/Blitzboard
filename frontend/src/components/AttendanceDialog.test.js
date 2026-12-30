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

test('attendance highlights the next unmarked player in the selected order', async () => {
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
  const players = [
    { id: 'adams', first_name: 'Alex', last_name: 'Adams', jersey_number: '3' },
    { id: 'baker', first_name: 'Blair', last_name: 'Baker', jersey_number: '2' },
    { id: 'clark', first_name: 'Casey', last_name: 'Clark', jersey_number: '1' },
  ]
  /** Read the names currently highlighted as next to mark. */
  const highlighted = () => [...document.querySelectorAll('strong.practice-attendance-name')].map((element) => element.textContent)
  /** Set a player's attendance status through the dialog. */
  const mark = async (name, status) => act(async () => document.querySelector(`[aria-label="Attendance for ${name}"] [data-status="${status}"]`).click())
  try {
    const { AttendanceDialog } = await server.ssrLoadModule('/src/components/AttendanceDialog.jsx')
    await act(async () => root.render(createElement(AttendanceDialog, { api: { roster: async () => ({ items: players }) }, attendance: { entries: { adams: 'present' } }, onSave: async () => {}, onClose: () => {} })))
    assert.deepEqual(highlighted(), ['Baker, Blair'])
    await mark('Blair Baker', 'absent')
    assert.deepEqual(highlighted(), ['Clark, Casey'])
    await mark('Blair Baker', 'absent')
    assert.deepEqual(highlighted(), ['Baker, Blair'])
    await act(async () => document.querySelector('[aria-label="Sort by jersey number"]').click())
    assert.deepEqual(highlighted(), ['Clark, Casey'])
    await mark('Casey Clark', 'present')
    assert.deepEqual(highlighted(), ['Baker, Blair'])
    await act(async () => document.querySelector('.practice-attendance-mark-remaining').click())
    assert.deepEqual(highlighted(), [])
    await mark('Alex Adams', 'present')
    assert.deepEqual(highlighted(), ['Adams, Alex'])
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