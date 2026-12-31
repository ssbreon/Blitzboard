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

function setupDom() {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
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

test('PlaybookSlideshow toggles read-only Player Assignments across plays and adjustments', async () => {
  const dom = setupDom()
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))

  const api = {
    listPlaybookRows: async () => ({
      items: [
        { id: 'play-1', name: 'Power Right' },
        { id: 'play-2', name: 'Mesh' },
      ],
    }),
    getPlay: async (_bookId, id) => {
      if (id === 'play-1') {
        return {
          id: 'play-1',
          name: 'Power Right',
          markers: [
            { id: 'lt', label: '', originalLabel: 'LT', team: 'offense', alignment: '2ft split', assignment: 'Down block' },
            { id: 'wr', label: 'X', team: 'offense', assignment: 'Stalk block' },
            { id: 'cb', label: 'CB', team: 'defense', alignment: 'Press', assignment: 'Force' },
          ],
        }
      }
      return {
        id: 'play-2',
        name: 'Mesh',
        markers: [
          { id: 'qb', label: 'QB', team: 'offense', alignment: 'Shotgun', assignment: 'Mesh read' },
        ],
      }
    },
    listSlides: async (_bookId, id) => {
      if (id === 'play-1') {
        return {
          items: [
            {
              id: 'adj-1',
              title: 'vs Blitz',
              markers: [
                { id: 'lt', label: 'LT', team: 'offense', alignment: 'Tight split', assignment: 'Fan protect' },
              ],
            },
          ],
        }
      }
      return { items: [] }
    },
  }

  try {
    const { PlaybookSlideshow } = await server.ssrLoadModule('/src/components/PlaybookSlideshow.jsx')
    await act(async () => root.render(createElement(PlaybookSlideshow, {
      api,
      collection: { id: 'book-1', name: 'Base Offense', category: 'Offense', kind: 'playbook' },
    })))

    const toggle = document.querySelector('.slideshow-assignments-toggle')
    assert.ok(toggle)
    assert.equal(toggle.textContent.trim(), 'Player Assignments')
    assert.equal(toggle.getAttribute('aria-pressed'), 'false')
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
    assert.equal(document.querySelector('#slideshow-assignments'), null)

    await act(async () => toggle.click())
    assert.equal(toggle.getAttribute('aria-pressed'), 'true')
    assert.equal(toggle.getAttribute('aria-expanded'), 'true')

    const panel = document.querySelector('#slideshow-assignments')
    assert.ok(panel)
    assert.equal(panel.querySelectorAll('input, textarea, select').length, 0)

    const headers = [...panel.querySelectorAll('thead th')].map((th) => th.textContent)
    assert.deepEqual(headers, ['Position', 'Alignment', 'Assignment'])

    let rows = [...panel.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((cell) => cell.textContent))
    assert.deepEqual(rows, [
      ['LT', '2ft split', 'Down block'],
      ['X', '—', 'Stalk block'],
    ])

    await act(async () => document.querySelector('#slideshow-tab-1').click())
    rows = [...document.querySelectorAll('#slideshow-assignments tbody tr')].map((tr) => [...tr.children].map((cell) => cell.textContent))
    assert.deepEqual(rows, [['LT', 'Tight split', 'Fan protect']])

    await act(async () => document.querySelector('button[aria-label="Next play"]').click())
    rows = [...document.querySelectorAll('#slideshow-assignments tbody tr')].map((tr) => [...tr.children].map((cell) => cell.textContent))
    assert.deepEqual(rows, [['QB', 'Shotgun', 'Mesh read']])

    await act(async () => document.querySelector('.slideshow-assignments-close').click())
    assert.equal(document.querySelector('#slideshow-assignments'), null)
    assert.equal(toggle.getAttribute('aria-pressed'), 'false')
  } finally {
    await act(async () => root.unmount())
    await server.close()
    teardownDom(dom)
  }
})

test('Install and Special Teams slideshows resolve active team assignments, while scout plays hide the toggle', async () => {
  const dom = setupDom()
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))

  const installCollection = {
    id: 'install-1',
    name: 'Week 1 Defense',
    category: 'Defense',
    gameCardId: 'defense-installs',
    kind: 'playbook',
    installPlays: [{ playbookId: 'src-book', playId: 'def-play' }],
  }
  const installApi = {
    listPlaybookRows: async () => ({ items: [] }),
    getPlaybook: async () => ({ id: 'src-book', category: 'Defense' }),
    listPlays: async () => ({ items: [{ id: 'def-play', name: 'Cover 3' }] }),
    getPlay: async () => ({
      id: 'def-play',
      name: 'Cover 3',
      markers: [
        { id: 'wr', label: 'X', team: 'offense', assignment: 'Go' },
        { id: 'mlb', label: 'M', team: 'defense', alignment: '30 tech', assignment: 'Hook/Curl' },
      ],
    }),
    listSlides: async () => ({ items: [] }),
  }

  try {
    const { PlaybookSlideshow } = await server.ssrLoadModule('/src/components/PlaybookSlideshow.jsx')

    await act(async () => root.render(createElement(PlaybookSlideshow, {
      api: installApi,
      collection: installCollection,
    })))

    await act(async () => document.querySelector('.slideshow-assignments-toggle').click())
    let rows = [...document.querySelectorAll('#slideshow-assignments tbody tr')].map((tr) => [...tr.children].map((cell) => cell.textContent))
    assert.deepEqual(rows, [['M', '30 tech', 'Hook/Curl']])

    const stApi = {
      listPlaybookRows: async () => ({ items: [{ id: 'ko', name: 'Kickoff' }] }),
      getPlay: async () => ({
        id: 'ko',
        name: 'Kickoff',
        perspective: 'Offense on bottom',
        markers: [
          { id: 'k', label: 'K', team: 'offense', alignment: '35 yd line', assignment: 'Deep right' },
          { id: 'kr', label: 'R', team: 'defense', alignment: 'Goal line', assignment: 'Return middle' },
        ],
      }),
      listSlides: async () => ({ items: [] }),
    }
    await act(async () => root.render(createElement(PlaybookSlideshow, {
      key: 'st',
      api: stApi,
      collection: { id: 'st-book', name: 'ST Book', category: 'Special Teams', kind: 'playbook' },
    })))

    await act(async () => document.querySelector('.slideshow-assignments-toggle').click())
    rows = [...document.querySelectorAll('#slideshow-assignments tbody tr')].map((tr) => [...tr.children].map((cell) => cell.textContent))
    assert.deepEqual(rows, [['K', '35 yd line', 'Deep right']])

    const scoutApi = {
      getScoutPlay: async () => ({ id: 'scout-1', name: 'Opponent Trips', markers: [] }),
    }
    await act(async () => root.render(createElement(PlaybookSlideshow, {
      key: 'scout',
      api: scoutApi,
      collection: { kind: 'scoutPlay', parentId: 'game-1', id: 'scout-1', name: 'Opponent Trips', category: 'Offense' },
    })))

    assert.equal(document.querySelector('.slideshow-assignments-toggle'), null)
  } finally {
    await act(async () => root.unmount())
    await server.close()
    teardownDom(dom)
  }
})
