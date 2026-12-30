/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { X } from 'lucide-react'

/** Render the standard accessible close control used by application dialogs. */
export function DialogCloseButton({ onClick, disabled }) {
  return (
    <button
      type="button"
      className="schedule-icon-button dialog-close-button"
      aria-label="Close"
      onClick={onClick}
      disabled={disabled}
    >
      <X size={20} aria-hidden="true" />
    </button>
  )
}
