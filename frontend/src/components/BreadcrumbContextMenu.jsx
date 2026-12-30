/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/** Show breadcrumb actions at the pointer with keyboard navigation and dismissal. */
export function BreadcrumbContextMenu({ position, actions, onClose }) {
  const menuRef = useRef(null)

  // Keep the menu inside the viewport when opened near an edge.
  useLayoutEffect(() => {
    const menu = menuRef.current
    const { width, height } = menu.getBoundingClientRect()
    menu.style.left = `${Math.max(8, Math.min(position.left, window.innerWidth - width - 8))}px`
    menu.style.top = `${Math.max(8, Math.min(position.top, window.innerHeight - height - 8))}px`
  }, [position])

  useEffect(() => {
    menuRef.current.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })

    // Dismiss on pointer presses outside the menu.
    const handleOutsideClick = (event) => {
      if (!menuRef.current.contains(event.target)) onClose()
    }
    // Support standard menu keys.
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        position.trigger?.focus()
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const buttons = [...menuRef.current.querySelectorAll('button:not(:disabled)')]
        const index = buttons.indexOf(document.activeElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        buttons[next]?.focus()
      } else if (event.key === 'Tab') {
        onClose()
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('scroll', onClose, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', onClose, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose, position])

  return createPortal(
    <div
      className="toolbar-dropdown row-actions-dropdown"
      ref={menuRef}
      role="menu"
      aria-label="Breadcrumb actions"
      tabIndex={-1}
      style={{ position: 'fixed', top: position.top, left: position.left, right: 'auto' }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          role="menuitem"
          className="menu-item"
          disabled={action.disabled}
          onClick={() => {
            onClose()
            action.onClick()
          }}
        >
          <action.icon className="menu-item-icon" aria-hidden="true" />
          {action.label}
        </button>
      ))}
    </div>,
    document.body,
  )
}
