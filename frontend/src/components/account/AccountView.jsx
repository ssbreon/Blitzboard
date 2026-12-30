/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { BillingView } from './BillingView'
import { ProfileView } from './ProfileView'
import { SettingsView } from './SettingsView'
import { TeamView } from './TeamView'

const VIEWS = { profile: ProfileView, settings: SettingsView, team: TeamView, billing: BillingView }

/** Select the account panel for the current view, if that view is supported. */
export function AccountViews(props) {
  const View = VIEWS[props.view]
  return View ? <View {...props} /> : null
}