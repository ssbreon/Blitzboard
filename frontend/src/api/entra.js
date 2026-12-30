/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { InteractionRequiredAuthError, PublicClientApplication } from '@azure/msal-browser'

/**
 * Create an MSAL session after validating the app, tenant, API scope, and callback URL.
 * `createClient` and `origin` can be supplied by tests to avoid browser coupling.
 */
export function createEntraSession(settings, createClient = (config) => new PublicClientApplication(config), origin = location.origin) {
  const clientId = settings.VITE_ENTRA_CLIENT_ID || ''
  const tenantId = settings.VITE_ENTRA_TENANT_ID || ''
  const authority = settings.VITE_ENTRA_AUTHORITY || ''
  const scope = settings.VITE_ENTRA_API_SCOPE || ''
  const scopes = [scope, 'email']
  const redirectUri = settings.VITE_ENTRA_REDIRECT_URI || `${origin}/`
  const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  let authorityUrl, redirectUrl
  try {
    authorityUrl = new URL(authority)
    redirectUrl = new URL(redirectUri)
  } catch {
    throw new Error('Entra authentication settings are missing or invalid')
  }

  // Keep sign-in bound to this External ID tenant and a same-origin callback.
  if (
    !guid.test(clientId)
    || !guid.test(tenantId)
    || authorityUrl.protocol !== 'https:'
    || !authorityUrl.hostname.endsWith('.ciamlogin.com')
    || authorityUrl.username
    || authorityUrl.password
    || authorityUrl.port
    || authorityUrl.search
    || authorityUrl.hash
    || authorityUrl.pathname.replace(/^\/|\/$/g, '').toLowerCase() !== tenantId.toLowerCase()
    || !scope.startsWith('api://')
    || /\s/.test(scope)
    || redirectUrl.origin !== origin
    || redirectUrl.search
    || redirectUrl.hash
    || (redirectUrl.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(redirectUrl.hostname))
  ) {
    throw new Error('Entra authentication settings are missing or invalid')
  }

  // Disable PII logging and recognize only the validated tenant authority.
  const client = createClient({
    auth: {
      clientId,
      authority,
      knownAuthorities: [authorityUrl.hostname],
      redirectUri,
      postLogoutRedirectUri: redirectUri,
      navigateToLoginRequestUrl: false,
    },
    cache: { cacheLocation: 'localStorage' },
    system: { loggerOptions: {
      piiLoggingEnabled: false,
      /** Discard MSAL log messages. */
      loggerCallback: () => {},
    } },
  })

  let initialization

  /** Initialize MSAL once and resolve the account returned by redirect sign-in. */
  function initialize() {
    initialization ??= (async () => {
      await client.initialize()
      // Process the redirect callback before resolving the current account.
      const result = await client.handleRedirectPromise()
      const accounts = client.getAllAccounts()
      // Reuse a cached account only when the choice is unambiguous.
      const account = result?.account || client.getActiveAccount() || (accounts.length === 1 ? accounts[0] : null)
      client.setActiveAccount(account)
      return Boolean(account)
    })().catch((error) => { initialization = null; throw error })
    return initialization
  }

  return {
    initialize,

    /** Begin an interactive account selection using a full-page redirect. */
    async signIn() {
      await initialize()
      return client.loginRedirect({ scopes, prompt: 'select_account' })
    },

    /** Return a silent access token, requiring the user to renew expired consent. */
    async accessToken() {
      await initialize()
      const account = client.getActiveAccount()
      if (!account) throw new Error('You are signed out')
      try {
        const result = await client.acquireTokenSilent({ account, scopes })
        if (!result.accessToken || result.account?.homeAccountId !== account.homeAccountId) {
          throw new Error('The authentication account changed; sign in again')
        }
        return result.accessToken
      } catch (error) {
        if (
          error instanceof InteractionRequiredAuthError
          || (error.errorCode === 'timed_out'
            && ['monitor_window_timeout', 'redirect_bridge_timeout'].includes(error.subError))
        ) {
          // Avoid interrupting work with an automatic redirect when interaction is needed.
          const failure = new Error('Your sign-in needs to be renewed. Sign out and sign in again after saving your changes.')
          failure.code = 'AUTH_INTERACTION_REQUIRED'
          throw failure
        }
        throw error
      }
    },

    /** Sign out the active account and return to the configured callback URL. */
    async signOut() {
      await initialize()
      return client.logoutRedirect({ account: client.getActiveAccount(), postLogoutRedirectUri: redirectUri })
    },
  }
}