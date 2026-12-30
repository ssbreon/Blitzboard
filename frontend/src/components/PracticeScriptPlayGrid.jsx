/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Folder, List, PencilRuler, Plus, Save, ScanSearch, Trash2 } from 'lucide-react'
import { DataGrid } from './DataGrid'
import { ToolbarPlusIcon } from './ToolbarPlusIcon'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'
import { PlayFieldView } from './PlayFieldView'
import { scoutPlayName } from '../utils/gamePlanWorkspace'
import './PracticeSheet.css'
import './PracticeScriptPlayGrid.css'

const SCRIPT_FIELDS = [
  { key: 'hash', label: 'Hash' },
  { key: 'offFormation', label: 'OFF Formation', legacy: 'formation' },
  { key: 'offPlay', label: 'OFF Play', legacy: 'name' },
  { key: 'defFront', label: 'DEF Front', legacy: 'front' },
  { key: 'defStunt', label: 'DEF Stunt' },
  { key: 'defCoverage', label: 'DEF Coverage', legacy: 'cov' },
  { key: 'notes', label: 'Notes' },
]
const SUGGESTION_LIST_FIELDS = {
  offFormation: 'offFormation',
  offPlay: 'offPlay',
  defFront: 'defFront',
  defStunt: 'defStunt',
  defCoverage: 'defCoverage',
}
const HASHES = ['L', 'R', 'M']

// Read a script field, falling back to its legacy property name when needed.
const readField = (row, key) => {
  const field = SCRIPT_FIELDS.find((item) => item.key === key)
  return row[key] ?? (field?.legacy ? row[field.legacy] : '') ?? ''
}

const buildScriptFields = (row) => Object.fromEntries(
  SCRIPT_FIELDS.map(({ key }) => [key, readField(row, key) || (key === 'hash' ? 'M' : '')]),
)

/** Load, edit, reorder, and render scout plays in a white-paper practice-script grid with a scrolling thumbnail sidebar. */
export function PracticeScriptPlayGrid({
  api,
  playbookId,
  title,
  printTitle = title,
  fetchRows,
  reloadToken,
  busy,
  canEdit,
  suggestionLists = {},
  onReorder,
  onOpenPlay,
  onCreatePlay,
  onNewGrouping,
  onGuardChange,
  requestLeave,
  rowActions,
  menuItems = [],
}) {
  const [scriptView, setScriptView] = useState('design')
  const [rows, setRows] = useState([])
  const [baselineRows, setBaselineRows] = useState([])
  const [loadedToken, setLoadedToken] = useState(null)
  const [hasLoaded, setHasLoaded] = useState(reloadToken === null)
  const [localReload, setLocalReload] = useState(0)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveProgress, setSaveProgress] = useState(null)
  const [activeRowId, setActiveRowId] = useState(null)
  const thumbnailRefs = useRef(new Map())
  const savingRef = useRef(false)
  const loading = !hasLoaded && loadedToken !== reloadToken

  useEffect(() => {
    if (savingRef.current) return undefined
    let active = true
    fetchRows({ namePrefix: '' })
      .then((items) => {
        if (!active) return
        const visible = items.filter((row) => !row._gridDeleted)
        setRows(visible)
        setBaselineRows(visible)
        setDrafts({})
        setError(null)
      })
      .catch((failure) => { if (active) setError(failure) })
      .finally(() => {
        if (active) {
          setHasLoaded(true)
          setLoadedToken(reloadToken)
        }
      })
    return () => {
      // Discard fetched rows if the source or reload token changes.
      active = false
    }
  }, [fetchRows, reloadToken, localReload])

  const hasNewDraftRows = rows.some((row) => row.isPracticeScriptDraft)
  const hasSavedDraftEdits = Object.values(drafts).some((changes) => changes && Object.keys(changes).length > 0)
  const dirty = hasNewDraftRows || hasSavedDraftEdits

  useEffect(() => {
    function warnBeforeUnload(event) {
      if (dirty) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [dirty])

  useEffect(() => {
    if (!activeRowId) return
    const card = thumbnailRefs.current.get(activeRowId)
    card?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [activeRowId])

  // Insert an unsaved scout-play row, optionally within a grouping.
  function addDraft(groupingId) {
    const draft = {
      id: `draft-${crypto.randomUUID()}`,
      isPracticeScriptDraft: true,
      ...(groupingId && { groupingId }),
      hash: 'M',
      offFormation: '',
      offPlay: '',
      defFront: '',
      defStunt: '',
      defCoverage: '',
      notes: '',
    }
    setRows((current) => {
      const next = [...current]
      if (groupingId) {
        const groupingIndex = next.findIndex((row) => row.id === groupingId)
        const nextGroupingIndex = next.findIndex((row, index) => index > groupingIndex && row.rowType === 'grouping')
        // Keep the new play contiguous with its group, before the next group header.
        next.splice(nextGroupingIndex < 0 ? next.length : nextGroupingIndex, 0, draft)
      } else next.push(draft)
      return next.map((row, index) => ({ ...row, page: index + 1 }))
    })
    setActiveRowId(draft.id)
  }

  // Update a field directly on an unsaved draft row.
  function updateDraft(rowId, key, value) {
    setRows((current) => current.map((row) => row.id === rowId ? { ...row, [key]: value } : row))
  }

  // Stage a saved play's field change and drop keys that revert to their saved value.
  function updateSavedDraft(row, key, value) {
    const original = readField(row, key) || (key === 'hash' ? 'M' : '')
    setDrafts((current) => {
      const rowChanges = { ...(current[row.id] || {}) }
      if (value === original) delete rowChanges[key]
      else rowChanges[key] = value
      const next = { ...current }
      if (Object.keys(rowChanges).length) next[row.id] = rowChanges
      else delete next[row.id]
      return next
    })
  }

  // Persist all edited plays and newly added draft rows together with button progress feedback.
  const saveAll = useCallback(async () => {
    if (!canEdit || saving) return false
    const draftCount = rows.filter((row) => row.isPracticeScriptDraft).length
    const updateCount = rows.filter((row) => !row.isPracticeScriptDraft && row.rowType !== 'grouping' && drafts[row.id] && Object.keys(drafts[row.id]).length > 0).length
    const total = draftCount + updateCount + (draftCount > 0 && onReorder ? 1 : 0)
    let completed = 0
    savingRef.current = true
    setSaving(true)
    setSaveProgress(total > 0 ? { completed: 0, total } : null)
    setError(null)
    const savedUpdates = new Map()
    const createdByDraftId = new Map()

    const applyPartialSaves = () => {
      if (!savedUpdates.size && !createdByDraftId.size) return rows
      const nextRows = rows.map((row, index) => {
        if (row.isPracticeScriptDraft) {
          const created = createdByDraftId.get(row.id)
          return created ? { ...created, page: index + 1 } : row
        }
        const saved = savedUpdates.get(row.id)
        return saved ? { ...row, ...saved, page: index + 1 } : { ...row, page: index + 1 }
      })
      setRows(nextRows)
      setBaselineRows(nextRows.filter((row) => !row.isPracticeScriptDraft))
      setDrafts((current) => {
        const next = { ...current }
        savedUpdates.forEach((_, id) => { delete next[id] })
        return next
      })
      return nextRows
    }

    try {
      for (const row of rows) {
        if (row.rowType === 'grouping') continue
        if (row.isPracticeScriptDraft) {
          const scriptFields = buildScriptFields(row)
          const created = await api.createPlay(playbookId, {
            ...scriptFields,
            name: scoutPlayName(scriptFields) || 'Scout Play',
          })
          createdByDraftId.set(row.id, created)
          completed += 1
          setSaveProgress({ completed, total })
          continue
        }
        const changes = drafts[row.id]
        if (!changes || !Object.keys(changes).length) continue
        // Use the current ETag so the update respects the API's optimistic concurrency check.
        const currentRecord = await api.getPlay(playbookId, row.id)
        const merged = { ...row, ...changes }
        const scriptFields = buildScriptFields(merged)
        const saved = await api.updatePlay(playbookId, row.id, {
          ...scriptFields,
          name: scoutPlayName({ ...merged, ...scriptFields }),
          _etag: currentRecord._etag,
        })
        savedUpdates.set(row.id, saved)
        completed += 1
        setSaveProgress({ completed, total })
      }

      const nextRows = applyPartialSaves()
      if (createdByDraftId.size > 0 && onReorder) {
        await onReorder(nextRows.map((row) => row.id))
        completed += 1
        setSaveProgress({ completed, total })
      }

      onGuardChange?.({ dirty: false, saving: false, canSave: true })
      return true
    } catch (failure) {
      applyPartialSaves()
      setError(failure)
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
      setSaveProgress(null)
    }
  }, [api, canEdit, drafts, onGuardChange, onReorder, playbookId, rows, saving])

  useEffect(() => {
    onGuardChange?.({ dirty, saving, canSave: true, save: saveAll })
    return () => onGuardChange?.(null)
  }, [dirty, saving, onGuardChange, saveAll])

  // Discard unsaved cell edits and draft rows back to the last saved state.
  function cancelEdits() {
    if (busy || saving || !dirty) return
    setRows(baselineRows)
    setDrafts({})
    setError(null)
  }

  function refreshScript() {
    const reload = () => {
      setDrafts({})
      setError(null)
      setLocalReload((value) => value + 1)
    }
    if (dirty && requestLeave) requestLeave(reload, `Refresh ${title}`)
    else reload()
  }

  // Save pending edits for the target play before opening its designer.
  async function openSavedPlay(row) {
    const rowChanges = drafts[row.id]
    if (!canEdit || !rowChanges || !Object.keys(rowChanges).length) {
      onOpenPlay?.(row)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const currentRecord = await api.getPlay(playbookId, row.id)
      const merged = { ...row, ...rowChanges }
      const scriptFields = buildScriptFields(merged)
      const saved = await api.updatePlay(playbookId, row.id, {
        ...scriptFields,
        name: scoutPlayName({ ...merged, ...scriptFields }),
        _etag: currentRecord._etag,
      })
      const nextRows = rows.map((item) => item.id === row.id ? { ...item, ...saved } : item)
      const nextDrafts = { ...drafts }
      delete nextDrafts[row.id]
      const stillDirty = nextRows.some((item) => item.isPracticeScriptDraft)
        || Object.values(nextDrafts).some((changes) => changes && Object.keys(changes).length > 0)
      setRows(nextRows)
      setBaselineRows((current) => current.map((item) => item.id === row.id ? { ...item, ...saved } : item))
      setDrafts(nextDrafts)
      onGuardChange?.({ dirty: stillDirty, saving: false, canSave: true })
      onOpenPlay?.(saved)
    } catch (failure) {
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  // Reorder rows locally and persist the order of saved plays.
  async function reorder(ids) {
    const previous = rows
    const next = ids.map((id) => rows.find((row) => row.id === id)).filter(Boolean).map((row, index) => ({ ...row, page: index + 1 }))
    setRows(next)
    // Draft rows have no server record yet, so only saved IDs can be persisted.
    const savedIds = next.filter((row) => !row.isPracticeScriptDraft).map((row) => row.id)
    if (!savedIds.length) return
    try { await onReorder(savedIds) }
    catch (failure) { setRows(previous); throw failure }
  }

  const columns = SCRIPT_FIELDS.map(({ key, label }) => ({
    key,
    header: label,
    render: (value, row) => {
      const fieldValue = drafts[row.id]?.[key] ?? readField(row, key)
      const draft = row.isPracticeScriptDraft
      if (!draft && !canEdit) return fieldValue || '—'
      // Route each edit to its draft or saved-row state handler.
      const change = (newValue) => draft ? updateDraft(row.id, key, newValue) : updateSavedDraft(row, key, newValue)
      const disabled = busy || saving
      if (key === 'hash') {
        return (
          <select
            aria-label={`${label} for ${row.id}`}
            value={fieldValue || 'M'}
            disabled={disabled}
            onChange={(event) => change(event.target.value)}
          >
            {HASHES.map((hash) => (
              <option key={hash} value={hash}>
                {hash}
              </option>
            ))}
          </select>
        )
      }
      return (
        <input
          aria-label={`${label} for ${row.id}`}
          {...(SUGGESTION_LIST_FIELDS[key] ? { list: `scout-${key}-suggestions` } : {})}
          value={fieldValue}
          disabled={disabled}
          onChange={(event) => change(event.target.value)}
        />
      )
    },
  }))

  const effectiveMenuItems = menuItems.map((item) => ({
    ...item,
    onClick: scriptView === 'script-only' && item.onScriptOnlyClick ? item.onScriptOnlyClick : item.onClick,
  }))

  // Build actions appropriate to grouping, draft, and saved-play rows.
  function getRowActions(row) {
    if (row.rowType === 'grouping') return [
      ...(canEdit ? [{ key: 'add-scout-play', label: 'Add Scout Play', icon: Plus, onClick: () => addDraft(row.id) }] : []),
      ...(rowActions?.(row) || []).filter((action) => action.key !== 'add-play'),
    ]
    if (row.isPracticeScriptDraft) return [
      { key: 'create-play', label: 'Design Play', icon: PencilRuler, onClick: () => onCreatePlay?.(row, row.groupingId) },
      { key: 'remove-draft', label: 'Remove Draft', icon: Trash2, destructive: true, onClick: () => setRows((current) => current.filter((item) => item.id !== row.id)) },
    ]
    return (rowActions?.(row) || []).map((action) => action.key === 'open'
      ? { ...action, onClick: () => { void openSavedPlay(row) } }
      : action)
  }

  if (loading) return <LoadingIndicator compact label={`Loading ${title.toLowerCase()}...`} />

  const visibleRows = rows.filter((row) => !row._gridDeleted)
  const playRowsCount = visibleRows.filter((row) => row.rowType !== 'grouping').length

  return <section
    className={`practice-script-play-grid${scriptView === 'script-only' ? ' practice-script-only-view' : ''}`}
    aria-label={`${title} plays`}
    aria-busy={saving}
  >
    <ErrorDialog
      error={error}
      message="We couldn't save this practice script. Your changes are still here."
    />
    {Object.values(SUGGESTION_LIST_FIELDS).map((field) => (
      <datalist id={`scout-${field}-suggestions`} key={field}>
        {(suggestionLists[field] || []).map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
    ))}
    <div className="practice-script-print-view" aria-hidden="true">
      <h2>{printTitle}</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">#</th>
            {SCRIPT_FIELDS.map(({ key, label }) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row, index) =>
            row.rowType === 'grouping' ? (
              <tr className="practice-script-print-grouping" key={row.id}>
                <th colSpan={SCRIPT_FIELDS.length + 1}>
                  {row.name}
                  {row.description ? `: ${row.description}` : ''}
                </th>
              </tr>
            ) : (
              <tr key={row.id}>
                <td>{row.page || index + 1}</td>
                {SCRIPT_FIELDS.map(({ key }) => (
                  <td key={key}>{readField(row, key)}</td>
                ))}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
    <div className="practice-script-body">
      <div className="practice-script-main">
        <DataGrid
          title={title}
          className="editable-data-grid"
          columns={columns}
          items={visibleRows}
          showPage
          pageLabel="#"
          hidePager
          hideNewButton
          busy={busy || saving}
          onReorder={canEdit ? reorder : undefined}
          onRefresh={refreshScript}
          onActiveRowChange={setActiveRowId}
          onRowDoubleClick={(row) => {
            if (!row.isPracticeScriptDraft) void openSavedPlay(row)
          }}
          rowActions={getRowActions}
          menuItems={effectiveMenuItems}
          toolbarContent={
            canEdit ? (
              <div className="data-grid-toolbar-actions">
                <button
                  type="button"
                  className="primary-button practice-script-add-play"
                  disabled={busy || saving}
                  onClick={() => addDraft()}
                >
                  <ToolbarPlusIcon icon={ScanSearch} />
                  New Scout Play
                </button>
                {onNewGrouping && (
                  <button
                    type="button"
                    className="primary-button practice-script-add-grouping"
                    disabled={busy || saving}
                    onClick={onNewGrouping}
                  >
                    <ToolbarPlusIcon icon={Folder} />
                    New Scout Grouping
                  </button>
                )}
              </div>
            ) : (
              <div className="data-grid-toolbar-actions" />
            )
          }
          toolbarEndContent={
            canEdit ? (
              <>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={cancelEdits}
                  disabled={!dirty || busy || saving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={`primary-button practice-script-save-button${saving ? ' is-saving' : ''}`}
                  onClick={() => {
                    void saveAll()
                  }}
                  disabled={!dirty || busy || saving}
                  aria-label={
                    saving && saveProgress?.total > 1
                      ? `Saving ${saveProgress.completed} of ${saveProgress.total} changes`
                      : undefined
                  }
                >
                  {saving && saveProgress && saveProgress.total > 0 && (
                    <span
                      className="practice-script-save-progress"
                      style={{
                        width: `${Math.min(100, Math.round((saveProgress.completed / saveProgress.total) * 100))}%`,
                      }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="practice-script-save-label">
                    <Save size={16} aria-hidden="true" />
                    {saving
                      ? saveProgress?.total > 1
                        ? `Saving ${Math.min(100, Math.round((saveProgress.completed / saveProgress.total) * 100))}%`
                        : 'Saving...'
                      : 'Save'}
                  </span>
                </button>
              </>
            ) : null
          }
          viewMenuItems={[
            {
              label: 'Play Design View',
              icon: PencilRuler,
              checked: scriptView === 'design',
              onClick: () => setScriptView('design'),
            },
            {
              label: 'Script-Only View',
              icon: List,
              checked: scriptView === 'script-only',
              onClick: () => setScriptView('script-only'),
            },
          ]}
        />
      </div>
      {scriptView === 'design' && (
        <aside
          className="gp-overview-sidebar practice-script-thumbnails-sidebar"
          aria-label="Play thumbnails"
        >
          <section className="gp-section practice-script-thumbnails-section">
            <header>
              <p className="gp-eyebrow">PLAY THUMBNAILS</p>
              <span className="practice-script-thumbnail-count">
                {playRowsCount} {playRowsCount === 1 ? 'play' : 'plays'}
              </span>
            </header>
            {playRowsCount ? (
              <div className="practice-script-thumbnail-list">
                {visibleRows.map((row, index) => {
                  if (row.rowType === 'grouping') {
                    return (
                      <div key={row.id} className="practice-script-thumbnail-group">
                        {row.name}
                      </div>
                    )
                  }
                  const displayOrder = row.page || index + 1
                  const mergedRow = drafts[row.id] ? { ...row, ...drafts[row.id] } : row
                  const playLabel =
                    readField(mergedRow, 'offPlay') ||
                    row.name ||
                    (row.isPracticeScriptDraft ? 'Draft Scout Play' : 'Untitled Play')
                  const formationLabel = readField(mergedRow, 'offFormation')
                  const isActive = activeRowId === row.id
                  return (
                    <article
                      key={row.id}
                      ref={(element) => {
                        if (element) thumbnailRefs.current.set(row.id, element)
                        else thumbnailRefs.current.delete(row.id)
                      }}
                      className={`practice-script-thumbnail-card${isActive ? ' is-active' : ''}`}
                    >
                      <div className="practice-script-thumbnail-header">
                        <span className="practice-script-thumbnail-number">
                          {String(displayOrder).padStart(2, '0')}
                        </span>
                        <div className="practice-script-thumbnail-meta">
                          <strong>{playLabel}</strong>
                          {formationLabel && formationLabel !== playLabel && (
                            <small>{formationLabel}</small>
                          )}
                        </div>
                      </div>
                      {row.isPracticeScriptDraft ? (
                        <button
                          type="button"
                          className="practice-script-create-play"
                          disabled={busy || saving}
                          onClick={() => onCreatePlay?.(row, row.groupingId)}
                        >
                          <PencilRuler size={16} aria-hidden="true" />
                          Design Play
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="practice-script-play-thumbnail"
                          title={`Open ${playLabel}`}
                          aria-label={`Open ${playLabel}`}
                          disabled={busy || saving}
                          onClick={() => {
                            void openSavedPlay(row)
                          }}
                        >
                          <PlayFieldView
                            play={{
                              ...mergedRow,
                              name: playLabel,
                              template: mergedRow.offFormation || row.template,
                            }}
                            thumbnail
                          />
                        </button>
                      )}
                    </article>
                  )
                })}
              </div>
            ) : (
              <p className="gp-empty">No plays added yet.</p>
            )}
          </section>
        </aside>
      )}
    </div>
  </section>
}
