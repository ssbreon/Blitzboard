/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { Children, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Ellipsis } from 'lucide-react'

/** Keep the breadcrumb trail compact and move overflow items into a keyboard menu. */
export function ResponsiveBreadcrumbs({ children }) {
  // Pinned items lead the trail; keys are assigned first so reordering does not remount them.
  const items = Children.toArray(children).sort((a, b) => Boolean(b.props['data-pinned']) - Boolean(a.props['data-pinned']))
  const barRef = useRef(null)
  const tabsRef = useRef(null)
  const overflowRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const menuId = useId()
  const [visibleCount, setVisibleCount] = useState(items.length)
  const [open, setOpen] = useState(false)
  const count = Math.min(visibleCount, items.length)
  const hasOverflow = count < items.length

  useLayoutEffect(() => {
    const bar = barRef.current

    // Measure cloned breadcrumb items so layout calculations do not disturb the live list.
    const measure = () => {
      const measurement = document.createElement('ol')
      measurement.className = 'breadcrumb-measurement'
      measurement.setAttribute('aria-hidden', 'true')
      measurement.inert = true
      const entries = [...tabsRef.current.children, ...menuRef.current.children]
        .filter((entry) => !entry.classList.contains('breadcrumb-overflow'))
      for (const entry of entries) measurement.append(entry.cloneNode(true))
      bar.append(measurement)
      const widths = [...measurement.children].map((entry) => entry.getBoundingClientRect().width)
      const gap = parseFloat(getComputedStyle(measurement).columnGap) || 0
      const style = getComputedStyle(bar)
      const available = bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      const total = widths.reduce((sum, width) => sum + width, 0) + Math.max(0, widths.length - 1) * gap
      let nextCount = widths.length
      if (total > available) {
        const overflowWidth = overflowRef.current.getBoundingClientRect().width
        let used = overflowWidth
        nextCount = 0
        for (const width of widths) {
          if (used + gap + width > available) break
          used += gap + width
          nextCount += 1
        }
      }
      measurement.remove()
      setVisibleCount((previous) => previous === nextCount ? previous : nextCount)
      if (nextCount === widths.length) setOpen(false)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    const mutations = new MutationObserver(measure)
    for (const list of [tabsRef.current, menuRef.current]) {
      mutations.observe(list, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'aria-label'] })
    }
    let active = true
    document.fonts?.ready.then(() => { if (active) measure() })
    return () => {
      active = false
      observer.disconnect()
      mutations.disconnect()
    }
  }, [children])

  useEffect(() => {
    if (!open) return
    const dismiss = (event) => {
      if (!barRef.current.contains(event.target)) setOpen(false)
    }
    const select = (event) => {
      if (event.target.closest('button:not(:disabled)')) setOpen(false)
    }
    const menu = menuRef.current
    menu.addEventListener('click', select)
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      menu.removeEventListener('click', select)
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  // Close the overflow menu and return focus to its trigger.
  const closeMenu = () => {
    setOpen(false)
    triggerRef.current?.focus()
  }

  // Move focus to the first or last enabled breadcrumb in the overflow menu.
  const focusItem = (last = false) => {
    const controls = menuRef.current.querySelectorAll('button:not(:disabled)')
    controls[last ? controls.length - 1 : 0]?.focus()
  }

  useLayoutEffect(() => {
    if (open) focusItem()
  }, [open])

  return (
    <nav
      className="breadcrumb-bar"
      aria-label="Breadcrumb"
      ref={barRef}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          closeMenu()
        }
      }}
    >
      <ol ref={tabsRef}>
        {items.slice(0, count)}
        <li
          className={`breadcrumb-overflow${hasOverflow ? '' : ' breadcrumb-overflow-measure'}`}
          ref={overflowRef}
        >
          <button
            type="button"
            ref={triggerRef}
            aria-label="More breadcrumbs"
            title="More breadcrumbs"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen(!open)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                if (!open) setOpen(true)
                else focusItem(event.key === 'ArrowUp')
              }
            }}
          >
            <Ellipsis size={20} aria-hidden="true" />
          </button>
        </li>
      </ol>
      <ol
        id={menuId}
        ref={menuRef}
        aria-label="More breadcrumbs"
        className={`breadcrumb-overflow-menu${open && hasOverflow ? ' is-open' : ''}`}
        inert={!open || !hasOverflow}
        onBlur={(event) => {
          if (!barRef.current.contains(event.relatedTarget)) setOpen(false)
        }}
        onKeyDown={(event) => {
          const controls = [...menuRef.current.querySelectorAll('button:not(:disabled)')]
          const index = controls.indexOf(document.activeElement)
          let next
          if (event.key === 'ArrowDown') next = (index + 1) % controls.length
          if (event.key === 'ArrowUp') next = (index - 1 + controls.length) % controls.length
          if (event.key === 'Home') next = 0
          if (event.key === 'End') next = controls.length - 1
          if (next !== undefined) {
            event.preventDefault()
            controls[next]?.focus()
          }
        }}
      >
        {items.slice(count)}
      </ol>
    </nav>
  )
}