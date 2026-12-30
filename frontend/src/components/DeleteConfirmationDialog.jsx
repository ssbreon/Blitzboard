/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'
import { ErrorDialog } from './ErrorDialog'

/** Confirm a deletion and display progress or errors returned by the action. */
export function DeleteConfirmationDialog({
  message,
  onCancel,
  onConfirm,
  title = 'Delete item?',
  confirmLabel = 'Delete',
  pendingLabel = 'Deleting...',
  icon: Icon = Trash2,
  confirmClassName = 'dialog-delete',
  overlayClassName = '',
  errorMessage = "We couldn't finish deleting the selected items. Please check the list before trying again.",
}) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState(null)
  const [progress, setProgress] = useState(null)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !deleting) onCancel()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [deleting, onCancel])

  // Forward optional progress updates while keeping the dialog open until completion.
  async function confirmDelete() {
    if (deleting) return
    setDeleting(true)
    setError(null)
    setProgress(null)
    try {
      await onConfirm({ onProgress: (completed, total) => setProgress({ completed, total }) })
      onCancel()
    } catch (failure) {
      setError(failure)
      setProgress(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div
      className={`dialog-overlay${overlayClassName ? ` ${overlayClassName}` : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) onCancel()
      }}
    >
      <section
        className="dialog-panel delete-confirmation-panel"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-confirmation-title"
        aria-describedby="delete-confirmation-message"
      >
        <h2 id="delete-confirmation-title">
          <Icon size={22} aria-hidden="true" />
          {title}
        </h2>
        <DialogCloseButton onClick={onCancel} disabled={deleting} />
        <p id="delete-confirmation-message">{message}</p>
        <ErrorDialog error={error} message={errorMessage} />
        <div className="dialog-actions">
          <button
            type="button"
            className="dialog-cancel secondary-button"
            autoFocus
            disabled={deleting}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={confirmClassName}
            disabled={deleting}
            onClick={confirmDelete}
            aria-label={
              deleting && progress?.total > 1
                ? `Deleting ${progress.completed} of ${progress.total} items`
                : undefined
            }
          >
            {deleting && progress?.total > 1 && (
              <span
                className="dialog-delete-progress"
                style={{ width: `${Math.min(100, (progress.completed / progress.total) * 100)}%` }}
                aria-hidden="true"
              />
            )}
            <span className="dialog-delete-label">
              {deleting && progress?.total > 1
                ? `Deleting ${progress.completed} of ${progress.total}...`
                : deleting
                  ? pendingLabel
                  : confirmLabel}
            </span>
          </button>
        </div>
      </section>
    </div>
  )
}