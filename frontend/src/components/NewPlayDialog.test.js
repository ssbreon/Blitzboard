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

test('new play wizard resolves Formation and Front selections for offense, defense, and special teams plays', async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.ResizeObserver = class {
    /** Accept observation without installing a browser observer. */
    observe() {}
    /** Complete the mock observer's lifecycle. */
    disconnect() {}
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
  const root = createRoot(document.getElementById('root'))
  const created = []
  /** Find a select control by its displayed label. */
  const field = (label) => [...document.querySelectorAll('label')].find((element) => element.querySelector('span')?.textContent === label)?.querySelector('select')
  /** Change a labeled select control and notify React. */
  const change = async (label, value) => {
    const select = field(label)
    assert.ok(select, `${label} selector exists`)
    await act(async () => {
      select.value = value
      select.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    })
  }
  /** Submit the new-play form. */
  const submit = async () => act(async () => document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))

  try {
    const { NewPlayDialog } = await server.ssrLoadModule('/src/components/NewPlayDialog.jsx')
    await act(async () => root.render(createElement(NewPlayDialog, {
      open: true,
      titleLabel: 'New Play',
      initialName: 'Test Play',
      categoryOptions: ['Run', 'Coverage', 'Kickoff', 'Kickoff Return', 'Punt', 'Punt Return', 'PAT/FG', 'PAT/FG Block', 'Onside Kick', 'Hands Team'],
      onCancel: () => {},
      onCreate: (...args) => created.push(args),
    })))
    assert.equal(field('Formation').disabled, true)
    assert.equal(field('Front').disabled, true)
    await submit()
    assert.ok(field('Category'))

    for (const category of ['Run', 'Coverage']) {
      await change('Category', category)
      assert.equal(field('Template'), undefined)
      const families = [...field('Formation').options].map((option) => option.value).filter(Boolean)
      assert.equal(new Set(families).size, families.length)
      assert.ok(families.includes('air_raid'))
      await change('Formation', 'air_raid')
      await change('Front', '4-3-under')
      const underPreview = document.querySelector('.new-play-preview-field').innerHTML
      await change('Formation', 'ace')
      assert.equal(field('Front').value, '4-3-under')
      await change('Formation', 'air_raid')
      await change('Front', '4-3-over')
      assert.notEqual(document.querySelector('.new-play-preview-field').innerHTML, underPreview)
      await submit()
      await act(async () => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Back').click())
      assert.equal(field('Formation').value, 'air_raid')
      assert.equal(field('Front').value, '4-3-over')
      await submit()
      await submit()
      assert.equal(created.at(-1)[2], 'air-raid-vs-4-3-over')
      assert.equal(created.at(-1)[4], category)
      assert.equal(field('Formation').value, '')
      assert.equal(field('Front').disabled, true)
    }

    await change('Category', 'Run')
    for (const [gameType, family, templateId] of [['7v7', 'air_raid', '7v7'], ['4v4_flag', 'spread', '4v4']]) {
      await change('Game Type', gameType)
      assert.equal(field('Formation').value, family)
      assert.equal(field('Front').disabled, true)
      assert.equal(document.querySelector('form').checkValidity(), true)
      await submit()
      await submit()
      assert.equal(created.at(-1)[2], templateId)
      await change('Category', 'Run')
    }

    await change('Game Type', '11v11')
    const specialTeamsCases = [
      ['Kickoff', 'balancedKickoff', 'return5321', '11v11-balanced-kickoff-vs-5-3-2-1-return', 1, 2],
      ['Kickoff Return', 'balancedKickoff', 'return5222', '11v11-balanced-kickoff-vs-5-2-2-2-return', 1, 2],
      ['Punt', 'spreadPunt', 'puntBlock', '11v11-spread-punt-vs-punt-block', 2, 2],
      ['Punt Return', 'shieldPunt', 'puntReturn', '11v11-shield-punt-vs-base-return', 2, 2],
      ['PAT/FG', 'patProtection', 'heavyBlock', '11v11-pat-fg-protection-vs-heavy-block', 1, 2],
      ['PAT/FG Block', 'patProtection', 'baseBlock', '11v11-pat-fg-protection-vs-base-block', 1, 2],
      ['Onside Kick', 'onsideKick', 'handsTeam', '11v11-onside-kick-vs-hands-team', 1, 1],
      ['Hands Team', 'onsideKick', 'handsTeam', '11v11-onside-kick-vs-hands-team', 1, 1],
    ]
    for (const [category, formation, front, templateId, formationCount, frontCount] of specialTeamsCases) {
      await change('Category', category)
      assert.equal(field('Template'), undefined)
      assert.equal([...field('Formation').options].filter((option) => option.value).length, formationCount)
      await change('Formation', formation)
      assert.equal(field('Front').options.length, frontCount)
      await change('Front', front)
      if (category === 'Punt') {
        const preview = document.querySelector('.new-play-preview-field').innerHTML
        await change('Formation', 'shieldPunt')
        assert.equal(field('Front').value, 'puntBlock')
        assert.notEqual(document.querySelector('.new-play-preview-field').innerHTML, preview)
        await change('Formation', formation)
      }
      assert.equal(document.querySelector('form').checkValidity(), true)
      await submit()
      await act(async () => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Back').click())
      assert.equal(field('Formation').value, formation)
      assert.equal(field('Front').value, front)
      await submit()
      await submit()
      assert.equal(created.at(-1)[2], templateId)
      assert.equal(created.at(-1)[4], category)
      assert.equal(field('Formation').value, '')
      assert.equal(field('Front').disabled, true)
    }

    await change('Category', 'Run')
    await change('Formation', 'air_raid')
    await change('Front', '4-3-under')
    await act(async () => document.querySelector('.dialog-cancel').click())
    assert.equal(field('Formation').value, '')
    assert.equal(field('Front').disabled, true)
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.ResizeObserver
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  }
})