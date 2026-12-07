import { getCategoryBadgeStyle } from '../utils/categoryBadge'

export function CategoryBadge({ value }) {
  const label = value == null ? '' : String(value).trim()
  if (!label) return '—'
  return (
    <span className="category-badge" style={getCategoryBadgeStyle(label)}>
      {label}
    </span>
  )
}
