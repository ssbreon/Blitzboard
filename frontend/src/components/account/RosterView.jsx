/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useRef, useState } from 'react'
import { Download, Plus, Trash2, Upload, UserRound } from 'lucide-react'
import { DataGrid } from '../DataGrid'
import { emptyPlayer, exportRosterCsv, initialRosterMapping, parseRosterCsv, ROSTER_FIELDS, rosterCandidates, rosterErrors } from './rosterCsv'
import '../PracticeSheet.css'
import './RosterView.css'

export function RosterView({ rows, onChange, canEdit, busy, onError }) {
  const fileInput = useRef(null)
  const [importData, setImportData] = useState(null)
  const [mapping, setMapping] = useState({})
  const [review, setReview] = useState(null)
  const [format, setFormat] = useState('blitzboard')
  const [importError, setImportError] = useState('')

  async function selectFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const parsed = parseRosterCsv(await file.text())
      setImportData(parsed)
      setMapping(initialRosterMapping(parsed.headers))
      setFormat(ROSTER_FIELDS.every(([key], index) => parsed.headers[index]?.trim() === key) ? 'blitzboard' : 'generic')
      setReview(null)
      setImportError('')
    } catch (error) { onError(error) }
  }

  function prepareReview() {
    const selected = Object.values(mapping).filter((value) => value >= 0)
    if (new Set(selected).size !== selected.length) {
      setImportError('Each source column can only be mapped once.')
      return
    }
    if (mapping.first_name < 0 || mapping.last_name < 0) {
      setImportError('Map both first and last name columns.')
      return
    }
    setImportError('')
    const mapped = importData.rows.map(({ cells, rowNumber }) => {
      const player = Object.fromEntries(ROSTER_FIELDS.map(([key]) => [key, (cells[mapping[key]] || '').trim()]))
      const candidates = rosterCandidates(player, rows)
      return { player, rowNumber, candidates, action: candidates.length ? 'skip' : 'new' }
    })
    mapped.forEach((entry, index) => {
      const earlier = mapped.slice(0, index).filter((other) => rosterCandidates(entry.player, [other.player]).length)
      if (earlier.length) entry.action = 'skip'
    })
    setReview(mapped)
  }

  function updateReview(index, changes) {
    setReview((current) => current.map((entry, position) => position === index ? { ...entry, ...changes } : entry))
  }

  function applyImport() {
    const selected = review.filter((entry) => entry.action !== 'skip')
    if (selected.some((entry) => rosterErrors(entry.player).length)) {
      setImportError('Correct the errors in selected rows before importing.')
      return
    }
    const targets = selected.filter((entry) => entry.action !== 'new').map((entry) => entry.action)
    if (new Set(targets).size !== targets.length) {
      setImportError('Only one imported row can update each player.')
      return
    }
    let updated = [...rows]
    selected.forEach(({ player, action }) => {
      if (action === 'new') updated.push({ id: crypto.randomUUID(), ...player })
      else updated = updated.map((row) => row.id === action ? { id: row.id, ...player } : row)
    })
    onChange(updated)
    setImportData(null)
    setReview(null)
    setImportError('')
  }

  function download() {
    const url = URL.createObjectURL(new Blob([exportRosterCsv(rows)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'roster.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const columns = ROSTER_FIELDS.filter(([key]) => key !== 'player_id').map(([key, label]) => ({
    key, header: label,
    render: (value, row) => <input aria-label={`${label} for ${row.first_name || 'new player'} ${row.last_name || ''}`} value={value || ''} disabled={!canEdit || busy} onChange={(event) => onChange(rows.map((item) => item.id === row.id ? { ...item, [key]: event.target.value } : item))} />,
  }))

  return <section className="roster-view" aria-label="Team roster">
    <input ref={fileInput} type="file" accept=".csv,text/csv" hidden onChange={selectFile} />
    <DataGrid
      title="Roster"
      className="editable-data-grid roster-grid"
      rowIcon={UserRound}
      rowType="Player"
      columns={columns}
      items={rows}
      busy={busy}
      onNew={
        canEdit
          ? () => onChange([...rows, { id: crypto.randomUUID(), ...emptyPlayer() }])
          : undefined
      }
      newLabel="New Player"
      newIcon={Plus}
      rowActions={
        canEdit
          ? () => [
              {
                key: 'remove',
                label: 'Remove',
                icon: Trash2,
                destructive: true,
                onClick: (row) => onChange(rows.filter((item) => item.id !== row.id)),
              },
            ]
          : undefined
      }
      menuItems={[
        {
          label: 'Import CSV',
          icon: Upload,
          disabled: !canEdit || busy,
          onClick: () => fileInput.current?.click(),
        },
        { label: 'Export CSV', icon: Download, disabled: busy, onClick: download },
      ]}
    />
    {importData && (
      <div
        className="roster-import"
        role="dialog"
        aria-modal="true"
        aria-labelledby="roster-import-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            setImportData(null)
            setReview(null)
            setImportError('')
          }
        }}
      >
        <div className="roster-import-content">
          <h3 id="roster-import-title">{review ? 'Review roster import' : 'Map roster columns'}</h3>
          {importError && (
            <p role="alert" className="roster-import-error">
              {importError}
            </p>
          )}
          {!review ? (
            <>
              <label>
                CSV format{' '}
                <select
                  value={format}
                  onChange={(event) => {
                    const nextFormat = event.target.value
                    setFormat(nextFormat)
                    setMapping(
                      nextFormat === 'generic'
                        ? initialRosterMapping(importData.headers)
                        : Object.fromEntries(
                            ROSTER_FIELDS.map(([key]) => [
                              key,
                              importData.headers.findIndex(
                                (header) => header.trim().toLowerCase() === key,
                              ),
                            ]),
                          ),
                    )
                  }}
                >
                  <option value="blitzboard">Blitzboard CSV</option>
                  <option value="generic">Generic CSV</option>
                </select>
              </label>
              <div className="roster-mapping">
                {ROSTER_FIELDS.map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <select
                      value={mapping[key]}
                      onChange={(event) =>
                        setMapping({ ...mapping, [key]: Number(event.target.value) })
                      }
                    >
                      <option value={-1}>Not mapped</option>
                      {importData.headers.map((header, index) => (
                        <option key={index} value={index}>
                          {header || `Column ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </>
          ) : (
            <>
              <p>
                {review.filter((entry) => entry.action === 'new').length} new,{' '}
                {review.filter((entry) => entry.action !== 'new' && entry.action !== 'skip').length}{' '}
                updates, {review.filter((entry) => entry.action === 'skip').length} skipped,{' '}
                {review.filter((entry) => rosterErrors(entry.player).length).length} with errors
              </p>
              <div className="roster-review-list">
                {review.map((entry, index) => (
                  <div className="roster-review-row" key={entry.rowNumber}>
                    <strong>Row {entry.rowNumber}</strong>
                    <label>
                      Action
                      <select
                        value={entry.action}
                        onChange={(event) => updateReview(index, { action: event.target.value })}
                      >
                        <option value="new">Create player</option>
                        <option value="skip">Skip</option>
                        {entry.candidates.map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>
                            Update {candidate.first_name} {candidate.last_name} (
                            {candidate.jersey_number || 'no number'})
                          </option>
                        ))}
                      </select>
                    </label>
                    {entry.candidates.length > 0 && (
                      <span>
                        Possible duplicate:{' '}
                        {entry.candidates
                          .map((candidate) => `${candidate.first_name} ${candidate.last_name}`)
                          .join(', ')}
                      </span>
                    )}
                    {review.some(
                      (other, otherIndex) =>
                        otherIndex !== index &&
                        rosterCandidates(entry.player, [other.player]).length > 0,
                    ) && <span>Possible duplicate in this file</span>}
                    <div className="roster-mapping">
                      {ROSTER_FIELDS.map(([key, label]) => (
                        <label key={key}>
                          {label}
                          <input
                            value={entry.player[key]}
                            onChange={(event) => {
                              const player = { ...entry.player, [key]: event.target.value }
                              const candidates = rosterCandidates(player, rows)
                              const duplicateInFile = review.some(
                                (other, otherIndex) =>
                                  otherIndex !== index &&
                                  rosterCandidates(player, [other.player]).length > 0,
                              )
                              updateReview(index, {
                                player,
                                candidates,
                                ...(['player_id', 'first_name', 'last_name'].includes(key) &&
                                (candidates.length || duplicateInFile)
                                  ? { action: 'skip' }
                                  : {}),
                              })
                            }}
                          />
                        </label>
                      ))}
                    </div>
                    {rosterErrors(entry.player).length > 0 && (
                      <span className="roster-import-error">
                        {rosterErrors(entry.player).join('; ')}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="roster-import-actions">
            <button
              type="button"
              className="dialog-cancel"
              onClick={() => {
                setImportData(null)
                setReview(null)
                setImportError('')
              }}
            >
              Cancel
            </button>
            {review && (
              <button type="button" className="dialog-cancel" onClick={() => setReview(null)}>
                Back
              </button>
            )}
            <button
              type="button"
              className="primary-button"
              onClick={review ? applyImport : prepareReview}
            >
              {review ? 'Apply to roster' : 'Review'}
            </button>
          </div>
        </div>
      </div>
    )}
  </section>
}