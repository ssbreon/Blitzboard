/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect } from 'react'
import { Info } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'

/** Show product and support information in a dismissible dialog. */
export function AboutDialog({ onClose }) {
  useEffect(() => {
    // Let Escape dismiss the dialog even when focus is inside its content.
    function closeOnEscape(event) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  return (
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="dialog-panel about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
      >
        <h2 id="about-dialog-title">
          <Info size={22} aria-hidden="true" />
          Blitzboard Studio
        </h2>
        <DialogCloseButton onClick={onClose} />
        <div className="about-dialog-content">
          <div className="about-product">
            <img
              className="about-blitzboard-mark"
              src="/blitzboard-mark.svg"
              alt=""
              aria-hidden="true"
            />
            <p className="about-product-name">
              Football Coaching, Playbook,
              <br />
              Scouting and Game Planning Software
            </p>
            <p className="about-version">Version 1.0</p>
          </div>
          <div className="about-mission">
            <p>
              Named for the stars used for navigation, our mission is to build software that helps
              organizations find direction and make better decisions.
            </p>
            <p className="about-company">© 2027 Seventh Star Technologies LLC</p>
          </div>
        </div>
        <section className="about-support" aria-labelledby="about-support-title">
          <h3 id="about-support-title">Contact Technical Support</h3>
          <p>For help with Blitzboard Studio, email our technical support team.</p>
          <a href="mailto:support@blitzboardstudio.com">support@blitzboardstudio.com</a>
        </section>
        <footer className="dialog-actions">
          <button type="button" className="dialog-create primary-button" onClick={onClose}>
            Close
          </button>
        </footer>
      </section>
    </div>
  )
}
