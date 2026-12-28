/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { Bus, CalendarDays, SportShoe, Trophy, Users, UtensilsCrossed, Video } from 'lucide-react'

export const EVENT_TYPE_ICONS = {
  Game: Trophy,
  Practice: SportShoe,
  'Film Review': Video,
  'Team Meeting': Users,
  'Team Meal': UtensilsCrossed,
  'Board Bus': Bus,
  Other: CalendarDays,
}
