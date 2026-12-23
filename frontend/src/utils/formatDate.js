/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
/** Format a stored timestamp using the browser's locale. */
export function formatDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString()
}
