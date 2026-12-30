/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useState } from 'react'
import { applyPlayerLabelOption, buildMarkersFromTemplate, DEFAULT_GAME_TYPE, gameTypeLabel, getTemplatesForGameType, PLAY_TEMPLATES } from '../utils/formations'
import { DEFAULT_THEME_ID, PLAY_THEMES } from '../utils/themes'
import { DEFAULT_FIELD_ZONE, defaultPlayPerspective, FIELD_ZONE_LABELS, FIELD_ZONES, fieldWindowForPlay, fieldZoneForCategory, fieldZoneOptionDisabled, fitMarkersToWindow, KICKING_PLAY_CATEGORIES, PLAY_PERSPECTIVES } from '../utils/playGeometry'
import { DialogCloseButton } from './DialogCloseButton'
import { PlayFieldView } from './PlayFieldView'
import { FIELD_DECORATIONS, FIELD_ORIENTATIONS, PLAY_CATEGORIES, PLAYER_LABEL_OPTIONS, SPECIAL_TEAMS_PLAY_CATEGORIES } from '../utils/playDialogOptions'

const DEFAULT_FIELD_DECORATION = FIELD_DECORATIONS[2]
const DEFAULT_PLAYER_LABEL_OPTION = PLAYER_LABEL_OPTIONS[0]
const DEFAULT_PLAY_NAME = 'New Play'

// Normalize and de-duplicate optional play-name suggestions.
function suggestionValues(values = []) {
  return [...new Set(values.filter((value) => typeof value === 'string').map((value) => value.trim()).filter(Boolean))]
}

function templateFormation(template) {
  return template?.offenseFormation || template?.formationFamily
}

/** Configure a play's identity and field appearance before creating it. */
export function NewPlayDialog({
  open,
  titleLabel,
  titleIcon: TitleIcon,
  onCancel,
  onCreate,
  initialName = '',
  defaultGameType = DEFAULT_GAME_TYPE,
  defaultTheme = DEFAULT_THEME_ID,
  defaultFieldOrientation = FIELD_ORIENTATIONS[0],
  defaultPerspective = PLAY_PERSPECTIVES[0],
  categoryOptions = PLAY_CATEGORIES,
  showPlayerLabelOptions = true,
  suggestionLists = {},
  suggestionCategory,
}) {
  const [step, setStep] = useState(1)
  const [name, setName] = useState(initialName)
  const [gameType, setGameType] = useState(defaultGameType)
  const [templateId, setTemplateId] = useState('')
  const [category, setCategory] = useState('')
  const [fieldDecoration, setFieldDecoration] = useState(DEFAULT_FIELD_DECORATION)
  const [playerLabelOption, setPlayerLabelOption] = useState(DEFAULT_PLAYER_LABEL_OPTION)
  const [fieldZone, setFieldZone] = useState(DEFAULT_FIELD_ZONE)
  const [fieldOrientation, setFieldOrientation] = useState(defaultFieldOrientation)
  const [themeId, setThemeId] = useState(defaultTheme)
  const offenseFormations = suggestionValues(suggestionLists.offFormation)
  const offensePlays = suggestionValues(suggestionLists.offPlay)
  const defenseFronts = suggestionValues(suggestionLists.defFront)
  const defenseStunts = suggestionValues(suggestionLists.defStunt)
  const defenseCoverages = suggestionValues(suggestionLists.defCoverage)
  const trimmedName = name.trim()
  const exactFormation = offenseFormations.find((formation) => formation.toLowerCase() === trimmedName.toLowerCase())
  const prefixedFormation = [...offenseFormations].sort((left, right) => right.length - left.length).find((formation) => trimmedName.toLowerCase().startsWith(`${formation.toLowerCase()} `))
  const formationPrefix = exactFormation || prefixedFormation || (/\s$/.test(name) ? trimmedName : '')
  const isCompleteOffensePlay = offenseFormations.some((formation) => offensePlays.some((play) => `${formation} ${play}`.toLowerCase() === trimmedName.toLowerCase()))
  const normalizedName = trimmedName.toLowerCase()
  const configuredFront = [...defenseFronts].sort((left, right) => right.length - left.length).find((front) => normalizedName === front.toLowerCase() || normalizedName.startsWith(`${front.toLowerCase()} `))
  const hasPartialConfiguredFront = !configuredFront && defenseFronts.some((front) => front.toLowerCase().startsWith(`${normalizedName} `))
  const manualFront = !configuredFront && !hasPartialConfiguredFront && /\s/.test(name) ? trimmedName.split(/\s+/)[0] : ''
  const defenseFront = configuredFront || manualFront
  const frontText = defenseFront ? name.slice(0, defenseFront.length).trim() : ''
  const afterFront = defenseFront ? name.slice(frontText.length).trimStart() : ''
  const normalizedAfterFront = afterFront.trim().toLowerCase()
  const configuredStunt = [...defenseStunts].sort((left, right) => right.length - left.length).find((stunt) => normalizedAfterFront === stunt.toLowerCase() || normalizedAfterFront.startsWith(`${stunt.toLowerCase()} `))
  const manuallyCompletedStunt = !configuredStunt && afterFront && /\s$/.test(name) ? afterFront.trim() : ''
  const defenseStunt = configuredStunt || manuallyCompletedStunt
  const stuntText = defenseStunt ? afterFront.slice(0, defenseStunt.length).trim() : ''
  const isCompleteDefensePlay = defenseFronts.some((front) => defenseStunts.some((stunt) => defenseCoverages.some((coverage) => `${front} ${stunt} ${coverage}`.toLowerCase() === normalizedName)))
  const nameSuggestions = suggestionCategory === 'Offense'
    ? isCompleteOffensePlay ? []
      : formationPrefix
        ? offensePlays.map((play) => `${formationPrefix} ${play}`).filter((suggestion) => suggestion.toLowerCase().startsWith(name.toLowerCase()))
        : offenseFormations.filter((formation) => formation.toLowerCase().startsWith(trimmedName.toLowerCase()))
    : suggestionCategory === 'Defense'
      ? isCompleteDefensePlay ? []
        : !defenseFront || hasPartialConfiguredFront
          ? defenseFronts.filter((front) => front.toLowerCase().startsWith(trimmedName.toLowerCase()))
          : !defenseStunt
            ? defenseStunts.map((stunt) => `${frontText} ${stunt}`).filter((suggestion) => suggestion.toLowerCase().startsWith(name.toLowerCase()))
            : defenseCoverages.map((coverage) => `${frontText} ${stuntText} ${coverage}`).filter((suggestion) => suggestion.toLowerCase().startsWith(name.toLowerCase()))
      : []
  const perspective = SPECIAL_TEAMS_PLAY_CATEGORIES.includes(category) ? defaultPlayPerspective(category) : defaultPerspective
  const availableTemplates = getTemplatesForGameType(gameType, category)
  const availableFormations = [...new Map(availableTemplates.map((option) => [templateFormation(option), {
    value: templateFormation(option),
    label: option.offenseFormationLabel || option.formationFamilyLabel,
  }])).values()]
  const template = availableTemplates.find((option) => option.id === templateId)
  const defenseTemplates = availableTemplates.filter((option) => templateFormation(option) === templateFormation(template))
  const previewMarkers = template
    ? applyPlayerLabelOption(fitMarkersToWindow(buildMarkersFromTemplate(template), fieldWindowForPlay({ category, fieldZone, fieldOrientation })), playerLabelOption).map((marker) =>
        perspective === PLAY_PERSPECTIVES[1] ? { ...marker, x: 100 - marker.x, y: 100 - marker.y } : marker,
      )
    : []
  const previewPlay = {
    name,
    gameType,
    template: templateId,
    category,
    fieldDecoration,
    fieldOrientation,
    fieldZone,
    theme: themeId,
    perspective,
    markers: previewMarkers,
    drawings: [],
    textAnnotations: [],
    zones: [],
  }

  if (!open) return null

  // Validate setup first, then submit and reset the wizard to its initial state.
  function handleSubmit(event) {
    event.preventDefault()
    if (step === 1) {
      if (!category || !gameType || !template) return
      setStep(2)
      return
    }
    const trimmed = name.trim()
    if (!trimmed) return
    onCreate(trimmed, gameType, templateId, themeId, category, fieldDecoration, fieldOrientation, fieldZone, playerLabelOption, perspective)
    setStep(1)
    setName(initialName)
    setGameType(defaultGameType)
    setTemplateId('')
    setCategory('')
    setFieldDecoration(DEFAULT_FIELD_DECORATION)
    setPlayerLabelOption(DEFAULT_PLAYER_LABEL_OPTION)
    setFieldZone(DEFAULT_FIELD_ZONE)
    setFieldOrientation(defaultFieldOrientation)
    setThemeId(defaultTheme)
  }

  // Reset local wizard state before notifying the caller that the dialog closed.
  function handleCancel() {
    setStep(1)
    setName(initialName)
    setGameType(defaultGameType)
    setTemplateId('')
    setCategory('')
    setFieldDecoration(DEFAULT_FIELD_DECORATION)
    setPlayerLabelOption(DEFAULT_PLAYER_LABEL_OPTION)
    setFieldZone(DEFAULT_FIELD_ZONE)
    setFieldOrientation(defaultFieldOrientation)
    setThemeId(defaultTheme)
    onCancel()
  }

  return (
    <div className="dialog-overlay" onClick={handleCancel}>
      <form
        className="dialog-panel new-play-dialog"
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h2>
          {TitleIcon && <TitleIcon size={26} strokeWidth={1.8} aria-hidden="true" />}
          {titleLabel}
        </h2>
        <DialogCloseButton onClick={handleCancel} />
        <div className="new-play-steps" aria-label={`Step ${step} of 2`}>
          <span className={step === 1 ? 'active' : 'complete'}>
            <b>1</b> Play setup
          </span>
          <span className={step === 2 ? 'active' : ''}>
            <b>2</b> Appearance
          </span>
        </div>
        <div className="new-play-wizard-body">
          <div className="new-play-fields">
            {step === 1 ? (
              <>
                <label className="dialog-field">
                  <span>Name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoFocus
                    required
                    list={nameSuggestions.length ? 'new-play-name-suggestions' : undefined}
                  />
                  {nameSuggestions.length > 0 && (
                    <datalist id="new-play-name-suggestions">
                      {nameSuggestions.map((suggestion) => (
                        <option key={suggestion} value={suggestion} />
                      ))}
                    </datalist>
                  )}
                </label>
                <label className="dialog-field">
                  <span>Category</span>
                  <select
                    value={category}
                    required
                    onChange={(event) => {
                      const nextCategory = event.target.value
                      setCategory(nextCategory)
                      setFieldZone((current) => fieldZoneForCategory(nextCategory, current))
                      setTemplateId(getTemplatesForGameType(gameType, nextCategory)[0]?.id || '')
                    }}
                  >
                    <option value="">Select category</option>
                    {categoryOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dialog-field">
                  <span>Game Type</span>
                  <select
                    value={gameType}
                    required
                    onChange={(event) => {
                      const nextGameType = event.target.value
                      setGameType(nextGameType)
                      setTemplateId(getTemplatesForGameType(nextGameType, category)[0]?.id || '')
                    }}
                  >
                    <option value="">Select game type</option>
                    {Object.keys(PLAY_TEMPLATES).map((option) => (
                      <option key={option} value={option}>
                        {gameTypeLabel(option)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dialog-field">
                  <span>Formation</span>
                  <select
                    value={templateFormation(template) || ''}
                    required
                    disabled={!category || !gameType || availableTemplates.length === 0}
                    onChange={(event) => {
                      const formations = availableTemplates.filter(
                        (option) => templateFormation(option) === event.target.value,
                      )
                      setTemplateId(
                        (
                          formations.find(
                            (option) => option.defenseFront === template?.defenseFront,
                          ) || formations[0]
                        )?.id || '',
                      )
                    }}
                  >
                    <option value="">Select formation</option>
                    {availableFormations.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dialog-field">
                  <span>Front</span>
                  <select
                    value={template?.defenseFront || ''}
                    required={Boolean(template?.defenseFront)}
                    disabled={!template?.defenseFront}
                    onChange={(event) =>
                      setTemplateId(
                        defenseTemplates.find((option) => option.defenseFront === event.target.value)
                          ?.id || '',
                      )
                    }
                  >
                    {!template?.defenseFront && (
                      <option value="">{template ? 'Default Front' : 'Select front'}</option>
                    )}
                    {defenseTemplates
                      .filter((option) => option.defenseFront)
                      .map((option) => (
                        <option key={option.defenseFront} value={option.defenseFront}>
                          {option.defenseFrontLabel}
                        </option>
                      ))}
                  </select>
                </label>
                {showPlayerLabelOptions && (
                  <label className="dialog-field">
                    <span>Player Labels</span>
                    <select
                      value={playerLabelOption}
                      onChange={(event) => setPlayerLabelOption(event.target.value)}
                    >
                      {PLAYER_LABEL_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            ) : (
              <>
                <label className="dialog-field">
                  <span>Field Decoration</span>
                  <select
                    value={fieldDecoration}
                    onChange={(event) => setFieldDecoration(event.target.value)}
                  >
                    {FIELD_DECORATIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dialog-field">
                  <span>Field Zone</span>
                  <select
                    value={KICKING_PLAY_CATEGORIES.includes(category) ? '' : fieldZone}
                    disabled={KICKING_PLAY_CATEGORIES.includes(category)}
                    onChange={(event) => setFieldZone(event.target.value)}
                  >
                    {KICKING_PLAY_CATEGORIES.includes(category) && (
                      <option value="">Kickoff/Punt</option>
                    )}
                    {FIELD_ZONES.map((option) => (
                      <option
                        key={option}
                        value={option}
                        disabled={fieldZoneOptionDisabled(category, option)}
                      >
                        {FIELD_ZONE_LABELS[option]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dialog-field">
                  <span>Field Orientation</span>
                  <select
                    value={fieldOrientation}
                    onChange={(event) => setFieldOrientation(event.target.value)}
                  >
                    {FIELD_ORIENTATIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="dialog-field">
                  <span>Theme</span>
                  <select value={themeId} onChange={(event) => setThemeId(event.target.value)}>
                    {PLAY_THEMES.map((theme) => (
                      <option key={theme.id} value={theme.id}>
                        {theme.label}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </div>
          <div className="new-play-preview-column">
            <h3 className="new-play-preview-heading">Live Preview</h3>
            <aside className="new-play-preview" aria-label="Play preview">
              <span className="new-play-preview-name">{name.trim() || DEFAULT_PLAY_NAME}</span>
              <PlayFieldView play={previewPlay} className="new-play-preview-field" />
            </aside>
          </div>
        </div>
        <div className="dialog-actions new-play-actions">
          <button type="button" className="dialog-cancel secondary-button" onClick={handleCancel}>
            Cancel
          </button>
          {step === 2 && (
            <button
              type="button"
              className="dialog-cancel secondary-button"
              onClick={() => setStep(1)}
            >
              Back
            </button>
          )}
          <button type="submit" className="dialog-create primary-button">
            {step === 1 ? 'Next' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  )
}
