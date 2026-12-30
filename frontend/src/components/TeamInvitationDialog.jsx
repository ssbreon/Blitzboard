/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'
import { ErrorDialog } from './ErrorDialog'

/** Preview a team invitation and guide the signed-in user through verification and acceptance. */
export function TeamInvitationDialog({ api, token, user, saving, onAccept, onCancel, onRequestCode }) {
  const [invitation, setInvitation] = useState(null)
  const [previewError, setPreviewError] = useState(null)
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [needsCode, setNeedsCode] = useState(false)
  const earlyAccessOwner = invitation?.invitationType === 'early_access_team' && invitation.role === 'owner'

  useEffect(() => {
    let active = true
    api.previewInvitation(token)
      .then((result) => { if (active) setInvitation(result) })
      .catch((failure) => { if (active) setPreviewError(failure) })
    return () => {
      // Ignore a preview response if the invitation changes or the dialog closes.
      active = false
    }
  }, [api, token])

  // Request or resend the verification code for invitations that require one.
  async function requestCode() {
    if (await onRequestCode()) setCodeSent(true)
  }

  // Retry acceptance with the entered code after the API requests verification.
  async function accept() {
    if (await onAccept(needsCode ? code : undefined) === 'code-required') setNeedsCode(true)
  }

  return <div
    className="dialog-overlay account-dialog-overlay invitation-dialog-overlay"
    onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onCancel()
    }}
  >
    <section
      className="dialog-panel team-invitation-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-invitation-title"
      aria-describedby="team-invitation-description"
    >
      <h2 id="team-invitation-title">
        <Users size={22} aria-hidden="true" />
        Team Invitation
      </h2>
      <DialogCloseButton onClick={onCancel} disabled={saving} />
      <div className="team-invitation-body">
        <p id="team-invitation-description">
          {!invitation
            ? 'Your team invitation details are being checked.'
            : earlyAccessOwner
              ? "You've been invited to create an Early Access Team on Blitzboard as its Owner. Owners can create and manage plays, schedules, and game plans, manage workspace settings, and invite their coaching staff."
              : "You've been invited to join a Blitzboard team as a Coach. Coaches can create and manage plays, schedules, and game plans. Team Owners manage workspace settings and membership."}
        </p>
        <div className="team-invitation-email">
          <span>Signed in as</span>
          <strong>{user.email || user.name}</strong>
        </div>
        <p className="team-invitation-note">
          This invitation is intended for the email address it was sent to.
        </p>
        {needsCode && (
          <>
            <button
              type="button"
              className="secondary-button"
              disabled={saving}
              onClick={requestCode}
            >
              {codeSent ? 'Resend verification code' : 'Send verification code'}
            </button>
            {codeSent && (
              <label className="dialog-field">
                <span>Verification code</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                />
              </label>
            )}
          </>
        )}
      </div>
      <div className="dialog-actions">
        <button
          type="button"
          className="dialog-cancel secondary-button"
          autoFocus
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="dialog-create primary-button"
          disabled={saving || !invitation || (needsCode && !/^\d{6}$/.test(code))}
          onClick={accept}
        >
          {saving
            ? 'Accepting...'
            : !invitation && !previewError
              ? 'Loading...'
              : 'Accept Invitation'}
        </button>
      </div>
      <ErrorDialog
        error={previewError}
        message="We couldn't load this invitation. Please reopen the invitation link to try again."
      />
    </section>
  </div>
}
