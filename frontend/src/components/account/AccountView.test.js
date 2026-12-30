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
    name: 'Alpha', kind: 'team', role: 'owner', permissions: ['workspace.settings', 'member.invite', 'member.remove', 'workspace.transfer_ownership', 'play.write'],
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
    roster: async () => ({ items: [], revision: 0 }),
    updateRoster: async (value) => { calls.push(['roster', value]); return { items: value.items, revision: value.revision + 1 } },
    billing: async () => ({ connected: false, plans: { team: { month: 100, year: 1000 }, individual: { month: 50, year: 500 } } }),
  }

  try {
    const { AccountViews } = await server.ssrLoadModule('/src/components/account/AccountView.jsx')
    const { ErrorDialogProvider } = await server.ssrLoadModule('/src/components/ErrorDialog.jsx')
    /** Render the requested account view with the test workspace. */
    async function render(view) {
      await act(async () => root.render(createElement(ErrorDialogProvider, null, createElement(AccountViews, {
        key: view, view, user, workspace, api, onUserUpdated: () => {}, onWorkspaceUpdated: () => {},
        onGuardChange: (value) => { guard = value }, onSaved: () => { saved += 1 }, onDismiss: () => {},
      }))))
    }
    /** Click an account control and flush React updates. */
    async function click(selector) {
      await act(async () => document.querySelector(selector).click())
    }
    /** Update a form control through its native value setter. */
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
    await setValue('#account-settings-panel-suggestions textarea', 'Zulu\nAlpha\nBeta')
    await click('[aria-label="Sort suggestions A to Z"]')
    const suggestionEditor = document.querySelector('#account-settings-panel-suggestions textarea')
    assert.equal(suggestionEditor.value, 'Alpha\nBeta\nZulu')
    await click('[aria-label="Sort suggestions Z to A"]')
    assert.equal(suggestionEditor.value, 'Zulu\nBeta\nAlpha')
    suggestionEditor.setSelectionRange(5, 15)
    await click('[aria-label="Move selected lines up"]')
    assert.equal(suggestionEditor.value, 'Beta\nAlpha\nZulu')
    assert.equal(suggestionEditor.value.slice(suggestionEditor.selectionStart, suggestionEditor.selectionEnd), 'Beta\nAlpha')
    await click('[aria-label="Move selected lines down"]')
    assert.equal(suggestionEditor.value, 'Zulu\nBeta\nAlpha')
    await click('[aria-label="Move selected lines down"]')
    assert.equal(suggestionEditor.value, 'Zulu\nBeta\nAlpha')
    await act(async () => assert.equal(await guard.save(), true))
    assert.deepEqual(calls.at(-1)[1].suggestionLists.location, ['Zulu', 'Beta', 'Alpha'])
    await setValue('#account-settings-panel-suggestions textarea', 'Zulu\n\nAlpha')
    await click('[aria-label="Sort suggestions A to Z"]')
    assert.equal(suggestionEditor.value, 'Alpha\n\nZulu')
    await setValue('#account-settings-panel-suggestions textarea', ' Field A\nField A\nField B ')
    await click('#account-settings-tab-scouting')
    await setValue('#account-settings-panel-scouting textarea', 'Zulu\nAlpha\nBeta')
    const scoutingEditor = document.querySelector('#account-settings-panel-scouting textarea')
    await click('#account-settings-panel-scouting [aria-label="Sort tendencies A to Z"]')
    assert.equal(scoutingEditor.value, 'Alpha\nBeta\nZulu')
    await click('#account-settings-panel-scouting [aria-label="Sort tendencies Z to A"]')
    assert.equal(scoutingEditor.value, 'Zulu\nBeta\nAlpha')
    scoutingEditor.setSelectionRange(5, 15)
    await click('#account-settings-panel-scouting [aria-label="Move selected lines up"]')
    assert.equal(scoutingEditor.value, 'Beta\nAlpha\nZulu')
    assert.equal(scoutingEditor.value.slice(scoutingEditor.selectionStart, scoutingEditor.selectionEnd), 'Beta\nAlpha')
    await click('#account-settings-panel-scouting [aria-label="Move selected lines down"]')
    assert.equal(scoutingEditor.value, 'Zulu\nBeta\nAlpha')
    await setValue('#account-settings-panel-scouting select', 'offense.down-distance')
    await setValue('#account-settings-panel-scouting textarea', 'Another template')
    await setValue('#account-settings-panel-scouting select', 'offense.formation')
    assert.equal(scoutingEditor.value, 'Zulu\nBeta\nAlpha')
    await click('#account-settings-tab-suggestions')
    assert.equal(document.querySelector('#account-settings-panel-suggestions textarea').value, ' Field A\nField A\nField B ')
    assert.equal(guard.dirty, true)
    await act(async () => assert.equal(await guard.save(), true))
    const settings = calls.filter(([type]) => type === 'workspace').at(-1)[1]
    assert.deepEqual(settings.suggestionLists.location, ['Field A', 'Field B'])
    assert.equal(settings.scoutingTendencies['offense.formation'], 'Zulu\nBeta\nAlpha')
    assert.equal(settings.scoutingTendencies['offense.down-distance'], 'Another template')

    let staffItems = [
      { userId: 'owner', name: 'Owner', role: 'owner', dateJoined: '2026-12-06T02:03:04Z' },
      { userId: 'coach', name: 'Coach', role: 'coach', dateJoined: '2026-12-05T12:34:56Z' },
      { userId: 'legacy', name: 'Legacy', role: 'coach' },
    ]
    api.members = async () => ({ items: staffItems })
    api.workspace = async () => workspace
    let transferAttempts = 0
    api.transferOwnership = async (id) => {
      transferAttempts += 1
      if (transferAttempts === 1) throw new Error('Transfer failed')
      staffItems = staffItems.map((member) => member.userId === id ? { ...member, role: 'owner' } : member)
    }
    let removalAttempts = 0
    api.removeMember = async (id) => {
      removalAttempts += 1
      if (removalAttempts === 1) throw new Error('Removal failed')
      staffItems = staffItems.filter((member) => member.userId !== id)
    }
    await render('team')
    await click('#account-team-tab-staff')
    const staffSeatHint = document.querySelector('#account-team-panel-staff .data-grid-pager .data-grid-open-hint')
    assert.equal(staffSeatHint.textContent, `${workspace.seatsUsed} / ${workspace.seatLimit} seats reserved or active`)
    assert.equal(staffSeatHint.getAttribute('role'), 'status')
    assert.ok(staffSeatHint.querySelector('svg'))
    assert.equal(document.querySelector('#account-team-panel-staff .account-team-summary'), null)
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
    /** Open the ownership confirmation for the Legacy staff member. */
    async function openMakeOwner() {
      await click('[aria-label="Staff actions for Legacy"]')
      await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.trim() === 'Make Owner').click())
    }
    await openMakeOwner()
    assert.match(document.querySelector('.delete-confirmation-panel').textContent, /Make Legacy an Owner of Alpha\? You will remain an Owner/)
    await click('.delete-confirmation-panel .dialog-cancel')
    assert.equal(transferAttempts, 0)
    await openMakeOwner()
    await click('.delete-confirmation-panel .dialog-create')
    assert.equal(transferAttempts, 1)
    assert.ok(document.querySelector('.delete-confirmation-panel'))
    assert.match(document.querySelector('.error-dialog-panel').textContent, /Transfer failed/)
    await click('.error-dialog-panel .dialog-create')
    await click('.delete-confirmation-panel .dialog-create')
    assert.equal(transferAttempts, 2)
    assert.equal(document.querySelector('.delete-confirmation-panel'), null)
    assert.equal(staffItems.find((member) => member.userId === 'legacy').role, 'owner')
    /** Open the removal confirmation for the Coach staff member. */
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
    assert.equal(document.querySelector('#account-team-panel-invitations .data-grid-pager .data-grid-open-hint').textContent, 'Manual delivery')
    assert.equal(document.querySelector('#account-team-panel-invitations .account-team-summary'), null)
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

    await click('#account-team-tab-roster')
    assert.ok(document.querySelector('#account-team-tab-roster .lucide-users-round'))
    await click('#account-team-panel-roster [aria-label="More actions"]')
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.trim() === 'Import CSV').click())
    const rosterFile = document.querySelector('#account-team-panel-roster input[type="file"]')
    Object.defineProperty(rosterFile, 'files', { configurable: true, value: [{ text: async () => 'First,Last,Email Address,Jersey #,Pos,player_id\nJane,Doe,jane@example.com,00,QB,external-1' }] })
    await act(async () => rosterFile.dispatchEvent(new dom.window.Event('change', { bubbles: true })))
    assert.match(document.querySelector('.roster-import').textContent, /Generic CSV/)
    await setValue('.roster-mapping label:nth-child(6) select', '4')
    await click('.roster-import-actions .primary-button')
    assert.match(document.querySelector('.roster-import').textContent, /1 new/)
    await click('.roster-import-actions .primary-button')
    assert.equal(guard.dirty, true)
    assert.ok(document.querySelector('#account-team-panel-roster tbody .lucide-user-round'))
    assert.ok(![...document.querySelectorAll('#account-team-panel-roster th')].some((header) => header.textContent.trim() === 'Player ID'))
    assert.equal(document.querySelector('#account-team-panel-roster input[aria-label^="Player ID for"]'), null)
    assert.equal(calls.filter(([type]) => type === 'roster').length, 0)
    await act(async () => assert.equal(await guard.save(), true))
    const savedPlayer = calls.find(([type]) => type === 'roster')[1].items[0]
    assert.equal(savedPlayer.jersey_number, '00')
    assert.equal(savedPlayer.offensive_position, 'QB')
    assert.equal(savedPlayer.email, 'jane@example.com')
    assert.equal(savedPlayer.player_id, 'external-1')

    await render('billing')
    await click('#account-billing-tab-usage')
    assert.match(document.querySelector('#account-billing-panel-usage').textContent, /3 \/ 10/)
    assert.equal(guard.dirty, false)
    assert.equal(saved, 5)

    user.preferences.timezone = 'UTC'
    let invitationItems = [
      { id: 'failed', email: 'coach@example.com', role: 'coach', status: 'pending', deliveryStatus: 'failed', createdAt: '2026-12-01T10:00:00Z', lastSentAt: '2026-12-05T12:34:56Z', expiresAt: '2026-12-06T02:03:04Z' },
      { id: 'sent', email: 'other@example.com', role: 'coach', status: 'pending', deliveryStatus: 'sent', createdAt: '2026-12-04T10:00:00Z', lastSentAt: '2026-12-03T08:09:10Z' },
      { id: 'legacy', email: 'legacy@example.com', role: 'coach', status: 'accepted', createdAt: '2026-12-04T06:07:08Z' },
      { id: 'pending', email: 'pending@example.com', role: 'coach', status: 'pending', deliveryStatus: 'pending', createdAt: '2026-12-04T07:07:08Z' },
      { id: 'missing', email: 'missing@example.com', role: 'coach', status: 'revoked' },
    ]
    let teamDeliveryMode = 'capture'
    api.invitations = async () => ({ deliveryMode: teamDeliveryMode, items: invitationItems })
    api.resendInvitation = async (id) => { invitationItems = invitationItems.map((invite) => invite.id === id ? { ...invite, lastSentAt: '2026-12-06T01:02:03Z' } : invite) }
    api.workspace = async () => workspace
    await render('team')
    await click('#account-team-tab-invitations')
    assert.equal(document.querySelector('#account-team-panel-invitations .account-team-summary'), null)
    const teamDeliveryHint = document.querySelector('#account-team-panel-invitations .data-grid-pager .data-grid-open-hint')
    assert.equal(teamDeliveryHint.textContent, 'Captured locally')
    assert.equal(teamDeliveryHint.getAttribute('role'), 'status')
    assert.ok(teamDeliveryHint.querySelector('svg'))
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
    teamDeliveryMode = 'resend'
    await click('[aria-label="Invitation actions for other@example.com"]')
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.includes('Resend Invitation')).click())
    const reordered = [...table.querySelectorAll('tbody tr')]
    assert.equal(document.querySelector('#account-team-panel-invitations .data-grid-pager .data-grid-open-hint'), null)
    assert.deepEqual(reordered.map((row) => row.querySelector('.data-grid-type-cell + td').textContent.trim().split('Link copied')[0]), ['legacy@example.com', 'pending@example.com', 'coach@example.com', 'other@example.com', 'missing@example.com'])
    const { AdministrativeToolsDialog } = await server.ssrLoadModule('/src/components/account/AdministrativeToolsDialog.jsx')
    let subscriptionRows = [
      { id: 'member-owner', rowType: 'member', userId: 'owner', workspaceId: 'team', workspaceKind: 'team', name: 'Owner', email: 'owner@example.com', workspaceName: 'Founding Team', role: 'owner', plan: 'team', source: 'early_access', subscriptionStatus: 'active', status: 'member' },
      { id: 'member-coach', rowType: 'member', userId: 'coach', workspaceId: 'team', workspaceKind: 'team', name: 'Coach', email: 'coach@example.com', workspaceName: 'Founding Team', role: 'coach', plan: 'team', source: 'early_access', subscriptionStatus: 'active', status: 'member' },
      { id: 'member-individual', rowType: 'member', userId: 'individual', workspaceId: 'individual', workspaceKind: 'individual', name: 'Individual', email: 'individual@example.com', workspaceName: 'Individual', role: 'owner', plan: 'individual', subscriptionStatus: 'active', status: 'member' },
      { id: 'accepted-invite', rowType: 'invitation', email: 'owner@example.com', workspaceName: 'Founding Team', role: 'owner', status: 'accepted', deliveryStatus: 'unavailable' },
    ]
    let invitedEmail
    let adminDeliveryMode = 'capture'
    api.subscriptions = async () => ({ items: subscriptionRows, deliveryMode: adminDeliveryMode })
    let roleChanges = []
    let rejectRoleChange = true
    api.updateAdminMemberRole = async (workspaceId, userId, role) => {
      if (rejectRoleChange) { rejectRoleChange = false; throw new Error('Another Owner must remain') }
      roleChanges.push([workspaceId, userId, role])
      subscriptionRows = subscriptionRows.map((row) => row.workspaceId === workspaceId && row.userId === userId ? { ...row, role } : row)
    }
    api.inviteEarlyAccessTeam = async (email) => {
      invitedEmail = email
      adminDeliveryMode = 'manual'
      subscriptionRows = [...subscriptionRows, { id: 'new-invite', rowType: 'invitation', email, role: 'owner', plan: 'team', status: 'pending', deliveryStatus: 'failed' }]
      return { deliveryStatus: 'failed' }
    }
    await act(async () => root.render(createElement(ErrorDialogProvider, null, createElement(AdministrativeToolsDialog, { api, onDismiss: () => {} }))))
    assert.equal(document.querySelector('[role="dialog"]').getAttribute('aria-labelledby'), 'account-view-title')
    assert.equal(document.querySelector('[role="tab"]').textContent, 'Subscriptions')
    assert.deepEqual([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent), ['Subscriptions', 'Invitations'])
    assert.ok(document.querySelector('[role="tablist"]').classList.contains('account-team-tabs'))
    assert.equal(document.querySelector('.account-dialog-context'), null)
    assert.match(document.querySelector('table').textContent, /Founding Team/)
    assert.match(document.querySelector('table').textContent, /No expiration/)
    const subscriptionPanel = document.querySelector('#account-administration-panel-subscriptions')
    const invitationPanel = document.querySelector('#account-administration-panel-invitations')
    assert.equal(subscriptionPanel.hidden, false)
    assert.equal(invitationPanel.hidden, true)
    assert.equal(subscriptionPanel.querySelectorAll('tbody tr').length, 3)
    assert.doesNotMatch(subscriptionPanel.textContent, /Accepted|Email Delivery|Invite Expires/)
    assert.equal(subscriptionPanel.querySelector('.admin-invite-form'), null)
    const subscriptionSearch = '[aria-label="Search subscriptions by name, email, or workspace"]'
    await setValue(subscriptionSearch, ' oWn ')
    assert.equal(subscriptionPanel.querySelectorAll('tbody tr').length, 1)
    assert.match(subscriptionPanel.querySelector('tbody').textContent, /owner@example.com/)
    await setValue(subscriptionSearch, 'COACH@')
    assert.match(subscriptionPanel.querySelector('tbody').textContent, /coach@example.com/)
    assert.doesNotMatch(subscriptionPanel.querySelector('tbody').textContent, /owner@example.com/)
    await setValue(subscriptionSearch, 'founding')
    assert.equal(subscriptionPanel.querySelectorAll('tbody tr').length, 2)
    await setValue(subscriptionSearch, 'not found')
    assert.doesNotMatch(subscriptionPanel.querySelector('tbody').textContent, /owner@example.com|coach@example.com/)
    await setValue(subscriptionSearch, '')
    assert.equal(subscriptionPanel.querySelectorAll('tbody tr').length, 3)
    assert.equal(subscriptionPanel.querySelector('[aria-label="Subscription actions for Individual"]'), null)
    await click('[aria-label="Subscription actions for Coach"]')
    assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent.trim()), ['Make Owner'])
    await act(async () => document.querySelector('[role="menuitem"]').click())
    await click('.delete-confirmation-panel .dialog-cancel')
    assert.deepEqual(roleChanges, [])
    await click('[aria-label="Subscription actions for Coach"]')
    await act(async () => document.querySelector('[role="menuitem"]').click())
    await click('.delete-confirmation-panel .dialog-create')
    assert.match(document.querySelector('.error-dialog-panel').textContent, /Another Owner must remain/)
    assert.deepEqual(roleChanges, [])
    await click('.error-dialog-panel .dialog-create')
    await click('.delete-confirmation-panel .dialog-create')
    assert.deepEqual(roleChanges, [['team', 'coach', 'owner']])
    await click('[aria-label="Subscription actions for Coach"]')
    assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent.trim()), ['Demote Owner'])
    await act(async () => document.querySelector('[role="menuitem"]').click())
    await click('.delete-confirmation-panel .dialog-create')
    assert.deepEqual(roleChanges, [['team', 'coach', 'owner'], ['team', 'coach', 'coach']])
    await click('#account-administration-tab-invitations')
    assert.equal(subscriptionPanel.hidden, true)
    assert.equal(invitationPanel.hidden, false)
    assert.equal(invitationPanel.querySelectorAll('tbody tr').length, 1)
    assert.match(invitationPanel.textContent, /accepted/)
    assert.doesNotMatch(invitationPanel.textContent, /Subscription Expires|No expiration/)
    assert.ok(invitationPanel.querySelector('.data-grid-toolbar .admin-invite-form'))
    assert.equal(invitationPanel.querySelector('.data-grid-pager .data-grid-open-hint').textContent, 'Captured locally')
    assert.equal(invitationPanel.querySelector('.data-grid-pager .data-grid-open-hint').getAttribute('role'), 'status')
    assert.equal(invitationPanel.querySelector('.account-team-summary'), null)
    await setValue('.admin-invite-form input', 'invite@example.com')
    await click('#account-administration-tab-subscriptions')
    await click('#account-administration-tab-invitations')
    assert.equal(document.querySelector('.admin-invite-form input').value, 'invite@example.com')
    await act(async () => document.querySelector('.admin-invite-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })))
    assert.equal(invitedEmail, 'invite@example.com')
    assert.equal(document.querySelector('.admin-invite-form input').value, '')
    assert.equal(subscriptionPanel.querySelectorAll('tbody tr').length, 3)
    assert.equal(invitationPanel.querySelectorAll('tbody tr').length, 2)
    assert.equal(invitationPanel.querySelector('.data-grid-pager .data-grid-open-hint').textContent, 'Manual delivery')
    assert.match(document.querySelector('.error-dialog-panel').textContent, /email delivery failed/)
    await click('.error-dialog-panel .dialog-create')
    await click('[aria-label="Invitation actions for invite@example.com"]')
    assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent.trim()), ['Copy Manual Invitation Link', 'Resend Invitation', 'Revoke Invitation'])
    await act(async () => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.trim() === 'Copy Manual Invitation Link').click())
    assert.match(document.querySelector('.delete-confirmation-panel').textContent, /up to 7 days, no later than the invitation expiry/)
    await click('.delete-confirmation-panel .dialog-cancel')
    const { TeamInvitationDialog } = await server.ssrLoadModule('/src/components/TeamInvitationDialog.jsx')
    let resolvePreview
    let previewToken
    let acceptCount = 0
    api.previewInvitation = (token) => {
      previewToken = token
      return new Promise((resolve) => { resolvePreview = resolve })
    }
    /** Render an invitation dialog for the given token. */
    async function renderInvitation(token) {
      await act(async () => root.render(createElement(ErrorDialogProvider, null, createElement(TeamInvitationDialog, {
        key: token, api, token, user, saving: false, onAccept: async () => { acceptCount += 1 }, onCancel: () => {}, onRequestCode: async () => true,
      }))))
    }
    await renderInvitation('owner-invitation')
    assert.equal(previewToken, 'owner-invitation')
    assert.equal(document.querySelector('.team-invitation-dialog .dialog-create').disabled, true)
    assert.doesNotMatch(document.querySelector('#team-invitation-description').textContent, /as a Coach/)
    await act(async () => resolvePreview({ role: 'owner', invitationType: 'early_access_team' }))
    assert.match(document.querySelector('#team-invitation-description').textContent, /create an Early Access Team on Blitzboard as its Owner/)
    assert.equal(document.querySelector('.team-invitation-dialog .dialog-create').disabled, false)
    await click('.team-invitation-dialog .dialog-create')
    assert.equal(acceptCount, 1)
    await renderInvitation('coach-invitation')
    await act(async () => resolvePreview({ role: 'coach', invitationType: 'team' }))
    assert.match(document.querySelector('#team-invitation-description').textContent, /join a Blitzboard team as a Coach/)
    assert.doesNotMatch(document.querySelector('#team-invitation-description').textContent, /create an Early Access Team/)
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