/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../../', import.meta.url))

test('startup welcome, local identities, session restoration and production isolation', async () => {
  const original = { localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage, fetch: globalThis.fetch, location: globalThis.location }
  const localValues = new Map()
  const sessionValues = new Map()
  /** Create an in-memory storage implementation for startup tests. */
  const storage = (values) => ({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  })
  globalThis.localStorage = storage(localValues)
  globalThis.sessionStorage = storage(sessionValues)
  /** Create a Vite server with the requested authentication settings. */
  const createTestServer = (development, signInUrl = '') => createServer({
    root,
    define: {
      'import.meta.env.DEV': development,
      'import.meta.env.VITE_AUTH_MODE': JSON.stringify('development'),
      'import.meta.env.VITE_DEV_AUTH_SECRET': JSON.stringify('test-secret'),
      'import.meta.env.VITE_DEV_USER_ID': JSON.stringify('existing-coach'),
      'import.meta.env.VITE_SIGN_IN_URL': JSON.stringify(signInUrl),
    },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const server = await createTestServer(true)
  try {
    const { LoadingIndicator } = await server.ssrLoadModule('/src/components/LoadingIndicator.jsx')
    const loading = renderToStaticMarkup(createElement(LoadingIndicator, { label: 'Signing in...' }))
    assert.ok(loading.includes('role="status"'))
    assert.ok(loading.includes('aria-live="polite"'))
    assert.ok(loading.includes('class="loading-indicator-overlay"'))
    assert.ok(loading.includes('class="loading-indicator-panel"'))
    assert.ok(loading.includes('class="loading-football"'))
    assert.ok(loading.includes('aria-hidden="true"'))
    assert.ok(loading.includes('Signing in...'))
    const compact = renderToStaticMarkup(createElement(LoadingIndicator, { label: 'Loading plays...', compact: true }))
    assert.ok(compact.includes('loading-indicator-compact'))
    const { DataGrid } = await server.ssrLoadModule('/src/components/DataGrid.jsx')
    const gridLoading = renderToStaticMarkup(createElement(DataGrid, { title: 'Playbooks', columns: [], fetchRows: async () => [] }))
    assert.ok(gridLoading.includes('loading-football'))
    assert.ok(gridLoading.includes('Loading playbooks...'))
    const { StartupPage } = await server.ssrLoadModule('/src/components/StartupPage.jsx')
    const first = renderToStaticMarkup(createElement(StartupPage, { development: true }))
    assert.ok(first.includes('Welcome to Blitzboard Studio'))
    assert.ok(first.includes('simulate them in 3D'))
    assert.ok(first.includes('From first idea to game day'))
    assert.ok(first.includes('<h3>Design</h3>'))
    assert.ok(first.includes('<h3>Simulate</h3>'))
    assert.ok(first.includes('<h3>Plan</h3>'))
    assert.ok(first.includes('View plans and pricing'))
    assert.ok(first.includes('href="#startup-membership"'))
    assert.ok(first.includes('id="startup-membership"'))
    assert.ok(first.includes('© 2027 Seventh Star Technologies LLC. All Rights Reserved.'))
    assert.ok(first.includes('aria-label="Open startup actions"'))
    assert.ok(first.includes('aria-haspopup="menu"'))
    assert.ok(!first.includes('startup-clear-cache'))
    assert.ok(!first.includes('Already have a Blitzboard account?'))
    assert.ok(!first.includes('Please login here'))
    assert.ok(first.indexOf('Sign in to Free') < first.indexOf('class="startup-membership"'))
    assert.ok(first.includes('Local development'))
    assert.equal((first.match(/type="radio"/g) || []).length, 3)
    assert.ok(first.includes('Up to 20 coaches'))
    assert.ok(first.includes('Unlimited* scouting plays / reports'))
    const firstCloud = renderToStaticMarkup(createElement(StartupPage, { cloudAuth: true }))
    assert.ok(firstCloud.includes('class="startup-showcase"'))
    assert.ok(!firstCloud.includes('startup-pricing-link'))
    assert.ok(!firstCloud.includes('startup-membership'))
    for (const cloudAuth of [false, true]) {
      const invitation = renderToStaticMarkup(createElement(StartupPage, { invitation: true, cloudAuth, development: !cloudAuth }))
      assert.ok(invitation.includes('Your Blitzboard Studio invitation'))
      assert.ok(invitation.includes('class="startup-page startup-invitation"'))
      assert.ok(invitation.includes('email address that received your invitation'))
      assert.ok(invitation.includes('Sign in to accept invitation'))
      assert.ok(invitation.includes('review and accept'))
      assert.ok(!invitation.includes('join the team'))
      assert.ok(invitation.includes('aria-describedby="startup-invitation-help"'))
      assert.ok(!invitation.includes('class="startup-membership"'))
      assert.ok(!invitation.includes('class="startup-showcase"'))
      assert.equal(invitation.includes('<strong>First time using Blitzboard?</strong>'), cloudAuth)
      assert.equal(invitation.includes('<strong>&quot;Create one&quot;</strong>'), cloudAuth)
      assert.ok(!invitation.includes('type="radio"'))
      assert.ok(!invitation.includes('Choose your subscription'))
      assert.ok(!invitation.includes('Please login here'))
      assert.ok(!invitation.includes('Continue to sign in'))
    }
    const signingIn = renderToStaticMarkup(createElement(StartupPage, { invitation: true, busy: true }))
    assert.ok(signingIn.includes('Signing in...'))
    assert.ok(signingIn.includes('disabled=""'))
    localValues.set('blitzboard:welcome-seen', 'true')
    const returning = renderToStaticMarkup(createElement(StartupPage))
    assert.ok(!returning.includes('Welcome to Blitzboard Studio'))
    assert.ok(!returning.includes('Already have a Blitzboard account?'))
    assert.ok(!returning.includes('Local development'))
    assert.ok(!returning.includes('View plans and pricing'))
    assert.ok(returning.includes('Continue to sign in'))
    const cloud = renderToStaticMarkup(createElement(StartupPage, { cloudAuth: true }))
    assert.ok(cloud.includes('Continue to sign in'))
    assert.ok(cloud.includes('class="startup-showcase"'))
    assert.ok(!cloud.includes('startup-membership'))

    const { AboutDialog } = await server.ssrLoadModule('/src/components/AboutDialog.jsx')
    const about = renderToStaticMarkup(createElement(AboutDialog, { onClose: () => {} }))
    assert.ok(about.includes('Blitzboard Studio'))
    assert.ok(about.includes('Version 1.0'))
    assert.ok(about.includes('Football Coaching, Playbook,'))
    assert.ok(about.includes('© 2027 Seventh Star Technologies LLC'))
    assert.ok(about.includes('Named for the stars used for navigation, our mission is to build software that helps organizations find direction and make better decisions.'))
    assert.ok(about.includes('Scouting and Game Planning Software'))
    assert.ok(about.includes('Contact Technical Support'))
    assert.ok(about.includes('For help with Blitzboard Studio, email our technical support team.'))
    assert.ok(about.includes('href="mailto:support@blitzboardstudio.com"'))
    assert.ok(about.includes('support@blitzboardstudio.com'))

    const client = await server.ssrLoadModule('/src/api/client.js')
    assert.equal(client.isSignedOut(), true)
    const headers = []
    globalThis.fetch = async (path, options) => {
      headers.push(options.headers)
      return { ok: true, status: 200, json: async () => ({}) }
    }
    await assert.rejects(client.api.me(), /signed out/)
    for (const plan of ['free', 'individual', 'team']) {
      client.signIn(plan)
      assert.equal(client.isSignedOut(), false)
      assert.equal(client.selectedDevelopmentPlan(), plan)
      await client.api.me()
      assert.equal(headers.at(-1)['X-Dev-User'], `local-demo-${plan}`)
      assert.equal(headers.at(-1)['X-Dev-Auth-Secret'], 'test-secret')
      assert.equal(sessionValues.get('blitzboard:sign-in-session'), 'true')
      client.signOut()
      assert.equal(client.isSignedOut(), true)
      assert.equal(sessionValues.has('blitzboard:workspace'), false)
      await assert.rejects(client.api.me(), /signed out/)
    }
    client.signIn(null)
    await client.api.me()
    assert.equal(headers.at(-1)['X-Dev-User'], 'existing-coach')
    assert.equal(client.selectedDevelopmentPlan(), null)
    assert.equal(sessionValues.has('blitzboard:development-plan'), false)
    client.signOut()
    assert.throws(() => client.signIn('forged'), /subscription tier/)
    client.signIn('team')
    const restoredServer = await createTestServer(true)
    try {
      const restored = await restoredServer.ssrLoadModule('/src/api/client.js')
      assert.equal(restored.isSignedOut(), false)
      assert.equal(restored.selectedDevelopmentPlan(), 'team')
    } finally { await restoredServer.close() }

    const productionServer = await createTestServer(false)
    try {
      const production = await productionServer.ssrLoadModule('/src/api/client.js')
      assert.equal(production.isDevelopmentAuth, false)
      assert.equal(production.selectedDevelopmentPlan(), null)
      production.signOut()
      assert.throws(() => production.signIn('team'), /Production sign-in is not connected/)
      assert.equal(production.isSignedOut(), true)
    } finally { await productionServer.close() }

    const loginServer = await createTestServer(false, 'https://identity.example/login')
    try {
      let destination
      globalThis.location = { origin: 'https://app.example', assign: (url) => { destination = url } }
      localValues.set('blitzboard:requested-plan', 'free')
      const login = await loginServer.ssrLoadModule('/src/api/client.js')
      login.signIn(null)
      assert.equal(destination, 'https://identity.example/login')
      assert.equal(localValues.has('blitzboard:requested-plan'), false)
    } finally { await loginServer.close() }
  } finally {
    await server.close()
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
})

test('site data reset clears accessible storage and reports blocked databases', async () => {
  const { clearSiteData } = await import('../utils/clearSiteData.js')
  const cleared = []
  const cookies = []
  const browser = {
    localStorage: { clear: () => cleared.push('local') },
    sessionStorage: { clear: () => cleared.push('session') },
    location: { pathname: '/team/invite', hostname: 'app.example.com' },
    document: {
      /** Return the cookies visible to the reset operation. */
      get cookie() { return 'one=1; two=2' },
      /** Record each cookie-clearing assignment. */
      set cookie(value) { cookies.push(value) },
    },
    caches: { keys: async () => ['assets'], delete: async (key) => { cleared.push(key); return true } },
    navigator: { serviceWorker: { getRegistrations: async () => [{ unregister: async () => { cleared.push('worker'); return true } }] } },
    indexedDB: {
      databases: async () => [{ name: 'data' }],
      deleteDatabase: () => {
        const request = {}
        queueMicrotask(() => request.onblocked())
        return request
      },
    },
  }
  assert.deepEqual(await clearSiteData(browser), { incomplete: true })
  assert.deepEqual(cleared, ['local', 'session', 'assets', 'worker'])
  assert.ok(cookies.some((cookie) => cookie.startsWith('one=;') && cookie.includes('path=/team/') && cookie.includes('domain=example.com')))
  assert.ok(cookies.some((cookie) => cookie.startsWith('two=;') && cookie.includes('path=/')))
  browser.indexedDB.deleteDatabase = () => {
    const request = {}
    queueMicrotask(() => request.onsuccess())
    return request
  }
  assert.deepEqual(await clearSiteData(browser), { incomplete: false })
  browser.localStorage.clear = () => { throw new Error('Storage unavailable') }
  assert.deepEqual(await clearSiteData(browser), { incomplete: true })
})