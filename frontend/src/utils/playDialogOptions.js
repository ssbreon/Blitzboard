export const COLLECTION_CATEGORIES = ['Offense', 'Defense', 'Special Teams']

export const OFFENSE_PLAY_CATEGORIES = ['Formation', 'Shift/Motion', 'Run', 'Pass', 'Play-Action Pass', 'RPO', 'Gadget', 'Generic']
export const PLAY_CATEGORIES = ['Front', 'Stunt', 'Blitz', 'Coverage', 'Play Call']
export const SPECIAL_TEAMS_PLAY_CATEGORIES = ['Kickoff', 'Punt', 'PAT/FG', 'Onside Kick', 'Kickoff Return', 'Punt Return', 'PAT/FG Block', 'Hands Team']

export function playCategoriesForCollection(category) {
  if (category === 'Offense') return OFFENSE_PLAY_CATEGORIES
  if (category === 'Special Teams') return SPECIAL_TEAMS_PLAY_CATEGORIES
  return PLAY_CATEGORIES
}

export const FIELD_DECORATIONS = ['None', 'Hash Marks', 'Hash Marks and Numbers']
export const PLAYER_LABEL_OPTIONS = ['Show All Player Labels', 'No offensive line Labels', 'No labels']
export const FIELD_ORIENTATIONS = ['High School', 'NCAA', 'NFL']
