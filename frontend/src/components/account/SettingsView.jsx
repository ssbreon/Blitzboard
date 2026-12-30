/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowDownAZ, ArrowUp, ArrowUpAZ, List, SlidersHorizontal, Target } from 'lucide-react'
import { SCOUTING_TEMPLATE_GROUPS } from '../../utils/scoutingTemplates'
import { AccountDialog } from './AccountDialog'
import { AccountTabs } from './AccountTabs'
import { DefaultsFields } from './DefaultsFields'

const SETTINGS_TABS = [
  { id: 'defaults', label: 'Defaults', icon: SlidersHorizontal },
  { id: 'suggestions', label: 'Suggestion Lists', icon: List },
  { id: 'scouting', label: 'Scouting', icon: Target },
]
const SUGGESTION_FIELDS = [
  { id: 'location', label: 'Location' },
  { id: 'period', label: 'Period' },
  { id: 'activityGroup', label: 'Activity Group' },
  { id: 'offFormation', label: 'OFF Formation' },
  { id: 'offPlay', label: 'OFF Play' },
  { id: 'defFront', label: 'DEF Front' },
  { id: 'defStunt', label: 'DEF Stunt' },
  { id: 'defCoverage', label: 'DEF Coverage' },
]
const SCOUTING_TEMPLATE_COUNT = SCOUTING_TEMPLATE_GROUPS.reduce((count, group) => count + group.templates.length, 0)
const DEFAULT_SCOUTING_TEMPLATE = SCOUTING_TEMPLATE_GROUPS[0].templates[0].id
// Accept legacy string settings while normalizing new values to a template map.
const normalizeScoutingTendencies = (value) => typeof value === 'string'
  ? { [DEFAULT_SCOUTING_TEMPLATE]: value }
  : value && typeof value === 'object' && !Array.isArray(value) ? value : {}

function OrderedTextEditor({ label, itemLabel, value, onChange, disabled }) {
  const editorId = useId()
  const editorRef = useRef(null)
  const pendingSelectionRef = useRef(null)

  useLayoutEffect(() => {
    if (!pendingSelectionRef.current || !editorRef.current) return
    const { start, end } = pendingSelectionRef.current
    pendingSelectionRef.current = null
    editorRef.current.focus()
    editorRef.current.setSelectionRange(start, end)
  })

  function sortLines(direction) {
    const lines = value.split('\n')
    const sorted = lines.filter((line) => line.trim()).sort((left, right) => direction * left.trim().localeCompare(right.trim(), undefined, { sensitivity: 'base', numeric: true }))
    let index = 0
    onChange(lines.map((line) => line.trim() ? sorted[index++] : line).join('\n'))
  }

  function moveLines(direction) {
    const editor = editorRef.current
    if (!editor) return
    const text = editor.value
    const lines = text.split('\n')
    const first = text.slice(0, editor.selectionStart).split('\n').length - 1
    const selectionEnd = editor.selectionEnd > editor.selectionStart && text[editor.selectionEnd - 1] === '\n' ? editor.selectionEnd - 1 : editor.selectionEnd
    const last = text.slice(0, selectionEnd).split('\n').length - 1
    if ((direction < 0 && first === 0) || (direction > 0 && last === lines.length - 1)) return
    const selected = lines.splice(first, last - first + 1)
    const destination = first + direction
    lines.splice(destination, 0, ...selected)
    const start = lines.slice(0, destination).reduce((length, line) => length + line.length + 1, 0)
    pendingSelectionRef.current = { start, end: start + selected.join('\n').length }
    onChange(lines.join('\n'))
  }

  return <div className="dialog-field account-settings-suggestion-editor">
    <div className="account-settings-suggestion-editor-header">
      <label htmlFor={editorId}>{label}</label>
      <div
        className="account-settings-suggestion-tools"
        role="group"
        aria-label={`${label} ordering`}
      >
        <button
          type="button"
          title={`Sort ${itemLabel} A to Z`}
          aria-label={`Sort ${itemLabel} A to Z`}
          onClick={() => sortLines(1)}
        >
          <ArrowDownAZ size={15} />
        </button>
        <button
          type="button"
          title={`Sort ${itemLabel} Z to A`}
          aria-label={`Sort ${itemLabel} Z to A`}
          onClick={() => sortLines(-1)}
        >
          <ArrowUpAZ size={15} />
        </button>
        <button
          type="button"
          title="Move selected lines up"
          aria-label="Move selected lines up"
          onClick={() => moveLines(-1)}
        >
          <ArrowUp size={15} />
        </button>
        <button
          type="button"
          title="Move selected lines down"
          aria-label="Move selected lines down"
          onClick={() => moveLines(1)}
        >
          <ArrowDown size={15} />
        </button>
      </div>
    </div>
    <textarea
      id={editorId}
      ref={editorRef}
      rows="8"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
    />
  </div>
}

/** Edit workspace defaults, suggestion lists, and scouting tendencies. */
export function SettingsView({ workspace, api, onWorkspaceUpdated, onGuardChange, onDismiss, onSaved }) {
  const [form, setForm] = useState(() => ({ ...workspace.defaults }))
  const [savedForm, setSavedForm] = useState(form)
  const [tab, setTab] = useState(workspace.kind === 'team' ? 'defaults' : 'suggestions')
  const [suggestionField, setSuggestionField] = useState('location')
  const [scoutingTemplate, setScoutingTemplate] = useState(DEFAULT_SCOUTING_TEMPLATE)
  const [suggestionTexts, setSuggestionTexts] = useState(() => Object.fromEntries(SUGGESTION_FIELDS.map(({ id }) => [id, (workspace.suggestionLists?.[id] || []).join('\n')])))
  const [savedSuggestionTexts, setSavedSuggestionTexts] = useState(suggestionTexts)
  const [scoutingTendencies, setScoutingTendencies] = useState(() => normalizeScoutingTendencies(workspace.scoutingTendencies))
  const [savedScoutingTendencies, setSavedScoutingTendencies] = useState(scoutingTendencies)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const formDirty = JSON.stringify(form) !== JSON.stringify(savedForm)
  const suggestionDirty = JSON.stringify(suggestionTexts) !== JSON.stringify(savedSuggestionTexts)
  const scoutingDirty = JSON.stringify(scoutingTendencies) !== JSON.stringify(savedScoutingTendencies)
  const dirty = formDirty || suggestionDirty || scoutingDirty
  const canManage = Boolean(workspace.permissions?.includes('workspace.settings'))
  const tabs = workspace.kind === 'team' ? SETTINGS_TABS : SETTINGS_TABS.filter((item) => item.id !== 'defaults')
  const selectedField = SUGGESTION_FIELDS.find(({ id }) => id === suggestionField)?.label || 'Field'

  // Save only changed settings and normalize suggestion text into unique entries.
  async function save(event) {
    event?.preventDefault()
    if (!dirty) {
      onSaved?.()
      return true
    }
    setSaving(true)
    setError(null)
    setNotice('')
    try {
      const updates = {}
      if (suggestionDirty) updates.suggestionLists = Object.fromEntries(SUGGESTION_FIELDS.map(({ id }) => [
        id, [...new Set((suggestionTexts[id] || '').split(/\r?\n/).map((value) => value.trim()).filter(Boolean))],
      ]))
      if (scoutingDirty) updates.scoutingTendencies = scoutingTendencies
      if (formDirty) updates.defaults = form
      const updated = await api.updateWorkspace(updates)
      onWorkspaceUpdated(updated)
      if (suggestionDirty) {
        const normalized = Object.fromEntries(SUGGESTION_FIELDS.map(({ id }) => [id, updates.suggestionLists[id].join('\n')]))
        setSuggestionTexts(normalized)
        setSavedSuggestionTexts(normalized)
      }
      if (scoutingDirty) setSavedScoutingTendencies(scoutingTendencies)
      setSavedForm(form)
      setNotice('Saved')
      onSaved?.()
      return true
    } catch (failure) {
      setError(failure)
      return false
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    onGuardChange({ dirty, saving, canSave: true, save })
    return () => onGuardChange(null)
  })

  // Update one default and clear stale save feedback.
  function change(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
    setNotice('')
  }

  return <AccountDialog
    view="settings"
    workspace={workspace}
    onDismiss={onDismiss}
    saving={saving}
    error={error}
    notice={notice}
    className={
      tab === 'defaults'
        ? 'account-preferences-dialog'
        : tab === 'suggestions'
          ? 'account-suggestions-dialog'
          : 'account-scouting-dialog'
    }
  >
    <AccountTabs
      tabs={tabs}
      activeTab={tab}
      onChange={setTab}
      idPrefix="account-settings"
      label="Settings sections"
      className="account-settings-tabs"
    />
    <form className="account-form" onSubmit={save}>
      <fieldset disabled={saving || !canManage}>
        {workspace.kind === 'team' && (
          <div
            id="account-settings-panel-defaults"
            role="tabpanel"
            aria-labelledby="account-settings-tab-defaults"
            hidden={tab !== 'defaults'}
          >
            <DefaultsFields values={form} onChange={change} />
          </div>
        )}
        <div
          id="account-settings-panel-suggestions"
          className="account-settings-suggestions"
          role="tabpanel"
          aria-labelledby="account-settings-tab-suggestions"
          hidden={tab !== 'suggestions'}
        >
          <label className="dialog-field account-settings-suggestion-fields">
            <span>Field</span>
            <select
              className="account-settings-suggestion-select"
              size={SUGGESTION_FIELDS.length}
              value={suggestionField}
              onChange={(event) => setSuggestionField(event.target.value)}
              disabled={!canManage}
            >
              {SUGGESTION_FIELDS.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <OrderedTextEditor
            label={`Suggestions for ${selectedField}`}
            itemLabel="suggestions"
            value={suggestionTexts[suggestionField] || ''}
            disabled={!canManage}
            onChange={(value) => {
              setSuggestionTexts((current) => ({ ...current, [suggestionField]: value }))
              setNotice('')
            }}
          />
        </div>
        <div
          id="account-settings-panel-scouting"
          className="account-settings-suggestions"
          role="tabpanel"
          aria-labelledby="account-settings-tab-scouting"
          hidden={tab !== 'scouting'}
        >
          <label className="dialog-field account-settings-suggestion-fields">
            <span>Scouting Template</span>
            <select
              className="account-settings-suggestion-select"
              size={SCOUTING_TEMPLATE_COUNT}
              value={scoutingTemplate}
              onChange={(event) => setScoutingTemplate(event.target.value)}
              disabled={!canManage}
            >
              {SCOUTING_TEMPLATE_GROUPS.map(({ id, label, templates }) => (
                <optgroup key={id} label={label}>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <OrderedTextEditor
            label="Scouting Tendencies"
            itemLabel="tendencies"
            value={scoutingTendencies[scoutingTemplate] || ''}
            disabled={!canManage}
            onChange={(value) => {
              setScoutingTendencies((current) => ({ ...current, [scoutingTemplate]: value }))
              setNotice('')
            }}
          />
        </div>
      </fieldset>
      <div className="account-form-actions">
        <button
          type="button"
          className="dialog-cancel secondary-button"
          disabled={saving}
          onClick={() => onDismiss?.()}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="dialog-create primary-button"
          disabled={saving || !canManage}
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </form>
  </AccountDialog>
}