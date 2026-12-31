/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { Bus, CalendarDays, SportShoe, Swords, Trophy, Users, UtensilsCrossed, Video, Zap } from 'lucide-react'

export const EVENT_TYPE_ICONS = {
  Game: Trophy,
  Practice: SportShoe,
  'Film Review': Video,
  'Team Meeting': Users,
  'Team Meal': UtensilsCrossed,
  'Board Bus': Bus,
  Scrimmage: Swords,
  '7v7': Zap,
  Other: CalendarDays,
}
