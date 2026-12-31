/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
const CATEGORY_COLORS = {
  Offense: { hue: 142, saturation: '58%' },
  Defense: { hue: 215, saturation: '72%' },
  'Special Teams': { hue: 275, saturation: '62%' },
  Front: { hue: 142, saturation: '58%' },
  Stunt: { hue: 275, saturation: '62%' },
  Blitz: { hue: 2, saturation: '70%' },
  Coverage: { hue: 215, saturation: '72%' },
  'Play Call': { hue: 220, saturation: '8%' },
  Run: { hue: 142, saturation: '58%' },
  Pass: { hue: 215, saturation: '72%' },
  'Play-Action Pass': { hue: 185, saturation: '62%' },
  RPO: { hue: 35, saturation: '78%' },
  Gadget: { hue: 275, saturation: '62%' },
  Generic: { hue: 220, saturation: '8%' },
  Game: { hue: 2, saturation: '70%' },
  Practice: { hue: 142, saturation: '58%' },
  'Film Review': { hue: 215, saturation: '72%' },
  'Team Meeting': { hue: 275, saturation: '62%' },
  'Team Meal': { hue: 275, saturation: '62%' },
  'Board Bus': { hue: 46, saturation: '95%' },
  Scrimmage: { hue: 20, saturation: '86%' },
  '7v7': { hue: 185, saturation: '75%' },
  Other: { hue: 220, saturation: '8%' },
}

/** Resolve the badge color tokens for a category. */
export function getCategoryBadgeStyle(category) {
  // Game subcategories share the Game color; unknown labels use the neutral play color.
  const color = CATEGORY_COLORS[category] || (
    typeof category === 'string' && category.startsWith('Game - ')
      ? CATEGORY_COLORS.Game
      : CATEGORY_COLORS['Play Call']
  )
  return { '--badge-hue': color.hue, '--badge-saturation': color.saturation }
}
