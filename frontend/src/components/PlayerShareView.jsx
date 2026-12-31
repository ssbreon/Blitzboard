/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { KeyRound, Mail, Presentation } from 'lucide-react'
import {
  createPlayerShareApi,
  previewPlayerShare,
  requestPlayerShareCode,
  storedPlayerShareSession,
  storePlayerShareSession,
  verifyPlayerShareCode,
} from '../api/client'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'
import { PlaybookSlideshow } from './PlaybookSlideshow'

/** Authenticate a player via one-time passcode and display only the shared Slideshow. */
export function PlayerShareView({ token }) {
  const [session, setSession] = useState(() => storedPlayerShareSession())
  const [preview, setPreview] = useState(null)
  const [previewError, setPreviewError] = useState(null)
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)

  useEffect(() => {
    if (session) return undefined
    let active = true
    previewPlayerShare(token)
      .then((result) => { if (active) setPreview(result) })
      .catch((failure) => { if (active) setPreviewError(failure) })
    return () => { active = false }
  }, [session, token])

  const sessionToken = session?.sessionToken
  const playerApi = useMemo(
    () => (sessionToken ? createPlayerShareApi(sessionToken) : null),
    [sessionToken],
  )

  const handlePlayViewed = useCallback((row) => {
    if (!playerApi || !row?.id) return Promise.resolve()
    return playerApi.recordPlayerShareView(row.id).catch((failure) => {
      if (failure?.status === 401) {
        storePlayerShareSession(null)
        setSession(null)
      }
      throw failure
    })
  }, [playerApi])

  async function sendCode() {
    if (busy) return
    setBusy(true)
    setActionError(null)
    try {
      await requestPlayerShareCode(token)
      setCodeSent(true)
    } catch (failure) {
      setActionError(failure)
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event) {
    event.preventDefault()
    if (busy || !/^\d{6}$/.test(code)) return
    setBusy(true)
    setActionError(null)
    try {
      const nextSession = await verifyPlayerShareCode(token, code)
      storePlayerShareSession(nextSession)
      setSession(nextSession)
    } catch (failure) {
      setActionError(failure)
    } finally {
      setBusy(false)
    }
  }

  if (session && playerApi) {
    return (
      <PlaybookSlideshow
        key={`player-share-${session.collection.id}`}
        api={playerApi}
        collection={session.collection}
        onPlayViewed={handlePlayViewed}
      />
    )
  }

  const kindLabel = preview?.collectionKind === 'install' ? 'Install' : 'Playbook'

  return (
    <main className="player-share-gate">
      <form className="dialog-panel team-invitation-dialog player-share-card" onSubmit={verifyCode}>
        <h2>
          <Presentation size={22} aria-hidden="true" />
          Shared {preview ? kindLabel : 'Slideshow'}
        </h2>
        {!preview && !previewError && <LoadingIndicator compact label="Checking share link..." />}
        <ErrorDialog
          error={previewError}
          message="We couldn't open this share link. It may have expired or been removed."
        />
        <ErrorDialog
          error={actionError}
          message="We couldn't complete verification. Please try again."
        />
        {preview && (
          <div className="team-invitation-body">
            <p>
              <strong>{preview.teamName}</strong> shared <strong>{preview.collectionName}</strong> with you for slideshow review.
            </p>
            <div className="team-invitation-email">
              <span>Player</span>
              <strong>{preview.playerName || preview.maskedEmail}</strong>
              {preview.maskedEmail && <span>Passcode destination: {preview.maskedEmail}</span>}
            </div>
            <p className="team-invitation-note">
              Request a one-time passcode sent to your email address to unlock the slideshow.
            </p>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={sendCode}
            >
              <Mail size={16} aria-hidden="true" />
              {codeSent ? 'Resend One-Time Passcode' : 'Send One-Time Passcode'}
            </button>
            {codeSent && (
              <label className="dialog-field">
                <span>One-time passcode</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="6-digit code"
                  autoFocus
                />
              </label>
            )}
          </div>
        )}
        {preview && (
          <div className="dialog-actions">
            <button
              type="submit"
              className="dialog-create primary-button"
              disabled={busy || !codeSent || !/^\d{6}$/.test(code)}
            >
              <KeyRound size={16} aria-hidden="true" />
              {busy ? 'Verifying...' : 'Open Slideshow'}
            </button>
          </div>
        )}
      </form>
    </main>
  )
}
