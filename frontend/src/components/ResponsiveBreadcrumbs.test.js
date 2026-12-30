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

test('breadcrumbs reserve overflow space, restore tabs, and support menu navigation', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.getComputedStyle = () => ({ columnGap: '2px', paddingLeft: '0px', paddingRight: '0px' })
  globalThis.MutationObserver = dom.window.MutationObserver
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  let resize
  let available = 304
  globalThis.ResizeObserver = class {
    /** Expose the resize callback to the test. */
    constructor(callback) { resize = callback }
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
    disconnect() {}
  }
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { get: () => available })
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { width: this.classList.contains('breadcrumb-overflow') ? 50 : Number(this.dataset.width || 100) }
  }
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.getElementById('root'))
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom',
  })
  try {
    const { ResponsiveBreadcrumbs } = await server.ssrLoadModule('/src/components/ResponsiveBreadcrumbs.jsx')
    let navigated = false
    /** Render the breadcrumb trail with an optional current-page label. */
    const render = (label = 'Current') => root.render(createElement(ResponsiveBreadcrumbs, null,
      createElement('li', { key: 'root' }, createElement('button', null, 'Root')),
      createElement('li', { key: 'parent' }, createElement('button', { onClick: () => { navigated = true } }, 'Parent')),
      createElement('li', { key: 'current' }, createElement('span', { 'aria-current': 'page' }, label)),
    ))
    /** Find the visible breadcrumb list. */
    const tabs = () => document.querySelector('.breadcrumb-bar > ol')
    /** Find the overflow menu. */
    const menu = () => document.querySelector('.breadcrumb-overflow-menu')
    /** Find the overflow menu trigger. */
    const trigger = () => document.querySelector('[aria-label="More breadcrumbs"]')
    await act(async () => render())
    assert.equal(tabs().children.length, 4)
    assert.equal(menu().children.length, 0)
    available = 250
    await act(async () => resize())
    assert.equal(tabs().children.length, 2)
    assert.equal(menu().children.length, 2)
    await act(async () => trigger().click())
    assert.equal(trigger().getAttribute('aria-expanded'), 'true')
    assert.equal(document.activeElement.textContent, 'Parent')
    await act(async () => menu().querySelector('button').click())
    assert.equal(navigated, true)
    assert.equal(trigger().getAttribute('aria-expanded'), 'false')
    await act(async () => trigger().click())
    await act(async () => menu().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    assert.equal(document.activeElement, trigger())
    await act(async () => trigger().click())
    await act(async () => document.body.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })))
    assert.equal(trigger().getAttribute('aria-expanded'), 'false')
    await act(async () => trigger().click())
    const portalButton = document.createElement('button')
    portalButton.textContent = 'Settings'
    menu().lastElementChild.append(portalButton)
    await act(async () => portalButton.click())
    assert.equal(trigger().getAttribute('aria-expanded'), 'false')
    portalButton.remove()
    available = 40
    await act(async () => resize())
    assert.equal(menu().children.length, 3)
    available = 304
    await act(async () => resize())
    assert.equal(menu().children.length, 0)
    assert.equal(tabs().children.length, 4)
    await act(async () => render('Renamed'))
    assert.match(tabs().textContent, /Renamed/)
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    for (const key of ['window', 'document', 'getComputedStyle', 'MutationObserver', 'ResizeObserver', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key]
  }
})