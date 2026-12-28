/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { Plus } from 'lucide-react'

/** Render a record-type icon with a superimposed plus badge for creation actions. */
export function ToolbarPlusIcon({ icon: Icon, size = 16 }) {
  return (
    <span className="toolbar-icon-plus-wrap" aria-hidden="true">
      <Icon className="toolbar-icon-base" size={size} strokeWidth={2} />
      <span className="toolbar-icon-plus-badge">
        <Plus size={9} strokeWidth={3} />
      </span>
    </span>
  )
}
