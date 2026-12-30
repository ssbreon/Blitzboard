/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, BookOpenCheck, CalendarDays, Check, ChevronDown, ChevronRight, ClipboardList, Clock3, CornerDownRight, GripVertical, Menu, Paperclip, Pencil, Plus, Printer, RefreshCw, Save, Table2, Trash2, UserCheck, Users } from 'lucide-react'
import { AttendanceDialog } from './AttendanceDialog'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'
import { DeleteConfirmationDialog } from './DeleteConfirmationDialog'
import { DialogCloseButton } from './DialogCloseButton'
import { CategoryBadge } from './CategoryBadge'
import { DataGrid } from './DataGrid'
import { ToolbarPlusIcon } from './ToolbarPlusIcon'
import { linkedPracticeEventIds, GAME_UNITS, practiceScriptCardIdForUnit } from '../utils/gamePlanWorkspace'
import {
  PRACTICE_PLAN_GRID_COLUMNS,
  cascadePracticePeriodStarts,
  createEmptyPracticeActivity,
  createEmptyPracticePeriod,
  defaultPracticePeriodStart,
  expandPracticePeriods,
  isPracticePeriodBlank,
  practicePeriodEndTime,
  practicePeriodGroupBreakdown,
  practicePlanGridRows,
  practiceSheetDateLabel,
  practiceSheetTimeLabel,
  reorderPracticePeriods,
  reorderPracticeSheetAttachments,
} from '../utils/practiceSheet'
import './PracticeSheet.css'
import './GamePlanWorkspace.css'

const CREATE_PRACTICE_SCRIPT_OPTION = '__create_new_practice_script__'

function defaultPeriodScriptName(eventName, periodName, unit) {
  const base = periodName?.trim() || eventName?.trim() || 'Practice'
  return `${base} - ${unit} Script`
}

/** Render a practice plan and manage its editing, loading, and save lifecycle. */
export function PracticeSheet({
  api,
  eventId,
  canEdit,
  canDelete = false,
  canCreatePracticeScript = true,
  periodSuggestions = [],
  activityGroupSuggestions = [],
  onEditEvent,
  onSaved,
  onGuardChange,
  requestLeave,
  onEventLoaded,
  playbooks,
  playbooksLoading = false,
  onCreatePracticeScript,
  onOpenScript,
  onPrintAttachments,
}) {
  const [event, setEvent] = useState(null)
  const [sheet, setSheet] = useState({ periods: [] })
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [staffError, setStaffError] = useState(null)
  const [staffNames, setStaffNames] = useState([])
  const coachSuggestionsId = useId()
  const activityGroupSuggestionsId = useId()
  const [revision, setRevision] = useState(0)
  const [practicePlanView, setPracticePlanView] = useState('planning')
  const [menuOpen, setMenuOpen] = useState(false)
  const [attendanceDialogOpen, setAttendanceDialogOpen] = useState(false)
  const [activityToDelete, setActivityToDelete] = useState(null)
  const [periodToDelete, setPeriodToDelete] = useState(null)
  const [scriptToDelete, setScriptToDelete] = useState(null)
  const [deletedScriptIds, setDeletedScriptIds] = useState([])
  const menuRef = useRef(null)
  const periodListRef = useRef(null)
  const pendingPeriodScrollRef = useRef(null)
  const pendingActivityFocusRef = useRef(null)
  const [schedulePlaybooks, setSchedulePlaybooks] = useState([])
  const [createdScripts, setCreatedScripts] = useState([])
  const [loadedPlaybooksFor, setLoadedPlaybooksFor] = useState(null)
  const loadingPlaybooks = playbooks === undefined && Boolean(event) && (loadedPlaybooksFor?.api !== api || loadedPlaybooksFor?.event !== event)
  const [newScriptDialog, setNewScriptDialog] = useState(null)
  const [creatingScript, setCreatingScript] = useState(false)
  const [newScriptError, setNewScriptError] = useState(null)
  const [prevStaffSource, setPrevStaffSource] = useState({ api, canEdit })
  if (prevStaffSource.api !== api || prevStaffSource.canEdit !== canEdit) {
    setPrevStaffSource({ api, canEdit })
    setStaffNames([])
    setStaffError(null)
  }
  const [attachmentDialogOpen, setAttachmentDialogOpen] = useState(false)
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState(new Set())
  const [draggingAttachmentId, setDraggingAttachmentId] = useState(null)
  const [attachmentDropTarget, setAttachmentDropTarget] = useState(null)
  const [printDialogOpen, setPrintDialogOpen] = useState(false)
  const [printAttachmentsSelected, setPrintAttachmentsSelected] = useState(true)
  const [draggingPeriodId, setDraggingPeriodId] = useState(null)
  const [periodDropTarget, setPeriodDropTarget] = useState(null)
  const [draggingActivity, setDraggingActivity] = useState(null)
  const [activityDropTarget, setActivityDropTarget] = useState(null)
  const [teamLogo, setTeamLogo] = useState(null)
  const [teamInfo, setTeamInfo] = useState(null)
  const teamLogoUrl = teamLogo?.api === api ? teamLogo.url : null
  const teamName = teamInfo?.api === api ? teamInfo.name : ''

  const getCanEdit = useEffectEvent(() => canEdit)

  useEffect(() => {
    let active = true
    let objectUrl = null
    if (!api?.workspaceLogo) return () => { active = false }

    api.workspaceLogo().then((logo) => {
      if (!active || !logo) return
      objectUrl = URL.createObjectURL(logo)
      setTeamLogo({ api, url: objectUrl })
    }).catch(() => {})

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [api])

  useEffect(() => {
    let active = true
    if (!api?.workspace) return () => { active = false }

    api.workspace().then((workspace) => {
      if (!active || !workspace) return
      const name = workspace.kind === 'individual' ? '' : workspace.name?.trim() || ''
      setTeamInfo({ api, name, kind: workspace.kind })
    }).catch(() => {})

    return () => { active = false }
  }, [api])

  useEffect(() => {
    // Ignore a response if this event load is superseded or the sheet unmounts.
    let active = true
    api.getScheduleEvent(eventId).then((result) => {
      if (!active) return
      setEvent(result)
      setCreatedScripts([])
      onEventLoaded?.(result)
      const isInitialPracticeSheet = !result.practiceSheet
      const practiceSheet = result.practiceSheet || { periods: [] }
      const hasEmptyGroups = practiceSheet.periods?.some((period) => period.activities?.some((activity) => activity.group == null))
      const hasMissingGroupBreakdown = practiceSheet.periods?.some((period) => period.groupBreakdown !== 'Yes' && period.groupBreakdown !== 'No')
      const shouldNormalize = hasEmptyGroups || hasMissingGroupBreakdown
      // Normalize legacy period fields on load so group breakdowns and activities have consistent defaults.
      const normalizedSheet = shouldNormalize ? {
        ...practiceSheet,
        periods: practiceSheet.periods.map((period) => ({
          ...period,
          groupBreakdown: period.groupBreakdown === 'Yes' ? 'Yes' : 'No',
          activities: (period.activities || []).map((activity) => activity.group == null ? { ...activity, group: 'Team' } : activity),
        })),
      } : practiceSheet
      const basePeriods = normalizedSheet.periods || []
      const displayPeriods = isInitialPracticeSheet && getCanEdit() ? expandPracticePeriods(basePeriods, result.startTime) : basePeriods
      setSheet({ ...normalizedSheet, periods: displayPeriods })
      setDirty(Boolean(getCanEdit() && shouldNormalize))
      setError(null)
    }).catch((failure) => { if (active) setError(failure) })
    return () => { active = false }
  }, [api, eventId, revision, onEventLoaded])

  useEffect(() => {
    if (!canEdit) return undefined
    let active = true
    api.members()
      .then(({ items }) => {
        if (active) setStaffNames([...new Set(items.map((member) => member.name?.trim()).filter(Boolean))])
      })
      .catch((failure) => { if (active) setStaffError(failure) })
    return () => { active = false }
  }, [api, canEdit])

  useEffect(() => {
    // Prefer playbooks supplied by the parent; fetch only when this sheet owns the lookup.
    if (playbooks !== undefined || !event) return undefined
    let active = true
    api.listPlaybooks()
      .then(({ items }) => {
        if (!active) return
        setSchedulePlaybooks(items)
      })
      .catch((failure) => { if (active) { setSchedulePlaybooks([]); setError(failure) } })
      .finally(() => { if (active) setLoadedPlaybooksFor({ api, event }) })
    return () => { active = false }
  }, [api, event, playbooks])

  useEffect(() => {
    function warnBeforeUnload(event) {
      // Keep browser close or reload from silently discarding an edited sheet.
      if (dirty) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [dirty])

  const save = useCallback(async () => {
    const periodsToSave = (sheet.periods || []).filter((period) => !isPracticePeriodBlank(period))
    // Reject incomplete timings before sending the sheet to the API.
    if (periodsToSave.some((period) => !period.startTime || !practicePeriodEndTime(period.startTime, period.duration))) {
      setError(new Error('Every practice period needs a valid Start time and a Minutes value greater than zero.'))
      return false
    }
    setBusy(true)
    setError(null)
    try {
      const saved = await api.updateScheduleEvent(eventId, { practiceSheet: { ...sheet, periods: periodsToSave } })
      setEvent(saved)
      setDirty(false)
      onSaved?.()
      return true
    } catch (failure) { setError(failure) }
    finally { setBusy(false) }
    return false
  }, [api, eventId, onSaved, sheet])

  useEffect(() => {
    // Let the parent save the latest sheet before continuing navigation.
    onGuardChange?.({ dirty, saving: busy, canSave: true, save })
    return () => onGuardChange?.(null)
  }, [dirty, busy, onGuardChange, save])

  useEffect(() => {
    if (!menuOpen) return undefined
    function handleOutsideClick(event) {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    function handleEscape(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        // Return keyboard focus to the control that opened the menu.
        menuRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuOpen])

  function changePeriods(update) {
    // Centralize period edits so every change also marks the sheet as unsaved.
    setSheet((current) => ({ ...current, periods: update(current.periods || []) }))
    setDirty(true)
  }

  // Add a period after the valid schedule end and scroll it into view.
  function addPeriod() {
    const period = periods.length
      ? createEmptyPracticePeriod(practicePeriodEndTime(lastPeriod?.startTime, lastPeriod?.duration))
      : createEmptyPracticePeriod(defaultPracticePeriodStart(event.startTime), '15', 'STRETCH')
    pendingPeriodScrollRef.current = period.id
    changePeriods((current) => [...current, period])
  }

  function scrollNewPeriodIntoView(element, periodId) {
    if (!element || pendingPeriodScrollRef.current !== periodId || !periodListRef.current) return
    const list = periodListRef.current
    const overflow = element.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom
    if (overflow > 0) list.scrollTop += overflow
    pendingPeriodScrollRef.current = null
  }

  // Focus the first empty Activity field when a period's group breakdown is expanded.
  function focusOpenedPeriodActivity(element, periodId, collapsed) {
    if (!element || collapsed || pendingActivityFocusRef.current !== periodId) return
    pendingActivityFocusRef.current = null
    const inputs = [...element.querySelectorAll('.practice-activity-name-field input')]
    const target = inputs.find((input) => !input.value) || inputs[0]
    target?.focus()
  }

  // Apply period edits and recalculate later start times after timing changes.
  function changePeriod(index, patch) {
    changePeriods((periods) => {
      const next = periods.map((period, current) => current === index ? { ...period, ...patch } : period)
      // A timing edit shifts only later periods; the edited period keeps its chosen start time.
      return Object.hasOwn(patch, 'startTime') || Object.hasOwn(patch, 'duration')
        ? cascadePracticePeriodStarts(next, index + 1)
        : next
    })
  }

  function changeActivity(periodIndex, activityIndex, patch) {
    changePeriods((periods) => periods.map((period, current) => current === periodIndex
      ? { ...period, activities: (period.activities || []).map((activity, index) => index === activityIndex ? { ...activity, ...patch } : activity) }
      : period))
  }

  function movePeriod(index, direction) {
    changePeriods((periods) => reorderPracticePeriods(periods, index, index + direction))
  }

  function reorderActivities(periodIndex, fromIndex, toIndex) {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return
    changePeriods((current) => current.map((period, index) => {
      if (index !== periodIndex) return period
      const activities = [...(period.activities || [])]
      if (fromIndex >= activities.length || toIndex >= activities.length) return period
      const [moved] = activities.splice(fromIndex, 1)
      activities.splice(toIndex, 0, moved)
      return { ...period, activities }
    }))
  }

  function dragActivityOver(event, periodIndex, targetIndex, targetId) {
    if (!draggingActivity || draggingActivity.periodIndex !== periodIndex || draggingActivity.id === targetId) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    const after = event.clientY > rect.top + rect.height / 2
    setActivityDropTarget((current) => current?.id === targetId && current.after === after ? current : { periodIndex, id: targetId, index: targetIndex, after })
  }

  function dropActivity(event, periodIndex, targetIndex) {
    if (!draggingActivity || draggingActivity.periodIndex !== periodIndex) return
    event.preventDefault()
    event.stopPropagation()
    const sourceIndex = draggingActivity.index
    const rect = event.currentTarget.getBoundingClientRect()
    const insertionIndex = targetIndex + (event.clientY > rect.top + rect.height / 2 ? 1 : 0)
    const destination = sourceIndex < insertionIndex ? insertionIndex - 1 : insertionIndex
    reorderActivities(periodIndex, sourceIndex, destination)
    setDraggingActivity(null)
    setActivityDropTarget(null)
  }

  function dragPeriodOver(event, targetIndex, targetId) {
    if (!draggingPeriodId || draggingPeriodId === targetId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    const after = event.clientY > rect.top + rect.height / 2
    setPeriodDropTarget((current) => current?.id === targetId && current.after === after ? current : { id: targetId, index: targetIndex, after })
  }

  // Reorder a period from the native drag payload or the tracked drag state.
  function dropPeriod(event, targetIndex) {
    event.preventDefault()
    // Native drag data survives the pointer interaction; state is the fallback for browsers without it.
    const sourceId = event.dataTransfer.getData('text/plain') || draggingPeriodId
    const sourceIndex = periods.findIndex((period, index) => (period.id || String(index)) === sourceId)
    if (sourceIndex >= 0) {
      const rect = event.currentTarget.getBoundingClientRect()
      const insertionIndex = targetIndex + (event.clientY > rect.top + rect.height / 2 ? 1 : 0)
      // Removing an earlier source shifts the insertion point back by one.
      const destination = sourceIndex < insertionIndex ? insertionIndex - 1 : insertionIndex
      changePeriods((current) => reorderPracticePeriods(current, sourceIndex, destination))
    }
    setDraggingPeriodId(null)
    setPeriodDropTarget(null)
  }

  function finishPeriodDrag() {
    setDraggingPeriodId(null)
    setPeriodDropTarget(null)
  }

  function refreshPractice() {
    setMenuOpen(false)
    requestLeave(() => setRevision((value) => value + 1), 'Refresh Practice Sheet')
  }

  if (!event) return <section className="practice-sheet">
    <ErrorDialog error={error} message="We couldn't load this practice." />
    {error ? (
      <button
        type="button"
        className="secondary-button"
        onClick={() => setRevision((value) => value + 1)}
      >
        Retry
      </button>
    ) : (
      <LoadingIndicator label="Loading practice..." />
    )}
  </section>

  const periods = sheet.periods || []
  const canTakeAttendance = canEdit && typeof api.roster === 'function' && !(teamInfo?.api === api && teamInfo.kind === 'individual')
  const attendanceStatuses = event.attendance?.complete ? Object.values(event.attendance.entries) : null
  const attendanceLabel = attendanceStatuses && `Attendance taken: ${attendanceStatuses.filter((status) => status === 'present').length} present, ${attendanceStatuses.filter((status) => status === 'absent').length} absent`
  const lastPeriod = periods[periods.length - 1]
  const sourcePlaybooks = playbooks ?? schedulePlaybooks
  const knownPlaybookIds = new Set(sourcePlaybooks.map((item) => item.id))
  const allPlaybooks = [...sourcePlaybooks, ...createdScripts.filter((item) => !knownPlaybookIds.has(item.id))].filter((item) => !deletedScriptIds.includes(item.id))
  const attachablePlaybooks = allPlaybooks.filter((playbook) => {
    const isInstall = playbook.gameCardId?.endsWith('-installs')
    const isScript = playbook.gameCardId?.endsWith('-scout')
    const alreadyAttached = linkedPracticeEventIds(playbook).includes(eventId)
    if (alreadyAttached) return true
    if (playbook.recordStatus === 'Archived') return false
    if (isInstall) return true
    return isScript
  })
  const attachedItems = attachablePlaybooks.filter((playbook) => linkedPracticeEventIds(playbook).includes(eventId))
  const attachedById = new Map(attachedItems.map((playbook) => [playbook.id, playbook]))
  const orderedAttachedIds = Array.isArray(sheet.attachedPlaybookIds) ? sheet.attachedPlaybookIds : []
  const orderedAttachedPlaybooks = orderedAttachedIds.map((id) => attachedById.get(id)).filter(Boolean)
  const orderedAttachedSet = new Set(orderedAttachedPlaybooks.map((playbook) => playbook.id))
  const attachedPlaybooks = [...orderedAttachedPlaybooks, ...attachedItems.filter((playbook) => !orderedAttachedSet.has(playbook.id))]
  const linkedPracticeScripts = attachedPlaybooks.filter((playbook) => playbook.gameCardId?.endsWith('-scout') && playbook.recordStatus !== 'Archived')
  const canCreatePeriodScript = canEdit && canCreatePracticeScript && (typeof api?.createPlaybook === 'function' || Boolean(onCreatePracticeScript))
  const attachmentChanges = attachablePlaybooks.some((playbook) => selectedAttachmentIds.has(playbook.id) !== linkedPracticeEventIds(playbook).includes(eventId))
  const gridRows = practicePlanGridRows(periods.filter((period) => !isPracticePeriodBlank(period)), linkedPracticeScripts, activityGroupSuggestions)
  const gridColumns = PRACTICE_PLAN_GRID_COLUMNS

  // Attach an existing linked script to a period or launch new script creation.
  function handlePeriodScriptChange(periodIndex, periodId, periodName, value) {
    if (value === CREATE_PRACTICE_SCRIPT_OPTION) {
      if (typeof api?.createPlaybook === 'function') {
        setNewScriptError(null)
        setNewScriptDialog({
          periodId,
          periodIndex,
          periodName: periodName?.trim() || '',
          unit: 'Offense',
          name: defaultPeriodScriptName(event.name, periodName, 'Offense'),
          nameEdited: false,
        })
      } else {
        onCreatePracticeScript?.(eventId)
      }
      return
    }
    changePeriod(periodIndex, { practiceScriptId: value })
  }

  // Create a Practice Script linked to this Practice and attach it to the initiating period.
  async function submitNewPeriodScript(submitEvent) {
    submitEvent.preventDefault()
    if (!newScriptDialog || creatingScript) return
    const trimmedName = newScriptDialog.name.trim()
    if (!trimmedName) return
    setCreatingScript(true)
    setNewScriptError(null)
    try {
      const payload = {
        name: trimmedName,
        category: newScriptDialog.unit,
        year: Number((event.eventDate || '').slice(0, 4)) || new Date().getFullYear(),
        gameCardId: practiceScriptCardIdForUnit(newScriptDialog.unit),
        practiceEventIds: [eventId],
      }
      const created = await api.createPlaybook(payload)
      setCreatedScripts((current) => [...current, created])
      if (playbooks === undefined) {
        setSchedulePlaybooks((current) => [...current, created])
      }
      changePeriods((current) => current.map((period, index) => {
        const currentId = period.id || String(index)
        return currentId === newScriptDialog.periodId ? { ...period, practiceScriptId: created.id } : period
      }))
      setNewScriptDialog(null)
      onSaved?.()
    } catch (failure) {
      setNewScriptError(failure)
    } finally {
      setCreatingScript(false)
    }
  }

  function openAttachmentDialog() {
    setSelectedAttachmentIds(new Set(attachedPlaybooks.map((playbook) => playbook.id)))
    setAttachmentDialogOpen(true)
  }

  // Print directly when no attachments exist; otherwise let the user choose them.
  function requestPrintSheet() {
    setMenuOpen(false)
    if (!attachedPlaybooks.length) {
      window.print()
      return
    }
    setPrintAttachmentsSelected(true)
    setPrintDialogOpen(true)
  }

  // Start printing, then append selected attachments after the browser print event.
  function confirmPrintSheet() {
    setPrintDialogOpen(false)
    window.setTimeout(() => {
      if (printAttachmentsSelected && attachedPlaybooks.length && onPrintAttachments) {
        const attachmentsToPrint = [...attachedPlaybooks]
        window.addEventListener('afterprint', () => onPrintAttachments(attachmentsToPrint), { once: true })
      }
      window.print()
    }, 0)
  }

  function updateAttachmentOrder(nextIds) {
    setSheet((current) => ({ ...current, attachedPlaybookIds: nextIds }))
    setDirty(true)
  }

  function dragAttachmentOver(input, targetId) {
    if (!draggingAttachmentId || draggingAttachmentId === targetId) return
    input.preventDefault()
    input.dataTransfer.dropEffect = 'move'
    setAttachmentDropTarget(targetId)
  }

  // Reorder attached playbooks and clear the active drag target.
  function dropAttachment(input, targetId) {
    input.preventDefault()
    const sourceId = input.dataTransfer.getData('text/plain') || draggingAttachmentId
    const currentIds = attachedPlaybooks.map((playbook) => playbook.id)
    const nextIds = reorderPracticeSheetAttachments(currentIds, sourceId, targetId)
    if (nextIds !== currentIds) updateAttachmentOrder(nextIds)
    setDraggingAttachmentId(null)
    setAttachmentDropTarget(null)
  }

  function finishAttachmentDrag() {
    setDraggingAttachmentId(null)
    setAttachmentDropTarget(null)
  }

  // Reorder an attachment with the same ordering rules used by drag and drop.
  function moveAttachmentWithKeyboard(playbookId, direction) {
    const currentIds = attachedPlaybooks.map((playbook) => playbook.id)
    const sourceIndex = currentIds.indexOf(playbookId)
    const targetIndex = sourceIndex + direction
    if (sourceIndex < 0 || targetIndex < 0 || targetIndex >= currentIds.length) return
    const nextIds = [...currentIds]
    ;[nextIds[sourceIndex], nextIds[targetIndex]] = [nextIds[targetIndex], nextIds[sourceIndex]]
    updateAttachmentOrder(nextIds)
  }

  // Persist link changes and the attachment order as part of the practice sheet.
  async function saveAttachments() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await Promise.all(attachablePlaybooks.map((playbook) => {
        const currentIds = linkedPracticeEventIds(playbook)
        const isSelected = selectedAttachmentIds.has(playbook.id)
        if (isSelected === currentIds.includes(eventId)) return Promise.resolve()
        const practiceEventIds = isSelected ? [...currentIds, eventId] : currentIds.filter((id) => id !== eventId)
        return api.updatePlaybook(playbook.id, { practiceEventIds })
      }))
      const currentAttachedIds = attachedPlaybooks.map((playbook) => playbook.id)
      const nextAttachedPlaybookIds = [
        ...currentAttachedIds.filter((id) => selectedAttachmentIds.has(id)),
        ...attachablePlaybooks.filter((playbook) => selectedAttachmentIds.has(playbook.id) && !currentAttachedIds.includes(playbook.id)).map((playbook) => playbook.id),
      ]
      const nextPeriods = (sheet.periods || [])
        .filter((period) => !isPracticePeriodBlank(period))
        .map((period) => (period.practiceScriptId && !selectedAttachmentIds.has(period.practiceScriptId)
          ? { ...period, practiceScriptId: '' }
          : period))
      const nextSheet = { ...sheet, periods: nextPeriods, attachedPlaybookIds: nextAttachedPlaybookIds }
      const savedEvent = await api.updateScheduleEvent(eventId, { practiceSheet: nextSheet })
      const updateLinkedPlaybooks = (current) => current.map((playbook) => {
        if (!attachablePlaybooks.some((item) => item.id === playbook.id)) return playbook
        const practiceEventIds = linkedPracticeEventIds(playbook).filter((id) => id !== eventId)
        if (!selectedAttachmentIds.has(playbook.id)) return { ...playbook, practiceEventIds }
        return { ...playbook, practiceEventIds: [...practiceEventIds, eventId] }
      })
      setSchedulePlaybooks(updateLinkedPlaybooks)
      setCreatedScripts(updateLinkedPlaybooks)
      setEvent(savedEvent)
      const persistedSheet = savedEvent.practiceSheet || nextSheet
      setSheet({ ...persistedSheet, periods: persistedSheet.periods || [] })
      setDirty(false)
      setAttachmentDialogOpen(false)
      onSaved?.()
    } catch (failure) { setError(failure) }
    finally { setBusy(false) }
  }
  return <section className="practice-sheet" aria-label="Practice sheet" aria-busy={busy}>
    {scriptToDelete && (
      <DeleteConfirmationDialog
        message={`Delete "${scriptToDelete.name}" and its plays? This cannot be undone.`}
        onCancel={() => setScriptToDelete(null)}
        onConfirm={async () => {
          const latestEvent = await api.getScheduleEvent(eventId)
          const currentSheet = latestEvent.practiceSheet || { periods: [] }
          const nextSheet = {
            ...currentSheet,
            periods: (currentSheet.periods || []).map((period) =>
              period.practiceScriptId === scriptToDelete.id
                ? { ...period, practiceScriptId: '' }
                : period,
            ),
            attachedPlaybookIds: (currentSheet.attachedPlaybookIds || []).filter(
              (id) => id !== scriptToDelete.id,
            ),
          }
          const savedEvent = await api.updateScheduleEvent(eventId, { practiceSheet: nextSheet })
          setEvent(savedEvent)
          setSheet(nextSheet)
          setDirty(false)
          await api.deletePlaybook(scriptToDelete.id)
          setDeletedScriptIds((current) => [...current, scriptToDelete.id])
          setSelectedAttachmentIds((current) => {
            const next = new Set(current)
            next.delete(scriptToDelete.id)
            return next
          })
          onSaved?.()
        }}
      />
    )}
    <header className="practice-sheet-header">
      <div className="practice-sheet-header-details">
        <p className="practice-sheet-eyebrow">Practice Sheet</p>
        <h1>{event.name}</h1>
        <div className="practice-sheet-header-meta-overlay">
          <p className="practice-sheet-meta">
            <CalendarDays size={16} />
            <span>{practiceSheetDateLabel(event.eventDate)}</span>
            {(event.startTime || event.endTime) && (
              <span>
                {event.startTime && practiceSheetTimeLabel(event.startTime)}
                {event.startTime && event.endTime && ' - '}
                {!event.startTime && event.endTime && practiceSheetTimeLabel(event.endTime)}
                {event.startTime && event.endTime && practiceSheetTimeLabel(event.endTime)}
              </span>
            )}
            {event.location && <span>at {event.location}</span>}
          </p>
          {(event.dress || event.notes) && (
            <div className="practice-sheet-dress-row">
              {event.dress && (
                <p className="practice-sheet-dress">
                  <strong>Dress</strong>
                  <span>{event.dress}</span>
                </p>
              )}
              {event.notes && (
                <p className="practice-sheet-event-notes" title={event.notes}>
                  <strong>Notes</strong>
                  <span>{event.notes}</span>
                </p>
              )}
            </div>
          )}
          {attendanceLabel &&
            (canTakeAttendance ? (
              <button
                type="button"
                className="practice-attendance-badge"
                title="Edit attendance"
                onClick={() => setAttendanceDialogOpen(true)}
              >
                <UserCheck size={15} aria-hidden="true" />
                {attendanceLabel}
              </button>
            ) : (
              <span className="practice-attendance-badge">
                <UserCheck size={15} aria-hidden="true" />
                {attendanceLabel}
              </span>
            ))}
        </div>
      </div>
      {canEdit && (
        <button
          type="button"
          className="primary-button practice-sheet-edit-event"
          onClick={() => requestLeave(() => onEditEvent(event), 'Edit Event')}
          disabled={busy}
        >
          <Pencil size={16} aria-hidden="true" />
          Edit Event
        </button>
      )}
      {(teamLogoUrl || teamName) && (
        <div className="practice-sheet-print-brand">
          {teamLogoUrl && (
            <img
              className="practice-sheet-print-logo"
              src={teamLogoUrl}
              alt={teamName ? `${teamName} logo` : 'Team logo'}
            />
          )}
          {teamName && <span className="practice-sheet-print-team-name">{teamName}</span>}
        </div>
      )}
    </header>
    <ErrorDialog
      error={error}
      message="We couldn't save the practice sheet. Your changes are still here."
    />
    <ErrorDialog
      error={staffError}
      message="We couldn't load the team staff suggestions. You can still enter a coach name."
    />
    {activityToDelete && (
      <DeleteConfirmationDialog
        message={`Are you sure you want to delete activity "${activityToDelete.name || 'Unnamed'}"? This cannot be undone.`}
        onCancel={() => setActivityToDelete(null)}
        onConfirm={() => {
          const { periodIndex, activityIndex } = activityToDelete
          const activities = sheet.periods?.[periodIndex]?.activities || []
          changePeriod(periodIndex, {
            activities: activities.filter((_, index) => index !== activityIndex),
          })
        }}
      />
    )}
    {periodToDelete && (
      <DeleteConfirmationDialog
        title="Delete period?"
        message={`Are you sure you want to delete period "${periodToDelete.name || `Period ${periodToDelete.periodIndex + 1}`}" and its activities? This cannot be undone.`}
        onCancel={() => setPeriodToDelete(null)}
        onConfirm={() => {
          changePeriods((current) =>
            cascadePracticePeriodStarts(
              current.filter((_, index) => index !== periodToDelete.periodIndex),
            ),
          )
        }}
      />
    )}
    <div className="practice-sheet-body">
      <div className="practice-sheet-content">
        <datalist id="practice-period-suggestions">
          {periodSuggestions.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <datalist id={activityGroupSuggestionsId}>
          {activityGroupSuggestions.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        <datalist id={coachSuggestionsId}>
          {staffNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className="practice-sheet-section-heading practice-plan-controls">
          {canEdit && (
            <button
              type="button"
              className="primary-button practice-add-period"
              title="Add period"
              onClick={addPeriod}
              disabled={busy}
            >
              <ToolbarPlusIcon icon={Clock3} />
              Add Period
            </button>
          )}
          <div className="toolbar-menu practice-plan-menu" ref={menuRef}>
            <button
              type="button"
              className="hamburger-button"
              aria-label="Practice Plan options"
              aria-haspopup="true"
              aria-expanded={menuOpen}
              title="Practice Plan options"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Menu size={19} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div
                className="toolbar-dropdown data-grid-toolbar-dropdown practice-plan-dropdown"
                role="menu"
                aria-label="Practice Plan options"
              >
                <div className="data-grid-menu-panes">
                  <div
                    className="data-grid-status-filter"
                    role="group"
                    aria-label="Practice Plan view"
                  >
                    <div className="account-menu-section-label">View</div>
                    {[
                      { id: 'planning', label: 'Planning View', icon: ClipboardList },
                      { id: 'grid', label: 'Grid View', icon: Table2 },
                    ].map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        role="menuitemradio"
                        className="menu-item-radio"
                        aria-checked={practicePlanView === id}
                        onClick={() => {
                          setPracticePlanView(id)
                          setMenuOpen(false)
                        }}
                      >
                        <Icon size={16} className="data-grid-option-icon" aria-hidden="true" />
                        <span>{label}</span>
                        <Check size={16} className="data-grid-status-check" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                  <div
                    className="data-grid-menu-actions"
                    role="group"
                    aria-label="Practice Plan actions"
                  >
                    <div className="account-menu-section-label">Actions</div>
                    {canTakeAttendance && (
                      <button
                        type="button"
                        role="menuitem"
                        className="menu-item"
                        onClick={() => {
                          setMenuOpen(false)
                          setAttendanceDialogOpen(true)
                        }}
                      >
                        <UserCheck className="menu-item-icon" aria-hidden="true" />
                        <span className="data-grid-menu-action-label">Take Attendance</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={refreshPractice}
                    >
                      <RefreshCw className="menu-item-icon" aria-hidden="true" />
                      <span className="data-grid-menu-action-label">Refresh</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      onClick={requestPrintSheet}
                    >
                      <Printer className="menu-item-icon" aria-hidden="true" />
                      <span className="data-grid-menu-action-label">Print Sheet...</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {canEdit && (
            <button
              type="button"
              className="secondary-button"
              onClick={refreshPractice}
              disabled={!dirty || busy}
            >
              Cancel
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              className="primary-button"
              onClick={save}
              disabled={!dirty || busy}
            >
              <Save size={16} />
              {busy ? 'Saving...' : 'Save Sheet'}
            </button>
          )}
        </div>
        {practicePlanView === 'grid' ? (
          <DataGrid
            title="Practice Plan"
            rowIcon={Clock3}
            rowType="Period"
            columns={gridColumns}
            items={gridRows}
            compact
            hideToolbar
            hidePager
          />
        ) : (
          <div className="practice-period-list" ref={periodListRef}>
            {Boolean(periods.length) && (
              <div
                className={`practice-period-columns-header${canEdit ? ' has-tools' : ''}`}
                aria-hidden="true"
              >
                <span>#</span>
                <span>Start</span>
                <span>Minutes</span>
                <span>Period</span>
                <span>Group Breakdown</span>
                <span>Practice Script</span>
                {canEdit && <span className="practice-period-columns-tools-spacer" />}
              </div>
            )}
            {!periods.length && <p className="practice-sheet-empty">No periods added.</p>}
            {periods.map((period, periodIndex) => {
              const periodId = period.id || String(periodIndex)
              const periodContentId = `practice-period-content-${periodIndex}`
              const groupBreakdown = practicePeriodGroupBreakdown(period)
              // Activity details are shown only when this period has a group breakdown.
              const periodCollapsed = groupBreakdown !== 'Yes'
              const activities = period.activities || []
              const populatedActivitiesCount = activities.filter((activity) =>
                Boolean(activity.name?.trim() || activity.coach?.trim()),
              ).length
              const selectedScript = period.practiceScriptId
                ? attachedById.get(period.practiceScriptId) || null
                : null
              const validSelectedScript = selectedScript?.gameCardId?.endsWith('-scout')
                ? selectedScript
                : null
              return (
                <section
                  className={`practice-period${periodDropTarget?.id === periodId ? (periodDropTarget.after ? ' is-drop-after' : ' is-drop-before') : ''}`}
                  key={periodId}
                  ref={(element) => scrollNewPeriodIntoView(element, periodId)}
                  aria-label={`Period ${periodIndex + 1}`}
                  onDragOver={(event) => dragPeriodOver(event, periodIndex, periodId)}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget))
                      setPeriodDropTarget(null)
                  }}
                  onDrop={(event) => dropPeriod(event, periodIndex)}
                >
                  <div className="practice-period-heading">
                    <span className="practice-period-number">
                      {String(periodIndex + 1).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      className="practice-period-drag-handle"
                      aria-label={`Drag period ${periodIndex + 1}`}
                      title="Drag to reorder period"
                      draggable={canEdit && !busy}
                      disabled={!canEdit || busy}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', periodId)
                        setDraggingPeriodId(periodId)
                        setPeriodDropTarget(null)
                      }}
                      onDragEnd={finishPeriodDrag}
                    >
                      <GripVertical size={17} aria-hidden="true" />
                    </button>
                    <label>
                      <span>Start</span>
                      <input
                        aria-label={`Period ${periodIndex + 1} start`}
                        type="time"
                        required
                        value={period.startTime || ''}
                        disabled={!canEdit || busy}
                        onChange={(input) =>
                          changePeriod(periodIndex, { startTime: input.target.value })
                        }
                      />
                      <span className="practice-print-value">{period.startTime || '-'}</span>
                    </label>
                    <label>
                      <span>Minutes</span>
                      <input
                        aria-label={`Period ${periodIndex + 1} minutes`}
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={period.duration ?? ''}
                        disabled={!canEdit || busy}
                        onChange={(input) =>
                          changePeriod(periodIndex, { duration: input.target.value })
                        }
                      />
                      <span className="practice-print-value">{period.duration || '-'}</span>
                    </label>
                    <label>
                      <span>Period</span>
                      <input
                        aria-label={`Period ${periodIndex + 1} name`}
                        list="practice-period-suggestions"
                        value={period.name || ''}
                        placeholder="Period name"
                        disabled={!canEdit || busy}
                        onChange={(input) =>
                          changePeriod(periodIndex, { name: input.target.value })
                        }
                      />
                      <span className="practice-print-value">{period.name || '-'}</span>
                    </label>
                    <div className="practice-period-group-breakdown-cell">
                      <span className="practice-period-group-mobile-label" aria-hidden="true">
                        Group Breakdown
                      </span>
                      <button
                        type="button"
                        className="practice-period-group-breakdown"
                        aria-label={`Group Breakdown for period ${periodIndex + 1}`}
                        aria-expanded={groupBreakdown === 'Yes'}
                        aria-controls={periodContentId}
                        disabled={!canEdit || busy}
                        onClick={() => {
                          const nextValue = groupBreakdown === 'Yes' ? 'No' : 'Yes'
                          if (nextValue === 'Yes') pendingActivityFocusRef.current = periodId
                          changePeriod(periodIndex, { groupBreakdown: nextValue })
                        }}
                      >
                        {groupBreakdown === 'Yes' ? (
                          <ChevronDown
                            size={15}
                            className="practice-group-chevron"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronRight
                            size={15}
                            className="practice-group-chevron"
                            aria-hidden="true"
                          />
                        )}
                        <Users size={14} className="practice-group-users-icon" aria-hidden="true" />
                        <span className="practice-group-toggle-text">
                          {groupBreakdown === 'Yes'
                            ? `${activities.length} ${activities.length === 1 ? 'Group' : 'Groups'}`
                            : 'Split'}
                        </span>
                        {groupBreakdown !== 'Yes' && populatedActivitiesCount > 0 && (
                          <small className="practice-group-saved-count">
                            ({populatedActivitiesCount})
                          </small>
                        )}
                      </button>
                      <span className="practice-print-value">{groupBreakdown}</span>
                    </div>
                    <div className="practice-period-script-cell">
                      <span className="practice-period-group-mobile-label" aria-hidden="true">
                        Practice Script
                      </span>
                      <div className="practice-period-script-control">
                        <label className="practice-period-script-select">
                          <span>Practice Script</span>
                          <select
                            aria-label={`Practice Script for period ${periodIndex + 1}`}
                            className={!period.practiceScriptId ? 'is-empty' : undefined}
                            value={period.practiceScriptId || ''}
                            disabled={!canEdit || busy}
                            onChange={(input) =>
                              handlePeriodScriptChange(
                                periodIndex,
                                periodId,
                                period.name,
                                input.target.value,
                              )
                            }
                          >
                            <option value="">None</option>
                            {period.practiceScriptId &&
                              !linkedPracticeScripts.some(
                                (script) => script.id === period.practiceScriptId,
                              ) && (
                                <option value={period.practiceScriptId}>
                                  {validSelectedScript
                                    ? validSelectedScript.name
                                    : loadingPlaybooks || playbooksLoading
                                      ? 'Loading script...'
                                      : 'Unavailable script'}
                                </option>
                              )}
                            {linkedPracticeScripts.map((script) => (
                              <option key={script.id} value={script.id}>
                                {script.name}
                              </option>
                            ))}
                            {canCreatePeriodScript && (
                              <option value={CREATE_PRACTICE_SCRIPT_OPTION}>
                                + New Practice Script...
                              </option>
                            )}
                          </select>
                          <span className="practice-print-value">
                            {validSelectedScript?.name || '—'}
                          </span>
                        </label>
                        {validSelectedScript && onOpenScript && (
                          <button
                            type="button"
                            className="practice-script-launcher"
                            title={`Open Practice Script: ${validSelectedScript.name}`}
                            aria-label={`Open Practice Script ${validSelectedScript.name}`}
                            disabled={busy}
                            onClick={() => onOpenScript(validSelectedScript)}
                          >
                            <ClipboardList size={15} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    {canEdit && (
                      <div className="practice-period-tools">
                        <button
                          type="button"
                          title="Move period up"
                          aria-label={`Move period ${periodIndex + 1} up`}
                          disabled={busy || periodIndex === 0}
                          onClick={() => movePeriod(periodIndex, -1)}
                        >
                          <ArrowUp size={16} />
                        </button>
                        <button
                          type="button"
                          title="Move period down"
                          aria-label={`Move period ${periodIndex + 1} down`}
                          disabled={busy || periodIndex === periods.length - 1}
                          onClick={() => movePeriod(periodIndex, 1)}
                        >
                          <ArrowDown size={16} />
                        </button>
                        <button
                          type="button"
                          title="Delete period"
                          aria-label={`Delete period ${periodIndex + 1}`}
                          disabled={busy}
                          onClick={() => {
                            if (isPracticePeriodBlank(period))
                              changePeriods((current) =>
                                cascadePracticePeriodStarts(
                                  current.filter((_, index) => index !== periodIndex),
                                ),
                              )
                            else setPeriodToDelete({ periodIndex, name: period.name?.trim() || '' })
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div
                    id={periodContentId}
                    className="practice-period-content"
                    ref={(element) => focusOpenedPeriodActivity(element, periodId, periodCollapsed)}
                    hidden={periodCollapsed}
                  >
                    {activities.map((activity, activityIndex) => {
                      const activityId = activity.id || `${periodId}:activity:${activityIndex}`
                      const groupValue = activity.group ?? 'Team'
                      const isDropTarget =
                        activityDropTarget?.periodIndex === periodIndex &&
                        activityDropTarget.id === activityId
                      return (
                        <div
                          key={activityId}
                          className={`practice-activity-row${canEdit ? ' has-tools' : ''}${isDropTarget ? (activityDropTarget.after ? ' is-drop-after' : ' is-drop-before') : ''}`}
                          onDragOver={(event) =>
                            dragActivityOver(event, periodIndex, activityIndex, activityId)
                          }
                          onDragLeave={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget))
                              setActivityDropTarget(null)
                          }}
                          onDrop={(event) => dropActivity(event, periodIndex, activityIndex)}
                        >
                          <span className="practice-activity-indent" aria-hidden="true" />
                          <span
                            className="practice-activity-badge"
                            title={canEdit ? 'Drag to reorder group activity' : undefined}
                            draggable={canEdit && !busy}
                            onDragStart={(event) => {
                              event.stopPropagation()
                              event.dataTransfer.effectAllowed = 'move'
                              event.dataTransfer.setData('text/plain', activityId)
                              setDraggingActivity({
                                periodIndex,
                                index: activityIndex,
                                id: activityId,
                              })
                              setActivityDropTarget(null)
                            }}
                            onDragEnd={() => {
                              setDraggingActivity(null)
                              setActivityDropTarget(null)
                            }}
                          >
                            <CornerDownRight size={13} aria-hidden="true" />
                            <span>
                              {String(periodIndex + 1).padStart(2, '0')}.{activityIndex + 1}
                            </span>
                          </span>
                          <label className="practice-activity-group-field">
                            <span>Group</span>
                            <input
                              aria-label={`Group for period ${periodIndex + 1} activity ${activityIndex + 1}`}
                              list={activityGroupSuggestionsId}
                              value={groupValue}
                              placeholder="Group"
                              disabled={!canEdit || busy}
                              onChange={(input) =>
                                changeActivity(periodIndex, activityIndex, {
                                  group: input.target.value,
                                })
                              }
                            />
                            <span className="practice-print-value">{groupValue}</span>
                          </label>
                          <label className="practice-activity-name-field">
                            <span>Activity</span>
                            <input
                              aria-label={`Activity for period ${periodIndex + 1} row ${activityIndex + 1}`}
                              value={activity.name || ''}
                              placeholder="Activity"
                              disabled={!canEdit || busy}
                              onChange={(input) =>
                                changeActivity(periodIndex, activityIndex, {
                                  name: input.target.value,
                                })
                              }
                            />
                            <span className="practice-print-value">{activity.name || '-'}</span>
                          </label>
                          <label className="practice-activity-coach-field">
                            <span>Coach</span>
                            <input
                              aria-label={`Coach for period ${periodIndex + 1} activity ${activityIndex + 1}`}
                              list={coachSuggestionsId}
                              value={activity.coach || ''}
                              placeholder="Coach"
                              disabled={!canEdit || busy}
                              onChange={(input) =>
                                changeActivity(periodIndex, activityIndex, {
                                  coach: input.target.value,
                                })
                              }
                            />
                            <span className="practice-print-value">{activity.coach || '-'}</span>
                          </label>
                          {canEdit && (
                            <div className="practice-period-tools practice-activity-row-tools">
                              <button
                                type="button"
                                title="Move activity up"
                                aria-label={`Move period ${periodIndex + 1} activity ${activityIndex + 1} up`}
                                disabled={busy || activityIndex === 0}
                                onClick={() =>
                                  reorderActivities(periodIndex, activityIndex, activityIndex - 1)
                                }
                              >
                                <ArrowUp size={16} />
                              </button>
                              <button
                                type="button"
                                title="Move activity down"
                                aria-label={`Move period ${periodIndex + 1} activity ${activityIndex + 1} down`}
                                disabled={busy || activityIndex === activities.length - 1}
                                onClick={() =>
                                  reorderActivities(periodIndex, activityIndex, activityIndex + 1)
                                }
                              >
                                <ArrowDown size={16} />
                              </button>
                              <button
                                type="button"
                                title="Delete activity"
                                aria-label={`Delete period ${periodIndex + 1} activity ${activityIndex + 1}`}
                                disabled={busy}
                                onClick={() =>
                                  setActivityToDelete({
                                    periodIndex,
                                    activityIndex,
                                    name: activity.name,
                                  })
                                }
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                    {canEdit && (
                      <div className="practice-add-activity-row">
                        <button
                          type="button"
                          className="practice-add-activity"
                          disabled={busy}
                          onClick={() =>
                            changePeriod(periodIndex, {
                              activities: [...activities, createEmptyPracticeActivity()],
                            })
                          }
                        >
                          <Plus size={15} aria-hidden="true" />
                          Add Activity
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </div>
      <aside className="gp-overview-sidebar practice-sheet-sidebar" aria-label="Attachments">
        <section className="gp-section practice-attachments-section">
          <header>
            <p className="gp-eyebrow">ATTACHMENTS</p>
            {canEdit && (
              <button
                type="button"
                className="secondary-button practice-sheet-attach-button"
                onClick={openAttachmentDialog}
                disabled={busy || loadingPlaybooks || playbooksLoading}
              >
                <Paperclip size={16} />
                Attach Script or Install
              </button>
            )}
          </header>
          {attachedPlaybooks.length ? (
            <div className="gp-activities practice-attachment-list">
              {attachedPlaybooks.map((playbook) => {
                const isInstall = playbook.gameCardId?.endsWith('-installs')
                const AttachmentIcon = isInstall ? BookOpenCheck : ClipboardList
                const itemType = isInstall ? 'Install' : 'Practice Script'
                return (
                  <article
                    key={playbook.id}
                    className={`gp-event-card gp-linked-event-card practice-attachment-card${attachmentDropTarget === playbook.id ? ' is-drop-target' : ''}`}
                    onDragOver={(input) => dragAttachmentOver(input, playbook.id)}
                    onDrop={(input) => dropAttachment(input, playbook.id)}
                    onDragLeave={() => {
                      if (attachmentDropTarget === playbook.id) setAttachmentDropTarget(null)
                    }}
                  >
                    <button
                      type="button"
                      className="practice-attachment-grip"
                      aria-label={`Reorder ${playbook.name}`}
                      title="Drag or use arrow keys to reorder"
                      draggable={canEdit && !busy}
                      disabled={!canEdit || busy}
                      onDragStart={(input) => {
                        input.dataTransfer.effectAllowed = 'move'
                        input.dataTransfer.setData('text/plain', playbook.id)
                        setDraggingAttachmentId(playbook.id)
                      }}
                      onDragEnd={finishAttachmentDrag}
                      onKeyDown={(input) => {
                        const direction = {
                          ArrowUp: -1,
                          ArrowLeft: -1,
                          ArrowDown: 1,
                          ArrowRight: 1,
                        }[input.key]
                        if (direction) {
                          input.preventDefault()
                          moveAttachmentWithKeyboard(playbook.id, direction)
                        }
                      }}
                    >
                      <GripVertical size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="gp-linked-event-open"
                      onClick={() => onOpenScript?.(playbook)}
                      disabled={!onOpenScript || busy}
                      title={`Open ${itemType}: ${playbook.name}`}
                    >
                      <AttachmentIcon size={18} aria-hidden="true" />
                      <span className="gp-event-copy">
                        <span className="practice-attachment-meta">
                          <small>{itemType}</small>
                          <CategoryBadge value={playbook.category || playbook.unit} />
                        </span>
                        <strong>{playbook.name}</strong>
                      </span>
                    </button>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="gp-empty">No attachments.</p>
          )}
        </section>
      </aside>
    </div>
    {attachmentDialogOpen && (
      <div
        className="schedule-overlay"
        onMouseDown={(input) => {
          if (input.target === input.currentTarget && !busy) setAttachmentDialogOpen(false)
        }}
      >
        <form
          className="schedule-dialog practice-sheet-attachment-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="practice-sheet-attachments-title"
          aria-busy={busy}
          onSubmit={(input) => {
            input.preventDefault()
            saveAttachments()
          }}
        >
          <header className="schedule-dialog-header">
            <div>
              <Paperclip size={20} aria-hidden="true" />
              <h2 id="practice-sheet-attachments-title">Attach to Practice Sheet</h2>
            </div>
            <DialogCloseButton onClick={() => setAttachmentDialogOpen(false)} disabled={busy} />
          </header>
          <div className="schedule-dialog-body practice-sheet-attachment-options">
            {attachablePlaybooks.length ? (
              attachablePlaybooks.map((playbook) => {
                const lastPractice =
                  playbook.gameCardId?.endsWith('-scout') &&
                  linkedPracticeEventIds(playbook).length === 1 &&
                  linkedPracticeEventIds(playbook).includes(eventId)
                return (
                  <div className="practice-sheet-attachment-row" key={playbook.id}>
                    <label className="practice-sheet-attachment-option">
                      <input
                        type="checkbox"
                        checked={selectedAttachmentIds.has(playbook.id)}
                        disabled={busy || lastPractice}
                        onChange={(input) =>
                          setSelectedAttachmentIds((current) => {
                            const next = new Set(current)
                            if (input.target.checked) next.add(playbook.id)
                            else next.delete(playbook.id)
                            return next
                          })
                        }
                      />
                      <span>
                        <strong>{playbook.name}</strong>
                        <small>
                          {playbook.gameCardId?.endsWith('-installs')
                            ? 'Install'
                            : 'Practice Script'}
                          {playbook.category ? ` · ${playbook.category}` : ''}
                          {playbook.recordStatus === 'Archived' ? ' · Archived' : ''}
                          {lastPractice ? ' · Must remain linked to a Practice' : ''}
                        </small>
                      </span>
                    </label>
                    {lastPractice && canDelete && (
                      <button
                        type="button"
                        className="gp-tool is-destructive"
                        aria-label={`Delete ${playbook.name}`}
                        title={`Delete ${playbook.name}`}
                        disabled={busy}
                        onClick={() =>
                          requestLeave
                            ? requestLeave(
                                () => setScriptToDelete(playbook),
                                'Delete Practice Script',
                              )
                            : setScriptToDelete(playbook)
                        }
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )
              })
            ) : (
              <p className="practice-sheet-empty">
                No Practice Scripts or Installs are available to attach.
              </p>
            )}
          </div>
          <footer className="schedule-dialog-actions">
            {onCreatePracticeScript && (
              <button
                type="button"
                className="secondary-button practice-sheet-new-script-button"
                onClick={() => {
                  setAttachmentDialogOpen(false)
                  onCreatePracticeScript(eventId)
                }}
                disabled={busy}
              >
                <Plus size={16} />
                New Practice Script
              </button>
            )}
            <button
              type="button"
              className="secondary-button"
              onClick={() => setAttachmentDialogOpen(false)}
              disabled={busy}
            >
              Cancel
            </button>
            <button type="submit" className="primary-button" disabled={busy || !attachmentChanges}>
              {busy ? 'Saving...' : 'Save Attachments'}
            </button>
          </footer>
        </form>
      </div>
    )}
    {newScriptDialog && (
      <div
        className="dialog-overlay"
        onMouseDown={(input) => {
          if (input.target === input.currentTarget && !creatingScript) setNewScriptDialog(null)
        }}
      >
        <form
          className="dialog-panel practice-sheet-new-script-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="practice-sheet-new-script-title"
          aria-busy={creatingScript}
          onSubmit={submitNewPeriodScript}
        >
          <h2 id="practice-sheet-new-script-title">
            <ClipboardList size={22} aria-hidden="true" />
            New Practice Script
          </h2>
          <DialogCloseButton onClick={() => setNewScriptDialog(null)} disabled={creatingScript} />
          <label className="dialog-field">
            <span>Unit</span>
            <select
              value={newScriptDialog.unit}
              disabled={creatingScript}
              onChange={(input) => {
                const nextUnit = input.target.value
                setNewScriptDialog((current) =>
                  current
                    ? {
                        ...current,
                        unit: nextUnit,
                        name: current.nameEdited
                          ? current.name
                          : defaultPeriodScriptName(event.name, current.periodName, nextUnit),
                      }
                    : null,
                )
              }}
            >
              {GAME_UNITS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="dialog-field">
            <span>Name</span>
            <input
              autoFocus
              required
              value={newScriptDialog.name}
              disabled={creatingScript}
              onChange={(input) =>
                setNewScriptDialog((current) =>
                  current ? { ...current, name: input.target.value, nameEdited: true } : null,
                )
              }
            />
          </label>
          <ErrorDialog
            error={newScriptError}
            message="We couldn't create this Practice Script. Please try again."
          />
          <div className="dialog-actions">
            <button
              type="button"
              className="dialog-cancel secondary-button"
              disabled={creatingScript}
              onClick={() => setNewScriptDialog(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="dialog-create primary-button"
              disabled={creatingScript || !newScriptDialog.name.trim()}
            >
              {creatingScript ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    )}
    {attendanceDialogOpen && (
      <AttendanceDialog
        api={api}
        attendance={event.attendance}
        onClose={() => setAttendanceDialogOpen(false)}
        onSave={async (attendance) => {
          setEvent(await api.updateScheduleEvent(eventId, { attendance }))
          onSaved?.()
        }}
      />
    )}
    {printDialogOpen && (
      <div
        className="schedule-overlay"
        onMouseDown={(input) => {
          if (input.target === input.currentTarget) setPrintDialogOpen(false)
        }}
      >
        <section
          className="schedule-dialog practice-sheet-print-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="practice-sheet-print-title"
        >
          <header className="schedule-dialog-header">
            <div>
              <Printer size={20} aria-hidden="true" />
              <h2 id="practice-sheet-print-title">Print Practice Sheet</h2>
            </div>
            <DialogCloseButton onClick={() => setPrintDialogOpen(false)} />
          </header>
          <div className="schedule-dialog-body">
            <p>
              {attachedPlaybooks.length} attached{' '}
              {attachedPlaybooks.length === 1 ? 'item is' : 'items are'} available to print after
              the Practice Sheet.
            </p>
            <label className="practice-sheet-print-attachments">
              <input
                type="checkbox"
                checked={printAttachmentsSelected}
                onChange={(input) => setPrintAttachmentsSelected(input.target.checked)}
              />
              <span>Print attached Practice Scripts and Installs after the schedule</span>
            </label>
          </div>
          <footer className="schedule-dialog-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => setPrintDialogOpen(false)}
            >
              Cancel
            </button>
            <button type="button" className="primary-button" onClick={confirmPrintSheet}>
              <Printer size={16} />
              Print
            </button>
          </footer>
        </section>
      </div>
    )}
  </section>
}