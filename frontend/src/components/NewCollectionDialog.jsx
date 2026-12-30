/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useState } from 'react'
import { DialogCloseButton } from './DialogCloseButton'
import { ErrorDialog } from './ErrorDialog'
import { COLLECTION_CATEGORIES } from '../utils/playDialogOptions'

/** Create a playbook or install collection with its name, category, and season. */
export function NewCollectionDialog({
  title,
  titleIcon: TitleIcon,
  api,
  showPracticeLink = false,
  errorLabel = 'playbook',
  onCancel,
  onCreate,
}) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState('Defense')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [practiceEventId, setPracticeEventId] = useState('')
  const [practices, setPractices] = useState([])
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!showPracticeLink || !api?.listScheduleEvents) return undefined
    let active = true
    api.listScheduleEvents()
      .then(({ items = [] }) => {
        if (!active) return
        setPractices(
          items
            .filter((event) => event.eventType === 'Practice' && event.recordStatus !== 'Archived')
            .sort((left, right) => `${left.eventDate || ''}T${left.startTime || ''}`.localeCompare(`${right.eventDate || ''}T${right.startTime || ''}`)),
        )
      })
      .catch(() => {})
    return () => { active = false }
  }, [api, showPracticeLink])

  // Validate the name before converting the selected year and calling the parent action.
  async function handleSubmit(event) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await onCreate({
        name: trimmedName,
        category,
        year: Number(year),
        ...(showPracticeLink && practiceEventId && { practiceEventIds: [practiceEventId] }),
      })
    } catch (saveError) {
      setError(saveError)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <form className="dialog-panel" onClick={(event) => event.stopPropagation()} onSubmit={handleSubmit}>
        <h2>{TitleIcon && <TitleIcon size={26} strokeWidth={1.8} aria-hidden="true" />}{title}</h2>
        <DialogCloseButton onClick={onCancel} />
        <label className="dialog-field">
          <span>Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            required
          />
        </label>
        <label className="dialog-field">
          <span>Category</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            {COLLECTION_CATEGORIES.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>
        <label className="dialog-field">
          <span>Year</span>
          <input
            type="number"
            min="1000"
            max="9999"
            step="1"
            value={year}
            onChange={(event) => setYear(event.target.value)}
            required
          />
        </label>
        {showPracticeLink && (
          <label className="dialog-field">
            <span>Practice (Optional)</span>
            <select value={practiceEventId} onChange={(event) => setPracticeEventId(event.target.value)}>
              <option value="">None (Off-season / Unlinked)</option>
              {practices.map((practice) => (
                <option key={practice.id} value={practice.id}>
                  {practice.eventDate ? `${practice.eventDate} - ` : ''}{practice.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <ErrorDialog error={error} message={`We couldn't create this ${errorLabel}. Your changes are still here so you can try again.`} />
        <div className="dialog-actions">
          <button type="button" className="dialog-cancel secondary-button" onClick={onCancel}>Cancel</button>
          <button type="submit" className="dialog-create primary-button" disabled={submitting}>Create</button>
        </div>
      </form>
    </div>
  )
}