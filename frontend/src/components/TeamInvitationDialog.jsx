import { useState } from 'react'
import { Users } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'

export function TeamInvitationDialog({ user, saving, onAccept, onCancel, onRequestCode }) {
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [needsCode, setNeedsCode] = useState(false)

  async function requestCode() {
    if (await onRequestCode()) setCodeSent(true)
  }

  async function accept() {
    if (await onAccept(needsCode ? code : undefined) === 'code-required') setNeedsCode(true)
  }

  return <div className="dialog-overlay account-dialog-overlay invitation-dialog-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onCancel() }}>
    <section className="dialog-panel team-invitation-dialog" role="dialog" aria-modal="true" aria-labelledby="team-invitation-title" aria-describedby="team-invitation-description">
      <h2 id="team-invitation-title"><Users size={22} aria-hidden="true" />Team Invitation</h2>
      <DialogCloseButton onClick={onCancel} disabled={saving} />
      <div className="team-invitation-body">
        <p id="team-invitation-description">You’ve been invited to join a Blitzboard team as a Coach. Coaches can create and manage plays, schedules, and game plans. Team Owners manage workspace settings and membership.</p>
        <div className="team-invitation-email"><span>Signed in as</span><strong>{user.email || user.name}</strong></div>
        <p className="team-invitation-note">This invitation is intended for the email address it was sent to.</p>
        {needsCode && <>
          <button type="button" className="secondary-button" disabled={saving} onClick={requestCode}>
            {codeSent ? 'Resend verification code' : 'Send verification code'}
          </button>
          {codeSent && <label className="dialog-field">
            <span>Verification code</span>
            <input value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
          </label>}
        </>}
      </div>
      <div className="dialog-actions">
        <button type="button" className="dialog-cancel secondary-button" autoFocus disabled={saving} onClick={onCancel}>Cancel</button>
        <button type="button" className="dialog-create primary-button" disabled={saving || (needsCode && !/^\d{6}$/.test(code))} onClick={accept}>{saving ? 'Accepting...' : 'Accept Invitation'}</button>
      </div>
    </section>
  </div>
}
