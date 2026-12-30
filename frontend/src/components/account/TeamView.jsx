/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useRef, useState } from 'react'
import { ArrowRightLeft, Building2, CircleAlert, CircleCheck, Clock, Copy, Info, Mail, Minus, Trash2, Upload, UserRound, UsersRound } from 'lucide-react'
import { DataGrid } from '../DataGrid'
import { DeleteConfirmationDialog } from '../DeleteConfirmationDialog'
import { AccountDialog } from './AccountDialog'
import { AccountTabs } from './AccountTabs'
import { RosterView } from './RosterView'
import { rosterErrors } from './rosterCsv'

const TEAM_TABS = [
  { id: 'workspace', label: 'Workspace', icon: Building2 },
  { id: 'staff', label: 'Staff', icon: UserRound },
  { id: 'invitations', label: 'Invitations', icon: Mail },
  { id: 'roster', label: 'Roster', icon: UsersRound },
]
// Format member and invitation timestamps, with a caller-specific fallback.
const localDateTime = (value, fallback = 'Not available') => Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  : fallback
const invitationSentAt = (invite) => invite.lastSentAt || invite.createdAt
const invitationSentTime = (invite) => {
  const parsed = Date.parse(invitationSentAt(invite))
  return Number.isFinite(parsed) ? parsed : Infinity
}
const compareInvitationSent = (first, second) => {
  const firstTime = invitationSentTime(first)
  const secondTime = invitationSentTime(second)
  return firstTime === secondTime ? 0 : firstTime < secondTime ? -1 : 1
}

// Pair the invitation type icon with a delivery-status indicator.
function invitationRowIcon(StatusIcon, status, label, detail) {
  return function InvitationRowIcon() {
    return <span className="account-invitation-row-icons">
      <Mail size={17} strokeWidth={2} aria-hidden="true" />
      <span className="account-invitation-delivery-icon" data-delivery-status={status} role="img" tabIndex={0} aria-label={label} title={detail}>
        <StatusIcon size={15} strokeWidth={2} aria-hidden="true" />
      </span>
    </span>
  }
}
const INVITATION_ROW_ICONS = {
  sent: invitationRowIcon(CircleCheck, 'sent', 'Email sent', 'Sent to the email provider; delivery is not guaranteed'),
  failed: invitationRowIcon(CircleAlert, 'failed', 'Email delivery failed', 'Email delivery failed'),
  pending: invitationRowIcon(Clock, 'pending', 'Email delivery pending', 'Email delivery pending'),
  unavailable: invitationRowIcon(Minus, 'unavailable', 'Delivery details not available', 'Delivery details are not available; this does not mean delivery failed'),
}
const getInvitationRowIcon = (invite) => INVITATION_ROW_ICONS[invite.deliveryStatus] || INVITATION_ROW_ICONS.unavailable

/** Manage team details, staff membership, invitations, and the workspace logo. */
export function TeamView({ user, workspace, api, onWorkspaceUpdated, onGuardChange, onDismiss, onSaved }) {
  const [form, setForm] = useState(() => ({ name: workspace.name }))
  const [savedForm, setSavedForm] = useState(form)
  const [members, setMembers] = useState([])
  const [invitations, setInvitations] = useState([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [invitationCopyFeedback, setInvitationCopyFeedback] = useState(null)
  const [manualInvite, setManualInvite] = useState(null)
  const [memberToRemove, setMemberToRemove] = useState(null)
  const [memberToMakeOwner, setMemberToMakeOwner] = useState(null)
  const [deliveryMode, setDeliveryMode] = useState(null)
  const [teamTab, setTeamTab] = useState('workspace')
  const [roster, setRoster] = useState([])
  const [savedRoster, setSavedRoster] = useState([])
  const [rosterRevision, setRosterRevision] = useState(null)
  const [rosterLoadFailed, setRosterLoadFailed] = useState(false)
  const [logoFile, setLogoFile] = useState(null)
  const [logoPreview, setLogoPreview] = useState(null)
  const [hasStoredLogo, setHasStoredLogo] = useState(false)
  const [logoRemoved, setLogoRemoved] = useState(false)
  const logoPreviewUrl = useRef(null)
  const logoInput = useRef(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const workspaceDirty = JSON.stringify(form) !== JSON.stringify(savedForm) || Boolean(logoFile || logoRemoved)
  const rosterDirty = JSON.stringify(roster) !== JSON.stringify(savedRoster)
  const dirty = workspaceDirty || rosterDirty
  const teamEditable = workspace.kind === 'team' && Boolean(workspace.permissions?.includes('workspace.settings'))
  const canInvite = workspace.kind === 'team' && Boolean(workspace.permissions?.includes('member.invite'))
  const canRemove = workspace.kind === 'team' && Boolean(workspace.permissions?.includes('member.remove'))
  const canTransfer = workspace.kind === 'team' && Boolean(workspace.permissions?.includes('workspace.transfer_ownership'))
  const ownerCount = members.filter((member) => member.role === 'owner').length
  const rosterEditable = Boolean(workspace.permissions?.includes('play.write'))

  useEffect(() => {
    if (teamTab !== 'roster' || rosterRevision !== null) return undefined
    let active = true
    api.roster().then((result) => {
      if (!active) return
      setRoster(result.items)
      setSavedRoster(result.items)
      setRosterRevision(result.revision)
    }).catch((failure) => { if (active) { setError(failure); setRosterLoadFailed(true) } })
    return () => { active = false }
  }, [api, teamTab, rosterRevision])

  // Revoke the previous object URL before displaying a replacement preview.
  function replaceLogoPreview(file) {
    if (logoPreviewUrl.current) URL.revokeObjectURL(logoPreviewUrl.current)
    logoPreviewUrl.current = file ? URL.createObjectURL(file) : null
    setLogoPreview(logoPreviewUrl.current)
  }

  useEffect(() => () => {
    if (logoPreviewUrl.current) URL.revokeObjectURL(logoPreviewUrl.current)
  }, [])

  useEffect(() => {
    let active = true

    // Load related team resources in sequence and ignore results after unmount.
    async function load() {
      try {
        const memberResult = await api.members()
        if (!active) return
        const invitationResult = canInvite ? await api.invitations() : { items: [] }
        if (!active) return
        const logo = await api.workspaceLogo()
        if (!active) return
        setMembers(memberResult.items)
        setInvitations(invitationResult.items)
        setDeliveryMode(invitationResult.deliveryMode)
        setHasStoredLogo(Boolean(logo))
        setLogoFile(null)
        setLogoRemoved(false)
        replaceLogoPreview(logo)
      } catch (failure) {
        if (active) setError(failure)
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [api, canInvite])

  // Persist workspace details and any staged logo upload or removal.
  async function save(event) {
    event?.preventDefault()
    if (inviteEmail) return false
    if (!dirty) {
      onSaved?.()
      return true
    }
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      const invalid = roster.findIndex((player) => rosterErrors(player).length)
      if (rosterDirty && invalid >= 0) throw new Error(`Player ${invalid + 1}: ${rosterErrors(roster[invalid]).join('; ')}`)
      if (rosterDirty) {
        const result = await api.updateRoster({ items: roster, revision: rosterRevision })
        setRoster(result.items)
        setSavedRoster(result.items)
        setRosterRevision(result.revision)
      }
      if (workspaceDirty) onWorkspaceUpdated(await api.updateWorkspace({ name: form.name }))
      if (logoFile) {
        await api.uploadWorkspaceLogo(logoFile)
        setHasStoredLogo(true)
      } else if (logoRemoved) {
        await api.deleteWorkspaceLogo()
        setHasStoredLogo(false)
        replaceLogoPreview(null)
      }
      setLogoFile(null)
      setLogoRemoved(false)
      setSavedForm(form)
      setNotice('Saved')
      onSaved?.()
      return true
    } catch (failure) {
      setError(failure)
      return false
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    onGuardChange({ dirty: dirty || Boolean(inviteEmail), saving, canSave: !inviteEmail, save })
    return () => onGuardChange(null)
  })

  function change(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
    setNotice('')
  }

  // Validate an image before creating a preview or staging it for upload.
  function selectTeamLogo(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(new Error('Choose a PNG, JPEG, or WebP image'))
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setError(new Error('Team logos must be 2 MB or smaller'))
      return
    }
    setError(null)
    setNotice('')
    setLogoFile(file)
    setLogoRemoved(false)
    replaceLogoPreview(file)
  }

  // Clear the preview and mark a stored logo for removal on save.
  function removeTeamLogo() {
    setError(null)
    setNotice('')
    setLogoFile(null)
    setLogoRemoved(hasStoredLogo)
    replaceLogoPreview(null)
  }

  // Apply a membership action, then refresh members and workspace permissions.
  async function memberAction(member, action, role) {
    if (action === 'role' && member.role === 'owner' && role === 'coach' && !window.confirm('Demote yourself to Coach? You will lose workspace management access.')) return
    setSaving(true)
    setError(null)
    try {
      if (action === 'remove') await api.removeMember(member.userId)
      else if (action === 'transfer') await api.transferOwnership(member.userId)
      else await api.updateMember(member.userId, role)
      setMembers((await api.members()).items)
      onWorkspaceUpdated(await api.workspace())
    } catch (failure) {
      if (action === 'remove' || action === 'transfer') throw failure
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  // Send, resend, or revoke an invitation and refresh its delivery status.
  async function inviteAction(action, invite) {
    if (action === 'revoke' && !window.confirm(`Revoke invitation to ${invite.email}?`)) return
    setSaving(true)
    setError(null)
    try {
      if (action === 'send') {
        await api.invite({ email: inviteEmail, role: 'coach' })
        setInviteEmail('')
      } else if (action === 'revoke') await api.revokeInvitation(invite.id)
      else await api.resendInvitation(invite.id)
      const result = await api.invitations()
      setInvitations(result.items)
      setDeliveryMode(result.deliveryMode)
      onWorkspaceUpdated(await api.workspace())
    } catch (failure) {
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  // Create and copy a short-lived manual invitation link.
  async function copyInvitation(invite) {
    setInvitationCopyFeedback(null)
    setError(null)
    setSaving(true)
    try {
      const { url } = await api.manualInvitationLink(invite.id)
      await navigator.clipboard.writeText(url)
      setInvitationCopyFeedback({ id: invite.id, message: 'Link copied; expires within 1 hour' })
    } catch (failure) {
      setError({ ...failure, message: `Unable to copy the invitation link: ${failure.message}` })
    } finally {
      setSaving(false)
    }
  }

  return <>
    <AccountDialog
      view="team"
      workspace={workspace}
      onDismiss={onDismiss}
      saving={saving}
      loading={loading}
      error={error}
      notice={notice}
      className="account-team-dialog"
    >
      <AccountTabs
        tabs={TEAM_TABS.filter((tab) => tab.id !== 'invitations' || canInvite)}
        activeTab={teamTab}
        onChange={(tab) => {
          if (tab === 'roster') setRosterLoadFailed(false)
          setTeamTab(tab)
        }}
        idPrefix="account-team"
        label="Team sections"
        className="account-team-tabs"
      />
      <div className="account-team-panels">
        <div
          id="account-team-panel-workspace"
          className={`account-team-panel${teamTab === 'workspace' ? ' active' : ''}`}
          role="tabpanel"
          aria-labelledby="account-team-tab-workspace"
          aria-hidden={teamTab !== 'workspace'}
          inert={teamTab !== 'workspace'}
          tabIndex={teamTab === 'workspace' ? 0 : -1}
        >
          <form className="account-form" onSubmit={save}>
            <fieldset disabled={saving || !teamEditable}>
              <label className="dialog-field">
                <span>Team name</span>
                <input
                  required
                  maxLength={120}
                  value={form.name}
                  onChange={(event) => change('name', event.target.value)}
                />
              </label>
              <div className="dialog-field team-logo-upload">
                <span>Team logo</span>
                <div className="team-logo-picker">
                  <input
                    ref={logoInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={selectTeamLogo}
                    hidden
                  />
                  <button
                    type="button"
                    className="dialog-cancel"
                    disabled={saving || !teamEditable}
                    onClick={() => logoInput.current?.click()}
                  >
                    <Upload size={16} aria-hidden="true" />
                    {hasStoredLogo && !logoRemoved ? 'Replace logo' : 'Choose logo'}
                  </button>
                </div>
              </div>
              <div className="team-logo-controls">
                <div className="team-logo-preview" aria-live="polite">
                  {logoPreview ? (
                    <img src={logoPreview} alt={`${workspace.name} logo preview`} />
                  ) : (
                    <span>{loading ? 'Loading logo...' : 'No logo uploaded'}</span>
                  )}
                </div>
                {(logoPreview || hasStoredLogo) && (
                  <button
                    type="button"
                    className="dialog-cancel"
                    disabled={saving || !teamEditable}
                    onClick={removeTeamLogo}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    Remove logo
                  </button>
                )}
              </div>
              <p className="team-logo-help">
                PNG, JPEG, or WebP. Maximum 2 MB; images are optimized to 2048 pixels.
              </p>
            </fieldset>
          </form>
        </div>
        <div
          id="account-team-panel-staff"
          className={`account-team-panel${teamTab === 'staff' ? ' active' : ''}`}
          role="tabpanel"
          aria-labelledby="account-team-tab-staff"
          aria-hidden={teamTab !== 'staff'}
          inert={teamTab !== 'staff'}
          tabIndex={teamTab === 'staff' ? 0 : -1}
        >
          <section className="account-section account-staff" aria-label="Team staff">
            {!loading && (
              <DataGrid
                title="Staff"
                rowIcon={UserRound}
                rowType="Staff member"
                compact
                className="account-team-data-grid"
                items={members.map((member) => ({ ...member, id: member.userId }))}
                busy={saving}
                footerContent={
                  <div className="data-grid-open-hint" role="status">
                    <Info size={16} aria-hidden="true" />
                    <span>
                      {workspace.seatsUsed} / {workspace.seatLimit} seats reserved or active
                    </span>
                  </div>
                }
                columns={[
                  { key: 'name', header: 'Name' },
                  { key: 'coachingTitle', header: 'Title', render: (title) => title || '' },
                  {
                    key: 'role',
                    header: 'Role',
                    render: (role, member) =>
                      canTransfer &&
                      member.role === 'owner' &&
                      member.userId === user.userId &&
                      ownerCount > 1 ? (
                        <select
                          aria-label={`Role for ${member.name}`}
                          value="owner"
                          disabled={saving}
                          onChange={(event) => memberAction(member, 'role', event.target.value)}
                        >
                          <option value="owner">Owner</option>
                          <option value="coach">Coach</option>
                        </select>
                      ) : (
                        <span className="account-role">{role}</span>
                      ),
                  },
                  {
                    key: 'dateJoined',
                    header: 'Date Joined',
                    render: (value) => localDateTime(value, '--'),
                  },
                ]}
                rowActionLabel={(member) => `Staff actions for ${member.name}`}
                rowActions={(member) => [
                  ...(canTransfer && member.role === 'coach'
                    ? [
                        {
                          key: 'transfer',
                          label: 'Make Owner',
                          icon: ArrowRightLeft,
                          onClick: setMemberToMakeOwner,
                        },
                      ]
                    : []),
                  ...(canRemove && member.role !== 'owner'
                    ? [
                        {
                          key: 'remove',
                          label: 'Remove',
                          icon: Trash2,
                          destructive: true,
                          onClick: setMemberToRemove,
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </section>
        </div>
        {canInvite && (
          <div
            id="account-team-panel-invitations"
            className={`account-team-panel${teamTab === 'invitations' ? ' active' : ''}`}
            role="tabpanel"
            aria-labelledby="account-team-tab-invitations"
            aria-hidden={teamTab !== 'invitations'}
            inert={teamTab !== 'invitations'}
            tabIndex={teamTab === 'invitations' ? 0 : -1}
          >
            <section className="account-section" aria-label="Team invitations">
              <form
                className="account-invite-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  inviteAction('send')
                }}
              >
                <label className="dialog-field">
                  <span>Email</span>
                  <input
                    type="email"
                    required
                    maxLength={254}
                    value={inviteEmail}
                    disabled={saving}
                    onChange={(event) => setInviteEmail(event.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="dialog-create primary-button"
                  disabled={saving || workspace.seatsUsed >= workspace.seatLimit}
                >
                  <Mail size={16} aria-hidden="true" />
                  Invite
                </button>
              </form>
              {!loading && (
                <div className="account-invitations account-team-data-grid-wrap">
                  <DataGrid
                    title="Invitations"
                    getRowIcon={getInvitationRowIcon}
                    rowType="Email invitation"
                    compact
                    className="account-team-data-grid"
                    items={[...invitations].sort(compareInvitationSent)}
                    busy={saving}
                    footerContent={
                      ['capture', 'manual'].includes(deliveryMode) && (
                        <div className="data-grid-open-hint" role="status">
                          <Info size={16} aria-hidden="true" />
                          <span>
                            {deliveryMode === 'capture' ? 'Captured locally' : 'Manual delivery'}
                          </span>
                        </div>
                      )
                    }
                    columns={[
                      {
                        key: 'email',
                        header: 'Email',
                        render: (email, invite) => (
                          <>
                            <span>{email}</span>
                            {invitationCopyFeedback?.id === invite.id && (
                              <span className="account-invitation-copy-feedback" role="status">
                                {invitationCopyFeedback.message}
                              </span>
                            )}
                          </>
                        ),
                      },
                      {
                        key: 'role',
                        header: 'Role',
                        render: (role) => <span className="account-role">{role}</span>,
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (status) => (
                          <span className="account-invitation-status" data-status={status}>
                            {status}
                          </span>
                        ),
                      },
                      {
                        key: 'lastSentAt',
                        header: 'Sent',
                        render: (_sentAt, invite) => localDateTime(invitationSentAt(invite)),
                      },
                      {
                        key: 'expiresAt',
                        header: 'Expires',
                        render: (expiresAt) => localDateTime(expiresAt, 'Not started'),
                      },
                    ]}
                    rowActionLabel={(invite) => `Invitation actions for ${invite.email}`}
                    rowActions={(invite) => [
                      {
                        key: 'copy',
                        label: 'Copy Manual Invitation Link',
                        icon: Copy,
                        disabled: !canInvite || invite.status !== 'pending',
                        onClick: setManualInvite,
                      },
                      {
                        key: 'resend',
                        label: 'Resend Invitation',
                        icon: Mail,
                        disabled: !canInvite || invite.status !== 'pending',
                        onClick: (row) => inviteAction('resend', row),
                      },
                      {
                        key: 'revoke',
                        label: 'Revoke Invitation',
                        icon: Trash2,
                        destructive: true,
                        disabled: !canInvite || invite.status !== 'pending',
                        onClick: (row) => inviteAction('revoke', row),
                      },
                    ]}
                  />
                </div>
              )}
            </section>
          </div>
        )}
        <div
          id="account-team-panel-roster"
          className={`account-team-panel${teamTab === 'roster' ? ' active' : ''}`}
          role="tabpanel"
          aria-labelledby="account-team-tab-roster"
          aria-hidden={teamTab !== 'roster'}
          inert={teamTab !== 'roster'}
          tabIndex={teamTab === 'roster' ? 0 : -1}
        >
          {rosterRevision === null ? (
            !rosterLoadFailed && <p>Loading roster...</p>
          ) : (
            <RosterView
              rows={roster}
              onChange={setRoster}
              canEdit={rosterEditable}
              busy={saving}
              onError={setError}
            />
          )}
        </div>
      </div>
      <div className="account-form-actions">
        <button
          type="button"
          className="dialog-cancel secondary-button"
          disabled={saving}
          onClick={() => onDismiss?.()}
        >
          Cancel
        </button>
        <button
          type="button"
          className="dialog-create primary-button"
          disabled={saving || Boolean(inviteEmail)}
          onClick={() => save()}
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </AccountDialog>
    {memberToMakeOwner && (
      <DeleteConfirmationDialog
        title="Make owner?"
        icon={ArrowRightLeft}
        confirmLabel="Make Owner"
        pendingLabel="Updating..."
        confirmClassName="dialog-create primary-button"
        overlayClassName="account-confirmation-overlay"
        message={`Make ${memberToMakeOwner.name} an Owner of ${workspace.name}? You will remain an Owner until you demote yourself.`}
        errorMessage="We couldn't update ownership. Please refresh the staff list before trying again."
        onCancel={() => setMemberToMakeOwner(null)}
        onConfirm={() => memberAction(memberToMakeOwner, 'transfer')}
      />
    )}
    {memberToRemove && (
      <DeleteConfirmationDialog
        title="Remove coach?"
        confirmLabel="Remove Coach"
        pendingLabel="Removing..."
        overlayClassName="account-confirmation-overlay"
        message={`Remove ${memberToRemove.name} from ${workspace.name}? They will lose access to this team.`}
        errorMessage="We couldn't finish removing this coach. Please refresh the staff list before trying again."
        onCancel={() => setMemberToRemove(null)}
        onConfirm={() => memberAction(memberToRemove, 'remove')}
      />
    )}
    {manualInvite && (
      <DeleteConfirmationDialog
        title="Copy manual invitation link?"
        icon={Copy}
        confirmLabel="Copy Link"
        pendingLabel="Copying..."
        confirmClassName="dialog-create primary-button"
        overlayClassName="account-confirmation-overlay"
        message="The link expires within 1 hour and replaces any previous manual link. Anyone with the link may be able to join using the invited email address. Share it securely."
        errorMessage="We couldn't copy the invitation link. Please try again."
        onCancel={() => setManualInvite(null)}
        onConfirm={() => copyInvitation(manualInvite)}
      />
    )}
  </>
}