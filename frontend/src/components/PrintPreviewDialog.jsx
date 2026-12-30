/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import { DialogCloseButton } from './DialogCloseButton'
import { PlayFieldView } from './PlayFieldView'
import { defaultPlayPerspective } from '../utils/playGeometry'
import { appendPrintContentPages, printContentOptions } from '../utils/printContent'
import { defaultPrintOrientation, printFieldHeight } from '../utils/printLayout'

const DPI = 96
const PAGE_MARGIN_IN = 0.5

const PAGE_SIZES = [
  { id: 'letter', label: 'Letter (8.5 × 11 in)', cssSize: 'letter', width: 8.5, height: 11 },
  { id: 'legal', label: 'Legal (8.5 × 14 in)', cssSize: 'legal', width: 8.5, height: 14 },
  { id: 'a4', label: 'A4 (210 × 297 mm)', cssSize: 'A4', width: 8.27, height: 11.69 },
]

const ORIENTATIONS = [
  { id: 'landscape', label: 'Landscape' },
  { id: 'portrait', label: 'Portrait' },
]

const PLAYS_PER_PAGE = [1, 2, 4]
const DESIGNER_MARKER_SIZE = 28
const PRINT_MARKER_SIZES = { 1: 17, 2: 13, 4: 10 }

// Convert page dimensions from inches to CSS pixels and apply orientation.
function sheetPixels(pageSize, orientation) {
  const width = (pageSize.width - PAGE_MARGIN_IN * 2) * DPI
  const height = (pageSize.height - PAGE_MARGIN_IN * 2) * DPI
  return orientation === 'landscape' ? { width: height, height: width } : { width, height }
}

// Split a list into pages containing at most the requested number of items.
function chunk(items, size) {
  const pages = []
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size))
  return pages
}

// Preserve grouping pages while chunking ordinary plays by the page capacity.
function buildPrintPages(items, perPage, includeGroupings) {
  if (!includeGroupings) return chunk(items.filter((item) => item.rowType !== 'grouping'), perPage).map((plays) => ({ type: 'plays', plays }))

  const pages = []
  let pendingPlays = []
  items.forEach((item, index) => {
    if (item.rowType !== 'grouping') {
      pendingPlays.push(item)
      return
    }

    pages.push(...chunk(pendingPlays, perPage).map((plays) => ({ type: 'plays', plays })))
    pendingPlays = []
    const nextGroupingIndex = items.findIndex((next, nextIndex) => nextIndex > index && next.rowType === 'grouping')
    const groupingPlays = items.slice(index + 1, nextGroupingIndex < 0 ? items.length : nextGroupingIndex)
      .filter((play) => play.rowType !== 'grouping')
    pages.push({ type: 'grouping', grouping: item, plays: groupingPlays, playCount: groupingPlays.length })
  })
  pages.push(...chunk(pendingPlays, perPage).map((plays) => ({ type: 'plays', plays })))
  return pages
}

// Two plays stack along the page's short axis so each cell keeps a usable aspect ratio.
function gridColumns(perPage, orientation) {
  if (perPage === 1) return 1
  if (perPage === 2) return orientation === 'landscape' ? 2 : 1
  return 2
}

/** Configure and preview printable plays, collections, and attached content. */
export function PrintPreviewDialog({
  api,
  play,
  plays,
  collection,
  parentCollectionName,
  onClose,
  autoPrint = false,
  onAfterPrint,
}) {
  const items = play ? [play] : plays || []
  const [printedDate] = useState(() => new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date()))
  const [pageSizeId, setPageSizeId] = useState(PAGE_SIZES[0].id)
  const [orientation, setOrientation] = useState(() => defaultPrintOrientation(items))
  const [showTitle, setShowTitle] = useState(true)
  const [titlePage, setTitlePage] = useState(Boolean(collection))
  const [perPage, setPerPage] = useState(1)
  const [includeGroupings, setIncludeGroupings] = useState(true)
  const [includeAssignments, setIncludeAssignments] = useState(true)
  const [includeTendencies, setIncludeTendencies] = useState(true)
  const [scale, setScale] = useState(1)
  const [teamLogo, setTeamLogo] = useState(null)
  const stageRef = useRef(null)
  const afterPrintCallback = useRef(onAfterPrint)

  useEffect(() => { afterPrintCallback.current = onAfterPrint }, [onAfterPrint])

  useEffect(() => {
    if (!autoPrint) return undefined
    // Keep the callback current while waiting for the browser's print event.
    const handleAfterPrint = () => afterPrintCallback.current?.()
    window.addEventListener('afterprint', handleAfterPrint, { once: true })
    const timer = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', handleAfterPrint)
    }
  }, [autoPrint])

  const pageSize = PAGE_SIZES.find((size) => size.id === pageSizeId) || PAGE_SIZES[0]
  const sheet = sheetPixels(pageSize, orientation)
  const columns = gridColumns(perPage, orientation)
  const drawingSizeScale = PRINT_MARKER_SIZES[perPage] / DESIGNER_MARKER_SIZE
  const teamLogoUrl = titlePage && collection?.kind === 'playbook' && teamLogo?.collectionId === collection.id
    ? teamLogo.url
    : null
  const { hasAssignments, hasTendencies } = printContentOptions(items, collection)
  const printPages = appendPrintContentPages(
    buildPrintPages(items, perPage, Boolean(collection?.kind === 'playbook' && includeGroupings)),
    collection,
    { includeAssignments, includeTendencies, sheet },
  )

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    let active = true
    let objectUrl = null
    if (!titlePage || collection?.kind !== 'playbook' || !api?.workspaceLogo) return () => { active = false }

    api.workspaceLogo().then((logo) => {
      if (!active || !logo) return
      objectUrl = URL.createObjectURL(logo)
      setTeamLogo({ collectionId: collection.id, url: objectUrl })
    }).catch(() => {})

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [api, collection?.id, collection?.kind, titlePage])

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) {
        setScale(Math.min(width / sheet.width, height / sheet.height, 1))
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [sheet.width, sheet.height])

  // Wrap page content with its scaled sheet and footer metadata.
  function renderPage(key, children) {
    return (
      <div key={key} className="print-page" style={{ width: sheet.width * scale, height: sheet.height * scale }}>
        <div className="print-sheet" style={{ width: sheet.width, height: sheet.height, '--print-scale': scale }}>
          {children}
          <div className="print-page-footer">
            <span>{collection?.name || parentCollectionName}</span>
            <span>{printedDate}</span>
          </div>
        </div>
      </div>
    )
  }

  return createPortal(
    <div className="print-portal">
      <style>{`@page { size: ${pageSize.cssSize} ${orientation}; margin: ${PAGE_MARGIN_IN}in; }`}</style>
      <div className="print-overlay" role="dialog" aria-modal="true" aria-label="Print preview">
        <div className="print-dialog">
          <div className="print-dialog-chrome print-dialog-header">
            <h2>
              <Printer size={20} aria-hidden="true" />
              Print Preview
            </h2>
            <span className="print-dialog-subject">
              {collection ? collection.name : items[0]?.name}
            </span>
            <DialogCloseButton onClick={onClose} />
          </div>
          <div className="print-dialog-body">
            <div className="print-dialog-chrome print-options" aria-label="Print options">
              <fieldset className="print-option-group">
                <legend>Orientation</legend>
                {ORIENTATIONS.map((option) => (
                  <label key={option.id} className="print-option">
                    <input
                      type="radio"
                      name="print-orientation"
                      value={option.id}
                      checked={orientation === option.id}
                      onChange={() => setOrientation(option.id)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </fieldset>
              <label className="dialog-field">
                <span>Paper size</span>
                <select value={pageSizeId} onChange={(event) => setPageSizeId(event.target.value)}>
                  {PAGE_SIZES.map((size) => (
                    <option key={size.id} value={size.id}>
                      {size.label}
                    </option>
                  ))}
                </select>
              </label>
              {items.length > 1 && (
                <fieldset className="print-option-group">
                  <legend>Plays per page</legend>
                  {PLAYS_PER_PAGE.map((count) => (
                    <label key={count} className="print-option">
                      <input
                        type="radio"
                        name="print-per-page"
                        value={count}
                        checked={perPage === count}
                        onChange={() => setPerPage(count)}
                      />
                      <span>{count}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {collection && (
                <label className="dialog-field dialog-checkbox">
                  <input
                    type="checkbox"
                    checked={titlePage}
                    onChange={(event) => setTitlePage(event.target.checked)}
                  />
                  <span>Print a title page</span>
                </label>
              )}
              {collection?.kind === 'playbook' && (
                <label className="dialog-field dialog-checkbox">
                  <input
                    type="checkbox"
                    checked={includeGroupings}
                    onChange={(event) => setIncludeGroupings(event.target.checked)}
                  />
                  <span>Include groupings</span>
                </label>
              )}
              <label className="dialog-field dialog-checkbox">
                <input
                  type="checkbox"
                  checked={showTitle}
                  onChange={(event) => setShowTitle(event.target.checked)}
                />
                <span>{items.length > 1 ? 'Include play names' : 'Include play name'}</span>
              </label>
              {hasAssignments && (
                <label className="dialog-field dialog-checkbox">
                  <input
                    type="checkbox"
                    checked={includeAssignments}
                    onChange={(event) => setIncludeAssignments(event.target.checked)}
                  />
                  <span>Include Assignments</span>
                </label>
              )}
              {hasTendencies && (
                <label className="dialog-field dialog-checkbox">
                  <input
                    type="checkbox"
                    checked={includeTendencies}
                    onChange={(event) => setIncludeTendencies(event.target.checked)}
                  />
                  <span>Include Tendencies</span>
                </label>
              )}
            </div>
            <div className="print-stage" ref={stageRef}>
              <div className="print-pages">
                {collection &&
                  titlePage &&
                  renderPage(
                    'title-page',
                    <div className="print-title-page">
                      <div className="print-title-main">
                        {collection.kind === 'playbook' && teamLogoUrl && (
                          <img
                            className="print-title-logo"
                            src={teamLogoUrl}
                            alt={`${collection.name} logo`}
                          />
                        )}
                        <h1>{collection.name}</h1>
                        <p className="print-title-meta">
                          {[collection.category, collection.year].filter(Boolean).join(' \u00b7 ')}
                        </p>
                        {collection.opponent && (
                          <p className="print-title-meta">vs {collection.opponent}</p>
                        )}
                      </div>
                      <div className="print-title-brand">
                        <img src="/blitzboard-mark.svg" alt="" aria-hidden="true" />
                        <span>
                          BLITZBOARD <span className="print-title-brand-accent">Studio</span>
                        </span>
                      </div>
                    </div>,
                  )}
                {printPages.map((page, index) =>
                  page.type === 'assignments'
                    ? renderPage(
                        `assignments-${index}`,
                        <div className="print-assignments">
                          {showTitle && <h1 className="print-sheet-title">{page.play.name}</h1>}
                          <table className="print-assignments-table">
                            <caption>Player Assignments</caption>
                            <thead>
                              <tr>
                                <th scope="col">Position</th>
                                <th scope="col">Assignment</th>
                              </tr>
                            </thead>
                            <tbody>
                              {page.rows.map((row) => (
                                <tr key={row.id}>
                                  <th scope="row">
                                    {row.label}
                                    {row.continued && (
                                      <span className="print-assignment-continued"> (cont.)</span>
                                    )}
                                  </th>
                                  <td>{row.text}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>,
                      )
                    : page.type === 'tendencies'
                      ? renderPage(
                          `tendencies-${index}`,
                          <div className="print-assignments">
                            {showTitle && <h1 className="print-sheet-title">{page.play.name}</h1>}
                            <table className="print-assignments-table print-tendencies-table">
                              <caption>Scouting Tendencies</caption>
                              <thead>
                                <tr>
                                  <th scope="col">Tendency</th>
                                  <th scope="col">Notes</th>
                                </tr>
                              </thead>
                              <tbody>
                                {page.rows.map((row, rowIndex) => (
                                  <tr key={row.id || rowIndex}>
                                    <th scope="row">{row.tendency}</th>
                                    <td>{row.notes || ''}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>,
                        )
                      : page.type === 'grouping'
                        ? renderPage(
                            `grouping-${page.grouping.id}`,
                            <div className="print-grouping-page">
                              <span className="print-grouping-label">Play Grouping</span>
                              <h1>{page.grouping.name}</h1>
                              <p>
                                {page.playCount} {page.playCount === 1 ? 'play' : 'plays'}
                              </p>
                              {page.plays.length > 0 && (
                                <ul className="print-grouping-plays">
                                  {page.plays.map((item) => (
                                    <li key={item.id || item.name}>{item.name}</li>
                                  ))}
                                </ul>
                              )}
                            </div>,
                          )
                        : renderPage(
                            `plays-${index}`,
                            <div
                              className={`print-grid per-page-${perPage}`}
                              style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
                            >
                              {page.plays.map((item) => (
                                <div
                                  key={item.id || item.name}
                                  className="print-cell"
                                  style={{
                                    '--print-field-height': `${printFieldHeight(sheet, orientation, perPage, showTitle, item)}px`,
                                  }}
                                >
                                  {showTitle && <h1 className="print-sheet-title">{item.name}</h1>}
                                  <PlayFieldView
                                    play={{
                                      ...item,
                                      perspective:
                                        item.perspective ||
                                        defaultPlayPerspective(collection?.category),
                                    }}
                                    className="print-field"
                                    drawingSizeScale={drawingSizeScale}
                                  />
                                </div>
                              ))}
                            </div>,
                          ),
                )}
              </div>
            </div>
          </div>
          <div className="print-dialog-chrome dialog-actions print-dialog-actions">
            <button type="button" className="dialog-cancel secondary-button" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="dialog-create primary-button"
              onClick={() => window.print()}
            >
              Print
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
