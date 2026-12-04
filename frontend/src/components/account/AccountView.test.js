import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { createServer } from 'vite'

test('account views retain drafts, register guards, and save their own changes', async () => {
  const originalTimezone = process.env.TZ
  process.env.TZ = 'America/New_York'
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator })
  const { createRoot } = await import('react-dom/client')
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    appType: 'custom',
  })
  const root = createRoot(document.getElementById('root'))
  const calls = []
  const revokedUrls = []
  const createObjectURL = URL.createObjectURL
  const revokeObjectURL = URL.revokeObjectURL
  URL.createObjectURL = () => 'blob:account-test'
  URL.revokeObjectURL = (url) => revokedUrls.push(url)
  let guard
  let saved = 0
  const workspace = {
    name: 'Alpha', kind: 'team', role: 'owner', permissions: ['workspace.settings', 'member.invite', 'member.remove'],
    defaults: {}, suggestionLists: { location: ['Field'] }, scoutingTendencies: {},
    subscription: { kind: 'free', status: 'active' }, seatsUsed: 1, seatLimit: 5,
    limits: { plays: 10 }, usage: { plays: 3 },
  }
  const user = { userId: 'owner', name: 'Coach', email: 'coach@example.com', preferences: {} }
  const api = {
    updateProfile: async (value) => { calls.push(['profile', value]); return value },
    updatePreferences: async (value) => { calls.push(['preferences', value]); return value },
    updateWorkspace: async (value) => { calls.push(['workspace', value]); return { ...workspace, ...value } },
    members: async () => ({ items: [] }),
    invitations: async () => ({ items: [], deliveryMode: 'manual' }),
    workspaceLogo: async () => null,
    billing: async () => ({ connected: false, plans: { team: { month: 100, year: 1000 }, individual: { month: 50, year: 500 } } }),
  }

  try {
    const { AccountViews } = await server.ssrLoadModule('/src/components/account/AccountView.jsx')
    const { ErrorDialogProvider } = await server.ssrLoadModule('/src/components/ErrorDialog.jsx')
    async function render(view) {
      await act(async () => root.render(createElement(ErrorDialogProvider, null, createElement(AccountViews, {
        key: view, view, user, workspace, api, onUserUpdated: () => {}, onWorkspaceUpdated: () => {},
        onGuardChange: (value) => { guard = value }, onSaved: () => { saved += 1 }, onDismiss: () => {},
      }))))
    }
    async function click(selector) {
      await act(async () => document.querySelector(selector).click())
    }
    async function setValue(selector, value) {
      const element = document.querySelector(selector)
      const prototype = element.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype
        : element.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value)
      await act(async () => element.dispatchEvent(new dom.window.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })))
    }

    await render('profile')
    await setValue('#account-profile-panel-profile input', 'Coach Updated')
    await act(async () => document.querySelector('#account-profile-tab-profile').dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
    assert.equal(document.activeElement.id, 'account-profile-tab-defaults')
    assert.equal(document.activeElement.getAttribute('aria-selected'), 'true')
    await act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Home', bubbles: true })))
    assert.equal(document.activeElement.id, 'account-profile-tab-profile')
    await act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    assert.equal(document.activeElement.id, 'account-profile-tab-defaults')
    await act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'End', bubbles: true })))
    assert.equal(document.activeElement.id, 'account-profile-tab-defaults')
    await setValue('#account-profile-panel-defaults select', '7v7')
    await click('#account-profile-tab-profile')
    assert.equal(document.querySelector('#account-profile-panel-profile input').value, 'Coach Updated')
    assert.equal(guard.dirty, true)
    await act(async () => assert.equal(await guard.save(), true))
    assert.equal(calls.find(([type]) => type === 'profile')[1].name, 'Coach Updated')
    assert.equal(calls.find(([type]) => type === 'preferences')[1].gameType, '7v7')

    await render('settings')
    await click('#account-settings-tab-suggestions')
    await setValue('#account-settings-panel-suggestions textarea', ' Field A\nField A\nField B ')
    await click('#account-settings-tab-scouting')
    await setValue('#account-settings-panel-scouting textarea', 'Run tendencies')
    await click('#account-settings-tab-suggestions')
    assert.equal(document.querySelector('#account-settings-panel-suggestions textarea').value, ' Field A\nField A\nField B ')
    assert.equal(guard.dirty, true)
    await act(async () => assert.equal(await guard.save(), true))
    const settings = calls.find(([type]) => type === 'workspace')[1]
    assert.deepEqual(settings.suggestionLists.location, ['Field A', 'Field B'])
    assert.ok(Object.values(settings.scoutingTendencies).includes('Run tendencies'))

    let staffItems = [
      { userId: 'owner', name: 'Owner', role: 'owner', dateJoined: '2026-12-06T02:03:04Z' },
      { userId: 'coach', name: 'Coach', role: 'coach', dateJoined: '2026-12-05T12:34:56Z' },
      { userId: 'legacy', name: 'Legacy', role: 'coach' },
    ]
    api.members = async () => ({ items: staffItems })
    api.workspace = async () => workspace
    let removalAttempts = 0
    api.removeMember = async (id) => {
      removalAttempts += 1
      if (removalAttempts === 1) throw new Error('Removal failed')
      staffItems = staffItems.filter((member) => member.userId !== id)
    }
    await render('team')
    await click('#account-team-tab-staff')
    const staffTable = document.querySelector('#account-team-panel-staff table')
    const staffHeaders = [...staffTable.querySelectorAll('thead th')].map((element) => element.textContent.trim())
    assert.equal(staffHeaders.indexOf('Date Joined'), staffHeaders.indexOf('Role') + 1)
    const staffRows = [...staffTable.querySelectorAll('tbody tr')]
    const staffFormat = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }
    const expectedOwnerDate = new Date('2026-12-06T02:03:04Z').toLocaleString(undefined, staffFormat)
    assert.notEqual(expectedOwnerDate, new Date('2026-12-06T02:03:04Z').toLocaleString(undefined, { ...staffFormat, timeZone: 'UTC' }))
    assert.equal(staffRows[0].querySelectorAll('td')[staffHeaders.indexOf('Date Joined')].textContent.trim(), expectedOwnerDate)
    assert.equal(staffRows[1].querySelectorAll('td')[staffHeaders.indexOf('Date Joined')].textContent.trim(), new Date('2026-12-05T12:34:56Z').toLocaleString(undefined, staffFormat))
    assert.equal(staffRows[2].querySelectorAll('td')[staffHeaders.indexOf('Date Joined')].textContent.trim(), '--')
    async function openRemoveCoach() {
      await click('[aria-label="Staff actions for Coach"]')
      await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.trim() === 'Remove').click())
    }
    await openRemoveCoach()
    assert.match(document.querySelector('.delete-confirmation-panel').textContent, /Remove Coach from Alpha\?/)
    await click('.delete-confirmation-panel .dialog-cancel')
    assert.equal(removalAttempts, 0)
    await openRemoveCoach()
    await click('.delete-confirmation-panel .dialog-delete')
    assert.equal(removalAttempts, 1)
    assert.ok(document.querySelector('.delete-confirmation-panel'))
    assert.match(document.querySelector('.error-dialog-panel').textContent, /Removal failed/)
    await click('.error-dialog-panel .dialog-create')
    await click('.delete-confirmation-panel .dialog-delete')
    assert.equal(removalAttempts, 2)
    assert.equal(document.querySelector('.delete-confirmation-panel'), null)
    assert.equal(document.querySelector('[aria-label="Staff actions for Coach"]'), null)
    await click('#account-team-tab-invitations')
    assert.match(document.querySelector('#account-team-panel-invitations').textContent, /Manual delivery/)
    await setValue('.account-invite-form input', 'invite@example.com')
    assert.equal(guard.dirty, true)
    assert.equal(guard.canSave, false)
    await act(async () => assert.equal(await guard.save(), false))
    await click('#account-team-tab-workspace')
    await setValue('#account-team-panel-workspace input[type="text"], #account-team-panel-workspace input:not([type])', 'Alpha Updated')
    const logoInput = document.querySelector('#account-team-panel-workspace input[type="file"]')
    Object.defineProperty(logoInput, 'files', { configurable: true, value: [new dom.window.File(['logo'], 'logo.png', { type: 'image/png' })] })
    await act(async () => logoInput.dispatchEvent(new dom.window.Event('change', { bubbles: true })))
    assert.equal(document.querySelector('.team-logo-preview img').getAttribute('src'), 'blob:account-test')
    await click('.team-logo-controls button')
    assert.deepEqual(revokedUrls, ['blob:account-test'])
    await click('#account-team-tab-invitations')
    await setValue('.account-invite-form input', '')
    assert.equal(guard.canSave, true)
    await act(async () => assert.equal(await guard.save(), true))
    assert.ok(calls.some(([type, value]) => type === 'workspace' && value.name === 'Alpha Updated'))

    await render('billing')
    await click('#account-billing-tab-usage')
    assert.match(document.querySelector('#account-billing-panel-usage').textContent, /3 \/ 10/)
    assert.equal(guard.dirty, false)
    assert.equal(saved, 3)

    user.preferences.timezone = 'UTC'
    let invitationItems = [
      { id: 'failed', email: 'coach@example.com', role: 'coach', status: 'pending', deliveryStatus: 'failed', createdAt: '2026-12-01T10:00:00Z', lastSentAt: '2026-12-05T12:34:56Z', expiresAt: '2026-12-06T02:03:04Z' },
      { id: 'sent', email: 'other@example.com', role: 'coach', status: 'pending', deliveryStatus: 'sent', createdAt: '2026-12-04T10:00:00Z', lastSentAt: '2026-12-03T08:09:10Z' },
      { id: 'legacy', email: 'legacy@example.com', role: 'coach', status: 'accepted', createdAt: '2026-12-04T06:07:08Z' },
      { id: 'pending', email: 'pending@example.com', role: 'coach', status: 'pending', deliveryStatus: 'pending', createdAt: '2026-12-04T07:07:08Z' },
      { id: 'missing', email: 'missing@example.com', role: 'coach', status: 'revoked' },
    ]
    api.invitations = async () => ({ deliveryMode: 'resend', items: invitationItems })
    api.resendInvitation = async (id) => { invitationItems = invitationItems.map((invite) => invite.id === id ? { ...invite, lastSentAt: '2026-12-06T01:02:03Z' } : invite) }
    api.workspace = async () => workspace
    await render('team')
    await click('#account-team-tab-invitations')
    assert.equal(document.querySelector('#account-team-panel-invitations .account-team-summary'), null)
    assert.doesNotMatch(document.querySelector('#account-team-panel-invitations').textContent, /Resend/)
    const table = document.querySelector('#account-team-panel-invitations table')
    const headers = [...table.querySelectorAll('thead th')].map((element) => element.textContent.trim())
    assert.equal(headers.filter((header) => header === 'Email').length, 1)
    assert.ok(!headers.includes('Delivery'))
    assert.equal(headers.indexOf('Sent') + 1, headers.indexOf('Expires'))
    const rows = [...table.querySelectorAll('tbody tr')]
    assert.deepEqual(rows.map((row) => row.querySelector('.data-grid-type-cell + td').textContent.trim()), ['other@example.com', 'legacy@example.com', 'pending@example.com', 'coach@example.com', 'missing@example.com'])
    const deliveryIcons = rows.map((row) => row.querySelector('.account-invitation-delivery-icon'))
    assert.deepEqual(deliveryIcons.map((icon) => icon.dataset.deliveryStatus), ['sent', 'unavailable', 'pending', 'failed', 'unavailable'])
    assert.ok(rows.every((row) => row.querySelector('.account-invitation-row-icons > .lucide-mail')))
    assert.ok(deliveryIcons.every((icon) => icon.getAttribute('role') === 'img' && icon.tabIndex === 0))
    assert.match(deliveryIcons[0].title, /delivery is not guaranteed/)
    assert.equal(deliveryIcons[1].getAttribute('aria-label'), 'Delivery details not available')
    assert.match(deliveryIcons[1].title, /does not mean delivery failed/)
    assert.equal(deliveryIcons[2].getAttribute('aria-label'), 'Email delivery pending')
    assert.equal(deliveryIcons[3].getAttribute('aria-label'), 'Email delivery failed')
    const format = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }
    const expectedSent = new Date('2026-12-05T12:34:56Z').toLocaleString(undefined, format)
    assert.notEqual(expectedSent, new Date('2026-12-05T12:34:56Z').toLocaleString(undefined, { ...format, timeZone: 'UTC' }))
    assert.ok(rows[3].textContent.includes(expectedSent))
    const expectedExpiry = new Date('2026-12-06T02:03:04Z').toLocaleString(undefined, format)
    assert.notEqual(expectedExpiry, new Date('2026-12-06T02:03:04Z').toLocaleString(undefined, { ...format, timeZone: 'UTC' }))
    assert.equal(rows[3].querySelectorAll('td')[headers.indexOf('Expires')].textContent.trim(), expectedExpiry)
    assert.ok(rows[4].textContent.includes('Not available'))
    let copiedUrl
    let requestedInvite
    Object.defineProperty(dom.window.navigator, 'clipboard', { configurable: true, value: { writeText: async (url) => { copiedUrl = url } } })
    api.manualInvitationLink = async (id) => { requestedInvite = id; return { url: 'https://example.test/#invite=manual-token' } }
    await click('[aria-label="Invitation actions for coach@example.com"]')
    const copyAction = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Copy Manual Invitation Link'))
    assert.ok(copyAction)
    await act(async () => copyAction.click())
    assert.ok(document.querySelector('[role="alertdialog"]'))
    assert.equal(requestedInvite, undefined)
    await click('[role="alertdialog"] .dialog-cancel')
    assert.equal(document.querySelector('[role="alertdialog"]'), null)
    assert.equal(requestedInvite, undefined)
    await click('[aria-label="Invitation actions for coach@example.com"]')
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Copy Manual Invitation Link')).click())
    await click('[role="alertdialog"] .dialog-create')
    assert.equal(requestedInvite, 'failed')
    assert.equal(copiedUrl, 'https://example.test/#invite=manual-token')
    assert.match(document.querySelector('#account-team-panel-invitations').textContent, /expires within 1 hour/)
    await click('[aria-label="Invitation actions for other@example.com"]')
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Resend Invitation')).click())
    const reordered = [...table.querySelectorAll('tbody tr')]
    assert.deepEqual(reordered.map((row) => row.querySelector('.data-grid-type-cell + td').textContent.trim().split('Link copied')[0]), ['legacy@example.com', 'pending@example.com', 'coach@example.com', 'other@example.com', 'missing@example.com'])
  } finally {
    await act(async () => root.unmount())
    await server.close()
    dom.window.close()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
    if (originalTimezone === undefined) delete process.env.TZ
    else process.env.TZ = originalTimezone
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
    else delete globalThis.navigator
  }
})