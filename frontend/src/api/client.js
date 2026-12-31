/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { createBreadcrumbCache } from '../utils/breadcrumbCache'
import { createEntraSession } from './entra'

const baseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
const authMode = import.meta.env.VITE_AUTH_MODE || ''
const signedOutKey = 'blitzboard:signed-out'
const sessionKey = 'blitzboard:sign-in-session'
const developmentPlanKey = 'blitzboard:development-plan'
let signedOut = true
let developmentPlan = null
try {
  signedOut = sessionStorage.getItem(signedOutKey) === 'true' || sessionStorage.getItem(sessionKey) !== 'true'
  developmentPlan = sessionStorage.getItem(developmentPlanKey)
} catch { signedOut = true }

export const isDevelopmentAuth = import.meta.env.DEV && authMode === 'development'
export const isEntraAuth = authMode === 'entra'
let entraSession
let authenticationError = null
const inviteKey = 'blitzboard:pending-invitation'
const playerShareKey = 'blitzboard:pending-player-share'
const playerShareSessionKey = 'blitzboard:player-share-session'

// Create the MSAL session only when an Entra-authenticated flow needs it.
const session = () => (entraSession ??= createEntraSession(import.meta.env))

/** Return the most recent Entra initialization error, if one occurred. */
export function getAuthenticationError() { return authenticationError }

/** Capture and temporarily retain a valid invitation token from the URL. */
export function pendingInvitation() {
  try {
    const token = new URLSearchParams(location.hash.slice(1)).get('invite')
    if (token && /^[A-Za-z0-9_-]{20,200}$/.test(token)) {
      sessionStorage.setItem(inviteKey, JSON.stringify({ token, expiresAt: Date.now() + 30 * 60 * 1000 }))
      history.replaceState(null, '', location.pathname + location.search)
      return token
    }
    const pending = JSON.parse(sessionStorage.getItem(inviteKey) || 'null')
    if (pending?.expiresAt > Date.now() && /^[A-Za-z0-9_-]{20,200}$/.test(pending.token)) return pending.token
    sessionStorage.removeItem(inviteKey)
  } catch { return null }
  return null
}

/** Remove any invitation token retained for a later sign-in step. */
export function clearPendingInvitation() {
  try {
    sessionStorage.removeItem(inviteKey)
  } catch { }
}

/** Capture and temporarily retain a valid player share token from the URL. */
export function pendingPlayerShare() {
  try {
    const token = new URLSearchParams(location.hash.slice(1)).get('player-share')
    if (token && /^[A-Za-z0-9_-]{20,200}$/.test(token)) {
      sessionStorage.setItem(playerShareKey, JSON.stringify({ token, expiresAt: Date.now() + 30 * 60 * 1000 }))
      sessionStorage.removeItem(playerShareSessionKey)
      history.replaceState(null, '', location.pathname + location.search)
      return token
    }
    const pending = JSON.parse(sessionStorage.getItem(playerShareKey) || 'null')
    if (pending?.expiresAt > Date.now() && /^[A-Za-z0-9_-]{20,200}$/.test(pending.token)) return pending.token
    sessionStorage.removeItem(playerShareKey)
  } catch { return null }
  return null
}

/** Persist a verified player share session in sessionStorage. */
export function storePlayerShareSession(sessionData) {
  try {
    if (sessionData) sessionStorage.setItem(playerShareSessionKey, JSON.stringify(sessionData))
    else sessionStorage.removeItem(playerShareSessionKey)
  } catch { }
}

/** Return the stored verified player share session if it has not expired. */
export function storedPlayerShareSession() {
  try {
    const data = JSON.parse(sessionStorage.getItem(playerShareSessionKey) || 'null')
    if (data?.sessionToken && data?.expiresAt && Date.parse(data.expiresAt) > Date.now()) return data
    sessionStorage.removeItem(playerShareSessionKey)
  } catch { return null }
  return null
}

/** Remove any retained player share token and verified session. */
export function clearPendingPlayerShare() {
  try {
    sessionStorage.removeItem(playerShareKey)
    sessionStorage.removeItem(playerShareSessionKey)
  } catch { }
}

async function sendPlayerShareRequest(path, options = {}) {
  const { headers = {}, ...fetchOptions } = options
  const response = await fetch(`${baseUrl}/api${path}`, {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    const error = new Error(detail.error?.message || `Request failed with ${response.status}`)
    error.code = detail.error?.code
    error.status = response.status
    error.diagnosticId = detail.error?.diagnosticId
    throw error
  }
  return response.status === 204 ? null : response.json()
}

/** Preview a player share link before requesting an OTP. */
export const previewPlayerShare = (token) => sendPlayerShareRequest('/player-shares/preview', {
  method: 'POST',
  body: JSON.stringify({ token }),
})

/** Request a one-time passcode for a player share link. */
export const requestPlayerShareCode = (token) => sendPlayerShareRequest('/player-shares/verification', {
  method: 'POST',
  body: JSON.stringify({ token }),
})

/** Verify a one-time passcode and open a view-only slideshow session. */
export const verifyPlayerShareCode = (token, code) => sendPlayerShareRequest('/player-shares/verify', {
  method: 'POST',
  body: JSON.stringify({ token, code }),
})

/** Create an API client scoped to a verified view-only player share session. */
export function createPlayerShareApi(sessionToken) {
  const headers = { 'X-Player-Share-Session': sessionToken }
  return {
    getPlayerShareSlideshow: () => sendPlayerShareRequest('/player-shares/session/slideshow', { headers }),
    getPlayerSharePlay: (playId) => sendPlayerShareRequest(`/player-shares/session/plays/${encodeURIComponent(playId)}`, { headers }),
    recordPlayerShareView: (playId) => sendPlayerShareRequest('/player-shares/session/views', {
      method: 'POST',
      headers,
      body: JSON.stringify({ playId }),
    }),
  }
}

/** Initialize the configured authentication provider and record any failure. */
export async function initializeAuthentication() {
  if (!isEntraAuth) return
  pendingInvitation()
  signedOut = true
  try {
    signedOut = !await session().initialize()
    authenticationError = null
  } catch (error) { authenticationError = error }
}

/** Report whether the current application session is signed out. */
export function isSignedOut() { return signedOut }

/** Return the selected local demo plan when development auth is enabled. */
export function selectedDevelopmentPlan() { return isDevelopmentAuth ? developmentPlan : null }

/** Clear browser-side session, workspace, and breadcrumb state. */
export function resetSession() {
  signedOut = true
  try {
    sessionStorage.setItem(signedOutKey, 'true')
    sessionStorage.removeItem(sessionKey)
    sessionStorage.removeItem(developmentPlanKey)
    sessionStorage.removeItem('blitzboard:workspace')
    Object.keys(sessionStorage).filter((key) => key.startsWith('blitzboard:breadcrumb:')).forEach((key) => sessionStorage.removeItem(key))
  } catch { return }
}

/** End the current session and redirect through Entra when configured. */
export function signOut() {
  resetSession()
  clearPendingInvitation()
  if (isEntraAuth) return session().signOut()
}

/** Start sign-in for the selected plan using the configured auth mode. */
export function signIn(plan = 'free') {
  if (plan !== null && !['free', 'individual', 'team'].includes(plan)) throw new Error('Choose a subscription tier')
  if (isEntraAuth) {
    pendingInvitation()
    return session().signIn()
  }
  if (!isDevelopmentAuth) {
    const configuredUrl = import.meta.env.VITE_SIGN_IN_URL
    if (!configuredUrl) throw new Error('Production sign-in is not connected. Configure the authentication provider before signing in.')
    const destination = new URL(configuredUrl, location.origin)
    if (destination.protocol !== 'https:' && destination.origin !== location.origin) throw new Error('Sign-in requires a secure provider URL')
    try {
      sessionStorage.setItem(sessionKey, 'true')
      sessionStorage.removeItem(signedOutKey)
      if (plan === null) localStorage.removeItem('blitzboard:requested-plan')
      else localStorage.setItem('blitzboard:requested-plan', plan)
    } catch { throw new Error('Browser storage is required to continue signing in') }
    location.assign(destination.href)
    return
  }
  developmentPlan = plan
  signedOut = false
  try {
    sessionStorage.removeItem(signedOutKey)
    sessionStorage.removeItem('blitzboard:workspace')
    sessionStorage.setItem(sessionKey, 'true')
    if (plan === null) sessionStorage.removeItem(developmentPlanKey)
    else sessionStorage.setItem(developmentPlanKey, plan)
  } catch { return }
}

/** Build the authentication headers required for a given API path. */
async function authenticationHeaders(path) {
  if (path === '/health') return {}
  if (signedOut) throw new Error('You are signed out')
  if (isEntraAuth) {
    const token = await session().accessToken()
    if (signedOut) throw new Error('You are signed out')
    return { Authorization: `Bearer ${token}` }
  }
  if (!isDevelopmentAuth) return {}

  const secret = import.meta.env.VITE_DEV_AUTH_SECRET
  if (!secret) throw new Error('VITE_DEV_AUTH_SECRET is required in development authentication mode')
  return {
    'X-Dev-User': developmentPlan ? `local-demo-${developmentPlan}` : import.meta.env.VITE_DEV_USER_ID || 'local-coach',
    'X-Dev-Auth-Secret': secret,
  }
}

/** Encode optional list filters as a URL query string. */
const listQuery = (category, namePrefix, summary = false, preserveTheme = false) => {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  if (namePrefix) params.set('namePrefix', namePrefix)
  if (summary) params.set('summary', 'true')
  if (preserveTheme) params.set('preserveTheme', 'true')
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** Merge schedule range options with an existing query string. */
const scheduleQuery = (range, query = '') => {
  const params = new URLSearchParams(query)
  if (range?.start) params.set('start', range.start)
  if (range?.end) params.set('end', range.end)
  if (range?.summary) params.set('scheduleSummary', 'true')
  return params.size ? `?${params}` : ''
}

/** Send an authenticated API request, retrying transient workspace locks. */
async function sendRequest(path, options = {}, workspaceId) {
  const { headers = {}, ...fetchOptions } = options
  const method = fetchOptions.method || 'GET'
  const retryDelays = [100, 250, 500, 1000, 2000, 4000]
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(`${baseUrl}/api${path}`, {
      ...fetchOptions,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
        ...await authenticationHeaders(path),
        ...(workspaceId ? { 'X-Workspace-Id': workspaceId } : {}),
      },
    })
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}))
      if (method === 'GET' && detail.error?.code === 'WORKSPACE_BUSY' && attempt < retryDelays.length) {
        // Add small jitter so clients contending for the same workspace do not retry in lockstep.
        const jitter = Math.floor(Math.random() * 100)
        await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt] + jitter))
        continue
      }
      const error = new Error(detail.error?.message || `Request failed with ${response.status}`)
      error.code = detail.error?.code
      error.status = response.status
      error.diagnosticId = detail.error?.diagnosticId
      throw error
    }
    return response.status === 204 ? null : response.json()
  }
}

/** Create a workspace-scoped API client, optionally sharing a request cache. */
export function createApi(workspaceId, onMutationState, sharedCache) {
  const cache = sharedCache || createBreadcrumbCache()

  // Keep reads cacheable and apply successful mutations to the breadcrumb cache.
  const request = async (path, options = {}) => {
    const mutation = ['POST', 'PATCH', 'DELETE'].includes(options.method)
    if (mutation) onMutationState?.(1)
    try {
      if (!mutation && sharedCache) return await cache.read(path, () => sendRequest(path, options, workspaceId))
      const result = await sendRequest(path, options, workspaceId)
      if (mutation) cache.apply(path, options.method, options.body ? JSON.parse(options.body) : {}, result)
      return result
    } finally {
      if (mutation) onMutationState?.(-1)
    }
  }

  // Logo uploads use raw file bodies instead of the JSON request helper.
  const logoRequest = async (method, file) => {
    const mutation = method !== 'GET'
    if (mutation) onMutationState?.(1)
    try {
      const response = await fetch(`${baseUrl}/api/workspace/logo`, {
        method,
        ...(file ? { body: file } : {}),
        headers: {
          ...(file ? { 'Content-Type': file.type } : {}),
          ...await authenticationHeaders('/workspace/logo'),
          ...(workspaceId ? { 'X-Workspace-Id': workspaceId } : {}),
        },
      })
      if (!response.ok) {
        if (method === 'GET' && response.status === 404) return null
        const detail = await response.json().catch(() => ({}))
        const error = new Error(detail.error?.message || `Request failed with ${response.status}`)
        error.code = detail.error?.code
        error.status = response.status
        error.diagnosticId = detail.error?.diagnosticId
        throw error
      }
      return method === 'GET' ? response.blob() : null
    } finally {
      if (mutation) onMutationState?.(-1)
    }
  }

  const client = {
    breadcrumbCache: cache,

    // Account, administration, workspace, invitation, and billing endpoints.
    /** Check API health. */
    health: () => request('/health'),
    /** Fetch the signed-in user. */
    me: () => request('/me'),
    /** List administrative subscriptions. */
    subscriptions: () => request('/admin/subscriptions'),
    /** Change a member's role in an administered workspace. */
    updateAdminMemberRole: (workspaceId, userId, role) => request(
      `/admin/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`,
      { method: 'PATCH', body: JSON.stringify({ role }) },
    ),
    /** Invite an early-access team owner. */
    inviteEarlyAccessTeam: (email) => request('/admin/invitations', { method: 'POST', body: JSON.stringify({ email }) }),
    /** Resend an early-access invitation. */
    resendEarlyAccessInvitation: (id) => request(`/admin/invitations/${encodeURIComponent(id)}/resend`, { method: 'POST', body: '{}' }),
    /** Revoke an early-access invitation. */
    revokeEarlyAccessInvitation: (id) => request(`/admin/invitations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    /** Generate a manual early-access invitation link. */
    earlyAccessInvitationLink: (id) => request(`/admin/invitations/${encodeURIComponent(id)}/manual-link`, { method: 'POST', body: '{}' }),
    /** Update the signed-in user's profile. */
    updateProfile: (payload) => request('/me', { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Update the signed-in user's preferences. */
    updatePreferences: (payload) => request('/me/preferences', { method: 'PATCH', body: JSON.stringify(payload) }),
    /** List the user's workspaces. */
    workspaces: () => request('/workspaces'),
    /** Fetch the current workspace. */
    workspace: () => request('/workspace'),
    /** Update the current workspace. */
    updateWorkspace: (payload) => request('/workspace', { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Fetch the current workspace roster. */
    roster: () => request('/workspace/roster'),
    /** Save the current workspace roster. */
    updateRoster: (payload) => request('/workspace/roster', { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Fetch the current workspace logo. */
    workspaceLogo: () => logoRequest('GET'),
    /** Upload a workspace logo. */
    uploadWorkspaceLogo: (file) => logoRequest('POST', file),
    /** Delete the workspace logo. */
    deleteWorkspaceLogo: () => logoRequest('DELETE'),
    /** List workspace members. */
    members: () => request('/workspace/members'),
    /** Transfer workspace ownership to a member. */
    transferOwnership: (userId) => request('/workspace/ownership/transfer', { method: 'POST', body: JSON.stringify({ userId }) }),
    /** List workspace invitations. */
    invitations: () => request('/workspace/invitations'),
    /** Fetch an invitation link. */
    invitationLink: (id) => request(`/workspace/invitations/${encodeURIComponent(id)}/link`),
    /** Generate a manual invitation link. */
    manualInvitationLink: (id) => request(`/workspace/invitations/${encodeURIComponent(id)}/manual-link`, { method: 'POST', body: '{}' }),
    /** Invite a workspace member. */
    invite: (payload) => request('/workspace/invitations', { method: 'POST', body: JSON.stringify(payload) }),
    /** Revoke a workspace invitation. */
    revokeInvitation: (id) => request(`/workspace/invitations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    /** Resend a workspace invitation. */
    resendInvitation: (id) => request(`/workspace/invitations/${encodeURIComponent(id)}/resend`, { method: 'POST', body: '{}' }),
    /** Preview an invitation by token. */
    previewInvitation: (token) => request('/invitations/preview', { method: 'POST', body: JSON.stringify({ token }) }),
    /** Request an invitation verification code. */
    requestInvitationCode: (token) => request('/invitations/verification', { method: 'POST', body: JSON.stringify({ token }) }),
    /** Accept an invitation with its verification code. */
    acceptInvitation: (token, code) => request('/invitations/accept', { method: 'POST', body: JSON.stringify({ token, code }) }),
    /** Change a workspace member's role. */
    updateMember: (id, role) => request(`/workspace/members/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ role }) }),
    /** Remove a workspace member. */
    removeMember: (id) => request(`/workspace/members/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    /** Fetch workspace billing details. */
    billing: () => request('/workspace/billing'),

    // Search, playbook, play, slide, and export endpoints.
    /** Search workspace content. */
    search: (query) => request(`/search${query ? `?q=${encodeURIComponent(query)}` : ''}`),
    /** List playbooks with optional filters. */
    listPlaybooks: (category, namePrefix, summary = false) => request(`/playbooks${listQuery(category, namePrefix, summary)}`),
    /** Create a playbook. */
    createPlaybook: (payload) => request('/playbooks', { method: 'POST', body: JSON.stringify(payload) }),
    /** Fetch a playbook. */
    getPlaybook: (id) => request(`/playbooks/${id}`),
    /** Update a playbook. */
    updatePlaybook: (id, payload) => request(`/playbooks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Share a playbook or install with selected roster players. */
    sharePlaybook: (id, playerIds) => request(`/playbooks/${id}/share`, { method: 'POST', body: JSON.stringify({ playerIds }) }),
    /** Fetch player review progress and viewed plays for a playbook or install. */
    getPlayerReview: (id) => request(`/playbooks/${id}/player-review`),
    /** Delete a playbook. */
    deletePlaybook: (id) => request(`/playbooks/${id}`, { method: 'DELETE' }),
    /** List plays in a playbook with optional filters. */
    listPlays: (id, category, namePrefix, summary = false, preserveTheme = false) => request(`/playbooks/${id}/plays${listQuery(category, namePrefix, summary, preserveTheme)}`),
    /** List playbook rows, optionally returning summaries. */
    listPlaybookRows: (id, namePrefix, summary = false) => {
      const query = new URLSearchParams(listQuery(undefined, namePrefix))
      if (summary) query.set('summary', 'true')
      return request(`/playbooks/${id}/rows${query.size ? `?${query}` : ''}`)
    },
    /** Create a playbook grouping. */
    createGrouping: (id, payload) => request(`/playbooks/${id}/groupings`, { method: 'POST', body: JSON.stringify(payload) }),
    /** Update a playbook grouping. */
    updateGrouping: (bookId, id, payload) => request(`/playbooks/${bookId}/groupings/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Delete a playbook grouping. */
    deleteGrouping: (bookId, id) => request(`/playbooks/${bookId}/groupings/${id}`, { method: 'DELETE' }),
    /** Create a play in a playbook. */
    createPlay: (id, payload) => request(`/playbooks/${id}/plays`, { method: 'POST', body: JSON.stringify(payload) }),
    /** Save the order of plays in a playbook. */
    reorderPlays: (id, ids) => request(`/playbooks/${id}/plays/reorder`, { method: 'POST', body: JSON.stringify({ ids }) }),
    /** Fetch a play. */
    getPlay: (bookId, id) => request(`/playbooks/${bookId}/plays/${id}`),
    /** Update a play. */
    updatePlay: (bookId, id, payload) => request(`/playbooks/${bookId}/plays/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Delete a play. */
    deletePlay: (bookId, id) => request(`/playbooks/${bookId}/plays/${id}`, { method: 'DELETE' }),
    /** List slides for a play or scout play. */
    listSlides: (parentId, playId, summary = false, kind = 'play') => {
      const path = kind === 'scoutPlay'
        ? `/game-plans/${parentId}/scout-plays/${playId}/slides`
        : `/playbooks/${parentId}/plays/${playId}/slides`
      return request(`${path}${summary ? '?summary=true' : ''}`)
    },
    /** Create a slide for a play or scout play. */
    createSlide: (parentId, playId, payload, kind = 'play') => request(
      `${kind === 'scoutPlay' ? `/game-plans/${parentId}/scout-plays/${playId}` : `/playbooks/${parentId}/plays/${playId}`}/slides`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
    /** Fetch a play or scout-play slide. */
    getSlide: (parentId, playId, slideId, kind = 'play') => request(
      `${kind === 'scoutPlay' ? `/game-plans/${parentId}/scout-plays/${playId}` : `/playbooks/${parentId}/plays/${playId}`}/slides/${slideId}`,
    ),
    /** Update a play or scout-play slide. */
    updateSlide: (parentId, playId, slideId, payload, kind = 'play') => request(
      `${kind === 'scoutPlay' ? `/game-plans/${parentId}/scout-plays/${playId}` : `/playbooks/${parentId}/plays/${playId}`}/slides/${slideId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    ),
    /** Delete a play or scout-play slide. */
    deleteSlide: (parentId, playId, slideId, kind = 'play') => request(
      `${kind === 'scoutPlay' ? `/game-plans/${parentId}/scout-plays/${playId}` : `/playbooks/${parentId}/plays/${playId}`}/slides/${slideId}`,
      { method: 'DELETE' },
    ),
    /** Create an export. */
    createExport: (payload) => request('/exports', { method: 'POST', body: JSON.stringify(payload) }),
    /** Fetch an export. */
    getExport: (id) => request(`/exports/${id}`),

    // Game plan, schedule, and scouting endpoints.
    /** List game plans with optional filters and date range. */
    listGamePlans: (category, namePrefix, summary = false, range) => request(`/game-plans${scheduleQuery(range, listQuery(category, namePrefix, summary))}`),
    /** Create a game plan. */
    createGamePlan: (payload) => request('/game-plans', { method: 'POST', body: JSON.stringify(payload) }),
    /** Fetch a game plan. */
    getGamePlan: (id) => request(`/game-plans/${id}`),
    /** Update a game plan. */
    updateGamePlan: (id, payload) => request(`/game-plans/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Delete a game plan. */
    deleteGamePlan: (id) => request(`/game-plans/${id}`, { method: 'DELETE' }),
    /** List schedule events within an optional range. */
    listScheduleEvents: (range) => request(`/schedule-events${scheduleQuery(range)}`),
    /** Fetch a schedule event. */
    getScheduleEvent: (id) => request(`/schedule-events/${id}`),
    /** Create a schedule event. */
    createScheduleEvent: (payload) => request('/schedule-events', { method: 'POST', body: JSON.stringify(payload) }),
    /** Update a schedule event. */
    updateScheduleEvent: (id, payload) => request(`/schedule-events/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Delete a schedule event. */
    deleteScheduleEvent: (id) => request(`/schedule-events/${id}`, { method: 'DELETE' }),
    /** List scout plays in a game plan with optional filters. */
    listScoutPlays: (id, category, namePrefix, summary = false) => request(`/game-plans/${id}/scout-plays${listQuery(category, namePrefix, summary)}`),
    /** Create a scout play. */
    createScoutPlay: (id, payload) => request(`/game-plans/${id}/scout-plays`, { method: 'POST', body: JSON.stringify(payload) }),
    /** Save the order of scout plays in a game plan. */
    reorderScoutPlays: (id, ids) => request(`/game-plans/${id}/scout-plays/reorder`, { method: 'POST', body: JSON.stringify({ ids }) }),
    /** Fetch a scout play. */
    getScoutPlay: (gamePlanId, id) => request(`/game-plans/${gamePlanId}/scout-plays/${id}`),
    /** Update a scout play. */
    updateScoutPlay: (gamePlanId, id, payload) => request(`/game-plans/${gamePlanId}/scout-plays/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    /** Delete a scout play. */
    deleteScoutPlay: (gamePlanId, id) => request(`/game-plans/${gamePlanId}/scout-plays/${id}`, { method: 'DELETE' }),
  }
  if (!sharedCache) client.breadcrumbs = createApi(workspaceId, onMutationState, cache)
  return client
}

export const api = createApi()