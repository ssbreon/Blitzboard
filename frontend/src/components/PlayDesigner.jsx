/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DialogCloseButton } from './DialogCloseButton'
import { ErrorDialog } from './ErrorDialog'
import { ArrowRightLeft, Check, ChevronDown, Circle, ClipboardList, ExternalLink, FlipHorizontal2, FlipVertical2, LayoutGrid, Pencil, Play, Plus, Printer, RotateCcw, Undo2, X } from 'lucide-react'
import { api as defaultApi } from '../api'
import { PlayDiagramIcon } from './PlayDiagramIcon'
import { FIELD_DECORATIONS, FIELD_ORIENTATIONS, playCategoriesForCollection } from '../utils/playDialogOptions'
import { PrintPreviewDialog } from './PrintPreviewDialog'
import { PlayerAssignments } from './PlayerAssignments'
import { ScoutingTendencies } from './ScoutingTendencies'
import { SimulatorViewer } from './SimulatorViewer'
import { DeleteConfirmationDialog } from './DeleteConfirmationDialog'
import { findPlayTemplate, DEFAULT_GAME_TYPE, DEFAULT_PLAY_TEMPLATE, getTemplatesForGameType, PLAY_TEMPLATES, buildMarkersFromTemplate } from '../utils/formations'
import { PLAY_THEMES, getTheme, normalizeThemeId } from '../utils/themes'
import { assignmentTeam, updatePlayerAlignment, updatePlayerAssignment, updatePlayerSimulatorRules } from '../utils/playerAssignments'
import {
  BLITZ_FIRST_SEGMENT_DASH,
  DEFAULT_PLAY_PERSPECTIVE,
  DRAWING_TOOLS,
  FIELD_ZONE_LABELS,
  FIELD_ZONES,
  PLAY_PERSPECTIVES,
  TBAR_THICKNESS_PX,
  arrowCapPoints,
  drawingAnchor as resolveDrawingAnchor,
  drawingIdsWithDependents,
  decorationPreviewVars,
  endZoneBandsForWindow,
  goalLinePositionsForWindow,
  fieldWindowForPlay,
  fieldWindowStyle,
  fieldZoneForCategory,
  fieldZoneOptionDisabled,
  fitMarkersToWindow,
  fixedSizeEllipse,
  flattenDrawings,
  hashMarkXPositions,
  hashMarkYPositionsForWindow,
  KICKING_PLAY_CATEGORIES,
  markerStyleVars,
  normalizeDrawings,
  normalizeTextAnnotations,
  normalizeZones,
  motionPathPoints,
  pathData,
  removeDrawingDependents,
  tbarCapPoints,
  textAnnotationStyle,
  textAnnotationWidth,
  toolColor as resolveToolColor,
  toolDash as resolveToolDash,
  yardNumberXPositions,
  yardNumbersForWindow,
  DEFAULT_ZONE_FILL,
  MIN_ZONE_SIZE,
  ZONE_FILLS,
  ZONE_SHAPES,
  zoneBoxStyle,
  zoneFillColor,
} from '../utils/playGeometry'
import { adjustmentDesign, gameTypeLabel } from './play-designer/playDesignerUtils'
import { usePlayDesignerDraft } from './play-designer/usePlayDesignerDraft'
import { usePlayDesignerSlides } from './play-designer/usePlayDesignerSlides'

const TOOL_ICONS = {
  select: <path fill="currentColor" d="M6 3v18l4.6-4.6L13.2 21l2.6-1.4-2.6-4.6L18 13.4z" />,
  block: <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" d="M5 19 15 9M11 5l8 8" />,
  dtb: <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <path strokeDasharray="1 3" d="M5 19 15 9" />
    <path d="M11 5l8 8" />
  </g>,
  route: <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <path d="M5 19 19 5" />
    <path d="M13 5h6v6" />
  </g>,
  blitz: <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <path strokeDasharray="4 3" d="M5 19 19 5" />
    <path d="M13 5h6v6" />
  </g>,
  coverage: <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
    <path strokeDasharray="1 3" d="M5 19 19 5" />
    <path d="M13 5h6v6" />
  </g>,
  motion: <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" d="M3 12 7 8l4 8 4-8 6 4" />,
}

const PLAYER_COLORS = ['#ffffff', '#1d4ed8', '#b91c1c', '#15803d', '#ef9a00', '#7c3aed', '#374151']
// Render the rectangle-shaped player icon at the requested size.
const RectanglePlayerIcon = ({ size = 16, ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...props}
  >
    <rect width="20" height="19" x="1" y="4" rx="2" />
  </svg>
)
const PLAYER_SHAPES = [
  { id: 'circle', label: 'Circle', Icon: Circle },
  { id: 'rectangle', label: 'Rectangle', Icon: RectanglePlayerIcon },
]
const TEXT_FONT_SIZES = [12, 14, 16, 20, 24, 32]
const TEXT_STYLE_TOGGLES = [
  { id: 'bold', label: 'Bold', glyph: 'B' },
  { id: 'italic', label: 'Italic', glyph: 'I' },
  { id: 'underline', label: 'Underline', glyph: 'U' },
  { id: 'box', label: 'Box', glyph: 'Box' },
]
const PLAYER_DECORATIONS = [
  { id: 'solid', label: 'Solid' },
  { id: 'half-left', label: 'Left half' },
  { id: 'half-right', label: 'Right half' },
  { id: 'vertical-line', label: 'Vertical line' },
]
const MAX_ADJUSTMENT_SLIDES = 3
const MOTION_CAP_RADIUS_PX = 3.5
const PATH_ANCHOR_TOOLS = new Set(DRAWING_TOOLS.map((tool) => tool.id).filter((id) => !['select', 'dtb', 'line'].includes(id)))
const BLOCK_ANCHOR_TOOLS = new Set(['dtb', 'route', 'blitz', 'coverage'])
const MOTION_CAP_ANCHOR_TOOLS = new Set(DRAWING_TOOLS.map((tool) => tool.id).filter((id) => !['select', 'motion'].includes(id)))
const ACTIVE_TOOL_HINTS = {
  block: 'Anchor to player or motion',
  dtb: 'Anchor to existing block end',
  route: 'Anchor to player or motion',
  blitz: 'Anchor to player or motion',
  coverage: 'Anchor to player or motion',
  motion: 'Anchor to player',
  text: 'Click on field to add',
  zone: 'Click on field to add',
  line: 'Click on field to start',
}

const ZONE_HANDLES = [
  { id: 'nw', left: 0, top: 0 },
  { id: 'n', left: 50, top: 0 },
  { id: 'ne', left: 100, top: 0 },
  { id: 'e', left: 100, top: 50 },
  { id: 'se', left: 100, top: 100 },
  { id: 's', left: 50, top: 100 },
  { id: 'sw', left: 0, top: 100 },
  { id: 'w', left: 0, top: 50 },
]

// Render and manage the interactive play-designing workspace.
export function PlayDesigner({
  record,
  api = defaultApi,
  readOnly = false,
  canDelete = true,
  onGuardChange,
  onNameSaved,
  onNameApplied,
  breadcrumbSettingsTarget,
  parentSettingsBreadcrumbTarget,
  parentSettingsLabel,
  onEditParentSettings,
}) {
  const textAppearanceRef = useRef(null)
  const drawingMaskId = useId()
  const assignmentsId = `${drawingMaskId}-assignments`
  const scoutingTendenciesId = `${drawingMaskId}-scouting-tendencies`
  const toolsMenuId = `${drawingMaskId}-tools`
  const [assignmentsOpen, setAssignmentsOpen] = useState(false)
  const [assignmentsUndocked, setAssignmentsUndocked] = useState(false)
  const [simulatorOpen, setSimulatorOpen] = useState(false)
  const [simulatorTitle, setSimulatorTitle] = useState('')
  const assignmentsRef = useRef(null)
  const assignmentsAnchorRef = useRef(null)
  const [scoutingTendenciesOpen, setScoutingTendenciesOpen] = useState(false)
  const [scoutingTendenciesUndocked, setScoutingTendenciesUndocked] = useState(false)
  const scoutingTendenciesRef = useRef(null)
  const scoutingTendenciesAnchorRef = useRef(null)
  const categoryOptions = playCategoriesForCollection(record.parentCategory)
  const initialTemplate = findPlayTemplate(record.template)
  const initialGameType = record.gameType || initialTemplate?.gameType || DEFAULT_GAME_TYPE
  const initialTemplateId = initialTemplate?.id || getTemplatesForGameType(initialGameType)[0]?.id || DEFAULT_PLAY_TEMPLATE.id
  const initialCategory = record.category || categoryOptions[0]
  const initialFieldDecoration = record.fieldDecoration || FIELD_DECORATIONS[0]
  const initialFieldOrientation = record.fieldOrientation || FIELD_ORIENTATIONS[0]
  const initialFieldZone = fieldZoneForCategory(initialCategory, record.fieldZone)
  const initialPerspective = record.perspective || DEFAULT_PLAY_PERSPECTIVE
  const initialTheme = normalizeThemeId(record.initialTheme)
  const initialScoutingTendencies = Array.isArray(record.initialScoutingTendencies) ? record.initialScoutingTendencies : []
  const [name, setName] = useState(record.name)
  const [error, setError] = useState(null)
  const [markers, setMarkers] = useState(record.initialMarkers || [])
  const [drawings, setDrawings] = useState(normalizeDrawings(record.initialDrawings))
  const [textAnnotations, setTextAnnotations] = useState(normalizeTextAnnotations(record.initialTextAnnotations))
  const [zones, setZones] = useState(normalizeZones(record.initialZones))
  const [gameType, setGameType] = useState(initialGameType)
  const [templateId, setTemplateId] = useState(initialTemplateId)
  const [category, setCategory] = useState(initialCategory)
  const [fieldDecoration, setFieldDecoration] = useState(initialFieldDecoration)
  const [fieldOrientation, setFieldOrientation] = useState(initialFieldOrientation)
  const [fieldZone, setFieldZone] = useState(initialFieldZone)
  const [perspective, setPerspective] = useState(initialPerspective)
  const [theme, setTheme] = useState(initialTheme)
  const [scoutingTendencies, setScoutingTendencies] = useState(initialScoutingTendencies)
  const [savedScoutingTendencies, setSavedScoutingTendencies] = useState(initialScoutingTendencies)
  const showAssignments = true
  const [selectedId, setSelectedId] = useState(null)
  const [selectedDrawing, setSelectedDrawing] = useState(null)
  const [pathDrag, setPathDrag] = useState(null)
  const [selectedTextId, setSelectedTextId] = useState(null)
  const [selectedZoneId, setSelectedZoneId] = useState(null)
  const [zoneDrag, setZoneDrag] = useState(null)
  const [hoveredBlockCapId, setHoveredBlockCapId] = useState(null)
  const [shiftKeyDown, setShiftKeyDown] = useState(false)
  const [dragId, setDragId] = useState(null)
  const [alignmentGuides, setAlignmentGuides] = useState([])
  const [multiSelectedIds, setMultiSelectedIds] = useState([])
  const [groupDrag, setGroupDrag] = useState(null)
  const [marquee, setMarquee] = useState(null)
  const suppressFieldClickRef = useRef(false)
  const [dragTextId, setDragTextId] = useState(null)
  const [dragTextOffset, setDragTextOffset] = useState(null)
  const [activeTool, setActiveTool] = useState('select')
  const [activeChain, setActiveChain] = useState(null)
  const [cursorPos, setCursorPos] = useState(null)
  const [drawHistory, setDrawHistory] = useState([])
  const [redoHistory, setRedoHistory] = useState([])
  const [editingTextId, setEditingTextId] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [draftName, setDraftName] = useState(name)
  const [printOpen, setPrintOpen] = useState(false)
  const [draftTemplateId, setDraftTemplateId] = useState(initialTemplateId)
  const [draftGameType, setDraftGameType] = useState(initialGameType)
  const [draftCategory, setDraftCategory] = useState(initialCategory)
  const settingsTemplates = getTemplatesForGameType(draftGameType, draftCategory)
  const settingsTemplateIds = new Set(settingsTemplates.map((template) => template.id))
  // Keep the menu groups limited to templates valid for the current draft selection.
  const settingsTemplateGroups = Object.entries(PLAY_TEMPLATES[draftGameType] || {}).map(([family, templates]) => [
    family,
    templates.filter((template) => settingsTemplateIds.has(template.id)),
  ]).filter(([, templates]) => templates.length > 0)
  const [savedName, setSavedName] = useState(record.name)
  const [savedMarkers, setSavedMarkers] = useState(record.initialMarkers || [])
  const [savedDrawings, setSavedDrawings] = useState(normalizeDrawings(record.initialDrawings))
  const [savedTextAnnotations, setSavedTextAnnotations] = useState(normalizeTextAnnotations(record.initialTextAnnotations))
  const [savedZones, setSavedZones] = useState(normalizeZones(record.initialZones))
  const [savedTemplateId, setSavedTemplateId] = useState(initialTemplateId)
  const [savedGameType, setSavedGameType] = useState(initialGameType)
  const [savedCategory, setSavedCategory] = useState(initialCategory)
  const [savedFieldDecoration, setSavedFieldDecoration] = useState(initialFieldDecoration)
  const [savedFieldOrientation, setSavedFieldOrientation] = useState(initialFieldOrientation)
  const [savedFieldZone, setSavedFieldZone] = useState(initialFieldZone)
  const [savedPerspective, setSavedPerspective] = useState(initialPerspective)
  const [savedTheme, setSavedTheme] = useState(initialTheme)
  const {
    slides,
    setSlides,
    slidesLoadError,
    slideDraftTitles,
    setSlideDraftTitles,
    slidesLoading,
  } = usePlayDesignerSlides({ record, api, setError })
  const [activeSlideId, setActiveSlideId] = useState(null)
  const [activeSlideTitle, setActiveSlideTitle] = useState('')
  const [editingSlideId, setEditingSlideId] = useState(null)
  const [adjustmentTitleDraft, setAdjustmentTitleDraft] = useState('')
  const [playerAnimation, setPlayerAnimation] = useState(null)
  const [removingSlideId, setRemovingSlideId] = useState(null)
  const [slideToDelete, setSlideToDelete] = useState(null)
  const fieldRef = useRef(null)
  const menuRef = useRef(null)
  const toolsButtonRef = useRef(null)
  const layoutButtonRef = useRef(null)
  const layoutDropdownRef = useRef(null)
  const actionsButtonRef = useRef(null)
  const actionsDropdownRef = useRef(null)
  const [layoutPosition, setLayoutPosition] = useState(null)
  const [actionsPosition, setActionsPosition] = useState(null)
  const animationFrameRef = useRef(null)
  const [fieldPxSize, setFieldPxSize] = useState({ width: 100, height: 100, fontSize: null, fontFamily: null })
  const activeTheme = getTheme(theme)
  const themeClass = activeTheme.fieldClass ? ` ${activeTheme.fieldClass}` : ''
  const fieldDecorationClass = fieldDecoration === FIELD_DECORATIONS[0] ? ' no-field-decoration' : ''
  const hashXPositions = hashMarkXPositions(fieldOrientation)
  const showHashMarks = fieldDecoration !== FIELD_DECORATIONS[0]
  const showYardNumbers = fieldDecoration === FIELD_DECORATIONS[2]
  const fieldWindow = fieldWindowForPlay({ category, fieldZone, fieldOrientation }, perspective)
  const hashYPositions = hashMarkYPositionsForWindow(fieldWindow, perspective)
  const yardNumbers = showYardNumbers ? yardNumbersForWindow(fieldWindow, perspective) : []
  const yardNumberX = yardNumberXPositions(fieldOrientation)
  const endZoneBands = showYardNumbers ? endZoneBandsForWindow(fieldWindow, perspective) : []
  const goalLinePositions = showYardNumbers ? goalLinePositionsForWindow(fieldWindow, perspective) : []
  const losPercent = fieldWindow.losPercent

  useEffect(() => {
    const el = fieldRef.current
    if (!el) return
    // Keep pixel-sized drawing caps and alignment calculations in sync with the responsive field.
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      const computed = getComputedStyle(el)
      if (width > 0 && height > 0) setFieldPxSize({ width, height, fontSize: computed.fontSize, fontFamily: computed.fontFamily })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => {
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current)
  }, [])

  useEffect(() => {
    if (!layoutOpen && !menuOpen) return undefined

    // Keep each fixed-position dropdown aligned with its trigger and inside the viewport.
    function dropdownPosition(button, dropdown, fallbackWidth) {
      const buttonRect = button?.getBoundingClientRect()
      const dropdownRect = dropdown?.getBoundingClientRect()
      if (!buttonRect) return

      const viewportWidth = window.innerWidth
      const margin = 12
      const width = dropdownRect?.width || Math.min(fallbackWidth, viewportWidth - 32)
      const preferredLeft = buttonRect.right - width
      const left = Math.min(Math.max(margin, preferredLeft), viewportWidth - margin - width)
      const top = buttonRect.bottom + 8

      return { left, top }
    }

    // Recalculate both open menus after scrolling or resizing the viewport.
    function updateDropdownPositions() {
      if (layoutOpen) setLayoutPosition(dropdownPosition(layoutButtonRef.current, layoutDropdownRef.current, 900))
      if (menuOpen) setActionsPosition(dropdownPosition(actionsButtonRef.current, actionsDropdownRef.current, 440))
    }

    updateDropdownPositions()
    window.addEventListener('resize', updateDropdownPositions)
    window.addEventListener('scroll', updateDropdownPositions, true)
    return () => {
      window.removeEventListener('resize', updateDropdownPositions)
      window.removeEventListener('scroll', updateDropdownPositions, true)
    }
  }, [layoutOpen, menuOpen])

  useEffect(() => {
    // Close both menus when a pointer press lands outside their shared container.
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false)
        setLayoutOpen(false)
        setToolsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    // A lost focus or hidden tab must not leave Shift-based selection locked on.
    const handleWindowKeyDown = (event) => {
      if (event.key === 'Shift' || event.shiftKey) setShiftKeyDown(true)
    }
    const handleWindowKeyUp = (event) => {
      if (event.key === 'Shift' || !event.shiftKey) setShiftKeyDown(false)
    }
    const handleWindowBlur = () => setShiftKeyDown(false)
    const handleVisibilityChange = () => {
      if (document.hidden) setShiftKeyDown(false)
    }
    window.addEventListener('keydown', handleWindowKeyDown)
    window.addEventListener('keyup', handleWindowKeyUp)
    window.addEventListener('blur', handleWindowBlur)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown)
      window.removeEventListener('keyup', handleWindowKeyUp)
      window.removeEventListener('blur', handleWindowBlur)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const activeSlide = slides.find((slide) => slide.id === activeSlideId)
  const savedBaseDesign = {
    markers: savedMarkers,
    drawings: savedDrawings,
    textAnnotations: savedTextAnnotations,
    zones: savedZones,
    templateId: savedTemplateId,
    category: savedCategory,
    fieldDecoration: savedFieldDecoration,
    fieldOrientation: savedFieldOrientation,
    fieldZone: savedFieldZone,
    perspective: savedPerspective,
    theme: savedTheme,
    showAssignments: true,
  }
  const savedActiveDesign = activeSlide ? adjustmentDesign(activeSlide, savedBaseDesign) : savedBaseDesign
  const currentDesign = {
    markers,
    drawings,
    textAnnotations,
    zones,
    templateId,
    category,
    fieldDecoration,
    fieldOrientation,
    fieldZone,
    perspective,
    theme,
    showAssignments,
  }
  // Compare nested design data here; the active name or slide title is checked separately below.
  const designIsDirty = Object.keys(currentDesign).some(
    (key) => JSON.stringify(currentDesign[key]) !== JSON.stringify(savedActiveDesign[key]),
  )
  const scoutingTendenciesDirty = record.kind === 'scoutPlay' && JSON.stringify(scoutingTendencies) !== JSON.stringify(savedScoutingTendencies)
  const isDirty = activeSlideId
    ? designIsDirty || activeSlideTitle !== (activeSlide?.title || 'Adjustment') || scoutingTendenciesDirty
    : name !== savedName || gameType !== savedGameType || designIsDirty || scoutingTendenciesDirty

  const {
    saving,
    setSaving,
    slideDraftsRef,
    handleSave,
  } = usePlayDesignerDraft({
    record,
    api,
    readOnly,
    settingsOpen,
    isDirty,
    currentDesign,
    name,
    gameType,
    scoutingTendencies,
    scoutingTendenciesDirty,
    activeSlideId,
    activeSlideTitle,
    activeSlide,
    slides,
    savedBaseDesign,
    savedName,
    onGuardChange,
    onNameSaved,
    onBaseSaved: ({ name: savedNameValue, design, gameType: savedGameTypeValue, scoutingTendencies: savedTendencies }) => {
      setSavedName(savedNameValue)
      setSavedMarkers(design.markers)
      setSavedDrawings(design.drawings)
      setSavedTextAnnotations(design.textAnnotations)
      setSavedZones(design.zones)
      setSavedTemplateId(design.templateId)
      setSavedGameType(savedGameTypeValue)
      setSavedCategory(design.category)
      setSavedFieldDecoration(design.fieldDecoration)
      setSavedFieldOrientation(design.fieldOrientation)
      setSavedFieldZone(design.fieldZone)
      setSavedPerspective(design.perspective)
      setSavedTheme(design.theme)
      if (record.kind === 'scoutPlay') setSavedScoutingTendencies(savedTendencies)
    },
    onSlideSaved: (slideId, updated, title) => {
      setSlides((current) => current.map((slide) => slide.id === slideId ? { ...slide, ...updated } : slide))
      setActiveSlideTitle(title)
      setSlideDraftTitles((current) => ({ ...current, [slideId]: title }))
    },
    onScoutingTendenciesSaved: setSavedScoutingTendencies,
    setError,
  })

  const canUndoDrawing =
    drawHistory.some((entry) => (drawings[entry.type] || []).some((drawing) => drawing.id === entry.id))
  const canRedoDrawing = redoHistory.length > 0

  // Snapshot the active design and its current name or adjustment title.
  function captureCurrentDraft() {
    return { ...currentDesign, name, title: activeSlideTitle }
  }

  // Apply a design and clear transient selection, tool, and history state.
  function restoreDesign(design) {
    setMarkers(design.markers)
    setDrawings(normalizeDrawings(design.drawings))
    setTextAnnotations(normalizeTextAnnotations(design.textAnnotations))
    setZones(normalizeZones(design.zones))
    setTemplateId(design.templateId)
    setCategory(design.category)
    setFieldDecoration(design.fieldDecoration)
    setFieldOrientation(design.fieldOrientation)
    setFieldZone(fieldZoneForCategory(design.category, design.fieldZone))
    setPerspective(design.perspective)
    setTheme(design.theme)
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedDrawing(null)
    setSelectedTextId(null)
    setSelectedZoneId(null)
    setEditingTextId(null)
    setActiveTool('select')
    setHoveredBlockCapId(null)
    setActiveChain(null)
    setCursorPos(null)
    setDrawHistory([])
    setRedoHistory([])
  }

  // Preserve the outgoing draft and load the selected base play or adjustment.
  function activateSlide(slideId) {
    if (slideId === activeSlideId) return
    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current)
    animationFrameRef.current = null
    setPlayerAnimation(null)
    slideDraftsRef.current[activeSlideId || 'base'] = captureCurrentDraft()
    setActiveSlideId(slideId)
    setEditingSlideId(null)
    const slide = slides.find((item) => item.id === slideId)
    const draft = slideDraftsRef.current[slideId || 'base']
    if (draft) {
      restoreDesign(draft)
      if (!slideId) setName(draft.name ?? savedName)
      setActiveSlideTitle(slideId ? draft.title || slide?.title || 'Adjustment' : '')
      if (slideId) setSlideDraftTitles((current) => ({ ...current, [slideId]: draft.title || slide?.title || 'Adjustment' }))
    } else if (slideId && slide) {
      restoreDesign(adjustmentDesign(slide, savedBaseDesign))
      setActiveSlideTitle(slide.title || 'Adjustment')
    } else {
      restoreDesign(savedBaseDesign)
      setName(savedName)
      setActiveSlideTitle('')
    }
  }

  // Switch to an adjustment and animate markers from the base design to it.
  function runAdjustment(slide) {
    const baseDesign = activeSlideId
      ? slideDraftsRef.current.base || savedBaseDesign
      : currentDesign
    const adjustment = slide.id === activeSlideId
      ? { markers }
      : adjustmentDesign(slide, baseDesign)
    activateSlide(slide.id)

    if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current)
    // Only shared markers have a starting position from which they can animate.
    const baseMarkers = new Map((baseDesign.markers || []).map((marker) => [marker.id, marker]))
    const players = Object.fromEntries(
      adjustment.markers.flatMap((marker) => {
        const start = baseMarkers.get(marker.id)
        return start
          ? [[marker.id, { fromX: start.x, fromY: start.y, toX: marker.x, toY: marker.y }]]
          : []
      }),
    )

    if (Object.keys(players).length === 0) {
      animationFrameRef.current = null
      setPlayerAnimation(null)
      return
    }

    const duration = 2400
    let startedAt
    setPlayerAnimation({ players, progress: 0 })
    // Advance marker positions until the adjustment animation completes.
    const animate = (timestamp) => {
      if (startedAt === undefined) startedAt = timestamp
      const progress = Math.min((timestamp - startedAt) / duration, 1)
      setPlayerAnimation({ players, progress })
      if (progress < 1) {
        animationFrameRef.current = requestAnimationFrame(animate)
      } else {
        animationFrameRef.current = null
        setPlayerAnimation(null)
      }
    }
    animationFrameRef.current = requestAnimationFrame(animate)
  }

  // Discard the active draft and restore its last saved design.
  function handleCancel() {
    delete slideDraftsRef.current[activeSlideId || 'base']
    setScoutingTendencies(savedScoutingTendencies)
    if (activeSlideId && activeSlide) {
      restoreDesign(adjustmentDesign(activeSlide, savedBaseDesign))
      setActiveSlideTitle(activeSlide.title || 'Adjustment')
      setSlideDraftTitles((current) => ({ ...current, [activeSlideId]: activeSlide.title || 'Adjustment' }))
    } else {
      restoreDesign(savedBaseDesign)
      setName(savedName)
      onNameApplied?.(savedName, false)
    }
    setError(null)
  }

  // Create an adjustment from the current design and retain the current draft.
  async function handleAddAdjustment() {
    if (readOnly || !['play', 'scoutPlay'].includes(record.kind) || slides.length >= MAX_ADJUSTMENT_SLIDES || slidesLoading || slidesLoadError) return
    setSaving(true)
    setError(null)
    const currentDraft = captureCurrentDraft()
    slideDraftsRef.current[activeSlideId || 'base'] = currentDraft
    try {
      let sequence = 1
      const titles = new Set(slides.map((slide) => slide.title))
      while (titles.has(`Adjustment ${sequence}`)) sequence += 1
      const title = `Adjustment ${sequence}`
      const created = await api.createSlide(record.parentId, record.id, {
        markers,
        drawings,
        textAnnotations,
        zones,
        template: templateId,
        category,
        fieldDecoration,
        fieldOrientation,
        fieldZone,
        perspective,
        theme,
        showAssignments,
        title,
      }, record.kind)
      setSlides((current) => [...current, created])
      setSlideDraftTitles((current) => ({ ...current, [created.id]: created.title || title }))
      setActiveSlideId(created.id)
      setActiveSlideTitle(created.title || title)
      restoreDesign(adjustmentDesign(created, currentDesign))
    } catch (err) {
      setError({ ...err, message: `Unable to add adjustment: ${err.message}` })
    } finally {
      setSaving(false)
    }
  }

  // Delete an adjustment and restore the base draft if it was active.
  async function handleDeleteAdjustment(slide) {
    if (readOnly || !canDelete) return
    setRemovingSlideId(slide.id)
    setError(null)
    try {
      await api.deleteSlide(record.parentId, record.id, slide.id, record.kind)
      setSlides((current) => current.filter((item) => item.id !== slide.id))
      setSlideDraftTitles((current) => {
        const next = { ...current }
        delete next[slide.id]
        return next
      })
      delete slideDraftsRef.current[slide.id]
      if (activeSlideId === slide.id) {
        // The deleted slide is no longer a valid destination, so restore the preserved base draft.
        const baseDraft = slideDraftsRef.current.base
        setActiveSlideId(null)
        setActiveSlideTitle('')
        setEditingSlideId(null)
        restoreDesign(baseDraft || savedBaseDesign)
        setName(baseDraft?.name ?? savedName)
        delete slideDraftsRef.current.base
      }
    } catch (err) {
      setError({ ...err, message: `Unable to delete adjustment: ${err.message}` })
      throw err
    } finally {
      setRemovingSlideId(null)
    }
  }

  // Remove the latest existing drawing and save it with its dependents for redo.
  function undoLastDrawing() {
    const history = [...drawHistory]
    while (history.length > 0) {
      const last = history.pop()
      const drawing = (drawings[last.type] || []).find((item) => item.id === last.id)
      if (drawing) {
        const removedIds = drawingIdsWithDependents(drawings, [last.id])
        const removedDrawings = Object.entries(drawings).flatMap(([type, items]) =>
          items.filter((item) => removedIds.has(item.id)).map((item) => ({ type, drawing: item })),
        )
        setDrawings((current) => {
          return removeDrawingDependents(current, [last.id])
        })
        setRedoHistory((current) => [...current, { entry: last, drawings: removedDrawings }])
        setSelectedDrawing(null)
        break
      }
    }
    setDrawHistory(history)
  }

  // Restore drawings removed by the most recent undo operation.
  function redoLastDrawing() {
    const history = [...redoHistory]
    const action = history.pop()
    if (!action) return
    setDrawings((current) => {
      const next = { ...current }
      for (const { type, drawing } of action.drawings) {
        if (!next[type].some((item) => item.id === drawing.id)) {
          next[type] = [...next[type], drawing]
        }
      }
      return next
    })
    setDrawHistory((current) => [...current, action.entry])
    setRedoHistory(history)
  }

  // Initialize the settings form from the current design before opening it.
  function openSettings() {
    setDraftName(name)
    setDraftGameType(gameType)
    const templates = getTemplatesForGameType(gameType, category)
    setDraftTemplateId(templates.some((template) => template.id === templateId) ? templateId : templates[0]?.id || '')
    setDraftCategory(category)
    setSettingsOpen(true)
  }

  // Replace the field setup with a template and clear existing overlays.
  function applyTemplate(nextTemplateId, nextCategory = category) {
    if (nextTemplateId === templateId) return
    const template = findPlayTemplate(nextTemplateId) || DEFAULT_PLAY_TEMPLATE
    setTemplateId(template.id)
    setMarkers(fitMarkersToWindow(buildMarkersFromTemplate(template), fieldWindowForPlay({ category: nextCategory, fieldZone: fieldZoneForCategory(nextCategory, fieldZone), fieldOrientation })))
    setDrawings(normalizeDrawings())
    setTextAnnotations([])
    setZones([])
    setSelectedZoneId(null)
    setSelectedTextId(null)
    setEditingTextId(null)
    setSelectedId(null)
    setSelectedDrawing(null)
    setActiveChain(null)
    setCursorPos(null)
    setDrawHistory([])
    setRedoHistory([])
  }

  // Validate and apply the pending name, game type, category, and template.
  function handleSettingsSave(event) {
    event.preventDefault()
    if (!draftName.trim() || !settingsTemplateIds.has(draftTemplateId)) return
    if (!activeSlideId) {
      const appliedName = draftName.trim()
      setName(appliedName)
      onNameApplied?.(appliedName, appliedName !== savedName)
    }
    setGameType(draftGameType)
    setCategory(draftCategory)
    setFieldZone((current) => fieldZoneForCategory(draftCategory, current))
    applyTemplate(draftTemplateId, draftCategory)
    setSettingsOpen(false)
  }

  // Activate an adjustment and initialize its rename form.
  function openAdjustmentRename(slide) {
    activateSlide(slide.id)
    setAdjustmentTitleDraft(slideDraftTitles[slide.id] ?? slideDraftsRef.current[slide.id]?.title ?? slide.title ?? 'Adjustment')
    setEditingSlideId(slide.id)
  }

  // Apply the trimmed adjustment title to the active draft.
  function handleAdjustmentRename(event) {
    event.preventDefault()
    const title = adjustmentTitleDraft.trim()
    if (!title || !editingSlideId) return
    setActiveSlideTitle(title)
    setSlideDraftTitles((current) => ({ ...current, [editingSlideId]: title }))
    setEditingSlideId(null)
  }

  // Mirror all field elements across an axis and update vertical perspective.
  function flipPlay(axis) {
    setMarkers((current) =>
      current.map((marker) => (axis === 'horizontal' ? { ...marker, x: 100 - marker.x } : { ...marker, y: 100 - marker.y })),
    )
    setDrawings((current) => {
      const next = {}
      for (const [type, list] of Object.entries(current)) {
        // Origins are absolute field positions; route points are relative offsets.
        next[type] = list.map((drawing) => ({
          ...drawing,
          ...(drawing.origin && {
            origin: axis === 'horizontal'
              ? { x: 100 - drawing.origin.x, y: drawing.origin.y }
              : { x: drawing.origin.x, y: 100 - drawing.origin.y },
          }),
          points: drawing.points.map((point) =>
            axis === 'horizontal' ? { ...point, dx: -point.dx } : { ...point, dy: -point.dy },
          ),
        }))
      }
      return next
    })
    setTextAnnotations((current) =>
      current.map((annotation) =>
        axis === 'horizontal' ? { ...annotation, x: 100 - annotation.x } : { ...annotation, y: 100 - annotation.y },
      ),
    )
    setZones((current) =>
      current.map((zone) => (axis === 'horizontal' ? { ...zone, x: 100 - zone.x } : { ...zone, y: 100 - zone.y })),
    )
    setSelectedZoneId(null)
    if (axis === 'vertical') {
      setPerspective((current) => (current === PLAY_PERSPECTIVES[0] ? PLAY_PERSPECTIVES[1] : PLAY_PERSPECTIVES[0]))
    }
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedDrawing(null)
    setSelectedTextId(null)
    setEditingTextId(null)
    setActiveChain(null)
    setCursorPos(null)
  }

  // Rebuild the current play from its selected template.
  function restartPlay() {
    const template = findPlayTemplate(templateId) || DEFAULT_PLAY_TEMPLATE
    setMarkers(fitMarkersToWindow(buildMarkersFromTemplate(template), fieldWindow))
    setDrawings(normalizeDrawings())
    setTextAnnotations([])
    setZones([])
    setSelectedZoneId(null)
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedDrawing(null)
    setSelectedTextId(null)
    setEditingTextId(null)
    setActiveChain(null)
    setCursorPos(null)
    setDrawHistory([])
    setRedoHistory([])
  }

  // Reset the active adjustment to the current base-play design.
  function restartAdjustment() {
    if (!activeSlideId || !activeSlide) return
    restoreDesign(slideDraftsRef.current.base || savedBaseDesign)
    setMenuOpen(false)
  }

  // Convert pointer coordinates into clamped percentages of the field.
  function positionFromEvent(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100)),
    }
  }

  // Activate a placement tool and clear incompatible selection state.
  function startPlacementTool(tool) {
    setActiveTool(tool)
    setActiveChain(null)
    setCursorPos(null)
    setSelectedDrawing(null)
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedTextId(null)
    setEditingTextId(null)
    setSelectedZoneId(null)
  }

  // Add and focus a new text annotation at the given field position.
  function addTextAnnotation(position) {
    const id = crypto.randomUUID()
    setTextAnnotations((current) => [...current, { id, text: '', x: position.x, y: position.y }])
    setEditingTextId(id)
    setSelectedTextId(id)
    setSelectedZoneId(null)
    setActiveTool('select')
  }

  // Add a centered default zone within the field and select it.
  function addZone(position) {
    const id = crypto.randomUUID()
    const width = 20
    const height = 14
    const x = Math.min(100 - width / 2, Math.max(width / 2, position.x))
    const y = Math.min(100 - height / 2, Math.max(height / 2, position.y))
    setZones((current) => [...current, { id, x, y, width, height, shape: 'oval', fill: DEFAULT_ZONE_FILL, border: true }])
    setSelectedZoneId(id)
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedDrawing(null)
    setSelectedTextId(null)
    setEditingTextId(null)
    setActiveTool('select')
    setActiveChain(null)
    setCursorPos(null)
  }

  // Track live Shift key state and isolate pointer interactions to the current selection.
  function syncShiftKey(nextShift) {
    if (typeof nextShift !== 'boolean') return
    setShiftKeyDown((current) => (current === nextShift ? current : nextShift))
  }

  // Check whether a field object belongs to the current Shift-locked selection.
  function isItemSelectedForLock({ markerId = null, drawing = null, zoneId = null, textId = null } = {}) {
    if (markerId !== null) return markerId === selectedId || multiSelectedIds.includes(markerId)
    if (drawing !== null) return selectedDrawing?.type === drawing.type && selectedDrawing?.id === drawing.id
    if (zoneId !== null) return zoneId === selectedZoneId
    if (textId !== null) return textId === selectedTextId
    return false
  }

  // Prevent Shift-locked interactions from changing objects outside the selection.
  function isBlockedByShiftLock(event, item = {}) {
    const shiftDown = Boolean(event?.shiftKey) || shiftKeyDown
    if (activeTool !== 'select' || !shiftDown || !hasSelectedItem) return false
    return !isItemSelectedForLock(item)
  }

  // Select a zone and capture the starting geometry for a move or resize.
  function handleZonePointerDown(event, zone, handle = null) {
    syncShiftKey(event.shiftKey)
    if (activeTool !== 'select' || event.button !== 0 || isBlockedByShiftLock(event, { zoneId: zone.id })) return
    event.stopPropagation()
    const fieldRect = fieldRef.current?.getBoundingClientRect()
    if (!fieldRect) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setSelectedZoneId(zone.id)
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedDrawing(null)
    setSelectedTextId(null)
    setZoneDrag({
      id: zone.id,
      handle,
      start: {
        x: ((event.clientX - fieldRect.left) / fieldRect.width) * 100,
        y: ((event.clientY - fieldRect.top) / fieldRect.height) * 100,
      },
      origin: { x: zone.x, y: zone.y, width: zone.width, height: zone.height },
    })
  }

  // Apply visual-property changes to the matching zone.
  function updateZoneAppearance(id, updates) {
    setZones((current) => current.map((zone) => (zone.id === id ? { ...zone, ...updates } : zone)))
  }

  // Select an annotation and preserve the pointer offset for smooth dragging.
  function handleTextPointerDown(event, id) {
    syncShiftKey(event.shiftKey)
    if (isBlockedByShiftLock(event, { textId: id })) return
    event.stopPropagation()
    const annotation = textAnnotations.find((item) => item.id === id)
    const fieldRect = fieldRef.current?.getBoundingClientRect()
    if (annotation && fieldRect) {
      const pointerX = ((event.clientX - fieldRect.left) / fieldRect.width) * 100
      const pointerY = ((event.clientY - fieldRect.top) / fieldRect.height) * 100
      setDragTextOffset({ x: pointerX - annotation.x, y: pointerY - annotation.y })
    }
    setSelectedId(null)
    setSelectedDrawing(null)
    setSelectedZoneId(null)
    setSelectedTextId(id)
    setDragTextId(id)
  }

  // Update annotation styling while omitting properties reset to their defaults.
  function updateTextAppearance(id, updates) {
    setTextAnnotations((current) =>
      current.map((annotation) => {
        if (annotation.id !== id) return annotation
        const updated = { ...annotation, ...updates }
        for (const key of ['color', 'fontSize', 'bold', 'italic', 'underline', 'box']) {
          if (!updated[key]) delete updated[key]
        }
        return updated
      }),
    )
  }

  // Resolve a drawing's anchor from the current drawings and player markers.
  function drawingAnchor(drawing) {
    return resolveDrawingAnchor(drawing, drawings, markers)
  }

  // Select an assignment marker and clear other selection modes.
  function selectAssignmentMarker(id) {
    setMultiSelectedIds([])
    setSelectedId(id)
    setSelectedDrawing(null)
    setSelectedTextId(null)
    setSelectedZoneId(null)
  }

  // Toggle marker selection or begin dragging one marker or a selected group.
  function handleMarkerPointerDown(event, id) {
    syncShiftKey(event.shiftKey)
    if (activeTool !== 'select' || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    if (isBlockedByShiftLock(event, { markerId: id })) return
    fieldRef.current?.focus({ preventScroll: true })
    if (event.shiftKey && !isItemSelectedForLock({ markerId: id })) {
      setMultiSelectedIds((current) => {
        const base = current.length === 0 && selectedId ? [selectedId] : current
        return base.includes(id) ? base.filter((item) => item !== id) : [...base, id]
      })
      setSelectedId(null)
      setSelectedDrawing(null)
      setSelectedTextId(null)
      setSelectedZoneId(null)
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (multiSelectedIds.includes(id)) {
      const fieldRect = fieldRef.current?.getBoundingClientRect()
      if (!fieldRect) return
      const origins = {}
      for (const marker of markers) {
        if (multiSelectedIds.includes(marker.id)) origins[marker.id] = { x: marker.x, y: marker.y }
      }
      setGroupDrag({
        start: {
          x: ((event.clientX - fieldRect.left) / fieldRect.width) * 100,
          y: ((event.clientY - fieldRect.top) / fieldRect.height) * 100,
        },
        origins,
      })
      return
    }
    setMultiSelectedIds([])
    setSelectedId(id)
    setSelectedDrawing(null)
      setSelectedTextId(null)
    setSelectedZoneId(null)
    setDragId(id)
  }

  // Start an anchored path when an eligible drawing tool is active.
  function handleMarkerClick(event, id) {
    event.stopPropagation()
    if (isBlockedByShiftLock(event, { markerId: id })) return
    if (!PATH_ANCHOR_TOOLS.has(activeTool) || activeChain) return
    setActiveChain({ type: activeTool, anchorId: id, points: [] })
    setSelectedDrawing(null)
    setCursorPos(null)
  }

  // Apply marker appearance changes while omitting default-valued properties.
  function updateMarkerAppearance(id, updates) {
    setMarkers((current) =>
      current.map((marker) => {
        if (marker.id !== id) return marker
        const updated = { ...marker, ...updates }
        if (!updated.color) delete updated.color
        if (!updated.decoration || updated.decoration === 'solid') delete updated.decoration
        return updated
      }),
    )
  }

  // Update a drawing's appearance and remove its default color override.
  function updateDrawingAppearance(type, id, updates) {
    setDrawings((current) => ({
      ...current,
      [type]: current[type].map((drawing) => {
        if (drawing.id !== id) return drawing
        const updated = { ...drawing, ...updates }
        if (!updated.color) delete updated.color
        return updated
      }),
    }))
  }

  // Select a drawing and focus the field for keyboard interaction.
  function handleDrawingClick(event, type, id) {
    if (activeTool !== 'select') return
    event.stopPropagation()
    if (isBlockedByShiftLock(event, { drawing: { type, id } })) return
    fieldRef.current?.focus({ preventScroll: true })
    setSelectedDrawing({ type, id })
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedTextId(null)
    setSelectedZoneId(null)
  }

  // Begin dragging a drawing, selected points, or a free-line segment.
  function handleDrawingPointerDown(event, type, drawing, indices = null) {
    syncShiftKey(event.shiftKey)
    if (activeTool !== 'select' || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    if (isBlockedByShiftLock(event, { drawing: { type, id: drawing.id } })) return
    const rect = fieldRef.current?.getBoundingClientRect()
    const anchor = drawingAnchor(drawing)
    if (!rect || !anchor) return
    const isFreeLine = type === 'line' && !drawing.motionId && !drawing.blockId && !drawing.anchorId
    const movableIndices = isFreeLine ? indices : indices?.filter((index) => index !== 0)
    // Point handles on anchored paths cannot move the anchor; a free line can move its origin.
    if (movableIndices?.length === 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    fieldRef.current.focus({ preventScroll: true })
    setSelectedDrawing({ type, id: drawing.id })
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedTextId(null)
    setSelectedZoneId(null)
    setPathDrag({
      type,
      id: drawing.id,
      indices: movableIndices,
      isFreeLine,
      start: { x: (event.clientX - rect.left) / rect.width * 100, y: (event.clientY - rect.top) / rect.height * 100 },
      points: [anchor, ...drawing.points.map((point) => ({ x: anchor.x + point.dx, y: anchor.y + point.dy }))],
    })
  }

  // Select a block cap or use it as the anchor for a new path.
  function handleBlockCapClick(event, drawing) {
    if (isBlockedByShiftLock(event, { drawing: { type: 'block', id: drawing.id } })) {
      event.stopPropagation()
      return
    }
    if (!BLOCK_ANCHOR_TOOLS.has(activeTool) || activeChain) {
      handleDrawingClick(event, 'block', drawing.id)
      return
    }
    event.stopPropagation()
    setActiveChain({ type: activeTool, blockId: drawing.id, points: [] })
    setSelectedDrawing(null)
    setCursorPos(null)
  }

  // Select a motion cap or start a new path from its endpoint.
  function handleMotionCapClick(event, drawing) {
    if (activeChain) {
      event.stopPropagation()
      return
    }
    if (!MOTION_CAP_ANCHOR_TOOLS.has(activeTool)) {
      handleDrawingClick(event, 'motion', drawing.id)
      return
    }
    event.stopPropagation()
    setActiveChain({ type: activeTool, motionId: drawing.id, points: [] })
    setSelectedDrawing(null)
    setCursorPos(null)
  }

  // Clear all selection modes together when the user clicks an empty field.
  function clearSelection() {
    setSelectedId(null)
    setMultiSelectedIds([])
    setSelectedDrawing(null)
    setSelectedTextId(null)
    setSelectedZoneId(null)
  }

  // Deselect, place an object, or extend the active drawing path.
  function handleFieldClick(event) {
    if (suppressFieldClickRef.current) {
      suppressFieldClickRef.current = false
      return
    }
    if (activeTool === 'select') {
      if (hasSelectedItem && (shiftKeyDown || event.shiftKey)) return
      // Marker/drawing clicks stop propagation, so reaching here means empty field was clicked.
      clearSelection()
      return
    }
    if (!activeChain) {
      if (activeTool === 'text') {
        addTextAnnotation(positionFromEvent(event))
        return
      }
      if (activeTool === 'zone') {
        addZone(positionFromEvent(event))
        return
      }
      if (activeTool === 'line') {
        setActiveChain({ type: 'line', origin: positionFromEvent(event), points: [] })
        setSelectedDrawing(null)
        setSelectedId(null)
        setMultiSelectedIds([])
        setSelectedTextId(null)
        setSelectedZoneId(null)
        setCursorPos(null)
      }
      return
    }
    const anchor = drawingAnchor(activeChain)
    if (!anchor) {
      setActiveChain(null)
      return
    }
    const point = positionFromEvent(event)
    const offset = { dx: point.x - anchor.x, dy: point.y - anchor.y }
    setActiveChain((current) => current && { ...current, points: [...current.points, offset] })
  }

  // Commit the active path and update drawing undo history.
  function finishDrawingPath(trimLastPoint = false, endPosition = null) {
    if (activeTool === 'select' || !activeChain) return
    const anchor = endPosition ? drawingAnchor(activeChain) : null
    const finalPoint = anchor && {
      dx: endPosition.x - anchor.x,
      dy: endPosition.y - anchor.y,
    }
    const previousPoint = activeChain.points.at(-1)
    const hasDistinctFinalPoint = finalPoint
      && Math.hypot(finalPoint.dx, finalPoint.dy) > 0.0001
      && (!previousPoint || Math.hypot(finalPoint.dx - previousPoint.dx, finalPoint.dy - previousPoint.dy) > 0.0001)
    const completedPath = hasDistinctFinalPoint ? [...activeChain.points, finalPoint] : activeChain.points
    const points = trimLastPoint && completedPath.length > 0
      ? completedPath.slice(0, -1)
      : completedPath
    if (points.length > 0) {
      const newDrawing = activeChain.motionId
        ? { id: crypto.randomUUID(), motionId: activeChain.motionId, points }
        : activeChain.blockId
          ? { id: crypto.randomUUID(), blockId: activeChain.blockId, points }
          : activeChain.type === 'line'
            ? { id: crypto.randomUUID(), origin: activeChain.origin, points }
            : { id: crypto.randomUUID(), anchorId: activeChain.anchorId, points }
      setDrawings((current) => ({ ...current, [activeChain.type]: [...current[activeChain.type], newDrawing] }))
      setDrawHistory((current) => [...current, { type: activeChain.type, id: newDrawing.id }])
      setRedoHistory([])
      if (activeChain.type === 'line') {
        setActiveTool('select')
        setSelectedDrawing({ type: 'line', id: newDrawing.id })
        fieldRef.current?.focus({ preventScroll: true })
      }
    }
    setActiveChain(null)
    setCursorPos(null)
  }

  // Finish the current path without adding the cursor-preview point.
  function handleFieldDoubleClick(event) {
    event.preventDefault()
    finishDrawingPath(true)
  }

  // Finish a path at the context-menu position when a drawing is in progress.
  function handleFieldContextMenu(event) {
    if (!activeChain) return
    event.preventDefault()
    finishDrawingPath(false, positionFromEvent(event))
  }

  // Begin a marquee selection when the field is in select mode.
  function handleFieldPointerDown(event) {
    syncShiftKey(event.shiftKey)
    if (activeTool !== 'select' || event.button !== 0) return
    if (hasSelectedItem && (shiftKeyDown || event.shiftKey)) return
    const point = positionFromEvent(event)
    setMarquee({ start: point, end: point, additive: event.shiftKey })
  }

  // Find the closest horizontal and vertical spacing guides for a marker.
  function markerAlignmentGuides(markerId, x, y) {
    const field = fieldRef.current
    const fieldRect = field?.getBoundingClientRect()
    if (!field || !fieldRect) return []

    const markerRects = new Map(
      Array.from(field.querySelectorAll('[data-marker-id]'), (element) => [element.dataset.markerId, element.getBoundingClientRect()]),
    )
    const draggedRect = markerRects.get(markerId)
    if (!draggedRect) return []

    const draggedCenter = { x: (x / 100) * fieldRect.width, y: (y / 100) * fieldRect.height }
    const nearest = new Map()
    const tolerance = 1
    // Retain only the nearest positive spacing gap for each aligned side.
    // Convert pixel-space guide points back to field percentages.
    const toPercent = (point) => ({ x: (point.x / fieldRect.width) * 100, y: (point.y / fieldRect.height) * 100 })

    for (const marker of markers) {
      if (marker.id === markerId) continue
      const markerRect = markerRects.get(marker.id)
      if (!markerRect) continue

      const otherCenter = { x: (marker.x / 100) * fieldRect.width, y: (marker.y / 100) * fieldRect.height }
      const dx = otherCenter.x - draggedCenter.x
      const dy = otherCenter.y - draggedCenter.y

      if (Math.abs(dy) <= tolerance) {
        const gap = Math.abs(dx) - (draggedRect.width + markerRect.width) / 2
        if (gap > 0) {
          const side = dx > 0 ? 'right' : 'left'
          const guide = {
            x1: draggedCenter.x + Math.sign(dx) * draggedRect.width / 2,
            x2: otherCenter.x - Math.sign(dx) * markerRect.width / 2,
            y1: (draggedCenter.y + otherCenter.y) / 2,
            y2: (draggedCenter.y + otherCenter.y) / 2,
          }
          if (!nearest.has(side) || gap < nearest.get(side).gap) nearest.set(side, { gap, points: [toPercent({ x: guide.x1, y: guide.y1 }), toPercent({ x: guide.x2, y: guide.y2 })] })
        }
      }

      if (Math.abs(dx) <= tolerance) {
        const gap = Math.abs(dy) - (draggedRect.height + markerRect.height) / 2
        if (gap > 0) {
          const side = dy > 0 ? 'below' : 'above'
          const guide = {
            x1: (draggedCenter.x + otherCenter.x) / 2,
            x2: (draggedCenter.x + otherCenter.x) / 2,
            y1: draggedCenter.y + Math.sign(dy) * draggedRect.height / 2,
            y2: otherCenter.y - Math.sign(dy) * markerRect.height / 2,
          }
          if (!nearest.has(side) || gap < nearest.get(side).gap) nearest.set(side, { gap, points: [toPercent({ x: guide.x1, y: guide.y1 }), toPercent({ x: guide.x2, y: guide.y2 })] })
        }
      }
    }

    return Array.from(nearest, ([side, { points }]) => ({ side, points }))
  }

  // Update the active path, marquee, marker, zone, or text drag.
  function handleFieldPointerMove(event) {
    syncShiftKey(event.shiftKey)
    if (pathDrag) {
      const point = positionFromEvent(event)
      const affected = pathDrag.points.filter((_, index) => !pathDrag.indices || pathDrag.indices.includes(index))
      const dx = Math.min(100 - Math.max(...affected.map((item) => item.x)), Math.max(-Math.min(...affected.map((item) => item.x)), point.x - pathDrag.start.x))
      const dy = Math.min(100 - Math.max(...affected.map((item) => item.y)), Math.max(-Math.min(...affected.map((item) => item.y)), point.y - pathDrag.start.y))
      const points = pathDrag.points.map((item, index) => !pathDrag.indices || pathDrag.indices.includes(index)
        ? { x: item.x + dx, y: item.y + dy }
        : item)
      const origin = points[0]
      setDrawings((current) => ({
        ...current,
        [pathDrag.type]: current[pathDrag.type].map((drawing) => drawing.id === pathDrag.id
          ? { ...drawing, ...(pathDrag.isFreeLine && { origin }), points: points.slice(1).map((item) => ({ dx: item.x - origin.x, dy: item.y - origin.y })) }
          : drawing),
      }))
      return
    }
    if (marquee) {
      if (!marquee.active) event.currentTarget.setPointerCapture(event.pointerId)
      const end = positionFromEvent(event)
      // Ignore tiny jitters so plain clicks still behave as clicks.
      const active = marquee.active || Math.hypot(end.x - marquee.start.x, end.y - marquee.start.y) > 1
      setMarquee({ ...marquee, end, active })
      return
    }
    if (groupDrag) {
      const fieldRect = fieldRef.current?.getBoundingClientRect()
      if (!fieldRect) return
      const origins = Object.values(groupDrag.origins)
      // Clamp the shared delta so no selected player leaves the field.
      const minDx = -Math.min(...origins.map((point) => point.x))
      const maxDx = 100 - Math.max(...origins.map((point) => point.x))
      const minDy = -Math.min(...origins.map((point) => point.y))
      const maxDy = 100 - Math.max(...origins.map((point) => point.y))
      const pointerX = ((event.clientX - fieldRect.left) / fieldRect.width) * 100
      const pointerY = ((event.clientY - fieldRect.top) / fieldRect.height) * 100
      const dx = Math.min(maxDx, Math.max(minDx, pointerX - groupDrag.start.x))
      const dy = Math.min(maxDy, Math.max(minDy, pointerY - groupDrag.start.y))
      setMarkers((current) =>
        current.map((marker) => {
          const origin = groupDrag.origins[marker.id]
          return origin ? { ...marker, x: origin.x + dx, y: origin.y + dy } : marker
        }),
      )
      return
    }
    if (dragId) {
      const { x, y } = positionFromEvent(event)
      setAlignmentGuides(markerAlignmentGuides(dragId, x, y))
      setMarkers((current) => current.map((marker) => (marker.id === dragId ? { ...marker, x, y } : marker)))
      return
    }
    if (zoneDrag) {
      const { x, y } = positionFromEvent(event)
      const { origin, start, handle } = zoneDrag
      let next
      if (!handle) {
        next = {
          x: Math.min(100, Math.max(0, origin.x + x - start.x)),
          y: Math.min(100, Math.max(0, origin.y + y - start.y)),
        }
      } else {
        let left = origin.x - origin.width / 2
        let right = origin.x + origin.width / 2
        let top = origin.y - origin.height / 2
        let bottom = origin.y + origin.height / 2
        if (handle.includes('w')) left = Math.min(x, right - MIN_ZONE_SIZE)
        if (handle.includes('e')) right = Math.max(x, left + MIN_ZONE_SIZE)
        if (handle.includes('n')) top = Math.min(y, bottom - MIN_ZONE_SIZE)
        if (handle.includes('s')) bottom = Math.max(y, top + MIN_ZONE_SIZE)
        next = { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top }
      }
      setZones((current) => current.map((zone) => (zone.id === zoneDrag.id ? { ...zone, ...next } : zone)))
      return
    }
    if (dragTextId) {
      const { x, y } = positionFromEvent(event)
      const offset = dragTextOffset || { x: 0, y: 0 }
      const nextX = Math.min(100, Math.max(0, x - offset.x))
      const nextY = Math.min(100, Math.max(0, y - offset.y))
      setTextAnnotations((current) =>
        current.map((annotation) => (annotation.id === dragTextId ? { ...annotation, x: nextX, y: nextY } : annotation)),
      )
      return
    }
    if (activeChain) {
      setCursorPos(positionFromEvent(event))
    }
  }

  // Finalize marquee selection and clear all active drag state.
  function handleFieldPointerUp() {
    if (marquee) {
      if (marquee.active) {
        const left = Math.min(marquee.start.x, marquee.end.x)
        const right = Math.max(marquee.start.x, marquee.end.x)
        const top = Math.min(marquee.start.y, marquee.end.y)
        const bottom = Math.max(marquee.start.y, marquee.end.y)
        const inside = markers
          .filter((marker) => marker.x >= left && marker.x <= right && marker.y >= top && marker.y <= bottom)
          .map((marker) => marker.id)
        setMultiSelectedIds((current) => (marquee.additive ? [...new Set([...current, ...inside])] : inside))
        setSelectedId(null)
        setSelectedDrawing(null)
        setSelectedTextId(null)
        setSelectedZoneId(null)
        suppressFieldClickRef.current = true
      }
      setMarquee(null)
    }
    if (groupDrag) {
      setGroupDrag(null)
      setMultiSelectedIds([])
    }
    setDragId(null)
    setAlignmentGuides([])
    setDragTextId(null)
    setDragTextOffset(null)
    setZoneDrag(null)
    setPathDrag(null)
  }

  // Handle Escape cancellation and deletion of the selected field object.
  function handleKeyDown(event) {
    if (activeTool === 'select' && !multiSelectedIds.length && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const selectedPath = selectedDrawing && (drawings[selectedDrawing.type] || []).find((drawing) => drawing.id === selectedDrawing.id)
      if (event.key === 'ArrowUp') {
        const child = flattenDrawings(drawings).find((drawing) => selectedId
          ? drawing.anchorId === selectedId
          : selectedPath && (drawing.blockId === selectedPath.id || drawing.motionId === selectedPath.id))
        if (child) {
          event.preventDefault()
          setSelectedId(null)
          setSelectedDrawing({ type: child.type, id: child.id })
        }
      } else if (selectedPath) {
        const parent = selectedPath.blockId
          ? { type: 'block', id: selectedPath.blockId }
          : selectedPath.motionId ? { type: 'motion', id: selectedPath.motionId } : null
        if (parent && drawings[parent.type].some((drawing) => drawing.id === parent.id)) {
          event.preventDefault()
          setSelectedDrawing(parent)
        } else if (selectedPath.anchorId && markers.some((marker) => marker.id === selectedPath.anchorId)) {
          event.preventDefault()
          setSelectedDrawing(null)
          setSelectedId(selectedPath.anchorId)
        }
      }
      return
    }
    if (event.key === 'Escape' && multiSelectedIds.length > 0) {
      setMultiSelectedIds([])
      return
    }
    if (event.key === 'Escape' && activeChain) {
      setActiveChain(null)
      setCursorPos(null)
      return
    }
    if (event.key !== 'Delete' && event.key !== 'Backspace') return
    if (selectedId) {
      setMarkers((current) => current.filter((marker) => marker.id !== selectedId))
      setDrawings((current) => {
        const anchoredIds = flattenDrawings(current)
          .filter((drawing) => drawing.anchorId === selectedId)
          .map((drawing) => drawing.id)
        return removeDrawingDependents(current, anchoredIds)
      })
      setSelectedId(null)
    } else if (selectedDrawing) {
      setDrawings((current) => {
        return removeDrawingDependents(current, [selectedDrawing.id])
      })
      setSelectedDrawing(null)
    } else if (selectedTextId) {
      setTextAnnotations((current) => current.filter((annotation) => annotation.id !== selectedTextId))
      setSelectedTextId(null)
      setEditingTextId(null)
    } else if (selectedZoneId) {
      setZones((current) => current.filter((zone) => zone.id !== selectedZoneId))
      setSelectedZoneId(null)
    }
  }

  // Calculate the rendered T-bar cap geometry for the current field size.
  function tbarCap(points) {
    return tbarCapPoints(points, fieldPxSize)
  }

  // Calculate the rendered arrowhead geometry for the current field size.
  function arrowCap(points) {
    return arrowCapPoints(points, fieldPxSize)
  }

  // Resolve the drawing tool's color from the active theme.
  function toolColor(tool) {
    return resolveToolColor(tool, activeTheme)
  }

  // Resolve the drawing tool's dash pattern from its theme and style.
  function toolDash(tool, drawing) {
    return resolveToolDash(tool, activeTheme, drawing)
  }

  const allDrawings = flattenDrawings(drawings)
  const chainAnchor = activeChain ? drawingAnchor(activeChain) : null
  const selectedMarker = markers.find((marker) => marker.id === selectedId)
  const multiSelectMode = multiSelectedIds.length > 0
  const appearanceEnabled = Boolean(selectedMarker && activeTool === 'select' && !multiSelectMode)
  const selectedPath = selectedDrawing && (drawings[selectedDrawing.type] || []).find((drawing) => drawing.id === selectedDrawing.id)
  const selectedPathTool = selectedPath && DRAWING_TOOLS.find((tool) => tool.id === selectedDrawing.type)
  const pathAppearanceVisible = Boolean(selectedPath && selectedPathTool && activeTool === 'select')
  const selectedText = textAnnotations.find((annotation) => annotation.id === selectedTextId)
  const textAppearanceVisible = Boolean(selectedText && activeTool === 'select')
  const defaultTextColor = activeTheme.fieldClass === 'printer-friendly' ? '#000000' : '#ffffff'
  const selectedZone = zones.find((zone) => zone.id === selectedZoneId)
  const zoneAppearanceVisible = Boolean(selectedZone && activeTool === 'select')
  const hasSelectedItem = Boolean(selectedPath || selectedZone || selectedText || selectedMarker || multiSelectMode)
  const shiftLockActive = activeTool === 'select' && shiftKeyDown && hasSelectedItem
  const isEmpty = markers.length === 0 && allDrawings.length === 0 && textAnnotations.length === 0 && zones.length === 0
  const assignmentsAvailable = record.kind === 'play' && Boolean(assignmentTeam(record.parentCategory, perspective))

  // Update one scouting-tendency cell without replacing the other row values.
  function changeScoutingTendency(index, key, value) {
    setScoutingTendencies((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: value } : row))
  }

  // Keep the scouting panel open when it changes between docked and floating layouts.
  function handleScoutingTendenciesUndockedChange(undocked) {
    setScoutingTendenciesUndocked(undocked)
    setScoutingTendenciesOpen(true)
  }

  // Toggle the player-assignment panel.
  function navigateAssignments() {
    setAssignmentsOpen((current) => !current)
  }

  // Track the panel's docked state and keep it open after undocking.
  function handleAssignmentsUndockedChange(undocked) {
    setAssignmentsUndocked(undocked)
    setAssignmentsOpen(true)
  }

  // Render compact right-aligned keyboard/modifier hints inside active appearance panels.
  function appearanceShortcutHint({ includeSegmentNav = false } = {}) {
    const activeToolHint = ACTIVE_TOOL_HINTS[activeTool]
    return (
      <div className="play-designer-appearance-hints">
        {activeToolHint && <span>{activeToolHint}</span>}
        {activeTool === 'select' && <span>Hold Shift to isolate selection</span>}
        {includeSegmentNav && <span>Use Up/Dn Arrows to navigate segments</span>}
      </div>
    )
  }

  // Render the toolbar button for a drawing or selection tool.
  function toolButton(tool) {
    return (
      <button
        key={tool.id}
        type="button"
        className={`play-designer-tool${tool.id === 'select' ? ' select-tool' : ' path-tool'}${tool.id === activeTool ? ' active' : ''}`}
        onClick={() => {
          setActiveTool(tool.id)
          setToolsOpen(false)
          setMultiSelectedIds([])
          setActiveChain(null)
          setCursorPos(null)
        }}
        aria-pressed={tool.id === activeTool}
        aria-label={tool.label}
        title={tool.label}
      >
        <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
          {TOOL_ICONS[tool.id]}
        </svg>
        <span className={tool.id === 'select' ? undefined : 'play-designer-tool-menu-label'}>{tool.label}</span>
      </button>
    )
  }

  // Render one radio-option column in the field layout menu.
  function layoutColumn(title, options, selectedValue, onSelect) {
    return (
      <div className="play-layout-column" role="group" aria-label={title} key={title}>
        <div className="account-menu-section-label">{title}</div>
        {options.map(({ value, label, disabled }) => {
          const selected = value === selectedValue
          return (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              className="menu-item-radio"
              aria-checked={selected}
              disabled={readOnly || saving || disabled}
              onClick={() => onSelect(value)}
            >
              {selected ? <Check size={15} aria-hidden="true" /> : <span className="play-layout-check-spacer" aria-hidden="true" />}
              <span>{label}</span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <section
      className={`play-designer${['play', 'scoutPlay'].includes(record.kind) ? ' has-adjustment-tabs' : ''}${readOnly ? ' is-read-only' : ''}`}
    >
      {parentSettingsBreadcrumbTarget &&
        onEditParentSettings &&
        createPortal(
          <button
            type="button"
            className="breadcrumb-settings breadcrumb-settings-icon-only"
            onClick={onEditParentSettings}
            disabled={readOnly || saving}
            title={
              parentSettingsLabel === 'Playbook'
                ? 'Edit playbook settings'
                : `Edit ${parentSettingsLabel} Settings`
            }
            aria-label={
              parentSettingsLabel === 'Playbook'
                ? 'Edit playbook settings'
                : `Edit ${parentSettingsLabel} Settings`
            }
          >
            <Pencil size={18} aria-hidden="true" />
          </button>,
          parentSettingsBreadcrumbTarget,
        )}
      {breadcrumbSettingsTarget &&
        createPortal(
          <button
            type="button"
            className="breadcrumb-settings breadcrumb-settings-icon-only"
            onClick={openSettings}
            disabled={readOnly || saving}
            title="Edit Play Settings"
            aria-label="Edit Play Settings"
          >
            <Pencil size={18} aria-hidden="true" />
          </button>,
          breadcrumbSettingsTarget,
        )}
      <ErrorDialog
        error={error}
        message="We couldn't complete the play request. Please try again before leaving this play."
      />
      {slideToDelete && (
        <DeleteConfirmationDialog
          message={`Are you sure you want to delete "${slideToDelete.title || 'Adjustment'}"? This cannot be undone.`}
          onCancel={() => setSlideToDelete(null)}
          onConfirm={() => handleDeleteAdjustment(slideToDelete)}
        />
      )}
      {printOpen && (
        <PrintPreviewDialog
          play={{
            kind: record.kind,
            name: activeSlideId ? activeSlideTitle : name,
            markers,
            drawings,
            textAnnotations,
            zones,
            theme,
            fieldDecoration,
            fieldOrientation,
            fieldZone,
            perspective,
            category,
            parentCategory: record.parentCategory,
            showAssignments,
            scoutingTendencies,
          }}
          parentCollectionName={record.parentCollectionName}
          onClose={() => setPrintOpen(false)}
        />
      )}
      {settingsOpen && (
        <div className="dialog-overlay" onClick={() => setSettingsOpen(false)}>
          <form
            className="dialog-panel"
            onClick={(event) => event.stopPropagation()}
            onSubmit={handleSettingsSave}
          >
            <h2>
              <PlayDiagramIcon size={26} strokeWidth={1.8} aria-hidden="true" />
              Play Settings
            </h2>
            <DialogCloseButton onClick={() => setSettingsOpen(false)} />
            <label className="dialog-field">
              <span>Play name</span>
              <input
                type="text"
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                readOnly={Boolean(activeSlideId)}
                required
              />
            </label>
            <label className="dialog-field">
              <span>Category</span>
              <select
                value={draftCategory}
                onChange={(event) => {
                  const nextCategory = event.target.value
                  const templates = getTemplatesForGameType(draftGameType, nextCategory)
                  setDraftCategory(nextCategory)
                  setDraftTemplateId(
                    templates.some((template) => template.id === draftTemplateId)
                      ? draftTemplateId
                      : templates[0]?.id || '',
                  )
                }}
              >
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
                value={draftGameType}
                onChange={(event) => {
                  const nextGameType = event.target.value
                  setDraftGameType(nextGameType)
                  setDraftTemplateId(
                    getTemplatesForGameType(nextGameType, draftCategory)[0]?.id || '',
                  )
                }}
              >
                {Object.keys(PLAY_TEMPLATES).map((option) => (
                  <option key={option} value={option}>
                    {gameTypeLabel(option)}
                  </option>
                ))}
              </select>
            </label>
            <label className="dialog-field">
              <span>Template</span>
              <select
                value={draftTemplateId}
                required
                disabled={settingsTemplates.length === 0}
                onChange={(event) => setDraftTemplateId(event.target.value)}
              >
                {!draftTemplateId && <option value="">Select template</option>}
                {settingsTemplateGroups.map(([family, templates]) => (
                  <optgroup key={family} label={templates[0].formationFamilyLabel}>
                    {templates.map((template) => (
                      <option key={template.id} value={template.id}>
                        {template.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <div className="dialog-actions">
              <button
                type="button"
                className="dialog-cancel secondary-button"
                onClick={() => setSettingsOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="dialog-create primary-button">
                Apply
              </button>
            </div>
          </form>
        </div>
      )}
      {editingSlideId && (
        <div className="dialog-overlay" onClick={() => setEditingSlideId(null)}>
          <form
            className="dialog-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="adjustment-rename-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={handleAdjustmentRename}
          >
            <h2 id="adjustment-rename-title">
              <Pencil size={24} aria-hidden="true" />
              Edit Adjustment
            </h2>
            <DialogCloseButton onClick={() => setEditingSlideId(null)} />
            <label className="dialog-field">
              <span>Adjustment name</span>
              <input
                type="text"
                value={adjustmentTitleDraft}
                maxLength={80}
                autoFocus
                required
                onChange={(event) => setAdjustmentTitleDraft(event.target.value)}
              />
            </label>
            <div className="dialog-actions">
              <button
                type="button"
                className="dialog-cancel secondary-button"
                onClick={() => setEditingSlideId(null)}
              >
                Cancel
              </button>
              <button type="submit" className="dialog-create primary-button">
                Apply
              </button>
            </div>
          </form>
        </div>
      )}
      <div className="play-designer-canvas">
        <div
          ref={menuRef}
          className="play-designer-toolbar"
          role="toolbar"
          aria-label="Drawing tools"
          onClick={() => finishDrawingPath()}
        >
          {toolButton(DRAWING_TOOLS[0])}
          <div
            className="play-designer-compact-tools"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && toolsOpen) {
                setToolsOpen(false)
                toolsButtonRef.current?.focus()
                event.stopPropagation()
              }
            }}
          >
            <button
              ref={toolsButtonRef}
              type="button"
              className={`play-layout-button play-designer-tools-toggle${activeTool !== 'select' ? ' active' : ''}`}
              aria-label="Drawing tool options"
              title="Drawing tools"
              aria-expanded={toolsOpen}
              aria-controls={toolsMenuId}
              onClick={() => {
                setMenuOpen(false)
                setLayoutOpen(false)
                setToolsOpen((open) => !open)
              }}
            >
              <Pencil size={16} aria-hidden="true" />
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            <div
              id={toolsMenuId}
              className={`play-designer-tool-strip${toolsOpen ? ' open' : ''}`}
              onClick={() => setToolsOpen(false)}
            >
              <div className="play-designer-drawing-tools" role="group" aria-label="Path tools">
                {DRAWING_TOOLS.slice(1)
                  .filter((tool) => tool.id !== 'line')
                  .map(toolButton)}
                <div
                  className="play-designer-history-tools"
                  role="group"
                  aria-label="Drawing history"
                >
                  <button
                    type="button"
                    className="play-designer-tool"
                    onClick={undoLastDrawing}
                    disabled={!canUndoDrawing}
                    aria-label="Undo"
                    title="Undo"
                  >
                    <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"
                      />
                    </svg>
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    className="play-designer-tool"
                    onClick={redoLastDrawing}
                    disabled={!canRedoDrawing}
                    aria-label="Redo"
                    title="Redo"
                  >
                    <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M12 5V1l5 5-5 5V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"
                      />
                    </svg>
                    <span>Redo</span>
                  </button>
                </div>
              </div>
              <button
                type="button"
                className={`play-designer-tool text-tool${activeTool === 'text' ? ' active' : ''}`}
                onClick={() => startPlacementTool('text')}
                aria-pressed={activeTool === 'text'}
                aria-label="Add Text"
                title="Add Text"
              >
                <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                  <path fill="currentColor" d="M5 4h14v2h-6v14h-2V6H5z" />
                </svg>
                <span>Add Text</span>
              </button>
              <button
                type="button"
                className={`play-designer-tool zone-tool${activeTool === 'zone' ? ' active' : ''}`}
                onClick={() => startPlacementTool('zone')}
                aria-pressed={activeTool === 'zone'}
                aria-label="Add Zone"
                title="Add Zone"
              >
                <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                  <ellipse
                    cx="12"
                    cy="12"
                    rx="9"
                    ry="6"
                    fill="currentColor"
                    fillOpacity="0.25"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeDasharray="3 2"
                  />
                </svg>
                <span>Add Zone</span>
              </button>
              <button
                type="button"
                className={`play-designer-tool line-tool${activeTool === 'line' ? ' active' : ''}`}
                onClick={() => startPlacementTool('line')}
                aria-pressed={activeTool === 'line'}
                aria-label="Add Line"
                title="Add Line"
              >
                <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                  <path
                    d="M5 18 12 7 19 7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="5" cy="18" r="2.5" fill="currentColor" />
                  <circle cx="19" cy="7" r="2.5" fill="currentColor" />
                </svg>
                <span>Add Line</span>
              </button>
            </div>
          </div>

          <div className="toolbar-menu">
            <button
              ref={layoutButtonRef}
              type="button"
              className="play-layout-button"
              aria-label="Layout"
              title="Layout"
              aria-haspopup="menu"
              aria-expanded={layoutOpen}
              onClick={() => {
                setMenuOpen(false)
                setToolsOpen(false)
                setLayoutOpen((open) => !open)
              }}
            >
              <LayoutGrid size={16} aria-hidden="true" />
              <span>Layout</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {layoutOpen && (
              <div
                ref={layoutDropdownRef}
                className="toolbar-dropdown play-layout-dropdown"
                role="menu"
                aria-label="Field layout"
                style={
                  layoutPosition
                    ? {
                        position: 'fixed',
                        left: layoutPosition.left,
                        top: layoutPosition.top,
                        right: 'auto',
                      }
                    : undefined
                }
              >
                {layoutColumn(
                  'Field Decoration',
                  FIELD_DECORATIONS.map((value) => ({ value, label: value })),
                  fieldDecoration,
                  setFieldDecoration,
                )}
                {layoutColumn(
                  'Field Zone',
                  FIELD_ZONES.map((value) => ({
                    value,
                    label: FIELD_ZONE_LABELS[value],
                    disabled: fieldZoneOptionDisabled(category, value),
                  })),
                  KICKING_PLAY_CATEGORIES.includes(category) ? null : fieldZone,
                  setFieldZone,
                )}
                {layoutColumn(
                  'Perspective',
                  PLAY_PERSPECTIVES.map((value) => ({ value, label: value })),
                  perspective,
                  (value) => {
                    if (value !== perspective) {
                      flipPlay('horizontal')
                      flipPlay('vertical')
                    }
                  },
                )}
                {layoutColumn(
                  'Field Orientation',
                  FIELD_ORIENTATIONS.map((value) => ({ value, label: value })),
                  fieldOrientation,
                  setFieldOrientation,
                )}
                {layoutColumn(
                  'Theme',
                  PLAY_THEMES.map(({ id, label }) => ({ value: id, label })),
                  theme,
                  setTheme,
                )}
              </div>
            )}
            {menuOpen && (
              <div
                ref={actionsDropdownRef}
                className="toolbar-dropdown data-grid-toolbar-dropdown play-designer-menu-dropdown"
                role="menu"
                aria-label="Play options"
                style={
                  actionsPosition
                    ? {
                        position: 'fixed',
                        left: actionsPosition.left,
                        top: actionsPosition.top,
                        right: 'auto',
                      }
                    : undefined
                }
              >
                <div className="data-grid-menu-panes">
                  <div className="play-designer-menu-view" role="group" aria-label="View">
                    <div className="account-menu-section-label">View</div>
                    <button
                      type="button"
                      role="menuitemradio"
                      className="menu-item-radio"
                      aria-checked={
                        record.kind === 'scoutPlay' ? !scoutingTendenciesOpen : !assignmentsOpen
                      }
                      onClick={() => {
                        setAssignmentsOpen(false)
                        setScoutingTendenciesOpen(false)
                        setMenuOpen(false)
                      }}
                    >
                      <Pencil size={16} className="data-grid-option-icon" aria-hidden="true" />
                      <span>Design View</span>
                      <Check size={16} className="play-designer-view-check" aria-hidden="true" />
                    </button>
                    {record.kind === 'scoutPlay' ? (
                      <button
                        type="button"
                        role="menuitemradio"
                        className="menu-item-radio"
                        aria-checked={scoutingTendenciesOpen}
                        onClick={() => {
                          setAssignmentsOpen(false)
                          setScoutingTendenciesOpen(true)
                          setMenuOpen(false)
                        }}
                      >
                        <ClipboardList
                          size={16}
                          className="data-grid-option-icon"
                          aria-hidden="true"
                        />
                        <span>Tendencies View</span>
                        <Check size={16} className="play-designer-view-check" aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="menuitemradio"
                        className="menu-item-radio"
                        aria-checked={assignmentsOpen}
                        onClick={() => {
                          setAssignmentsOpen(true)
                          setMenuOpen(false)
                        }}
                      >
                        <ClipboardList
                          size={16}
                          className="data-grid-option-icon"
                          aria-hidden="true"
                        />
                        <span>Assignments View</span>
                        <Check size={16} className="play-designer-view-check" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <div className="data-grid-menu-actions" role="group" aria-label="Actions">
                    <div className="account-menu-section-label">Actions</div>
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={() => flipPlay('horizontal')}
                    >
                      <FlipVertical2 className="menu-item-icon" aria-hidden="true" />
                      Flip Horizontal
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={() => flipPlay('vertical')}
                    >
                      <FlipHorizontal2 className="menu-item-icon" aria-hidden="true" />
                      Flip Vertical
                    </button>
                    <button type="button" role="menuitem" className="menu-item" onClick={restartPlay}>
                      <RotateCcw className="menu-item-icon" aria-hidden="true" />
                      Restart Play
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={restartAdjustment}
                      disabled={!activeSlideId || saving || Boolean(removingSlideId)}
                    >
                      <Undo2 className="menu-item-icon" aria-hidden="true" />
                      Restart Adjustment
                    </button>
                    {record.kind === 'play' && (
                      <>
                        <div className="account-menu-divider" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          className="menu-item"
                          onClick={() => {
                            setMenuOpen(false)
                            setSimulatorTitle(
                              activeSlideId
                                ? activeSlideTitle || activeSlide?.title || 'Adjustment'
                                : name || 'Untitled Play',
                            )
                            setSimulatorOpen(true)
                          }}
                          disabled={saving || Boolean(removingSlideId)}
                        >
                          <Play className="menu-item-icon" aria-hidden="true" />
                          Simulate in 3D
                        </button>
                        <div className="account-menu-divider" role="separator" />
                      </>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={() => {
                        setMenuOpen(false)
                        setPrintOpen(true)
                      }}
                    >
                      <Printer className="menu-item-icon" aria-hidden="true" />
                      Print...
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="play-designer-toolbar-actions">
            <button
              ref={actionsButtonRef}
              type="button"
              className="hamburger-button"
              aria-haspopup="true"
              aria-expanded={menuOpen}
              aria-label="More play actions"
              onClick={() => {
                setLayoutOpen(false)
                setToolsOpen(false)
                setMenuOpen((open) => !open)
              }}
            >
              <svg
                className="hamburger-icon"
                viewBox="0 0 24 24"
                role="presentation"
                aria-hidden="true"
              >
                <path fill="currentColor" d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z" />
              </svg>
            </button>
            <button
              type="button"
              className="play-designer-cancel secondary-button"
              onClick={handleCancel}
              disabled={saving || !isDirty}
            >
              Cancel
            </button>
            <button
              type="button"
              className="play-designer-save primary-button"
              onClick={handleSave}
              disabled={readOnly || saving || !isDirty}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
        {pathAppearanceVisible ? (
          <div
            className={`player-appearance-panel${selectedDrawing.type === 'line' ? ' line-appearance-panel' : ''}`}
            aria-label={`Appearance for ${selectedPathTool.label} path`}
            onClick={() => finishDrawingPath()}
          >
            <span className="player-label-field">{selectedPathTool.label}</span>
            <div className="player-appearance-group" role="group" aria-label="Path color">
              <button
                type="button"
                className={`player-color-reset${!selectedPath.color ? ' active' : ''}`}
                onClick={() =>
                  updateDrawingAppearance(selectedDrawing.type, selectedPath.id, { color: null })
                }
                aria-pressed={!selectedPath.color}
              >
                Default color
              </button>
              {PLAYER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`player-color-swatch${selectedPath.color === color ? ' active' : ''}`}
                  style={{ '--swatch-color': color }}
                  onClick={() =>
                    updateDrawingAppearance(selectedDrawing.type, selectedPath.id, { color })
                  }
                  aria-label={`Set path color to ${color}`}
                  aria-pressed={selectedPath.color === color}
                />
              ))}
              <label className="player-custom-color" title="Custom color">
                <input
                  type="color"
                  value={selectedPath.color || toolColor(selectedPathTool)}
                  onChange={(event) =>
                    updateDrawingAppearance(selectedDrawing.type, selectedPath.id, {
                      color: event.target.value,
                    })
                  }
                  aria-label="Custom path color"
                />
              </label>
            </div>
            {selectedDrawing.type === 'line' && (
              <div className="player-appearance-group" role="group" aria-label="Line style">
                {['solid', 'dashed', 'dotted'].map((lineStyle) => (
                  <button
                    key={lineStyle}
                    type="button"
                    className={`player-color-reset${(selectedPath.lineStyle || 'solid') === lineStyle ? ' active' : ''}`}
                    onClick={() => updateDrawingAppearance('line', selectedPath.id, { lineStyle })}
                    aria-pressed={(selectedPath.lineStyle || 'solid') === lineStyle}
                    title={`${lineStyle[0].toUpperCase()}${lineStyle.slice(1)} line`}
                  >
                    {lineStyle[0].toUpperCase()}
                    {lineStyle.slice(1)}
                  </button>
                ))}
              </div>
            )}
            {selectedDrawing.type === 'line' &&
              ['dashed', 'dotted'].includes(selectedPath.lineStyle) && (
                <label className="player-label-field line-spacing-field">
                  <span>Spacing</span>
                  <input
                    type="range"
                    min="2"
                    max="20"
                    step="1"
                    value={selectedPath.dashSpacing ?? 4}
                    onChange={(event) =>
                      updateDrawingAppearance('line', selectedPath.id, {
                        dashSpacing: Number(event.target.value),
                      })
                    }
                    aria-label="Line dash spacing"
                  />
                  <output>{selectedPath.dashSpacing ?? 4}</output>
                </label>
              )}
            {appearanceShortcutHint({ includeSegmentNav: true })}
          </div>
        ) : textAppearanceVisible ? (
          <div
            ref={textAppearanceRef}
            className="player-appearance-panel"
            aria-label="Text appearance"
            onClick={() => finishDrawingPath()}
          >
            <span className="player-label-field">Text</span>
            <div className="player-appearance-group" role="group" aria-label="Text color">
              <button
                type="button"
                className={`player-color-reset${!selectedText.color ? ' active' : ''}`}
                onClick={() => updateTextAppearance(selectedText.id, { color: null })}
                aria-pressed={!selectedText.color}
              >
                Default color
              </button>
              {PLAYER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`player-color-swatch${selectedText.color === color ? ' active' : ''}`}
                  style={{ '--swatch-color': color }}
                  onClick={() => updateTextAppearance(selectedText.id, { color })}
                  aria-label={`Set text color to ${color}`}
                  aria-pressed={selectedText.color === color}
                />
              ))}
              <label className="player-custom-color" title="Custom color">
                <input
                  type="color"
                  value={selectedText.color || defaultTextColor}
                  onChange={(event) =>
                    updateTextAppearance(selectedText.id, { color: event.target.value })
                  }
                  aria-label="Custom text color"
                />
              </label>
            </div>
            <label className="text-size-field">
              <span>Size</span>
              <select
                value={selectedText.fontSize || ''}
                onChange={(event) =>
                  updateTextAppearance(selectedText.id, {
                    fontSize: Number(event.target.value) || null,
                  })
                }
                aria-label="Text size"
              >
                <option value="">Default</option>
                {TEXT_FONT_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}px
                  </option>
                ))}
              </select>
            </label>
            <div className="player-appearance-group" role="group" aria-label="Text style">
              {TEXT_STYLE_TOGGLES.map((toggle) => (
                <button
                  key={toggle.id}
                  type="button"
                  className={`text-style-toggle ${toggle.id}${selectedText[toggle.id] ? ' active' : ''}`}
                  onClick={() =>
                    updateTextAppearance(selectedText.id, { [toggle.id]: !selectedText[toggle.id] })
                  }
                  aria-label={toggle.label}
                  aria-pressed={Boolean(selectedText[toggle.id])}
                  title={toggle.label}
                >
                  {toggle.glyph}
                </button>
              ))}
            </div>
            {appearanceShortcutHint()}
          </div>
        ) : zoneAppearanceVisible ? (
          <div
            className="player-appearance-panel"
            aria-label="Zone appearance"
            onClick={() => finishDrawingPath()}
          >
            <span className="player-label-field">Zone</span>
            <div className="player-appearance-group" role="group" aria-label="Zone fill">
              {ZONE_FILLS.map((fill) => {
                const isActive = (selectedZone.fill || DEFAULT_ZONE_FILL) === fill.id
                return (
                  <button
                    key={fill.id}
                    type="button"
                    className={`player-color-swatch zone-fill-swatch ${fill.id}${isActive ? ' active' : ''}`}
                    style={{ '--swatch-color': fill.color }}
                    onClick={() => updateZoneAppearance(selectedZone.id, { fill: fill.id })}
                    aria-label={`${fill.label} fill`}
                    aria-pressed={isActive}
                    title={fill.label}
                  />
                )
              })}
            </div>
            <div className="player-appearance-group" role="group" aria-label="Zone shape">
              {ZONE_SHAPES.map((shape) => {
                const isActive = (selectedZone.shape || 'oval') === shape.id
                return (
                  <button
                    key={shape.id}
                    type="button"
                    className={`text-style-toggle box${isActive ? ' active' : ''}`}
                    onClick={() => updateZoneAppearance(selectedZone.id, { shape: shape.id })}
                    aria-pressed={isActive}
                    title={shape.label}
                  >
                    {shape.label}
                  </button>
                )
              })}
            </div>
            <div className="player-appearance-group" role="group" aria-label="Zone border">
              <button
                type="button"
                className={`text-style-toggle box${selectedZone.border !== false ? ' active' : ''}`}
                onClick={() =>
                  updateZoneAppearance(selectedZone.id, { border: selectedZone.border === false })
                }
                aria-pressed={selectedZone.border !== false}
                title="Show border"
              >
                Border
              </button>
            </div>
            {appearanceShortcutHint()}
          </div>
        ) : (
          <div
            className={`player-appearance-panel${appearanceEnabled ? '' : ' disabled'}`}
            aria-label={
              appearanceEnabled
                ? `Appearance for ${selectedMarker.label || 'player'}`
                : 'Player appearance'
            }
            aria-disabled={!appearanceEnabled}
            onClick={() => finishDrawingPath()}
          >
            <label className="player-label-field">
              <span>Player</span>
              <input
                type="text"
                value={selectedMarker?.label ?? ''}
                onChange={(event) =>
                  updateMarkerAppearance(selectedMarker.id, { label: event.target.value })
                }
                aria-label="Player label"
                disabled={!appearanceEnabled}
              />
            </label>
            <div className="player-appearance-group" role="group" aria-label="Player shape">
              {PLAYER_SHAPES.map(({ id, label, Icon }) => {
                const isActive = appearanceEnabled && (selectedMarker.shape || 'circle') === id
                return (
                  <button
                    key={id}
                    type="button"
                    className={`text-style-toggle player-shape-toggle${isActive ? ' active' : ''}`}
                    onClick={() => updateMarkerAppearance(selectedMarker.id, { shape: id })}
                    aria-label={`${label} player shape`}
                    aria-pressed={isActive}
                    title={label}
                    disabled={!appearanceEnabled}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </button>
                )
              })}
            </div>
            <div className="player-appearance-group" role="group" aria-label="Player color">
              <button
                type="button"
                className={`player-color-reset${appearanceEnabled && !selectedMarker.color ? ' active' : ''}`}
                onClick={() => updateMarkerAppearance(selectedMarker.id, { color: null })}
                aria-pressed={appearanceEnabled && !selectedMarker.color}
                disabled={!appearanceEnabled}
              >
                Team color
              </button>
              {PLAYER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`player-color-swatch${appearanceEnabled && selectedMarker.color === color ? ' active' : ''}`}
                  style={{ '--swatch-color': color }}
                  onClick={() => updateMarkerAppearance(selectedMarker.id, { color })}
                  aria-label={`Set player color to ${color}`}
                  aria-pressed={appearanceEnabled && selectedMarker.color === color}
                  disabled={!appearanceEnabled}
                />
              ))}
              <label className="player-custom-color" title="Custom color">
                <input
                  type="color"
                  value={
                    selectedMarker?.color ||
                    (selectedMarker?.team === 'defense' ? '#b91c1c' : '#1d4ed8')
                  }
                  onChange={(event) =>
                    updateMarkerAppearance(selectedMarker.id, { color: event.target.value })
                  }
                  aria-label="Custom player color"
                  disabled={!appearanceEnabled}
                />
              </label>
            </div>
            <div className="player-appearance-group" role="group" aria-label="Player decoration">
              {PLAYER_DECORATIONS.map((decoration) => {
                const isActive =
                  appearanceEnabled && (selectedMarker.decoration || 'solid') === decoration.id
                const previewColor =
                  selectedMarker?.color ||
                  (activeTheme.id === 'printerFriendly'
                    ? '#374151'
                    : selectedMarker?.team === 'defense'
                      ? '#b91c1c'
                      : '#1d4ed8')
                return (
                  <button
                    key={decoration.id}
                    type="button"
                    className={`player-decoration-option ${decoration.id}${isActive ? ' active' : ''}`}
                    style={decorationPreviewVars(previewColor, activeTheme.id)}
                    onClick={() =>
                      updateMarkerAppearance(selectedMarker.id, { decoration: decoration.id })
                    }
                    aria-label={decoration.label}
                    aria-pressed={isActive}
                    title={decoration.label}
                    disabled={!appearanceEnabled}
                  />
                )
              })}
            </div>
            {(appearanceEnabled || activeTool !== 'select') &&
              appearanceShortcutHint({ includeSegmentNav: appearanceEnabled })}
          </div>
        )}
        <div
          className="play-designer-field-frame"
          onClick={(event) => {
            if (
              activeTool === 'select' &&
              event.target === event.currentTarget &&
              !(shiftLockActive || (hasSelectedItem && event.shiftKey))
            )
              clearSelection()
          }}
        >
          <div
            ref={fieldRef}
            id="play-designer-field"
            className={`play-designer-field${activeTool !== 'select' ? ' drawing' : ''}${shiftLockActive ? ' shift-lock' : ''}${themeClass}${fieldDecorationClass} zone-windowed`}
            style={fieldWindowStyle(fieldWindow)}
            onClick={handleFieldClick}
            onDoubleClick={handleFieldDoubleClick}
            onContextMenu={handleFieldContextMenu}
            onPointerDown={handleFieldPointerDown}
            onPointerMove={handleFieldPointerMove}
            onPointerUp={handleFieldPointerUp}
            onPointerLeave={() => {
              if (!pathDrag) handleFieldPointerUp()
            }}
            onPointerCancel={handleFieldPointerUp}
            onKeyDown={handleKeyDown}
            tabIndex={0}
            role="application"
            aria-label="Play field"
          >
            <span
              className="play-designer-los-line"
              style={{ top: `${losPercent}%` }}
              aria-hidden="true"
            />
            {endZoneBands.map((band) => (
              <div
                key={`${band.top}-${band.height}`}
                className="play-designer-end-zone"
                style={{ top: `${band.top}%`, height: `${band.height}%` }}
                aria-hidden="true"
              />
            ))}
            {goalLinePositions.map((top) => (
              <span
                key={top}
                className="play-designer-goal-line"
                style={{ top: `${top}%` }}
                aria-hidden="true"
              />
            ))}
            {showHashMarks && (
              <div className="play-designer-hash-marks" aria-hidden="true">
                {hashYPositions.flatMap((top) =>
                  hashXPositions.map((left, index) => (
                    <span
                      key={`${top}-${left}`}
                      className={`play-designer-hash-mark${index === 0 || index === hashXPositions.length - 1 ? ' sideline' : ''}`}
                      style={{ left: `${left}%`, top: `${top}%` }}
                    />
                  )),
                )}
              </div>
            )}
            {showYardNumbers &&
              yardNumbers.map((number) =>
                yardNumberX.map((left, side) => (
                  <span key={`${number.yard}-${left}`}>
                    <span
                      className={`play-designer-yard-number ${side === 0 ? 'left' : 'right'}`}
                      style={{ left: `${left}%`, top: `${number.percent}%` }}
                      aria-hidden="true"
                    >
                      {number.label}
                    </span>
                    {number.arrow && (
                      <span
                        className={`play-designer-yard-arrow ${number.arrow}`}
                        style={{ left: `${left}%`, top: `${number.percent}%` }}
                        aria-hidden="true"
                      >
                        {number.arrow === 'up' ? '▲' : '▼'}
                      </span>
                    )}
                  </span>
                )),
              )}
            {isEmpty && (
              <p className="play-designer-hint">
                Drag players to reposition them. Pick a tool, click a player to anchor a line, click
                to add segments, and double-click to finish.
              </p>
            )}
            {zones.map((zone) => {
              const isSelected = zone.id === selectedZoneId && activeTool === 'select'
              return (
                <div
                  key={zone.id}
                  className={`play-designer-zone${isSelected ? ' selected' : ''}`}
                  style={zoneBoxStyle(zone)}
                >
                  <div
                    className={`play-designer-zone-shape${zone.shape === 'rectangle' ? ' rectangle' : ''}${zone.border === false ? ' no-border' : ''}`}
                    style={{ background: zoneFillColor(zone) }}
                    onPointerDown={(event) => handleZonePointerDown(event, zone)}
                    onClick={(event) => event.stopPropagation()}
                    aria-label="Zone"
                  />
                  {isSelected &&
                    ZONE_HANDLES.map((handle) => (
                      <span
                        key={handle.id}
                        className={`play-designer-zone-handle ${handle.id}`}
                        style={{ left: `${handle.left}%`, top: `${handle.top}%` }}
                        onPointerDown={(event) => handleZonePointerDown(event, zone, handle.id)}
                        onClick={(event) => event.stopPropagation()}
                        aria-label={`Resize zone ${handle.id}`}
                      />
                    ))}
                </div>
              )
            })}
            {textAnnotations.map((annotation) => {
              const isSelected = annotation.id === selectedTextId
              const annotationWidth = textAnnotationWidth(
                annotation,
                fieldPxSize.fontFamily ? fieldPxSize : null,
              )
              return (
                <div
                  key={annotation.id}
                  className={`play-designer-text-annotation-wrap${isSelected ? ' selected' : ''}`}
                  style={{ left: `${annotation.x}%`, top: `${annotation.y}%` }}
                >
                  <textarea
                    className={`play-designer-text-annotation${annotation.box ? ' boxed' : ''}${isSelected ? ' selected' : ''}`}
                    style={{ width: `${annotationWidth}px`, ...textAnnotationStyle(annotation) }}
                    value={annotation.text}
                    rows={(annotation.text || '').split('\n').length}
                    wrap="off"
                    placeholder="Enter text"
                    autoFocus={annotation.id === editingTextId}
                    onChange={(event) =>
                      setTextAnnotations((current) =>
                        current.map((item) =>
                          item.id === annotation.id ? { ...item, text: event.target.value } : item,
                        ),
                      )
                    }
                    onPointerDown={(event) => handleTextPointerDown(event, annotation.id)}
                    onClick={(event) => {
                      event.stopPropagation()
                      if (isBlockedByShiftLock(event, { textId: annotation.id }))
                        event.currentTarget.blur()
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                    onBlur={(event) => {
                      const focusRemainsWithinAnnotation =
                        event.currentTarget.parentElement?.contains(event.relatedTarget)
                      const focusMovesToTextAppearance = textAppearanceRef.current?.contains(
                        event.relatedTarget,
                      )
                      if (!annotation.text.trim()) {
                        setTextAnnotations((current) =>
                          current.filter((item) => item.id !== annotation.id),
                        )
                        setSelectedTextId((current) => (current === annotation.id ? null : current))
                        setEditingTextId((current) => (current === annotation.id ? null : current))
                      } else if (!focusRemainsWithinAnnotation) {
                        if (!focusMovesToTextAppearance) {
                          setSelectedTextId((current) => (current === annotation.id ? null : current))
                        }
                        setEditingTextId((current) => (current === annotation.id ? null : current))
                      }
                    }}
                    aria-label="Text annotation"
                  />
                  {isSelected && (
                    <button
                      type="button"
                      className="play-designer-text-delete"
                      aria-label="Delete text annotation"
                      title="Delete text annotation"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation()
                        setTextAnnotations((current) =>
                          current.filter((item) => item.id !== annotation.id),
                        )
                        setSelectedTextId(null)
                        setEditingTextId(null)
                      }}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )
            })}
            <svg
              className="play-designer-routes"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {allDrawings.map((drawing) => {
                const anchor = drawingAnchor(drawing)
                if (!anchor) return null
                const tool = DRAWING_TOOLS.find((t) => t.id === drawing.type)
                const points = [
                  { x: anchor.x, y: anchor.y },
                  ...drawing.points.map((p) => ({ x: anchor.x + p.dx, y: anchor.y + p.dy })),
                ]
                const renderedPoints =
                  tool.id === 'motion' ? motionPathPoints(points, fieldPxSize) : points
                const playerStart =
                  drawing.anchorId && !drawing.blockId && !drawing.motionId && !drawing.origin
                    ? fixedSizeEllipse(anchor, fieldPxSize, 14)
                    : null
                const maskId = `${drawingMaskId}-${drawing.id}`
                const isSelected =
                  selectedDrawing?.type === drawing.type && selectedDrawing?.id === drawing.id
                const color = drawing.color || toolColor(tool)
                const cap = tool.endCap === 'tbar' ? tbarCap(points) : null
                const arrow = tool.arrow ? arrowCap(points) : null
                const motionCap =
                  tool.id === 'motion' && points.length > 1
                    ? fixedSizeEllipse(points.at(-1), fieldPxSize, MOTION_CAP_RADIUS_PX)
                    : null
                return (
                  <g
                    key={drawing.id}
                    className={
                      isSelected ? 'play-designer-drawing selected' : 'play-designer-drawing'
                    }
                    mask={playerStart ? `url(#${maskId})` : undefined}
                  >
                    {playerStart && (
                      <defs>
                        <mask
                          id={maskId}
                          maskUnits="userSpaceOnUse"
                          x="0"
                          y="0"
                          width="100"
                          height="100"
                          style={{ maskType: 'luminance' }}
                        >
                          <rect width="100" height="100" fill="white" />
                          <ellipse {...playerStart} fill="black" />
                        </mask>
                      </defs>
                    )}
                    {isSelected && (
                      <g className="play-designer-selection-halo">
                        <path d={pathData(renderedPoints)} />
                        {cap && <line x1={cap.x1} y1={cap.y1} x2={cap.x2} y2={cap.y2} />}
                        {arrow && <polygon points={arrow} />}
                        {motionCap && <ellipse {...motionCap} />}
                      </g>
                    )}
                    <path
                      className={`play-designer-route${tool.id === 'coverage' ? ' coverage' : ''}${isSelected ? ' selected' : ''}`}
                      d={pathData(tool.id === 'blitz' ? renderedPoints.slice(0, 2) : renderedPoints)}
                      stroke={color}
                      strokeDasharray={
                        tool.id === 'blitz'
                          ? BLITZ_FIRST_SEGMENT_DASH
                          : toolDash(tool, drawing) || undefined
                      }
                      strokeLinecap={
                        tool.id === 'dtb' || (tool.id === 'line' && drawing.lineStyle === 'dotted')
                          ? 'round'
                          : undefined
                      }
                      strokeLinejoin={tool.id === 'line' ? 'round' : undefined}
                      onClick={(event) => handleDrawingClick(event, drawing.type, drawing.id)}
                    />
                    <path
                      className="play-designer-path-hit"
                      d={pathData(points)}
                      onPointerDown={(event) =>
                        handleDrawingPointerDown(event, drawing.type, drawing)
                      }
                      onClick={(event) => handleDrawingClick(event, drawing.type, drawing.id)}
                    />
                    {tool.id === 'blitz' && points.length > 2 && (
                      <path
                        className={`play-designer-route${isSelected ? ' selected' : ''}`}
                        d={pathData(points.slice(1))}
                        stroke={color}
                        onClick={(event) => handleDrawingClick(event, drawing.type, drawing.id)}
                      />
                    )}
                    {cap && (
                      <>
                        <line
                          className={`play-designer-block-cap${drawing.type === 'block' && hoveredBlockCapId === drawing.id && BLOCK_ANCHOR_TOOLS.has(activeTool) && !activeChain ? ' anchor-hover' : ''}`}
                          x1={cap.x1}
                          y1={cap.y1}
                          x2={cap.x2}
                          y2={cap.y2}
                          stroke={color}
                          strokeWidth={TBAR_THICKNESS_PX}
                          vectorEffect="non-scaling-stroke"
                          onClick={(event) => handleDrawingClick(event, drawing.type, drawing.id)}
                        />
                        {drawing.type === 'block' && (
                          <line
                            x1={cap.x1}
                            y1={cap.y1}
                            x2={cap.x2}
                            y2={cap.y2}
                            stroke="transparent"
                            strokeWidth={16}
                            vectorEffect="non-scaling-stroke"
                            pointerEvents={shiftLockActive && !isSelected ? 'none' : 'stroke'}
                            onPointerEnter={(event) => {
                              if (
                                isBlockedByShiftLock(event, {
                                  drawing: { type: drawing.type, id: drawing.id },
                                })
                              )
                                return
                              if (BLOCK_ANCHOR_TOOLS.has(activeTool) && !activeChain)
                                setHoveredBlockCapId(drawing.id)
                            }}
                            onPointerLeave={() => setHoveredBlockCapId(null)}
                            onClick={(event) => handleBlockCapClick(event, drawing)}
                          />
                        )}
                      </>
                    )}
                    {arrow && (
                      <polygon
                        points={arrow}
                        fill={color}
                        onClick={(event) => handleDrawingClick(event, drawing.type, drawing.id)}
                      />
                    )}
                    {motionCap && (
                      <ellipse
                        {...motionCap}
                        fill={color}
                        stroke="#fff"
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </g>
                )
              })}
              {alignmentGuides.map(({ side, points }) => (
                <line
                  key={side}
                  className="play-designer-alignment-guide"
                  x1={points[0].x}
                  y1={points[0].y}
                  x2={points[1].x}
                  y2={points[1].y}
                />
              ))}
              {activeChain &&
                chainAnchor &&
                (() => {
                  const tool = DRAWING_TOOLS.find((t) => t.id === activeChain.type)
                  const points = [
                    { x: chainAnchor.x, y: chainAnchor.y },
                    ...activeChain.points.map((p) => ({
                      x: chainAnchor.x + p.dx,
                      y: chainAnchor.y + p.dy,
                    })),
                  ]
                  if (cursorPos) points.push(cursorPos)
                  const renderedPoints =
                    tool.id === 'motion' ? motionPathPoints(points, fieldPxSize) : points
                  const playerStart =
                    activeChain.anchorId &&
                    !activeChain.blockId &&
                    !activeChain.motionId &&
                    !activeChain.origin
                      ? fixedSizeEllipse(chainAnchor, fieldPxSize, 14)
                      : null
                  const maskId = `${drawingMaskId}-preview`
                  const cap = tool.endCap === 'tbar' ? tbarCap(points) : null
                  const arrow = tool.arrow ? arrowCap(points) : null
                  const motionCap =
                    tool.id === 'motion' && points.length > 1
                      ? fixedSizeEllipse(points.at(-1), fieldPxSize, MOTION_CAP_RADIUS_PX)
                      : null
                  return (
                    <g mask={playerStart ? `url(#${maskId})` : undefined}>
                      {playerStart && (
                        <defs>
                          <mask
                            id={maskId}
                            maskUnits="userSpaceOnUse"
                            x="0"
                            y="0"
                            width="100"
                            height="100"
                            style={{ maskType: 'luminance' }}
                          >
                            <rect width="100" height="100" fill="white" />
                            <ellipse {...playerStart} fill="black" />
                          </mask>
                        </defs>
                      )}
                      <path
                        d={pathData(
                          tool.id === 'blitz' ? renderedPoints.slice(0, 2) : renderedPoints,
                        )}
                        stroke={toolColor(tool)}
                        strokeDasharray={
                          tool.id === 'blitz' ? BLITZ_FIRST_SEGMENT_DASH : toolDash(tool) || undefined
                        }
                        strokeLinecap={tool.id === 'dtb' ? 'round' : undefined}
                        strokeLinejoin={tool.id === 'line' ? 'round' : undefined}
                        className="play-designer-route preview"
                      />
                      {tool.id === 'blitz' && points.length > 2 && (
                        <path
                          d={pathData(points.slice(1))}
                          stroke={toolColor(tool)}
                          className="play-designer-route preview"
                        />
                      )}
                      {cap && (
                        <line
                          x1={cap.x1}
                          y1={cap.y1}
                          x2={cap.x2}
                          y2={cap.y2}
                          stroke={toolColor(tool)}
                          strokeWidth={TBAR_THICKNESS_PX}
                          vectorEffect="non-scaling-stroke"
                          className="play-designer-route preview"
                        />
                      )}
                      {arrow && <polygon points={arrow} fill={toolColor(tool)} />}
                      {motionCap && (
                        <ellipse
                          {...motionCap}
                          fill={toolColor(tool)}
                          stroke="#fff"
                          strokeWidth="1.5"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                    </g>
                  )
                })()}
            </svg>
            {!activeChain && MOTION_CAP_ANCHOR_TOOLS.has(activeTool) && (
              <div className="play-designer-motion-cap-controls">
                {drawings.motion.map((drawing) => {
                  const anchor = drawingAnchor(drawing)
                  const end = drawing.points.at(-1)
                  if (!anchor || !end) return null
                  const endpoint = { x: anchor.x + end.dx, y: anchor.y + end.dy }
                  return (
                    <button
                      key={drawing.id}
                      type="button"
                      className="play-designer-motion-cap-hit"
                      style={{ left: `${endpoint.x}%`, top: `${endpoint.y}%` }}
                      aria-label="Start path from Motion endpoint"
                      title="Start path from Motion endpoint"
                      onClick={(event) => handleMotionCapClick(event, drawing)}
                    />
                  )
                })}
              </div>
            )}
            {pathAppearanceVisible &&
              (() => {
                const anchor = drawingAnchor(selectedPath)
                if (!anchor) return null
                const points = [
                  anchor,
                  ...selectedPath.points.map((point) => ({
                    x: anchor.x + point.dx,
                    y: anchor.y + point.dy,
                  })),
                ]
                const label = selectedPathTool.label.toLowerCase()
                return (
                  <div className="play-designer-line-controls">
                    {points.slice(1).map((point, index) => (
                      <span
                        key={`segment-${index}`}
                        className="play-designer-line-handle segment"
                        style={{
                          left: `${(points[index].x + point.x) / 2}%`,
                          top: `${(points[index].y + point.y) / 2}%`,
                        }}
                        aria-label={`Move ${label} segment ${index + 1}`}
                        onPointerDown={(event) =>
                          handleDrawingPointerDown(event, selectedDrawing.type, selectedPath, [
                            index,
                            index + 1,
                          ])
                        }
                        onClick={(event) =>
                          handleDrawingClick(event, selectedDrawing.type, selectedPath.id)
                        }
                      />
                    ))}
                    {points.map((point, index) =>
                      index === 0 && selectedDrawing.type !== 'line' ? null : (
                        <span
                          key={`vertex-${index}`}
                          className="play-designer-line-handle"
                          style={{ left: `${point.x}%`, top: `${point.y}%` }}
                          aria-label={`Reshape ${label} point ${index + 1}`}
                          onPointerDown={(event) =>
                            handleDrawingPointerDown(event, selectedDrawing.type, selectedPath, [
                              index,
                            ])
                          }
                          onClick={(event) =>
                            handleDrawingClick(event, selectedDrawing.type, selectedPath.id)
                          }
                        />
                      ),
                    )}
                  </div>
                )
              })()}
            {markers.map((marker) => {
              const animation = playerAnimation?.players[marker.id]
              const progress = playerAnimation?.progress || 0
              // Smoothstep eases the marker motion at both ends of the animation.
              const easedProgress = progress * progress * (3 - 2 * progress)
              const displayMarker = animation
                ? {
                    ...marker,
                    x: animation.fromX + (animation.toX - animation.fromX) * easedProgress,
                    y: animation.fromY + (animation.toY - animation.fromY) * easedProgress,
                  }
                : marker
              const isMarkerSelected =
                marker.id === selectedId || multiSelectedIds.includes(marker.id)
              return (
                <Fragment key={marker.id}>
                  <button
                    type="button"
                    data-marker-id={marker.id}
                    className={`play-designer-marker ${marker.team || 'offense'} ${marker.decoration || 'solid'}${marker.shape === 'rectangle' ? ' rectangle' : ''}${marker.color ? ' color-override' : ''}${isMarkerSelected ? ' selected' : ''}${PATH_ANCHOR_TOOLS.has(activeTool) ? ' anchorable' : ''}${themeClass}`}
                    style={markerStyleVars(displayMarker, activeTheme.id)}
                    draggable={false}
                    onDragStart={(event) => event.preventDefault()}
                    onPointerDown={(event) => handleMarkerPointerDown(event, marker.id)}
                    onClick={(event) => handleMarkerClick(event, marker.id)}
                    aria-label="Player marker"
                  >
                    {marker.label}
                  </button>
                  <span
                    className={`play-designer-marker-hit${marker.shape === 'rectangle' ? ' rectangle' : ''}${isMarkerSelected ? ' selected' : ''}${PATH_ANCHOR_TOOLS.has(activeTool) ? ' anchorable' : ''}`}
                    style={{ left: `${displayMarker.x}%`, top: `${displayMarker.y}%` }}
                    onPointerDown={(event) => handleMarkerPointerDown(event, marker.id)}
                    onClick={(event) => handleMarkerClick(event, marker.id)}
                    aria-hidden="true"
                  />
                </Fragment>
              )
            })}
            {marquee?.active && (
              <div
                className="play-designer-marquee"
                style={{
                  left: `${Math.min(marquee.start.x, marquee.end.x)}%`,
                  top: `${Math.min(marquee.start.y, marquee.end.y)}%`,
                  width: `${Math.abs(marquee.end.x - marquee.start.x)}%`,
                  height: `${Math.abs(marquee.end.y - marquee.start.y)}%`,
                }}
                aria-hidden="true"
              />
            )}
          </div>
        </div>
      </div>
      <div className="play-designer-details">
        {['play', 'scoutPlay'].includes(record.kind) && (
          <>
            <div
              className={`play-designer-slides${themeClass}`}
              style={{ '--field-display-width': `${fieldPxSize.width}px` }}
              aria-busy={slidesLoading}
            >
              <div className="play-designer-sheet-tabs" role="tablist" aria-label="Play adjustments">
                <div className={`play-designer-tab-item${!activeSlideId ? ' active' : ''}`}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!activeSlideId}
                    aria-controls="play-designer-field"
                    className="play-designer-tab"
                    onClick={() => activateSlide(null)}
                    disabled={saving || Boolean(removingSlideId)}
                    title={name || 'Saved play'}
                  >
                    <span>{name || 'Untitled Play'}</span>
                  </button>
                  {record.kind === 'play' && (
                    <button
                      type="button"
                      className="play-designer-tab-action play-designer-tab-simulate"
                      aria-expanded={simulatorOpen}
                      aria-label="Simulate 3D"
                      title="Simulate 3D"
                      onClick={() => {
                        if (activeSlideId) activateSlide(null)
                        setSimulatorTitle(name || 'Untitled Play')
                        setSimulatorOpen(true)
                      }}
                      disabled={saving || Boolean(removingSlideId)}
                    >
                      <Play size={12} aria-hidden="true" />
                      <span className="play-designer-tab-sim-label">3D</span>
                    </button>
                  )}
                </div>
                {slides.map((slide, index) => {
                  const title = slideDraftTitles[slide.id] || slide.title || `Adjustment ${index + 1}`
                  const isActive = slide.id === activeSlideId
                  return (
                    <div
                      className={`play-designer-tab-item${isActive ? ' active' : ''}`}
                      key={slide.id}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls="play-designer-field"
                        className="play-designer-tab"
                        onClick={() => activateSlide(slide.id)}
                        disabled={saving || Boolean(removingSlideId)}
                        title={title}
                      >
                        <span>{title}</span>
                      </button>
                      <button
                        type="button"
                        className="play-designer-tab-action"
                        aria-label={`Run ${title}`}
                        title={`Run ${title}`}
                        onClick={() => runAdjustment(slide)}
                        disabled={saving || Boolean(removingSlideId)}
                      >
                        <ArrowRightLeft size={14} aria-hidden="true" />
                      </button>
                      {record.kind === 'play' && (
                        <button
                          type="button"
                          className="play-designer-tab-action play-designer-tab-simulate"
                          aria-expanded={simulatorOpen}
                          aria-label={`Simulate 3D ${title}`}
                          title={`Simulate 3D ${title}`}
                          onClick={() => {
                            if (!isActive) activateSlide(slide.id)
                            setSimulatorTitle(title)
                            setSimulatorOpen(true)
                          }}
                          disabled={saving || Boolean(removingSlideId)}
                        >
                          <Play size={12} aria-hidden="true" />
                          <span className="play-designer-tab-sim-label">3D</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="play-designer-tab-action play-designer-tab-edit"
                        aria-label={`Rename ${title}`}
                        title={`Rename ${title}`}
                        onClick={() => openAdjustmentRename(slide)}
                        disabled={readOnly || saving || Boolean(removingSlideId)}
                      >
                        <Pencil size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="play-designer-tab-action remove"
                        aria-label={`Delete ${title}`}
                        title={`Delete ${title}`}
                        onClick={() => setSlideToDelete(slide)}
                        disabled={readOnly || !canDelete || saving || removingSlideId === slide.id}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    </div>
                  )
                })}
                <button
                  type="button"
                  className="play-designer-tab play-designer-add-adjustment"
                  onClick={handleAddAdjustment}
                  disabled={
                    readOnly ||
                    slidesLoading ||
                    slidesLoadError ||
                    saving ||
                    slides.length >= MAX_ADJUSTMENT_SLIDES
                  }
                  title={
                    slides.length >= MAX_ADJUSTMENT_SLIDES
                      ? 'Maximum of 3 adjustments'
                      : 'Add an adjustment slide'
                  }
                  aria-label={
                    slides.length >= MAX_ADJUSTMENT_SLIDES
                      ? 'Maximum of 3 adjustments reached'
                      : 'Add Adjustment'
                  }
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Add Adjustment</span>
                </button>
              </div>
              {assignmentsAvailable && (
                <button
                  type="button"
                  className="play-designer-assignments-toggle"
                  ref={assignmentsAnchorRef}
                  aria-controls={assignmentsId}
                  aria-expanded={assignmentsOpen}
                  aria-label={
                    assignmentsOpen ? 'Close player assignments' : 'Open player assignments'
                  }
                  title={assignmentsOpen ? 'Close player assignments' : 'Open player assignments'}
                  onClick={navigateAssignments}
                >
                  <ClipboardList size={16} aria-hidden="true" />
                  <span>Player Assignments</span>
                  {assignmentsUndocked && <ExternalLink size={16} aria-hidden="true" />}
                </button>
              )}
              {record.kind === 'scoutPlay' && (
                <button
                  type="button"
                  className="play-designer-scouting-toggle"
                  ref={scoutingTendenciesAnchorRef}
                  aria-controls={scoutingTendenciesId}
                  aria-expanded={scoutingTendenciesOpen}
                  aria-label={
                    scoutingTendenciesOpen ? 'Close Scouting Tendencies' : 'Open Scouting Tendencies'
                  }
                  title={
                    scoutingTendenciesOpen ? 'Close Scouting Tendencies' : 'Open Scouting Tendencies'
                  }
                  onClick={() => setScoutingTendenciesOpen((current) => !current)}
                >
                  <ClipboardList size={16} aria-hidden="true" />
                  <span>Scouting Tendencies</span>
                  {scoutingTendenciesUndocked && <ExternalLink size={16} aria-hidden="true" />}
                </button>
              )}
            </div>
          </>
        )}
        {record.kind === 'play' && (
          <SimulatorViewer
            open={simulatorOpen}
            onClose={() => setSimulatorOpen(false)}
            subjectName={simulatorTitle}
            record={record}
            category={category}
            fieldZone={fieldZoneForCategory(category, fieldZone)}
            perspective={perspective}
            losPercent={losPercent}
            losYards={fieldWindow.los}
            fieldLengthYards={fieldWindow.yards}
            markers={markers}
            drawings={drawings}
          />
        )}
        {assignmentsAvailable && (
          <PlayerAssignments
            id={assignmentsId}
            sectionRef={assignmentsRef}
            anchorRef={assignmentsAnchorRef}
            fieldHeight={fieldPxSize.height}
            open={assignmentsOpen}
            markers={markers}
            selectedMarkerId={selectedId}
            onSelectMarker={selectAssignmentMarker}
            parentCategory={record.parentCategory}
            category={category}
            perspective={perspective}
            readOnly={readOnly}
            saving={saving}
            undocked={assignmentsUndocked}
            onUndockedChange={handleAssignmentsUndockedChange}
            onOpenChange={setAssignmentsOpen}
            onChange={(markerId, value) =>
              setMarkers((current) => updatePlayerAssignment(current, markerId, value))
            }
            onAlignmentChange={(markerId, value) =>
              setMarkers((current) => updatePlayerAlignment(current, markerId, value))
            }
            onSimulatorRulesChange={(markerId, value) =>
              setMarkers((current) => updatePlayerSimulatorRules(current, markerId, value))
            }
          />
        )}
        {record.kind === 'scoutPlay' && (
          <ScoutingTendencies
            id={scoutingTendenciesId}
            sectionRef={scoutingTendenciesRef}
            anchorRef={scoutingTendenciesAnchorRef}
            fieldHeight={fieldPxSize.height}
            open={scoutingTendenciesOpen}
            rows={scoutingTendencies}
            readOnly={readOnly}
            saving={saving}
            undocked={scoutingTendenciesUndocked}
            onUndockedChange={handleScoutingTendenciesUndockedChange}
            onOpenChange={setScoutingTendenciesOpen}
            onChange={changeScoutingTendency}
          />
        )}
      </div>
    </section>
  )
}
