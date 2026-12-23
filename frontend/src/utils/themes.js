/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
// Add a new entry here (plus a matching `fieldClass` rule in App.css) to introduce another play theme.
export const PLAY_THEMES = [
  {
    id: 'color',
    label: 'Green Field',
    fieldClass: '',
    strokeColor: '#ef9a00',
    toolDash: null,
  },
  {
    id: 'printerFriendly',
    label: 'Printer-friendly',
    fieldClass: 'printer-friendly',
    strokeColor: '#000',
    // Distinguishes tool types by dash pattern instead of color when printing in black & white.
    toolDash: { block: null, route: null, coverage: '2 10' },
  },
  {
    id: 'blackboard',
    label: 'Blackboard',
    fieldClass: 'blackboard',
    strokeColor: '#fff',
    toolDash: null,
  },
]

export const DEFAULT_THEME_ID = PLAY_THEMES[0].id

/** Return a supported theme ID, falling back to the default for unknown values. */
export function normalizeThemeId(id) {
  return PLAY_THEMES.some((theme) => theme.id === id) ? id : DEFAULT_THEME_ID
}

/** Resolve a theme definition, using the default theme when the ID is unknown. */
export function getTheme(id) {
  return PLAY_THEMES.find((theme) => theme.id === id) || PLAY_THEMES[0]
}

/** Return the display label for a theme ID. */
export function themeLabel(id) {
  return getTheme(id).label
}
