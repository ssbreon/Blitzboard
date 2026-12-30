/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { getCategoryBadgeStyle } from '../utils/categoryBadge'

/** Render a category label using the shared category color tokens. */
export function CategoryBadge({ value }) {
  const label = value == null ? '' : String(value).trim()
  if (!label) return '—'
  return (
    <span className="category-badge" style={getCategoryBadgeStyle(label)}>
      {label}
    </span>
  )
}
