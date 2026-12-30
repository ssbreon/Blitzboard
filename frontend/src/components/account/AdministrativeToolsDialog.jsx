/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useRef, useState } from 'react'
import { ArrowRightLeft, Copy, CreditCard, Info, Mail, Trash2, UserRound } from 'lucide-react'
import { DataGrid } from '../DataGrid'
import { DeleteConfirmationDialog } from '../DeleteConfirmationDialog'
import { AccountDialog } from './AccountDialog'
import { AccountTabs } from './AccountTabs'

const TABS = [
  { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard },
  { id: 'invitations', label: 'Invitations', icon: Mail },
]
// Render valid timestamps using the user's locale; omit invalid or missing values.
const dateTime = (value) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : ''

/** Manage global subscription records and Early Access Team invitations. */
export function AdministrativeToolsDialog({ api, onDismiss }) {
  const [activeTab, setActiveTab] = useState('subscriptions')
  const [items, setItems] = useState([])
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const [deliveryMode, setDeliveryMode] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const dialogRef = useRef(null)

  useEffect(() => {
    const previousFocus = document.activeElement
    return () => previousFocus?.focus()
  }, [])

  useEffect(() => {
    let active = true
    api.subscriptions().then((result) => {
      if (active) { setItems(result.items); setDeliveryMode(result.deliveryMode) }
    }).catch((failure) => { if (active) setError(failure) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [api])

  // Perform the requested invitation action, then refresh the authoritative list.
  async function action(kind, invite) {
    if (saving) return
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      let result
      if (kind === 'send') {
        result = await api.inviteEarlyAccessTeam(email.trim())
        setEmail('')
      } else if (kind === 'copy') {
        const { url } = await api.earlyAccessInvitationLink(invite.id)
        await navigator.clipboard.writeText(url)
        setNotice('Link copied; expires within 7 days, no later than the invitation expiry')
        return
      } else if (kind === 'resend') result = await api.resendEarlyAccessInvitation(invite.id)
      else await api.revokeEarlyAccessInvitation(invite.id)
      const updated = await api.subscriptions()
      setItems(updated.items)
      setDeliveryMode(updated.deliveryMode)
      if (result?.deliveryStatus === 'failed') setError(new Error('Invitation saved, but email delivery failed. Resend the invitation or copy a manual link.'))
      else if (kind === 'revoke') setNotice('Invitation revoked')
      else setNotice(updated.deliveryMode === 'resend' ? 'Invitation sent to the email provider' : updated.deliveryMode === 'capture' ? 'Invitation captured locally' : 'Invitation created for manual delivery')
    } catch (failure) {
      if (kind === 'copy' || kind === 'revoke') throw failure
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  // Update a team member's role and refresh the admin subscription snapshot.
  async function changeOwnership(member, role) {
    setSaving(true)
    setNotice('')
    try {
      await api.updateAdminMemberRole(member.workspaceId, member.userId, role)
      const updated = await api.subscriptions()
      setItems(updated.items)
      setDeliveryMode(updated.deliveryMode)
      setNotice(role === 'owner' ? 'Owner added' : 'Owner demoted')
    } finally {
      setSaving(false)
    }
  }

  // Keep keyboard focus inside the admin dialog unless a nested dialog is open.
  function trapFocus(event) {
    if (event.key !== 'Tab' || confirmation || error) return
    const controls = [...dialogRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]')].filter((control) => !control.closest('[hidden]'))
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  return <div ref={dialogRef} onKeyDown={trapFocus}>
    <AccountDialog
      view="administration"
      onDismiss={() => {
        if (!saving && !confirmation && !error) onDismiss()
      }}
      saving={saving}
      loading={loading}
      error={error}
      notice={notice}
      className="account-administration-dialog"
    >
      <AccountTabs
        tabs={TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        idPrefix="account-administration"
        label="Administrative sections"
        className="account-team-tabs"
      />
      <section
        id="account-administration-panel-subscriptions"
        role="tabpanel"
        aria-labelledby="account-administration-tab-subscriptions"
        hidden={activeTab !== 'subscriptions'}
        tabIndex={activeTab === 'subscriptions' ? 0 : -1}
      >
        <DataGrid
          title="Subscriptions"
          items={items.filter((row) => row.rowType === 'member')}
          busy={saving || loading}
          hideToolbarMenu
          className="account-team-data-grid"
          rowIcon={UserRound}
          rowType="Workspace member"
          localSearchFields={['name', 'email', 'workspaceName']}
          searchLabel="Search subscriptions by name, email, or workspace"
          searchPlaceholder="Search subscriptions"
          columns={[
            { key: 'name', header: 'Name' },
            { key: 'email', header: 'Email' },
            { key: 'workspaceName', header: 'Workspace' },
            {
              key: 'role',
              header: 'Role',
              render: (role) => <span className="account-role">{role}</span>,
            },
            {
              key: 'plan',
              header: 'Plan',
              render: (plan) => <span className="account-role">{plan}</span>,
            },
            {
              key: 'source',
              header: 'Access',
              render: (source) =>
                source === 'early_access' || source === 'alpha' ? 'Early Access' : source,
            },
            {
              key: 'subscriptionStatus',
              header: 'Subscription',
              render: (status) => <span className="account-role">{status}</span>,
            },
            {
              key: 'periodEndsAt',
              header: 'Subscription Expires',
              render: (value) => dateTime(value) || 'No expiration',
            },
          ]}
          rowActionLabel={(row) => `Subscription actions for ${row.name || row.email}`}
          rowActions={(row) =>
            row.workspaceKind !== 'team' || !['owner', 'coach'].includes(row.role)
              ? []
              : [
                  {
                    key: 'ownership',
                    label: row.role === 'coach' ? 'Make Owner' : 'Demote Owner',
                    icon: ArrowRightLeft,
                    onClick: (member) => setConfirmation({ kind: 'ownership', member }),
                  },
                ]
          }
        />
      </section>
      <section
        id="account-administration-panel-invitations"
        role="tabpanel"
        aria-labelledby="account-administration-tab-invitations"
        hidden={activeTab !== 'invitations'}
        tabIndex={activeTab === 'invitations' ? 0 : -1}
      >
        <DataGrid
          title="Invitations"
          items={items.filter((row) => row.rowType === 'invitation')}
          busy={saving || loading}
          hideToolbarMenu
          className="account-team-data-grid"
          rowIcon={Mail}
          rowType="Email invitation"
          footerContent={
            ['capture', 'manual'].includes(deliveryMode) && (
              <div className="data-grid-open-hint" role="status">
                <Info size={16} aria-hidden="true" />
                <span>{deliveryMode === 'capture' ? 'Captured locally' : 'Manual delivery'}</span>
              </div>
            )
          }
          toolbarContent={
            <form
              className="account-invite-form admin-invite-form"
              onSubmit={(event) => {
                event.preventDefault()
                action('send')
              }}
            >
              <label className="dialog-field">
                <span>Early Access Team email</span>
                <input
                  aria-label="Early Access Team email"
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  disabled={saving || loading}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <button
                type="submit"
                className="dialog-create primary-button"
                disabled={saving || loading || !email.trim()}
              >
                <Mail size={16} aria-hidden="true" />
                Invite
              </button>
            </form>
          }
          columns={[
            { key: 'email', header: 'Email' },
            { key: 'workspaceName', header: 'Workspace' },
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
            { key: 'deliveryStatus', header: 'Email Delivery' },
            { key: 'lastSentAt', header: 'Sent', render: dateTime },
            { key: 'expiresAt', header: 'Invite Expires', render: dateTime },
          ]}
          rowActionLabel={(row) => `Invitation actions for ${row.email}`}
          rowActions={(row) =>
            !['pending', 'expired'].includes(row.status)
              ? []
              : [
                  {
                    key: 'copy',
                    label: 'Copy Manual Invitation Link',
                    icon: Copy,
                    disabled: row.status !== 'pending',
                    onClick: (invite) => setConfirmation({ kind: 'copy', invite }),
                  },
                  {
                    key: 'resend',
                    label: 'Resend Invitation',
                    icon: Mail,
                    onClick: (invite) => action('resend', invite),
                  },
                  {
                    key: 'revoke',
                    label: 'Revoke Invitation',
                    icon: Trash2,
                    destructive: true,
                    onClick: (invite) => setConfirmation({ kind: 'revoke', invite }),
                  },
                ]
          }
        />
      </section>
      <div className="account-form-actions">
        <button
          type="button"
          className="dialog-create primary-button"
          disabled={saving}
          onClick={onDismiss}
        >
          Close
        </button>
      </div>
    </AccountDialog>
    {confirmation?.kind === 'ownership' && (
      <DeleteConfirmationDialog
        title={confirmation.member.role === 'coach' ? 'Make owner?' : 'Demote owner?'}
        icon={ArrowRightLeft}
        confirmLabel={confirmation.member.role === 'coach' ? 'Make Owner' : 'Demote Owner'}
        pendingLabel="Updating..."
        confirmClassName="dialog-create primary-button"
        overlayClassName="account-confirmation-overlay"
        message={
          confirmation.member.role === 'coach'
            ? `Make ${confirmation.member.name || confirmation.member.email} an Owner of ${confirmation.member.workspaceName}? Existing Owners will remain Owners.`
            : `Demote ${confirmation.member.name || confirmation.member.email} to Coach in ${confirmation.member.workspaceName}? Another Owner must remain on the Team.`
        }
        errorMessage="We couldn't update ownership. Please refresh the subscriptions list before trying again."
        onCancel={() => setConfirmation(null)}
        onConfirm={() =>
          changeOwnership(
            confirmation.member,
            confirmation.member.role === 'coach' ? 'owner' : 'coach',
          )
        }
      />
    )}
    {confirmation && confirmation.kind !== 'ownership' && (
      <DeleteConfirmationDialog
        title={confirmation.kind === 'copy' ? 'Copy manual invitation link?' : 'Revoke invitation?'}
        icon={confirmation.kind === 'copy' ? Copy : Trash2}
        confirmLabel={confirmation.kind === 'copy' ? 'Copy Link' : 'Revoke Invitation'}
        pendingLabel={confirmation.kind === 'copy' ? 'Copying...' : 'Revoking...'}
        confirmClassName={
          confirmation.kind === 'copy' ? 'dialog-create primary-button' : 'dialog-delete'
        }
        overlayClassName="account-confirmation-overlay"
        message={
          confirmation.kind === 'copy'
            ? 'The link is valid for up to 7 days, no later than the invitation expiry, and replaces any previous manual link. Anyone with the link may be able to create a Team using the invited email address. Share it securely.'
            : `Revoke the Early Access Team invitation to ${confirmation.invite.email}?`
        }
        onCancel={() => setConfirmation(null)}
        onConfirm={() => action(confirmation.kind, confirmation.invite)}
      />
    )}
  </div>
}