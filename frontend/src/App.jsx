/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Archive, ArchiveRestore, BookOpen, BookOpenCheck, Bus, CalendarDays, Check, ClipboardCheck, ClipboardList, Copy, CreditCard, Folder, FolderOpen, FolderPlus, Info, LibraryBig, Link, LoaderCircle, LogOut, Pencil, Pin, PinOff, Plus, Presentation, Printer, Save, ScanSearch, Settings, Share2, ShieldCheck, Trash2, Unlink, UserRound, Users, X } from 'lucide-react'
import { api } from './api'
import { clearPendingInvitation, createApi, getAuthenticationError, isDevelopmentAuth, isEntraAuth, isSignedOut, pendingInvitation, pendingPlayerShare, resetSession, selectedDevelopmentPlan, signIn, signOut, storedPlayerShareSession } from './api/client'
import { AccountViews } from './components/account/AccountView'
import { AdministrativeToolsDialog } from './components/account/AdministrativeToolsDialog'
import { AboutDialog } from './components/AboutDialog'
import { TeamInvitationDialog } from './components/TeamInvitationDialog'
import { PlayerShareView } from './components/PlayerShareView'
import { ShareWithTeamDialog } from './components/ShareWithTeamDialog'
import { PlayerReviewDialog } from './components/PlayerReviewDialog'
import { StartupPage } from './components/StartupPage'
import { LoadingIndicator } from './components/LoadingIndicator'
import { FreePlanUpgradeBanner } from './components/FreePlanUpgradeBanner'
import { CategoryBadge } from './components/CategoryBadge'
import { ResponsiveBreadcrumbs } from './components/ResponsiveBreadcrumbs'
import { BreadcrumbContextMenu } from './components/BreadcrumbContextMenu'
import { DataGrid } from './components/DataGrid'
import { GlobalSearch } from './components/GlobalSearch'
import { DeleteConfirmationDialog } from './components/DeleteConfirmationDialog'
import { DuplicateItemDialog } from './components/DuplicateItemDialog'
import { DialogCloseButton } from './components/DialogCloseButton'
import { ErrorDialog, ErrorDialogProvider, ErrorDialogScope } from './components/ErrorDialog'
import { NewCollectionDialog } from './components/NewCollectionDialog'
import { NewPlayDialog } from './components/NewPlayDialog'
import { PlayDiagramIcon } from './components/PlayDiagramIcon'
import { PlayFieldView } from './components/PlayFieldView'
import { PlayDesigner } from './components/PlayDesigner'
import { PlaybookSlideshow } from './components/PlaybookSlideshow'
import { PrintPreviewDialog } from './components/PrintPreviewDialog'
import { TeamSchedule } from './components/TeamSchedule'
import { BoardBusView } from './components/BoardBusView'
import { ScheduleEventView } from './components/ScheduleEventView'
import { EVENT_TYPE_ICONS } from './utils/scheduleEventIcons'
import { GamePlanWorkspace } from './components/GamePlanWorkspace'
import { PracticeScriptPlayGrid } from './components/PracticeScriptPlayGrid'
import { applyPlayerLabelOption, buildMarkersFromTemplate, DEFAULT_PLAY_TEMPLATE, findPlayTemplate } from './utils/formations'
import { installCardIdForUnit, isInstallRecord, linkedPracticeEventIds, playEntryCount, scoutPlayName } from './utils/gamePlanWorkspace'
import { loadSlideshowRows } from './utils/slideshow'
import { formatDate } from './utils/formatDate'
import { BreadcrumbCacheContext } from './utils/breadcrumbCacheContext'
import { COLLECTION_CATEGORIES, playCategoriesForCollection } from './utils/playDialogOptions'
import { defaultPlayPerspective, fieldWindowForPlay, fitMarkersToWindow, PLAY_PERSPECTIVES } from './utils/playGeometry'
import './App.css'

const STATUS_COLUMN = { key: 'recordStatus', header: 'Status', render: (value) => value ?? 'Active' }

const GRID_COLUMNS = [
  { key: 'name', header: 'Name' },
  { key: 'category', header: 'Category', render: (value) => <CategoryBadge value={value} /> },
  { key: 'playCount', header: 'Plays' },
  { key: 'updatedAt', header: 'Last Modified', render: formatDate },
]

const ADJUSTMENTS_COLUMN = { key: 'adjustments', header: 'Adjustments', render: (value) => value?.length ? value.join(', ') : '—' }

const PLAYBOOK_GRID_COLUMNS = [
  GRID_COLUMNS[0],
  {
    key: 'gameCardId',
    header: 'Type',
    render: (_, row) => {
      const install = isInstallRecord(row)
      return <span className={`playbooks-type-badge ${install ? 'is-install' : 'is-playbook'}`}>{install ? 'Install' : 'Playbook'}</span>
    },
  },
  { key: 'year', header: 'Year' },
  GRID_COLUMNS[1],
  { key: 'playCount', header: 'Plays', render: (_, row) => playEntryCount(row) },
  {
    key: 'practiceEventIds',
    header: 'Practices',
    render: (_, row) => {
      if (!isInstallRecord(row)) return '—'
      const count = linkedPracticeEventIds(row).length
      if (!count) return <span className="playbooks-practices-unlinked">Off-season</span>
      return `${count} ${count === 1 ? 'Practice' : 'Practices'}`
    },
  },
  { key: 'ownerName', header: 'Owner' },
  GRID_COLUMNS[3],
  STATUS_COLUMN,
]
const PLAY_GRID_COLUMNS = [
  { key: 'name', header: 'Name' },
  ADJUSTMENTS_COLUMN,
  { key: 'category', header: 'Category', render: (value) => <CategoryBadge value={value} /> },
  { key: 'ownerName', header: 'Owner' },
  { key: 'updatedAt', header: 'Last Modified', render: formatDate },
  STATUS_COLUMN,
]

const GAME_CARD_VIEWS = [
  { id: 'offense-installs', unit: 'Offense', tab: 'installs', title: 'Offense - Installs', description: 'Offensive plays to install' },
  { id: 'offense-scout', unit: 'Offense', tab: 'scout', title: 'Offense - Practice Scripts', description: 'Practice script plays for our scout defense to run' },
  { id: 'defense-installs', unit: 'Defense', tab: 'installs', title: 'Defense - Installs', description: 'Defensive plays to install' },
  { id: 'defense-scout', unit: 'Defense', tab: 'scout', title: 'Defense - Practice Scripts', description: 'Practice scripts for our scout offense to run' },
  { id: 'special-teams-installs', unit: 'Special Teams', tab: 'installs', title: 'Special Teams - Installs', description: 'Special teams plays to install' },
  { id: 'special-teams-scout', unit: 'Special Teams', tab: 'scout', title: 'Special Teams - Practice Scripts', description: 'Practice scripts for our scout special teams' },
]
const GAME_PLAN_UNITS = ['Offense', 'Defense', 'Special Teams']
const hasQuotaCapacity = (usage, limit) => limit == null || usage < limit
const GAME_SCOUT_PLAY_COLUMNS = [
  { key: 'name', header: 'Play Name' },
  { key: 'template', header: 'Formation', render: (value) => findPlayTemplate(value)?.label || value || '—' },
  { key: 'category', header: 'Category' },
  { key: 'preview', header: 'Plays', render: (_, play) => <div className="schedule-grid-play-preview" role="img" aria-label={`${play.name} play diagram`}>
    <PlayFieldView play={play} thumbnail />
  </div> },
]

/** Load adjustment titles for rows that do not already include them. */
async function withAdjustmentTitles(api, playbookId, rows) {
  return Promise.all(rows.map(async (row) => {
    if (row.rowType === 'grouping' || Array.isArray(row.adjustments)) return row
    const sourcePlaybookId = row.sourcePlaybookId || playbookId
    if (!sourcePlaybookId) return { ...row, adjustments: [] }
    try {
      const { items = [] } = await api.listSlides(sourcePlaybookId, row.id, true)
      // Keep the main grid usable if optional adjustment metadata cannot be loaded.
      return { ...row, adjustments: items.map((slide) => slide.title || 'Adjustment') }
    } catch {
      return { ...row, adjustments: [] }
    }
  }))
}

// Remove fields used only by the grid before opening a record editor.
function withoutGridOnlyFields(row, preserveTheme = false) {
  const gridRow = { ...row }
  delete gridRow.createdAt
  if (!preserveTheme) delete gridRow.theme
  return gridRow
}

// Build the compact breadcrumb label used for a game plan.
function gameBreadcrumbLabel(game) {
  const opponent = game.opponent || game.name
  const date = game.gameDate
    ? new Date(`${game.gameDate}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : ''
  return `Game vs. ${opponent}${date ? ` - ${date}` : ''}`
}

// Use the browser's local date rather than UTC for game-result eligibility.
function localDateKey() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// Validate the score format and ensure the result agrees with the scores.
function gameResultValidationError(value) {
  if (!value) return ''
  const match = /^([WLT]) (\d{2})-(\d{2})$/.exec(value)
  if (!match) return 'Use the format W 37-12.'
  const highScore = Number(match[2])
  const lowScore = Number(match[3])
  if (highScore < lowScore) return 'Enter the higher score first.'
  if (match[1] === 'T' && highScore !== lowScore) return 'Tie scores must match.'
  if (match[1] !== 'T' && highScore === lowScore) return 'Use T when scores are tied.'
  return ''
}

const ROOT_VIEWS = ['playbooks', 'teamSchedule']

// Breadcrumb state is optional and may be absent or malformed in session storage.
function readStoredBreadcrumb(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) } catch { return null }
}

// The pin outlives the browser session; storage may be unavailable or malformed.
function readStoredPin(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}

// Pair an icon with breadcrumb text while keeping the label accessible.
function BreadcrumbLabel({ icon: Icon, children }) {
  return <>
    <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
    <span className="breadcrumb-label-text">{children}</span>
  </>
}

const PINNED_ICONS = { gamePlan: CalendarDays, playbook: BookOpen, cardPlaybook: BookOpen, practice: ClipboardList, boardBus: Bus, scheduleEvent: CalendarDays }

// Mark a pinned breadcrumb tab.
function PinMarker() {
  return <Pin className="breadcrumb-pin-icon" size={15} strokeWidth={2.6} aria-label="Pinned" />
}

// Summarize the selected game's key details above its workspace.
function GamePlanBanner({ game }) {
  const opponent = (game.opponent || game.name || '').replace(/^Game vs\.\s*/i, '').trim() || '\u2014'
  const date = game.gameDate
    ? new Date(`${game.gameDate}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : '\u2014'
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)/.exec(game.startTime || '')
  const time = timeMatch
    ? new Date(2000, 0, 1, Number(timeMatch[1]), Number(timeMatch[2])).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : game.startTime || '\u2014'
  const details = [
    ['Opponent', opponent],
    ['Date', date],
    ['Time', time],
    ['Location', game.location || game.gameSite || '\u2014'],
    ['Game Site', game.gameSite || '\u2014'],
  ]

  return <section className="game-plan-banner" aria-label="Game plan details">
    <dl className="game-plan-banner-details">
      {details.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  </section>
}

// Create the suggested name for an install or practice script.
function gameCardItemDefaultName(game, card, unit = card.unit) {
  const opponent = (game.opponent || game.name || '').replace(/^Game vs\.\s*/i, '').trim()
  if (card.tab === 'installs') return `${opponent ? `${opponent} ` : ''}${unit} Install`
  if (card.tab === 'scout') return `${card.unit} Practice Script${opponent ? ` for ${opponent}` : ''}`
  const label = card.unit === 'Special Teams' ? 'Special Teams Scout' : card.title.split(' - ')[1]
  return [opponent, label, game.year || new Date().getFullYear()].filter(Boolean).join(' ')
}

// Create a suggested name for a scouting report.
function scoutingReportDefaultName(game, unit) {
  const opponent = (game.opponent || game.name || '').replace(/^Game vs\.\s*/i, '').trim()
  return `${unit || 'Game'} Scouting Report${opponent ? ` for ${opponent}` : ''}`
}

/** Collect details for creating an install or practice script. */
function GameCardItemDialog({ game, card, initialName, practices = [], initialPracticeEventId, onCancel, onCreate }) {
  const [name, setName] = useState(initialName)
  const [unit, setUnit] = useState(card.unit)
  const [nameEdited, setNameEdited] = useState(false)
  const [practiceEventId, setPracticeEventId] = useState(initialPracticeEventId || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  // Validate the name before submitting the selected unit and practice link.
  async function submit(event) {
    event.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      await onCreate(name.trim(), unit, practiceEventId)
    } catch (failure) {
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  return <div
    className="dialog-overlay"
    onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onCancel()
    }}
  >
    <form className="dialog-panel" onSubmit={submit} aria-busy={saving}>
      <h2>
        <Plus size={22} aria-hidden="true" />
        Add {card.tab === 'installs' ? 'Install' : 'Practice Script'}
      </h2>
      <DialogCloseButton onClick={onCancel} disabled={saving} />
      <label className="dialog-field">
        <span>Unit</span>
        <select
          value={unit}
          onChange={(event) => {
            const nextUnit = event.target.value
            setUnit(nextUnit)
            if (card.tab === 'installs' && !nameEdited)
              setName(gameCardItemDefaultName(game, card, nextUnit))
          }}
        >
          {GAME_PLAN_UNITS.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <label className="dialog-field">
        <span>Name</span>
        <input
          autoFocus
          required
          value={name}
          onChange={(event) => {
            setNameEdited(true)
            setName(event.target.value)
          }}
        />
      </label>
      {card.tab === 'scout' && (
        <label className="dialog-field">
          <span>Practice</span>
          <select
            required
            value={practiceEventId}
            onChange={(event) => setPracticeEventId(event.target.value)}
          >
            <option value="">Select a linked practice</option>
            {practices.map((practice) => (
              <option key={practice.id} value={practice.id}>
                {practice.eventDate} - {practice.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <ErrorDialog error={error} message="We couldn't create this item. Please try again." />
      <div className="dialog-actions">
        <button
          type="button"
          className="dialog-cancel secondary-button"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="dialog-create primary-button"
          disabled={saving || !name.trim()}
        >
          {saving ? 'Creating...' : 'Create'}
        </button>
      </div>
    </form>
  </div>
}

/** Create or edit a grouping in a playbook or scouting collection. */
function GroupingDialog({ grouping, scoutGrouping = false, onCancel, onSave }) {
  const [name, setName] = useState(grouping?.name || '')
  const [description, setDescription] = useState(grouping?.description || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  // Trim both fields so saved grouping metadata has a consistent shape.
  async function submit(event) {
    event.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    setError(null)
    try {
      await onSave({ name: name.trim(), description: description.trim() })
    } catch (failure) {
      setError(failure)
    } finally {
      setSaving(false)
    }
  }

  return <div
    className="dialog-overlay"
    onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onCancel()
    }}
  >
    <form className="dialog-panel" onSubmit={submit} aria-busy={saving}>
      <h2>
        {grouping ? (
          <Folder className="data-grid-grouping-icon" size={22} aria-hidden="true" />
        ) : (
          <FolderPlus size={22} aria-hidden="true" />
        )}
        {grouping ? 'Edit Grouping' : scoutGrouping ? 'New Scout Grouping' : 'New Grouping'}
      </h2>
      <DialogCloseButton onClick={onCancel} disabled={saving} />
      <label className="dialog-field">
        <span>Name</span>
        <input autoFocus required value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="dialog-field">
        <span>Description</span>
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <ErrorDialog error={error} message="We couldn't save this grouping. Please try again." />
      <div className="dialog-actions">
        <button
          type="button"
          className="dialog-cancel secondary-button"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="dialog-create primary-button"
          disabled={saving || !name.trim()}
        >
          {saving ? 'Saving...' : grouping ? 'Save' : 'Add'}
        </button>
      </div>
    </form>
  </div>
}

// Read tags from either the current field or its legacy singular value.
function playTags(play) {
  const value = play.tags ?? play.tag
  if (Array.isArray(value)) return value.map((tag) => String(tag).trim()).filter(Boolean)
  return typeof value === 'string' ? value.split(/[;,]/).map((tag) => tag.trim()).filter(Boolean) : []
}

// Resolve a stored formation identifier to its display label.
function formationLabel(play) {
  const value = play.formation || play.template
  return findPlayTemplate(value)?.label || value || '—'
}

// Apply the user's timezone only to columns that render formatted dates.
function timezoneColumns(columns, timezone) {
  return columns.map((column) => column.render === formatDate ? { ...column, render: (value) => formatDate(value, timezone) } : column)
}

/** Render primary navigation, global search, and account actions. */
function AppBar({
  activeView,
  onNavigate,
  user,
  workspace,
  onWorkspaceChange,
  onSignOut,
  onAbout,
  onAdministration,
  busy,
  switchingSubscription,
  searchApi,
  onSearchOpen,
  searchBusy,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Route navigation through the parent after preventing native hash navigation.
  function navigate(event, view) {
    event.preventDefault()
    setMenuOpen(false)
    onNavigate(view)
  }

  // Support Escape and arrow-key navigation through the account menu.
  function menuKeys(event) {
    if (event.key === 'Escape') {
      setMenuOpen(false)
      menuRef.current?.querySelector('.account-button')?.focus()
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault()
      const items = [...menuRef.current.querySelectorAll(':is(.menu-item, .menu-item-radio):not(:disabled)')]
      const index = items.indexOf(document.activeElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
      items[next]?.focus()
    }
  }

  return (
    <header className="app-bar">
      <div className="app-bar-brand">
        <img className="app-bar-logo" src="/blitzboard-mark.svg" alt="" aria-hidden="true" />
        <span className="app-bar-wordmark">
          BLITZBOARD <span className="app-bar-wordmark-accent">Studio</span>
        </span>
      </div>
      <div className="app-bar-tools">
        <nav className="app-bar-nav" aria-label="Primary navigation">
          {user && (
            <>
              <a
                href="#playbooks"
                className={`app-bar-link${activeView === 'playbooks' ? ' active' : ''}`}
                onClick={(event) => navigate(event, 'playbooks')}
              >
                <LibraryBig size={20} strokeWidth={1.8} aria-hidden="true" />
                Playbooks
              </a>
              <a
                href="#team-schedule"
                className={`app-bar-link${activeView === 'teamSchedule' ? ' active' : ''}`}
                onClick={(event) => navigate(event, 'teamSchedule')}
              >
                <CalendarDays size={20} strokeWidth={1.8} aria-hidden="true" />
                Schedule
              </a>
            </>
          )}
        </nav>
        {user && searchApi && (
          <GlobalSearch
            api={searchApi}
            onOpen={onSearchOpen}
            disabled={busy || switchingSubscription || searchBusy}
          />
        )}
      </div>
      {user && (
        <div className="app-bar-account" ref={menuRef} onKeyDown={menuKeys}>
          <div className="app-bar-identity">
            <span className="app-bar-user-name" title={user.name}>
              {user.name}
            </span>
            {workspace && (
              <span className="active-workspace-label">
                <span
                  className="app-bar-workspace-name"
                  title={workspace.kind === 'individual' ? 'Personal' : workspace.name}
                >
                  {workspace.kind === 'individual' ? 'Personal' : workspace.name}
                </span>
              </span>
            )}
          </div>
          <span
            className="app-bar-subscription-status"
            role="status"
            title={switchingSubscription ? 'Switching subscription...' : undefined}
          >
            {switchingSubscription && (
              <>
                <LoaderCircle size={14} aria-hidden="true" />
                <span className="sr-only">Switching subscription...</span>
              </>
            )}
          </span>
          <button
            type="button"
            className="account-button"
            aria-haspopup="true"
            aria-expanded={menuOpen}
            aria-label={`Account menu for ${user.name}`}
            disabled={busy}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <UserRound className="account-icon" aria-hidden="true" />
          </button>
          {menuOpen && (
            <div className="account-menu" role="menu">
              <div className="account-menu-panes">
                <div className="account-menu-subscriptions" role="group" aria-label="Workspaces">
                  <div className="account-menu-section-label">WORKSPACES</div>
                  {user.workspaces?.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      className="menu-item-radio"
                      aria-checked={workspace?.id === item.id}
                      disabled={busy}
                      onClick={() => {
                        setMenuOpen(false)
                        onWorkspaceChange(item.id)
                      }}
                    >
                      {item.kind === 'team' ? (
                        <Users className="menu-item-icon" aria-hidden="true" />
                      ) : (
                        <UserRound className="menu-item-icon" aria-hidden="true" />
                      )}
                      <span className="workspace-menu-name">
                        {item.kind === 'individual' ? 'Personal' : item.name}
                      </span>
                      {workspace?.id === item.id && <Check size={16} aria-hidden="true" />}
                    </button>
                  ))}
                </div>
                <div className="account-menu-actions" role="group" aria-label="Account">
                  <div className="account-menu-section-label">
                    {user.name} (
                    <span className="account-role">{workspace?.role || user.roles.join(', ')}</span>)
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    disabled={busy}
                    onClick={(event) => navigate(event, 'profile')}
                  >
                    <UserRound className="menu-item-icon" aria-hidden="true" />
                    Profile
                  </button>
                  {workspace?.kind === 'team' && (
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      disabled={busy}
                      onClick={(event) => navigate(event, 'team')}
                    >
                      <Users className="menu-item-icon" aria-hidden="true" />
                      Team
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    disabled={busy}
                    onClick={(event) => navigate(event, 'billing')}
                  >
                    <CreditCard className="menu-item-icon" aria-hidden="true" />
                    Membership &amp; Billing
                  </button>
                  {user.isProductOwner && onAdministration && (
                    <button
                      type="button"
                      role="menuitem"
                      className="menu-item"
                      disabled={busy}
                      onClick={() => {
                        setMenuOpen(false)
                        onAdministration()
                      }}
                    >
                      <ShieldCheck className="menu-item-icon" aria-hidden="true" />
                      Administrative Tools
                    </button>
                  )}
                  <div className="account-menu-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    disabled={busy}
                    onClick={(event) => navigate(event, 'settings')}
                  >
                    <Settings className="menu-item-icon" aria-hidden="true" />
                    Settings
                  </button>
                  <div className="account-menu-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false)
                      onAbout()
                    }}
                  >
                    <Info className="menu-item-icon" aria-hidden="true" />
                    About Blitzboard...
                  </button>
                  <div className="account-menu-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="menu-item"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false)
                      onSignOut()
                    }}
                  >
                    <LogOut className="menu-item-icon" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  )
}

/** Select eligible plays to add to the current install list. */
function AddPlaysDialog({ api, category, installedPlays, onCancel, onAdd }) {
  const [playbooks, setPlaybooks] = useState([])
  const [playbookId, setPlaybookId] = useState('')
  const [plays, setPlays] = useState([])
  const [loadedPlaybookId, setLoadedPlaybookId] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [search, setSearch] = useState('')
  const [loadingPlaybooks, setLoadingPlaybooks] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true
    api.listPlaybooks(category)
      .then((result) => {
        if (!active) return
        const available = result.items.filter((book) => book.recordStatus !== 'Archived' && !book.gameCardId)
        setPlaybooks(available)
        setPlaybookId(available[0]?.id || '')
      })
      .catch((failure) => { if (active) setError(failure) })
      .finally(() => { if (active) setLoadingPlaybooks(false) })
    return () => { active = false }
  }, [api, category])

  useEffect(() => {
    if (!playbookId) return undefined
    let active = true
    api.listPlays(playbookId)
      .then((result) => { if (active) setPlays(result.items.filter((play) => play.recordStatus !== 'Archived')) })
      .catch((failure) => { if (active) { setPlays([]); setError(failure) } })
      .finally(() => { if (active) setLoadedPlaybookId(playbookId) })
    return () => { active = false }
  }, [api, playbookId])

  const loadingPlays = Boolean(playbookId) && loadedPlaybookId !== playbookId
  const installedIds = new Set(installedPlays.map((selection) => `${selection.playbookId}:${selection.playId}`))
  const visiblePlays = plays.filter((play) => play.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()))

  // Persist the selected plays only after confirming the dialog is still editable.
  async function submit(event) {
    event.preventDefault()
    if (submitting || !selectedIds.length) return
    const selectedBook = playbooks.find((book) => book.id === playbookId)
    const selections = plays.filter((play) => selectedIds.includes(play.id)).map((play) => ({
      playbookId,
      playId: play.id,
      playbookName: selectedBook?.name || '',
      playName: play.name,
    }))
    setSubmitting(true)
    setError(null)
    try {
      await onAdd(selections)
    } catch (failure) {
      setError(failure)
    } finally {
      setSubmitting(false)
    }
  }

  return <div
    className="dialog-overlay"
    onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onCancel()
    }}
  >
    <form
      className="dialog-panel install-play-picker-dialog"
      onSubmit={submit}
      aria-busy={submitting}
    >
      <h2>
        <Plus size={22} aria-hidden="true" />
        Add Plays
      </h2>
      <DialogCloseButton onClick={onCancel} disabled={submitting} />
      <label className="dialog-field">
        <span>Playbook</span>
        <select
          value={playbookId}
          onChange={(event) => {
            setPlaybookId(event.target.value)
            setSelectedIds([])
            setError(null)
          }}
          disabled={loadingPlaybooks || !playbooks.length}
        >
          {loadingPlaybooks && <option value="">Loading playbooks...</option>}
          {!loadingPlaybooks && !playbooks.length && (
            <option value="">No {category.toLowerCase()} playbooks available</option>
          )}
          {playbooks.map((book) => (
            <option key={book.id} value={book.id}>
              {book.name}
            </option>
          ))}
        </select>
      </label>
      <label className="dialog-field">
        <span>Search plays</span>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name"
        />
      </label>
      <div className="install-play-picker-list" aria-label="Available plays">
        {loadingPlays ? (
          <LoadingIndicator compact className="schedule-muted" label="Loading plays..." />
        ) : (
          visiblePlays.map((play) => {
            const key = `${playbookId}:${play.id}`
            const alreadyAdded = installedIds.has(key)
            return (
              <label key={play.id} className="install-play-picker-item">
                <input
                  type="checkbox"
                  checked={alreadyAdded || selectedIds.includes(play.id)}
                  disabled={alreadyAdded || submitting}
                  onChange={() =>
                    setSelectedIds((current) =>
                      current.includes(play.id)
                        ? current.filter((id) => id !== play.id)
                        : [...current, play.id],
                    )
                  }
                />
                <span>{play.name}</span>
                {alreadyAdded && <small>Added</small>}
              </label>
            )
          })
        )}
        {!loadingPlays && playbookId && !visiblePlays.length && (
          <p className="schedule-muted">No matching plays.</p>
        )}
      </div>
      <ErrorDialog error={error} message="We couldn't load or add the plays. Please try again." />
      <div className="dialog-actions">
        <button
          type="button"
          className="dialog-cancel secondary-button"
          disabled={submitting}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="dialog-create primary-button"
          disabled={submitting || !selectedIds.length}
        >
          {submitting ? 'Adding...' : 'Add Selected Plays'}
        </button>
      </div>
    </form>
  </div>
}

/** Render a collection or game-plan drillthrough and its play-management tools. */
function PlaysDrillthroughView({
  active = true,
  parentRecord,
  parentLabel,
  onParentUpdated,
  updateParent,
  api,
  title,
  rowIcon,
  rowType,
  fetchRows,
  reloadToken,
  busy,
  onReorder,
  onNew,
  onNewGrouping,
  onEditGrouping,
  onDeleteGrouping,
  newLabel,
  onOpenPlay,
  onPrintAll,
  onSlideshow,
  onShare,
  onPlayerReview,
  rowActions,
  onGuardChange,
  requestLeave,
  readOnly,
  timezone,
  breadcrumbSettingsTarget,
  openSettingsOnMount = false,
  onSettingsClosed,
  gameCard,
  gamePlanUnit,
  gamePlanTab,
  onAddGameCardItem,
  onOpenGameCardItem,
  onDuplicateGameCardItem,
  onDeleteGameCardItem,
  canAddGameCardItem,
  canDuplicateGameCardItem,
  canDeleteGameCardItem,
  practiceId,
  practiceBreadcrumbSettingsTarget,
  onOpenPractice,
  onPracticeLoaded,
  onCreateScoutPlay,
  onOpenScoutPlay,
  onPrintPracticeAttachments,
  practiceSheetRevisionToken,
  showFreePlanUpgrade = false,
  onFreePlanUpgrade,
  upgradeBannerArea = 'gamePlan',
  locationSuggestions = [],
  suggestionLists = {},
  scoutingTendencies = {},
}) {
  const isGamePlan = parentRecord.kind === 'gamePlan'
  const installMode = !isGamePlan && Boolean(parentRecord.gameCardId) && gameCard?.tab === 'installs'
  const selectedUnit = isGamePlan ? gamePlanUnit : gameCard?.unit || 'Offense'
  const gameTab = isGamePlan ? gamePlanTab : gameCard?.tab || 'scout'
  const [name, setName] = useState(parentRecord.name)
  const [category, setCategory] = useState(parentRecord.category || 'Defense')
  const [year, setYear] = useState(String(parentRecord.year || new Date().getFullYear()))
  const [opponent, setOpponent] = useState(parentRecord.opponent || '')
  const [gameDate, setGameDate] = useState(parentRecord.gameDate || '')
  const [startTime, setStartTime] = useState(parentRecord.startTime || '')
  const [gameSite, setGameSite] = useState(parentRecord.gameSite || '')
  const [location, setLocation] = useState(parentRecord.location || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(openSettingsOnMount)
  const [draftName, setDraftName] = useState(name)
  const [draftCategory, setDraftCategory] = useState(category)
  const [draftYear, setDraftYear] = useState(year)
  const [draftOpponent, setDraftOpponent] = useState(opponent)
  const [draftGameDate, setDraftGameDate] = useState(gameDate)
  const [draftStartTime, setDraftStartTime] = useState(startTime)
  const [draftGameSite, setDraftGameSite] = useState(gameSite)
  const [draftLocation, setDraftLocation] = useState(location)
  const [draftResult, setDraftResult] = useState(typeof parentRecord.result === 'string' ? parentRecord.result : '')
  const canEditResult = isGamePlan && Boolean(draftGameDate) && draftGameDate < localDateKey()
  const resultValidationError = gameResultValidationError(draftResult.trim())
  const [playbooks, setPlaybooks] = useState([])
  const [playbooksLoading, setPlaybooksLoading] = useState(isGamePlan || installMode)
  const [playbooksError, setPlaybooksError] = useState(null)
  const [playbookPlays, setPlaybookPlays] = useState({})
  const [loadedPlaybookKey, setLoadedPlaybookKey] = useState('')
  const [playbookPlaysError, setPlaybookPlaysError] = useState(null)
  const [installGroupings, setInstallGroupings] = useState([])
  const [installGroupingsError, setInstallGroupingsError] = useState(null)
  const [selectedPlaybookId, setSelectedPlaybookId] = useState('')
  const [formationFilter, setFormationFilter] = useState('')
  const [installCategoryFilter, setInstallCategoryFilter] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [playSearchDraft, setPlaySearchDraft] = useState('')
  const [playSearchTerm, setPlaySearchTerm] = useState('')
  const [selectedInstallPlays, setSelectedInstallPlays] = useState(() => Array.isArray(parentRecord.installPlays) ? parentRecord.installPlays : [])
  const [savedInstallSignature, setSavedInstallSignature] = useState(() => JSON.stringify(Array.isArray(parentRecord.installPlays) ? parentRecord.installPlays : []))
  const [installSaving, setInstallSaving] = useState(false)
  const [installError, setInstallError] = useState(null)
  const [installPickerOpen, setInstallPickerOpen] = useState(false)
  const [installPickerGroupingId, setInstallPickerGroupingId] = useState(null)
  const [workspacePractices, setWorkspacePractices] = useState([])
  const [practicePickerOpen, setPracticePickerOpen] = useState(false)
  const [draftPracticeEventIds, setDraftPracticeEventIds] = useState(() => new Set(linkedPracticeEventIds(parentRecord)))
  const [practiceSaving, setPracticeSaving] = useState(false)

  useEffect(() => {
    if (!installMode || typeof api.listScheduleEvents !== 'function') return undefined
    let active = true
    api.listScheduleEvents()
      .then(({ items = [] }) => {
        if (!active) return
        setWorkspacePractices(
          items
            .filter((event) => event.eventType === 'Practice' && event.recordStatus !== 'Archived')
            .sort((left, right) => `${left.eventDate || ''}T${left.startTime || ''}`.localeCompare(`${right.eventDate || ''}T${right.startTime || ''}`)),
        )
      })
      .catch(() => {})
    return () => { active = false }
  }, [api, installMode, reloadToken])

  useEffect(() => {
    if (!installMode) return undefined
    let active = true
    api.listPlaybookRows(parentRecord.id)
      .then(({ items }) => {
        if (active) {
          setInstallGroupings(items.filter((item) => item.rowType === 'grouping'))
          setInstallGroupingsError(null)
        }
      })
      .catch((failure) => { if (active) setInstallGroupingsError(failure) })
    return () => { active = false }
  }, [api, installMode, parentRecord.id, reloadToken])

  useEffect(() => {
    if (!isGamePlan && !installMode) return undefined
    let active = true
    api.listPlaybooks()
      .then((result) => {
        if (active) {
          setPlaybooks(result.items.filter((item) => item.recordStatus !== 'Archived'))
          setPlaybooksError(null)
        }
      })
      .catch((failure) => {
        if (active) setPlaybooksError(failure)
      })
      .finally(() => {
        if (active) setPlaybooksLoading(false)
      })
    return () => { active = false }
  }, [api, installMode, isGamePlan, reloadToken])

  const unitPlaybooks = playbooks.filter((playbook) => playbook.category === selectedUnit)
  const activePlaybookId = unitPlaybooks.some((playbook) => playbook.id === selectedPlaybookId)
    ? selectedPlaybookId
    : unitPlaybooks[0]?.id || ''
  const selectedBookIds = [...new Set(selectedInstallPlays.map((selection) => selection.playbookId).filter(Boolean))]
  const playbookKey = isGamePlan && gameCard?.tab === 'installs'
    ? [...new Set([activePlaybookId, ...selectedBookIds].filter(Boolean))].join('|')
    : installMode ? selectedBookIds.join('|') : ''

  useEffect(() => {
    if ((!isGamePlan && !installMode) || !playbookKey) return undefined
    let active = true
    const ids = playbookKey.split('|')
    Promise.all(ids.map(async (id) => [id, await withAdjustmentTitles(api, id, (await api.listPlays(id)).items)]))
      .then((results) => {
        if (!active) return
        setPlaybookPlays((current) => ({ ...current, ...Object.fromEntries(results) }))
        setPlaybookPlaysError(null)
      })
      .catch((failure) => {
        if (active) setPlaybookPlaysError(failure)
      })
      .finally(() => {
        if (active) setLoadedPlaybookKey(playbookKey)
      })
    return () => { active = false }
  }, [api, installMode, isGamePlan, playbookKey, reloadToken])

  const availablePlays = (playbookPlays[activePlaybookId] || []).filter((play) => !play._gridDeleted && play.recordStatus !== 'Archived')
  const selectedInstallSignature = JSON.stringify(selectedInstallPlays)
  const installDirty = selectedInstallSignature !== savedInstallSignature
  const playbooksForInstall = playbooks.filter((playbook) => playbook.category === selectedUnit)
  const playsLoading = Boolean(playbookKey) && loadedPlaybookKey !== playbookKey
  const currentTags = [...new Set(availablePlays.flatMap(playTags))].sort((a, b) => a.localeCompare(b))
  const currentFormations = [...new Set(availablePlays.map((play) => play.formation || play.template).filter(Boolean))]
  const currentCategories = [...new Set(availablePlays.map((play) => play.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const filteredInstallPlays = availablePlays.filter((play) => (
    (!formationFilter || (play.formation || play.template) === formationFilter)
    && (!installCategoryFilter || play.category === installCategoryFilter)
    && (!tagFilter || playTags(play).includes(tagFilter))
    && (!playSearchTerm || play.name.toLocaleLowerCase().includes(playSearchTerm.toLocaleLowerCase()))
  ))
  const selectedInstallCards = selectedInstallPlays.map((selection) => ({
    selection,
    play: (playbookPlays[selection.playbookId] || []).find((play) => play.id === selection.playId),
    playbook: playbooks.find((item) => item.id === selection.playbookId),
  })).filter((item) => item.play && item.playbook?.category === (installMode ? parentRecord.category : selectedUnit))
  const installPlayRows = selectedInstallCards.map(({ selection, play, playbook }) => ({
    ...play,
    sourcePlaybookId: selection.playbookId,
    sourcePlaybookName: playbook?.name || selection.playbookName || '',
    installGroupingId: selection.groupingId,
  }))
  const installGroupingIds = new Set(installGroupings.map((grouping) => grouping.id))
  const installGridItems = [
    ...installGroupings.flatMap((grouping) => [
      { ...grouping, rowType: 'grouping' },
      ...installPlayRows.filter((play) => play.installGroupingId === grouping.id),
    ]),
    ...installPlayRows.filter((play) => !installGroupingIds.has(play.installGroupingId)),
  ].map((row, index) => ({ ...withoutGridOnlyFields(row), page: index + 1 }))

  function toggleInstallPlay(play) {
    const playbook = playbooks.find((item) => item.id === activePlaybookId)
    const exists = selectedInstallPlays.some((item) => item.playbookId === activePlaybookId && item.playId === play.id)
    setSelectedInstallPlays((current) => exists
      ? current.filter((item) => item.playbookId !== activePlaybookId || item.playId !== play.id)
      : [...current, { playbookId: activePlaybookId, playId: play.id, playbookName: playbook?.name || '', playName: play.name }])
    setInstallError(null)
  }

  // Persist an install selection and restore local state if the update fails.
  async function saveInstallSelection(nextPlays) {
    if (readOnly || installSaving) return
    setInstallSaving(true)
    setInstallError(null)
    try {
      const updated = await updateParent(parentRecord.id, { installPlays: nextPlays })
      onParentUpdated(updated)
      const savedPlays = updated.installPlays || nextPlays
      setSelectedInstallPlays(savedPlays)
      setSavedInstallSignature(JSON.stringify(savedPlays))
    } catch (failure) {
      setInstallError(failure)
      throw failure
    } finally {
      setInstallSaving(false)
    }
  }

  // Reorder only selected plays while retaining entries outside the current grid.
  async function reorderInstallPlays(ids) {
    const rowsById = new Map(installGridItems.map((row) => [row.id, row]))
    const orderedSelections = ids
      .map((id) => rowsById.get(id))
      .filter((row) => row && row.rowType !== 'grouping')
      .map((row) => selectedInstallPlays.find((selection) => selection.playId === row.id && selection.playbookId === row.sourcePlaybookId))
      .filter(Boolean)
    const orderedKeys = new Set(orderedSelections.map((selection) => `${selection.playbookId}:${selection.playId}`))
    let orderedIndex = 0
    const nextPlays = selectedInstallPlays.map((selection) => orderedKeys.has(`${selection.playbookId}:${selection.playId}`)
      ? orderedSelections[orderedIndex++]
      : selection)
    if (JSON.stringify(nextPlays) !== selectedInstallSignature) await saveInstallSelection(nextPlays)
  }

  // Assign an install play to a grouping and keep the grid order in sync.
  async function moveInstallPlayToGrouping(row, groupingId) {
    const nextPlays = selectedInstallPlays.map((selection) =>
      selection.playId === row.id && selection.playbookId === row.sourcePlaybookId
        ? { ...selection, groupingId }
        : selection,
    )
    try {
      await saveInstallSelection(nextPlays)
    } catch {
      return
    }
  }

  function installRowActions(row) {
    if (row.rowType === 'grouping') return [
      ...(!readOnly ? [{ key: 'add-play', label: 'Add Plays', icon: Plus, onClick: () => {
        setInstallPickerGroupingId(row.id)
        setInstallPickerOpen(true)
      } }] : []),
      ...(!readOnly && onEditGrouping ? [{ key: 'edit-group-name', label: 'Edit Grouping', icon: Pencil, onClick: onEditGrouping }] : []),
      ...(onDeleteGrouping ? [{ key: 'delete-grouping', label: 'Delete', icon: Trash2, destructive: true, onClick: onDeleteGrouping }] : []),
    ]
    return [
      { key: 'open', label: 'View Play', icon: FolderOpen, onClick: onOpenPlay },
      ...(!readOnly ? installGroupings.map((grouping) => ({
        key: `move-to-${grouping.id}`,
        label: `Move to ${grouping.name}`,
        icon: Folder,
        onClick: () => moveInstallPlayToGrouping(row, grouping.id),
      })) : []),
      ...(row.installGroupingId && !readOnly ? [{ key: 'remove-from-group', label: 'Remove from Group', icon: FolderOpen, onClick: () => moveInstallPlayToGrouping(row, undefined) }] : []),
      { key: 'remove', label: 'Remove from Install', icon: Trash2, destructive: true, onClick: async () => {
        try {
          await saveInstallSelection(selectedInstallPlays.filter((selection) => selection.playId !== row.id || selection.playbookId !== row.sourcePlaybookId))
        } catch {
          return
        }
      } },
    ]
  }

  async function saveInstall() {
    if (readOnly || installSaving || !installDirty) return
    try {
      await saveInstallSelection(selectedInstallPlays)
    } catch {
      return
    }
  }

  // Validate and save the parent record's settings before closing the form.
  async function handleSettingsSave(event) {
    event.preventDefault()
    if (!draftName.trim() || readOnly || saving || busy || (canEditResult && resultValidationError)) return
    setSaving(true)
    setError(null)
    try {
      const payload = { name: draftName.trim(), year: Number(draftYear) }
      if (parentRecord.kind === 'gamePlan') {
        payload.opponent = draftOpponent.trim()
        payload.gameDate = draftGameDate
        payload.startTime = draftStartTime
        if (draftGameSite) payload.gameSite = draftGameSite
        payload.location = draftLocation.trim()
        if (canEditResult) payload.result = draftResult.trim()
      } else {
        payload.category = draftCategory
      }
      const updated = await updateParent(parentRecord.id, payload)
      setName(updated.name)
      if (!isGamePlan) setCategory(updated.category ?? draftCategory)
      setYear(String(updated.year ?? draftYear))
      if (parentRecord.kind === 'gamePlan') {
        setOpponent(updated.opponent ?? payload.opponent)
        setGameDate(updated.gameDate ?? draftGameDate)
        setStartTime(updated.startTime ?? draftStartTime)
        setGameSite(updated.gameSite ?? gameSite)
        setLocation(updated.location ?? draftLocation.trim())
        if (canEditResult) setDraftResult(updated.result ?? draftResult.trim())
      }
      onParentUpdated(updated)
      closeSettings()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const isPracticeScript = !isGamePlan && gameCard?.tab === 'scout'

  useEffect(() => {
    if (!active || practiceId || (isPracticeScript && !settingsOpen)) return undefined
    onGuardChange({ dirty: settingsOpen, saving, canSave: false })
    return () => onGuardChange(null)
  }, [active, isPracticeScript, onGuardChange, practiceId, saving, settingsOpen])

  useEffect(() => {
    if (!active || !openSettingsOnMount) return undefined
    const timeout = setTimeout(() => setSettingsOpen(true), 0)
    return () => clearTimeout(timeout)
  }, [active, openSettingsOnMount])

  // Seed the settings form from the latest persisted parent record.
  function openSettings() {
    setError(null)
    setDraftName(name)
    setDraftCategory(category)
    setDraftYear(year)
    setDraftOpponent(opponent)
    setDraftGameDate(gameDate)
    setDraftStartTime(startTime)
    setDraftGameSite(gameSite)
    setDraftLocation(location)
    setDraftResult(typeof parentRecord.result === 'string' ? parentRecord.result : '')
    setSettingsOpen(true)
  }

  function closeSettings() {
    setSettingsOpen(false)
    onSettingsClosed?.()
  }

  async function updateInstallPractices(nextIds) {
    if (readOnly || practiceSaving) return
    setPracticeSaving(true)
    setInstallError(null)
    try {
      const updated = await updateParent(parentRecord.id, { practiceEventIds: nextIds })
      onParentUpdated(updated)
      setPracticePickerOpen(false)
    } catch (failure) {
      setInstallError(failure)
    } finally {
      setPracticeSaving(false)
    }
  }

  const attachedPracticeIds = linkedPracticeEventIds(parentRecord)
  const practiceEventsById = new Map(workspacePractices.map((event) => [event.id, event]))

  return (
    <main className="plays-drillthrough-view">
      {isGamePlan && gameCard && <GamePlanBanner game={parentRecord} />}
      {active &&
        breadcrumbSettingsTarget &&
        !(isGamePlan && !gameCard) &&
        createPortal(
          <button
            type="button"
            className="breadcrumb-settings breadcrumb-settings-icon-only"
            onClick={openSettings}
            disabled={readOnly || saving || busy}
            title={
              parentRecord.kind === 'playbook' && !parentRecord.gameCardId
                ? 'Edit playbook settings'
                : `Edit ${parentLabel} Settings`
            }
            aria-label={
              parentRecord.kind === 'playbook' && !parentRecord.gameCardId
                ? 'Edit playbook settings'
                : `Edit ${parentLabel} Settings`
            }
          >
            <Pencil size={18} aria-hidden="true" />
          </button>,
          breadcrumbSettingsTarget,
        )}
      {settingsOpen && (
        <div
          className="dialog-overlay"
          onClick={() => {
            if (!saving) closeSettings()
          }}
        >
          <form
            className="dialog-panel"
            aria-busy={saving}
            onClick={(event) => event.stopPropagation()}
            onSubmit={handleSettingsSave}
          >
            <h2>
              {parentRecord.kind === 'playbook' ? (
                <BookOpen size={26} strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Settings size={26} strokeWidth={1.8} aria-hidden="true" />
              )}
              {parentLabel} Settings
            </h2>
            <DialogCloseButton onClick={closeSettings} disabled={saving} />
            <label className="dialog-field">
              <span>{parentLabel} name</span>
              <input
                type="text"
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                required
              />
            </label>
            {!isGamePlan && (
              <label className="dialog-field">
                <span>Category</span>
                <select
                  value={draftCategory}
                  onChange={(event) => setDraftCategory(event.target.value)}
                >
                  {COLLECTION_CATEGORIES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="dialog-field">
              <span>Year</span>
              <input
                type="number"
                min="1000"
                max="9999"
                step="1"
                value={draftYear}
                onChange={(event) => setDraftYear(event.target.value)}
                required
              />
            </label>
            {parentRecord.kind === 'gamePlan' && (
              <>
                <div className="dialog-field-row">
                  <label className="dialog-field">
                    <span>Opponent</span>
                    <input
                      type="text"
                      value={draftOpponent}
                      onChange={(event) => setDraftOpponent(event.target.value)}
                    />
                  </label>
                  <label className="dialog-field">
                    <span>Game Site</span>
                    <select
                      value={draftGameSite}
                      onChange={(event) => setDraftGameSite(event.target.value)}
                    >
                      <option value="">Select game site</option>
                      <option value="Home">Home</option>
                      <option value="Away">Away</option>
                      <option value="Neutral">Neutral</option>
                    </select>
                  </label>
                </div>
                <datalist id="game-settings-location-suggestions">
                  {locationSuggestions.map((value) => (
                    <option key={value} value={value} />
                  ))}
                </datalist>
                <label className="dialog-field">
                  <span>Location</span>
                  <input
                    type="text"
                    list="game-settings-location-suggestions"
                    value={draftLocation}
                    onChange={(event) => setDraftLocation(event.target.value)}
                  />
                </label>
                <div className="dialog-field-row">
                  <label className="dialog-field">
                    <span>Game Date</span>
                    <input
                      className="date-picker"
                      type="date"
                      value={draftGameDate}
                      onChange={(event) => setDraftGameDate(event.target.value)}
                    />
                  </label>
                  <label className="dialog-field">
                    <span>Start Time</span>
                    <input
                      type="time"
                      value={draftStartTime}
                      onChange={(event) => setDraftStartTime(event.target.value)}
                    />
                  </label>
                </div>
                <label className="dialog-field">
                  <span>Result</span>
                  <input
                    className={`game-result-input${draftResult.startsWith('W ') ? ' is-win' : draftResult.startsWith('L ') ? ' is-loss' : draftResult.startsWith('T ') ? ' is-tie' : ''}`}
                    type="text"
                    value={draftResult}
                    onChange={(event) => setDraftResult(event.target.value.toUpperCase())}
                    placeholder={canEditResult ? 'W 37-12' : 'Available after game date'}
                    maxLength={7}
                    disabled={!canEditResult || readOnly || saving || busy}
                    aria-describedby="game-result-help"
                    aria-invalid={Boolean(canEditResult && resultValidationError)}
                  />
                  <span
                    id="game-result-help"
                    className={`game-result-help${canEditResult && resultValidationError ? ' is-error' : ''}`}
                  >
                    {!canEditResult
                      ? 'Editable the day after the game.'
                      : resultValidationError || 'Higher score first; tie scores must match.'}
                  </span>
                </label>
              </>
            )}
            <ErrorDialog
              error={error}
              message="We couldn't save your settings. Your changes are still here so you can try again."
            />
            <div className="dialog-actions">
              <button
                type="button"
                className="dialog-cancel secondary-button"
                disabled={saving}
                onClick={closeSettings}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="dialog-create primary-button"
                disabled={
                  readOnly ||
                  saving ||
                  busy ||
                  !draftName.trim() ||
                  (canEditResult && resultValidationError)
                }
              >
                <Save size={16} aria-hidden="true" />
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
      {isGamePlan && !gameCard ? (
        <>
          {showFreePlanUpgrade && (
            <FreePlanUpgradeBanner onUpgrade={onFreePlanUpgrade} area={upgradeBannerArea} />
          )}
          <GamePlanWorkspace
            api={api}
            game={parentRecord}
            reloadToken={reloadToken}
            readOnly={readOnly}
            cards={GAME_CARD_VIEWS}
            onEditEvent={readOnly ? undefined : openSettings}
            editEventDisabled={saving || busy}
            canCreate={canAddGameCardItem}
            canDuplicate={canDuplicateGameCardItem}
            canDelete={canDeleteGameCardItem}
            onAdd={onAddGameCardItem}
            onOpen={onOpenGameCardItem}
            onSlideshow={onSlideshow}
            onDuplicate={onDuplicateGameCardItem}
            onDelete={onDeleteGameCardItem}
            onNewReport={onNew}
            onOpenReport={onOpenPlay}
            reportActions={rowActions}
            scoutingTendencies={scoutingTendencies}
            practiceId={practiceId}
            practiceBreadcrumbSettingsTarget={practiceBreadcrumbSettingsTarget}
            onOpenPractice={onOpenPractice}
            onGuardChange={onGuardChange}
            requestLeave={requestLeave}
            onPracticeLoaded={onPracticeLoaded}
            onCreateScoutPlay={onCreateScoutPlay}
            onOpenScoutPlay={onOpenScoutPlay}
            onPrintPracticeAttachments={onPrintPracticeAttachments}
            practiceSheetRevisionToken={practiceSheetRevisionToken}
          />
        </>
      ) : (
        <>
          {isGamePlan && gameCard && (
            <header className="schedule-game-card-page-header">
              <h2>{gameCard.title}</h2>
              <p>{gameCard.description}</p>
            </header>
          )}
          {isGamePlan && gameTab === 'installs' ? (
            <section className="schedule-install-page">
              <header>
                <h2>{gameCard?.title || `${selectedUnit} - Installs`}</h2>
                <p>
                  Select plays from your <strong>Playbooks</strong> to install for this game.
                </p>
              </header>
              <ErrorDialog
                error={playbooksError}
                message="We couldn't load your playbooks. Please try again."
              />
              <ErrorDialog
                error={playbookPlaysError}
                message="We couldn't load the plays. Please try again."
              />
              <form
                className="schedule-install-filters"
                onSubmit={(event) => {
                  event.preventDefault()
                  setPlaySearchTerm(playSearchDraft.trim())
                }}
              >
                <label>
                  <span className="sr-only">Playbook</span>
                  <select
                    aria-label="Playbook"
                    value={activePlaybookId}
                    onChange={(event) => setSelectedPlaybookId(event.target.value)}
                    disabled={playbooksLoading || !playbooksForInstall.length}
                  >
                    {playbooksLoading && <option value="">Loading playbooks...</option>}
                    {!playbooksLoading && !playbooksForInstall.length && (
                      <option value="">No {selectedUnit.toLowerCase()} playbooks</option>
                    )}
                    {playbooksForInstall.map((playbook) => (
                      <option key={playbook.id} value={playbook.id}>
                        {playbook.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Formation</span>
                  <select
                    aria-label="Formation"
                    value={formationFilter}
                    onChange={(event) => setFormationFilter(event.target.value)}
                    disabled={!availablePlays.length}
                  >
                    <option value="">Formation: All</option>
                    {currentFormations.map((formation) => (
                      <option key={formation} value={formation}>
                        Formation: {findPlayTemplate(formation)?.label || formation}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Category</span>
                  <select
                    aria-label="Category"
                    value={installCategoryFilter}
                    onChange={(event) => setInstallCategoryFilter(event.target.value)}
                    disabled={!availablePlays.length}
                  >
                    <option value="">Category: All</option>
                    {currentCategories.map((option) => (
                      <option key={option} value={option}>
                        Category: {option}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Tag</span>
                  <select
                    aria-label="Tag"
                    value={tagFilter}
                    onChange={(event) => setTagFilter(event.target.value)}
                  >
                    <option value="">Tag: All</option>
                    {currentTags.map((tag) => (
                      <option key={tag} value={tag}>
                        Tag: {tag}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="schedule-install-search">
                  <span className="sr-only">Search plays</span>
                  <input
                    type="search"
                    aria-label="Search plays"
                    placeholder="Search plays"
                    value={playSearchDraft}
                    onChange={(event) => setPlaySearchDraft(event.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="schedule-install-search-button"
                  disabled={!activePlaybookId}
                >
                  Search Plays
                </button>
              </form>
              {playbooksLoading ? (
                <LoadingIndicator compact className="schedule-muted" label="Loading playbooks..." />
              ) : !playbooksForInstall.length ? (
                <p className="schedule-muted">No {selectedUnit.toLowerCase()} playbooks available.</p>
              ) : playsLoading ? (
                <LoadingIndicator compact className="schedule-muted" label="Loading plays..." />
              ) : (
                <DataGrid
                  key={`install-grid-${activePlaybookId}`}
                  title={`${selectedUnit} install plays`}
                  columns={[
                    { key: 'name', header: 'Play Name' },
                    ADJUSTMENTS_COLUMN,
                    {
                      key: 'formation',
                      header: 'Formation',
                      render: (_, play) => formationLabel(play),
                    },
                    { key: 'category', header: 'Category' },
                    {
                      key: 'tags',
                      header: 'Tags',
                      render: (_, play) => playTags(play).join(', ') || '—',
                    },
                    {
                      key: 'install',
                      header: 'Add to Install',
                      render: (_, play) => {
                        const selected = selectedInstallPlays.some(
                          (item) => item.playbookId === activePlaybookId && item.playId === play.id,
                        )
                        return (
                          <button
                            type="button"
                            className={`schedule-install-add${selected ? ' is-selected' : ''}`}
                            aria-label={`${selected ? 'Remove' : 'Add'} ${play.name} ${selected ? 'from' : 'to'} install`}
                            aria-pressed={selected}
                            onDoubleClick={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.stopPropagation()
                              toggleInstallPlay(play)
                            }}
                          >
                            <span className="schedule-install-add-preview">
                              <PlayFieldView play={play} thumbnail />
                            </span>
                            <span className="schedule-install-add-state">
                              {selected ? (
                                <Check size={15} aria-hidden="true" />
                              ) : (
                                <Plus size={15} aria-hidden="true" />
                              )}
                            </span>
                          </button>
                        )
                      },
                    },
                  ]}
                  items={filteredInstallPlays.map((play) => withoutGridOnlyFields(play, true))}
                  compact
                  suppressOpenHint
                  statusFilter
                  onRowDoubleClick={onOpenPlay}
                />
              )}
              <section className="schedule-selected-installs" aria-label="Selected plays">
                <h3>Selected Plays</h3>
                <div className="schedule-selected-install-list">
                  {selectedInstallCards.map(({ selection, play }) => (
                    <button
                      key={`${selection.playbookId}-${selection.playId}`}
                      type="button"
                      className="schedule-selected-install"
                      aria-label={`Remove ${play.name} from selected plays`}
                      onClick={() =>
                        setSelectedInstallPlays((current) =>
                          current.filter(
                            (item) =>
                              item.playbookId !== selection.playbookId ||
                              item.playId !== selection.playId,
                          ),
                        )
                      }
                    >
                      <span className="schedule-selected-install-preview">
                        <PlayFieldView play={play} />
                      </span>
                      <span>
                        {play.name}
                        <X size={14} aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                  {!selectedInstallCards.length && (
                    <p className="schedule-muted">No plays selected.</p>
                  )}
                </div>
                <button
                  type="button"
                  className="primary-button"
                  disabled={readOnly || installSaving || !installDirty}
                  onClick={saveInstall}
                >
                  {installSaving ? 'Saving...' : 'Save Install'}
                </button>
              </section>
              <ErrorDialog
                error={installError}
                message="We couldn't save the install. Please try again."
              />
            </section>
          ) : installMode ? (
            <section className="schedule-install-library">
              <div className="schedule-install-main">
                <ErrorDialog
                  error={playbooksError}
                  message="We couldn't load your playbooks. Please try again."
                />
                <ErrorDialog
                  error={playbookPlaysError}
                  message="We couldn't load the selected plays. Please try again."
                />
                <ErrorDialog
                  error={installGroupingsError}
                  message="We couldn't load the install groupings. Please try again."
                />
                <ErrorDialog
                  error={installError}
                  message="We couldn't update the install. Please try again."
                />
                {playbooksLoading || playsLoading ? (
                  <LoadingIndicator
                    compact
                    className="schedule-muted"
                    label="Loading installed plays..."
                  />
                ) : (
                  <DataGrid
                    key={`install-library-${parentRecord.id}`}
                    title={`${parentRecord.name} plays`}
                    columns={[
                      { key: 'name', header: 'Play Name' },
                      ADJUSTMENTS_COLUMN,
                      { key: 'sourcePlaybookName', header: 'Playbook' },
                      {
                        key: 'formation',
                        header: 'Formation',
                        render: (_, play) => formationLabel(play),
                      },
                      { key: 'category', header: 'Category' },
                    ]}
                    items={installGridItems}
                    showPage
                    onReorder={readOnly ? undefined : reorderInstallPlays}
                    canReorderRows={(source, target) =>
                      source?.rowType !== 'grouping' &&
                      target?.rowType !== 'grouping' &&
                      source?.installGroupingId === target?.installGroupingId
                    }
                    onNew={() => {
                      setInstallPickerGroupingId(null)
                      setInstallPickerOpen(true)
                    }}
                    newLabel="Add Plays"
                    newIcon={PlayDiagramIcon}
                    newIconPlus
                    onSecondaryNew={onNewGrouping}
                    secondaryNewLabel="New Grouping"
                    secondaryNewIcon={Folder}
                    secondaryNewIconPlus
                    busy={busy || installSaving}
                    menuItems={[
                      ...(onSlideshow
                        ? [{ label: 'Slideshow', icon: Presentation, onClick: onSlideshow }]
                        : []),
                      ...(onShare || onPlayerReview
                        ? [{ type: 'separator', key: 'sep-share-before' }]
                        : []),
                      ...(onShare
                        ? [{ label: 'Share...', icon: Share2, disabled: readOnly, onClick: onShare }]
                        : []),
                      ...(onPlayerReview
                        ? [{ label: 'Player Review', icon: ClipboardCheck, onClick: onPlayerReview }]
                        : []),
                      ...(onShare || onPlayerReview
                        ? [{ type: 'separator', key: 'sep-share-after' }]
                        : []),
                      { label: `Print ${parentLabel}...`, icon: Printer, onClick: onPrintAll },
                    ]}
                    rowActions={installRowActions}
                    onRowDoubleClick={onOpenPlay}
                  />
                )}
              </div>
              <aside className="gp-overview-sidebar schedule-install-sidebar" aria-label="Attached practices">
                <section className="gp-section">
                  <header>
                    <p className="gp-eyebrow">Attached Practices</p>
                    {!readOnly && typeof api.listScheduleEvents === 'function' && (
                      <button
                        type="button"
                        className="secondary-button gp-item-link-button"
                        disabled={busy || practiceSaving}
                        onClick={() => {
                          setDraftPracticeEventIds(new Set(attachedPracticeIds))
                          setPracticePickerOpen(true)
                        }}
                      >
                        <Link size={13} aria-hidden="true" />
                        <span>Attach Practice</span>
                      </button>
                    )}
                  </header>
                  <div className="gp-item-card-links schedule-install-practice-links">
                    {attachedPracticeIds.map((eventId) => {
                      const practiceEvent = practiceEventsById.get(eventId)
                      const canOpenPractice = Boolean(practiceEvent && onOpenPractice)
                      const practiceDate = practiceEvent?.eventDate
                        ? new Date(`${practiceEvent.eventDate}T00:00`).toLocaleDateString(
                            undefined,
                            { month: 'short', day: 'numeric' },
                          )
                        : 'Date not set'
                      return (
                        <article
                          key={eventId}
                          className="gp-event-card gp-linked-event-card gp-schedule-event schedule-event-practice schedule-install-practice-card"
                        >
                          {canOpenPractice ? (
                            <button
                              type="button"
                              className="gp-linked-event-open"
                              disabled={busy || practiceSaving}
                              title={`Open ${practiceEvent.name}`}
                              onClick={() =>
                                requestLeave(
                                  () => onOpenPractice(practiceEvent),
                                  `Open ${practiceEvent.name}`,
                                )
                              }
                            >
                              <CalendarDays size={20} aria-hidden="true" />
                              <span className="gp-event-copy">
                                <small>{practiceDate}</small>
                                <strong>{practiceEvent.name}</strong>
                              </span>
                            </button>
                          ) : (
                            <div className="gp-linked-event-open">
                              <CalendarDays size={20} aria-hidden="true" />
                              <span className="gp-event-copy">
                                <small>{practiceDate}</small>
                                <strong>Linked Practice</strong>
                              </span>
                            </div>
                          )}
                          {!readOnly && (
                            <button
                              type="button"
                              className="gp-item-unlink-button"
                              aria-label={`Detach from ${practiceEvent?.name || 'practice'}`}
                              title={`Detach from ${practiceEvent?.name || 'practice'}`}
                              disabled={busy || practiceSaving}
                              onClick={() =>
                                updateInstallPractices(
                                  attachedPracticeIds.filter((id) => id !== eventId),
                                )
                              }
                            >
                              <Unlink size={14} aria-hidden="true" />
                            </button>
                          )}
                        </article>
                      )
                    })}
                    {!attachedPracticeIds.length && (
                      <span className="playbooks-practices-unlinked">
                        Off-season (not attached to a practice)
                      </span>
                    )}
                  </div>
                </section>
              </aside>
              {installPickerOpen && (
                <AddPlaysDialog
                  api={api}
                  category={parentRecord.category}
                  installedPlays={selectedInstallPlays}
                  onCancel={() => setInstallPickerOpen(false)}
                  onAdd={async (additions) => {
                    const known = new Set(
                      selectedInstallPlays.map(
                        (selection) => `${selection.playbookId}:${selection.playId}`,
                      ),
                    )
                    await saveInstallSelection([
                      ...selectedInstallPlays,
                      ...additions
                        .filter(
                          (selection) => !known.has(`${selection.playbookId}:${selection.playId}`),
                        )
                        .map((selection) =>
                          installPickerGroupingId
                            ? { ...selection, groupingId: installPickerGroupingId }
                            : selection,
                        ),
                    ])
                    setInstallPickerOpen(false)
                    setInstallPickerGroupingId(null)
                  }}
                />
              )}
              {practicePickerOpen && (
                <div
                  className="schedule-overlay"
                  onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !practiceSaving)
                      setPracticePickerOpen(false)
                  }}
                >
                  <form
                    className="schedule-dialog practice-sheet-attachment-dialog"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="install-practices-title"
                    aria-busy={practiceSaving}
                    onSubmit={(event) => {
                      event.preventDefault()
                      updateInstallPractices([...draftPracticeEventIds])
                    }}
                  >
                    <header className="schedule-dialog-header">
                      <div>
                        <CalendarDays size={20} aria-hidden="true" />
                        <h2 id="install-practices-title">Attach to Practices</h2>
                      </div>
                      <DialogCloseButton
                        onClick={() => setPracticePickerOpen(false)}
                        disabled={practiceSaving}
                      />
                    </header>
                    <div className="schedule-dialog-body practice-sheet-attachment-options">
                      {workspacePractices.length ? (
                        workspacePractices.map((practiceEvent) => (
                          <label className="practice-sheet-attachment-option" key={practiceEvent.id}>
                            <input
                              type="checkbox"
                              checked={draftPracticeEventIds.has(practiceEvent.id)}
                              disabled={practiceSaving}
                              onChange={(input) =>
                                setDraftPracticeEventIds((current) => {
                                  const next = new Set(current)
                                  if (input.target.checked) next.add(practiceEvent.id)
                                  else next.delete(practiceEvent.id)
                                  return next
                                })
                              }
                            />
                            <span>
                              <strong>{practiceEvent.name}</strong>
                              <small>
                                {practiceEvent.eventDate || 'Date not set'}
                                {practiceEvent.gamePlanIds?.length
                                  ? ' · Linked to Game Plan'
                                  : ' · Off-season / Standalone'}
                              </small>
                            </span>
                          </label>
                        ))
                      ) : (
                        <p className="practice-sheet-empty">
                          No Practice events exist in your schedule yet.
                        </p>
                      )}
                    </div>
                    <footer className="schedule-dialog-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setPracticePickerOpen(false)}
                        disabled={practiceSaving}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="primary-button" disabled={practiceSaving}>
                        {practiceSaving ? 'Saving...' : 'Save Practices'}
                      </button>
                    </footer>
                  </form>
                </div>
              )}
            </section>
          ) : !isGamePlan && gameCard?.tab === 'scout' ? (
            <PracticeScriptPlayGrid
              api={api}
              playbookId={parentRecord.id}
              title={title}
              printTitle={`${parentRecord.name} - Scout Plays`}
              suggestionLists={suggestionLists}
              fetchRows={fetchRows}
              reloadToken={reloadToken}
              busy={busy}
              canEdit={!readOnly}
              onReorder={onReorder}
              onOpenPlay={onOpenPlay}
              onCreatePlay={onNew}
              onNewGrouping={onNewGrouping}
              onGuardChange={settingsOpen ? undefined : onGuardChange}
              requestLeave={requestLeave}
              rowActions={rowActions}
              menuItems={[
                ...(onSlideshow
                  ? [{ label: 'Slideshow', icon: Presentation, onClick: onSlideshow }]
                  : []),
                {
                  label: `Print ${parentLabel}...`,
                  icon: Printer,
                  onClick: onPrintAll,
                  onScriptOnlyClick: () => window.print(),
                },
              ]}
            />
          ) : (
            <DataGrid
              key={
                isGamePlan
                  ? `game-${parentRecord.id}-${selectedUnit}`
                  : `collection-${parentRecord.id}`
              }
              title={isGamePlan ? gameCard?.title || `${selectedUnit} Scout Plays` : title}
              columns={
                isGamePlan ? GAME_SCOUT_PLAY_COLUMNS : timezoneColumns(PLAY_GRID_COLUMNS, timezone)
              }
              rowIcon={isGamePlan ? undefined : rowIcon}
              rowType={rowType}
              categoryOptions={
                isGamePlan ? undefined : playCategoriesForCollection(parentRecord.category)
              }
              filterRows={
                isGamePlan
                  ? (row) => (row.unit || parentRecord.category || selectedUnit) === selectedUnit
                  : undefined
              }
              statusFilter
              reloadToken={reloadToken}
              busy={busy}
              fetchRows={fetchRows}
              showPage={!isGamePlan}
              onReorder={readOnly ? undefined : onReorder}
              onNew={isGamePlan && onNew ? () => onNew(selectedUnit) : onNew}
              newLabel={isGamePlan ? 'Add Play' : newLabel}
              newIcon={isGamePlan ? ScanSearch : PlayDiagramIcon}
              newIconPlus
              onSecondaryNew={!isGamePlan ? onNewGrouping : undefined}
              secondaryNewLabel="New Grouping"
              secondaryNewIcon={Folder}
              secondaryNewIconPlus
              menuItems={[
                ...(onSlideshow
                  ? [{ label: 'Slideshow', icon: Presentation, onClick: onSlideshow }]
                  : []),
                ...(!isGamePlan && (onShare || onPlayerReview)
                  ? [{ type: 'separator', key: 'sep-share-before' }]
                  : []),
                ...(!isGamePlan && onShare
                  ? [{ label: 'Share...', icon: Share2, disabled: readOnly, onClick: onShare }]
                  : []),
                ...(!isGamePlan && onPlayerReview
                  ? [{ label: 'Player Review', icon: ClipboardCheck, onClick: onPlayerReview }]
                  : []),
                ...(!isGamePlan && (onShare || onPlayerReview)
                  ? [{ type: 'separator', key: 'sep-share-after' }]
                  : []),
                { label: `Print ${parentLabel}...`, icon: Printer, onClick: onPrintAll },
              ]}
              className={isGamePlan ? 'game-scout-plays-grid' : ''}
              hidePager={isGamePlan}
              onRowDoubleClick={onOpenPlay}
              rowActions={rowActions}
            />
          )}
        </>
      )}
    </main>
  )
}

// Preserve each view's scroll position while switching between breadcrumb levels.
function BreadcrumbView({ active, children }) {
  const scroll = useRef({ x: 0, y: 0 })
  useLayoutEffect(() => {
    if (!active) return undefined
    window.scrollTo(scroll.current.x, scroll.current.y)
    return () => { scroll.current = { x: window.scrollX, y: window.scrollY } }
  }, [active])
  return <div className="breadcrumb-view" hidden={!active}>
    <ErrorDialogScope active={active}>{children}</ErrorDialogScope>
  </div>
}

/** Coordinate workspace navigation, record workflows, and shared dialogs. */
export function WorkspaceApp({
  authUser,
  workspace,
  api,
  onWorkspaceChange,
  onUserUpdated,
  onWorkspaceUpdated,
  onGuardChange,
  onSignOut,
  requestLeave,
  busy,
  switchingSubscription,
}) {
  const viewApi = api.breadcrumbs
  const cacheVersion = useSyncExternalStore(api.breadcrumbCache.subscribe, api.breadcrumbCache.getSnapshot)
  useEffect(() => {
    api.breadcrumbCache.setOwner(authUser.userId, authUser.name)
  }, [api, authUser.userId, authUser.name])
  const [breadcrumbSettingsTarget, setBreadcrumbSettingsTarget] = useState(null)
  const [designerBreadcrumbSettingsTarget, setDesignerBreadcrumbSettingsTarget] = useState(null)
  const [parentSettingsRequestId, setParentSettingsRequestId] = useState(null)
  const breadcrumbKey = `blitzboard:breadcrumb:${workspace.id}`
  const [storedBreadcrumb] = useState(() => readStoredBreadcrumb(breadcrumbKey))
  const [restoring, setRestoring] = useState(Boolean(storedBreadcrumb?.parent?.id || storedBreadcrumb?.cardPlaybookId))
  const [view, setView] = useState(ROOT_VIEWS.includes(storedBreadcrumb?.view) ? storedBreadcrumb.view : 'playbooks')
  const [scheduleDisplayMode, setScheduleDisplayMode] = useState('calendar')
  const [accountDialog, setAccountDialog] = useState(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [administrationOpen, setAdministrationOpen] = useState(false)
  const [parent, setParent] = useState(null)
  const [practice, setPractice] = useState(() => {
    const saved = storedBreadcrumb?.practice
    if (typeof saved?.id !== 'string') return null
    if (saved.source === 'install' && storedBreadcrumb.view === 'teamSchedule') return saved
    if (saved.source === 'schedule' && storedBreadcrumb.view === 'teamSchedule' && !storedBreadcrumb.parent) return saved
    if (saved.source === 'game' && storedBreadcrumb.parent?.kind === 'gamePlan') return saved
    return null
  })
  const [boardBus, setBoardBus] = useState(() => storedBreadcrumb?.view === 'teamSchedule' && typeof storedBreadcrumb?.boardBus?.id === 'string' ? storedBreadcrumb.boardBus : null)
  const [scheduleEvent, setScheduleEvent] = useState(() => storedBreadcrumb?.view === 'teamSchedule' && typeof storedBreadcrumb?.scheduleEvent?.id === 'string' ? storedBreadcrumb.scheduleEvent : null)
  // Scoped by user so a shared browser does not expose another coach's pin.
  const pinKey = `blitzboard:pin:${authUser.userId}:${workspace.id}`
  const [pin, setPin] = useState(() => {
    const saved = readStoredPin(pinKey)
    return typeof saved?.id === 'string' && Object.hasOwn(PINNED_ICONS, saved.kind) ? saved : null
  })
  const [crumbContextMenu, setCrumbContextMenu] = useState(null)
  const closeCrumbContextMenu = useCallback(() => setCrumbContextMenu(null), [])
  useEffect(() => {
    try {
      if (pin) localStorage.setItem(pinKey, JSON.stringify(pin))
      else localStorage.removeItem(pinKey)
    } catch { return }
  }, [pinKey, pin])
  const handleBoardBusLoaded = useCallback((event) => {
    setBoardBus((current) => current?.id === event.id && current.name !== event.name ? { ...current, name: event.name } : current)
  }, [])
  const handleScheduleEventLoaded = useCallback((event) => {
    setScheduleEvent((current) => current?.id === event.id && (current.name !== event.name || current.eventType !== event.eventType)
      ? { ...current, name: event.name, eventType: event.eventType }
      : current)
  }, [])
  const [practiceSheetRevisionToken, setPracticeSheetRevisionToken] = useState(0)
  const handlePracticeLoaded = useCallback((event) => {
    setPractice((current) => current?.id === event.id && current.name !== event.name ? { ...current, name: event.name } : current)
  }, [])
  const [gameCard, setGameCard] = useState(null)
  const [gamePlanUnit, setGamePlanUnit] = useState(storedBreadcrumb?.gamePlanUnit || 'Offense')
  const [gamePlanTab, setGamePlanTab] = useState(storedBreadcrumb?.gamePlanTab || 'overview')
  const [cardPlaybook, setCardPlaybook] = useState(null)
  const [designer, setDesigner] = useState(null)
  const [slideshow, setSlideshow] = useState(false)
  const slideshowCollection = slideshow && (slideshow === true ? cardPlaybook || parent : slideshow)
  const parentSettingsLabel = cardPlaybook
    ? gameCard?.tab === 'installs' ? 'Install' : 'Practice Script'
    : parent?.kind === 'gamePlan' ? 'Game' : isInstallRecord(parent) ? 'Install' : parent?.gameCardId?.endsWith('-scout') ? 'Practice Script' : 'Playbook'
  const [newDialog, setNewDialog] = useState(null)
  const [practiceScoutRequest, setPracticeScoutRequest] = useState(null)
  const [practiceScoutGames, setPracticeScoutGames] = useState([])
  const [selectedPracticeScoutGameId, setSelectedPracticeScoutGameId] = useState('')
  const [groupingDialog, setGroupingDialog] = useState(null)
  const [showNewPlaybookDialog, setShowNewPlaybookDialog] = useState(false)
  const [showNewInstallDialog, setShowNewInstallDialog] = useState(false)
  const [playbookTypeFilter, setPlaybookTypeFilter] = useState('all')
  const [printPlay, setPrintPlay] = useState(null)
  const [printCollection, setPrintCollection] = useState(null)
  const [practicePrintQueue, setPracticePrintQueue] = useState([])
  const [shareTarget, setShareTarget] = useState(null)
  const [reviewTarget, setReviewTarget] = useState(null)
  const [playbooksReloadToken, setPlaybooksReloadToken] = useState(0)
  const [playsReloadToken, setPlaysReloadToken] = useState(0)
  const [scoutPlaysReloadToken, setScoutPlaysReloadToken] = useState(0)
  const [statusSaving, setStatusSaving] = useState(false)
  const [statusError, setStatusError] = useState(null)
  const [loadingPlay, setLoadingPlay] = useState(false)
  const [searchOpening, setSearchOpening] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState(null)
  const [duplicateRequest, setDuplicateRequest] = useState(null)

  const writable = workspace.capabilities.edit
  const showFreePlanUpgrade = workspace.subscription.kind === 'free' && !parent && !designer && !slideshow && !cardPlaybook && !boardBus && !scheduleEvent
  const defaults = workspace.kind === 'team'
    ? { ...authUser.preferences, ...workspace.defaults }
    : authUser.preferences
  const fetchPlaybooks = useCallback(({ namePrefix }) => viewApi.listPlaybooks(undefined, namePrefix, true).then((result) => result.items), [viewApi])
  const parentId = parent?.id
  const fetchPlays = useCallback(async ({ namePrefix }) => withAdjustmentTitles(viewApi, parentId, (await viewApi.listPlaybookRows(parentId, namePrefix, true)).items), [viewApi, parentId])
  const fetchParentScriptRows = useCallback(({ namePrefix }) => viewApi.listPlaybookRows(parentId, namePrefix).then((result) => result.items), [viewApi, parentId])
  const fetchScoutPlays = useCallback(({ namePrefix }) => viewApi.listScoutPlays(parentId, undefined, namePrefix, true).then((result) => result.items), [viewApi, parentId])
  const cardPlaybookId = cardPlaybook?.id
  const fetchCardPlaybookPlays = useCallback(async ({ namePrefix }) => withAdjustmentTitles(viewApi, cardPlaybookId, (await viewApi.listPlays(cardPlaybookId, undefined, namePrefix, true, true)).items), [viewApi, cardPlaybookId])
  const fetchCardPlaybookRows = useCallback(({ namePrefix }) => viewApi.listPlaybookRows(cardPlaybookId, namePrefix).then((result) => result.items), [viewApi, cardPlaybookId])

  // Create a collection, refresh its list, and synchronize workspace quotas.
  async function handleCreatePlaybook(payload) {
    await api.createPlaybook(payload)
    setPlaybooksReloadToken((token) => token + 1)
    setShowNewPlaybookDialog(false)
    onWorkspaceUpdated(await api.workspace())
  }

  // Create an Install in the Playbooks area without requiring a Game Plan.
  async function handleCreateInstall(payload) {
    await api.createPlaybook({
      ...payload,
      gameCardId: installCardIdForUnit(payload.category),
    })
    setPlaybooksReloadToken((token) => token + 1)
    setShowNewInstallDialog(false)
    onWorkspaceUpdated(await api.workspace())
  }

  async function handleCreateScheduleGame(payload) {
    return api.createGamePlan(payload)
  }

  // Create an install or practice script in the selected game-plan card.
  async function handleCreateGameCardItem(name, unit, practiceEventId) {
    const card = GAME_CARD_VIEWS.find((item) => item.unit === unit && item.tab === newDialog.card.tab)
    await api.createPlaybook({
      name,
      category: card.unit,
      year: Number(parent?.year || newDialog.practiceEvent?.eventDate?.slice(0, 4) || new Date().getFullYear()),
      ...(card.tab === 'installs' && { gamePlanId: parent.id }),
      gameCardId: card.id,
      ...(card.tab === 'scout' && { practiceEventIds: [practiceEventId] }),
    })
    setPlaybooksReloadToken((token) => token + 1)
    if (card.tab === 'scout') setPracticeSheetRevisionToken((token) => token + 1)
    setNewDialog(null)
    onWorkspaceUpdated(await api.workspace())
  }

  function handleDeleteGameCardItem(item) {
    setDeleteConfirmation({ message: `Delete "${item.name}"? This cannot be undone.`, onConfirm: async () => {
      await api.deletePlaybook(item.id)
      setPlaybooksReloadToken((token) => token + 1)
      onWorkspaceUpdated(await api.workspace())
    } })
  }

  // Duplicate a game-card item and its active scout plays as one operation.
  async function duplicateGameCardItem(item, name) {
    const duplicate = await api.createPlaybook({
      name,
      category: item.category,
      year: item.year,
      gamePlanId: isInstallRecord(item) ? parent?.id : item.gamePlanId,
      gameCardId: item.gameCardId,
      ...(Array.isArray(item.practiceEventIds)
        ? { practiceEventIds: [...item.practiceEventIds] }
        : item.practiceEventId ? { practiceEventId: item.practiceEventId } : {}),
      ...(Array.isArray(item.installPlays) && { installPlays: item.installPlays }),
    })
    try {
      const card = GAME_CARD_VIEWS.find((viewItem) => viewItem.id === item.gameCardId)
      if (card?.tab === 'scout') {
        const { items: plays } = await api.listPlays(item.id)
        for (const play of plays.filter((record) => record.recordStatus !== 'Archived')) {
          await api.createPlay(duplicate.id, {
            name: play.name,
            template: play.template,
            theme: play.theme,
            category: play.category,
            fieldDecoration: play.fieldDecoration,
            fieldOrientation: play.fieldOrientation,
            fieldZone: play.fieldZone,
            perspective: play.perspective || defaultPlayPerspective(item.category),
            markers: play.markers,
            drawings: play.drawings,
            textAnnotations: play.textAnnotations,
            zones: play.zones,
          })
        }
      }
      if (card?.tab === 'installs' && parent?.kind === 'gamePlan') {
        const game = await api.getGamePlan(parent.id)
        if (Array.isArray(game.installPlaybookIds)) {
          await api.updateGamePlan(parent.id, { installPlaybookIds: [...game.installPlaybookIds, duplicate.id] })
        }
      }
    } catch (failure) {
      // Remove the partially created collection if copying one of its plays fails.
      await api.deletePlaybook(duplicate.id).catch(() => {})
      throw failure
    }
    setPlaybooksReloadToken((token) => token + 1)
    onWorkspaceUpdated(await api.workspace())
  }

  async function duplicateCollection(row, name) {
    const payload = {
      name,
      category: row.category,
      year: row.year,
      ...(row.gameCardId && { gameCardId: row.gameCardId }),
      ...(Array.isArray(row.installPlays) && { installPlays: row.installPlays }),
    }
    await api.createPlaybook(payload)
    setPlaybooksReloadToken((token) => token + 1)
  }

  // Confirm and report progress when deleting one or more collections.
  function handleDeleteCollection(row) {
    const selectedRows = Array.isArray(row) ? row : [row]
    const message = selectedRows.length === 1
      ? `Are you sure you want to delete "${selectedRows[0].name}"? This cannot be undone.`
      : `Are you sure you want to delete these ${selectedRows.length} items? This cannot be undone.`
    setDeleteConfirmation({
      message,
      onConfirm: async ({ onProgress }) => {
        onProgress(0, selectedRows.length)
        for (const [index, selectedRow] of selectedRows.entries()) {
          await api.deletePlaybook(selectedRow.id)
          onProgress(index + 1, selectedRows.length)
        }
        setPlaybooksReloadToken((token) => token + 1)
      },
    })
  }

  async function handlePrintCollection(kind, row) {
    const plays = kind === 'playbook'
      ? (isInstallRecord(row) ? await loadSlideshowRows(api, row) : (await api.listPlaybookRows(row.id)).items)
      : (await api.listScoutPlays(row.id)).items
    setPrintCollection({ collection: { ...row, kind }, plays })
  }

  async function showPracticeAttachmentPrint(playbook) {
    try {
      const plays = isInstallRecord(playbook)
        ? await loadSlideshowRows(api, playbook)
        : (await api.listPlaybookRows(playbook.id)).items
      setPrintCollection({ collection: { ...playbook, kind: 'playbook' }, plays, autoPrint: true })
    } catch (failure) {
      setPracticePrintQueue([])
      setStatusError({ ...failure, message: `Unable to print "${playbook.name}": ${failure.message}` })
    }
  }

  // Queue attachment print jobs so each browser print dialog runs sequentially.
  function handlePrintPracticeAttachments(playbooks) {
    const [first, ...remaining] = playbooks
    setPracticePrintQueue(remaining)
    if (first) showPracticeAttachmentPrint(first)
  }

  // Advance the queue after the current attachment print completes.
  function printNextPracticeAttachment() {
    const [next, ...remaining] = practicePrintQueue
    setPracticePrintQueue(remaining)
    if (next) showPracticeAttachmentPrint(next)
    else setPrintCollection(null)
  }

  function handleOpenGameCardItem(card, item, present = false) {
    requestLeave(() => {
      if (card?.tab !== 'scout') setPractice(null)
      setDesigner(null)
      setGamePlanUnit(card.unit)
      setGamePlanTab(card.tab === 'installs' ? 'installs' : 'practiceScripts')
      setGameCard(card)
      setCardPlaybook({ ...item, kind: 'playbook' })
      setSlideshow(present)
    }, present ? 'Open slideshow' : 'Open game item')
  }

  async function handleOpenSchedulePracticeScript(script) {
    try {
      if (script.gameCardId?.endsWith('-scout')) {
        const card = GAME_CARD_VIEWS.find((item) => item.id === script.gameCardId)
        requestLeave(() => {
          setDesigner(null)
          setSlideshow(false)
          setGameCard(card)
          setCardPlaybook({ ...script, kind: 'playbook' })
        }, 'Open Practice Script')
        return
      }
      const linkedGame = script.gamePlanId ? await api.getGamePlan(script.gamePlanId).catch((failure) => {
        if (failure.status === 404) return null
        throw failure
      }) : null
      const game = linkedGame && (!Array.isArray(linkedGame.installPlaybookIds) || linkedGame.installPlaybookIds.includes(script.id))
        ? { ...linkedGame, kind: 'gamePlan' } : null
      const card = GAME_CARD_VIEWS.find((item) => item.id === script.gameCardId)
      const itemType = card?.tab === 'installs' ? 'Install' : 'Practice Script'
      requestLeave(() => {
        setPractice(null)
        setDesigner(null)
        setSlideshow(false)
        if (game && card) {
          setParent(game)
          setGamePlanUnit(card.unit)
          setGamePlanTab(card.tab === 'installs' ? 'installs' : 'practiceScripts')
          setGameCard(card)
          setCardPlaybook({ ...script, kind: 'playbook' })
        } else {
          setParent({ ...script, kind: 'playbook' })
          setGameCard(null)
          setCardPlaybook(null)
        }
      }, `Open ${itemType}`)
    } catch (failure) {
      setStatusError({ ...failure, message: `Unable to open preparation item: ${failure.message}` })
    }
  }

  async function handleCreateSchedulePracticeScript(practiceEventId) {
    try {
      const event = await api.getScheduleEvent(practiceEventId)
      const card = GAME_CARD_VIEWS.find((item) => item.unit === gamePlanUnit && item.tab === 'scout')
      requestLeave(() => {
        setGameCard(null)
        setCardPlaybook(null)
        setDesigner(null)
        setSlideshow(false)
        setNewDialog({ target: 'gameCardItem', card, practices: [event], practiceEventId: event.id, practiceEvent: event })
      }, 'Add Practice Script')
    } catch (failure) {
      setStatusError({ ...failure, message: `Unable to add Practice Script: ${failure.message}` })
    }
  }

  async function beginPracticeScoutPlay(event, periodId, script, game) {
    const gamePlanIds = event.gamePlanIds || []
    if (!gamePlanIds.includes(game.id)) await api.updateScheduleEvent(event.id, { gamePlanIds: [...gamePlanIds, game.id] })
    setParent({ ...game, kind: 'gamePlan' })
    setGameCard(null)
    setCardPlaybook(null)
    setSlideshow(false)
    setDesigner(null)
    setView('teamSchedule')
    setPractice({ id: event.id, name: event.name, source: 'game' })
    setNewDialog({
      target: 'scoutPlay',
      parentId: game.id,
      unit: 'Offense',
      initialName: script.offPlay || script.play || 'New Scout Play',
      practiceScriptRef: { eventId: event.id, periodId, scriptId: script.id },
    })
  }

  // Resolve the related game or ask the coach to choose one before creating a Scout Play.
  async function handleCreatePracticeScoutPlay({ event, periodId, script, gamePlanId }) {
    try {
      if (gamePlanId) {
        const game = parent?.id === gamePlanId ? parent : await api.getGamePlan(gamePlanId)
        await beginPracticeScoutPlay(event, periodId, script, game)
        return
      }
      const { items } = await api.listGamePlans()
      const activeGames = items.filter((game) => game.recordStatus !== 'Archived')
      const linkedIds = new Set(event.gamePlanIds || [])
      const linkedGames = activeGames.filter((game) => linkedIds.has(game.id))
      const choices = linkedGames.length ? linkedGames : activeGames
      if (choices.length === 1) {
        await beginPracticeScoutPlay(event, periodId, script, choices[0])
        return
      }
      setPracticeScoutGames(choices)
      setSelectedPracticeScoutGameId('')
      setPracticeScoutRequest({ event, periodId, script })
    } catch (failure) {
      setStatusError({ ...failure, message: `Unable to prepare Scout Play: ${failure.message}` })
    }
  }

  async function handleOpenPracticeScoutPlay(script) {
    try {
      const game = { ...await api.getGamePlan(script.scoutGamePlanId), kind: 'gamePlan' }
      const row = await api.getScoutPlay(script.scoutGamePlanId, script.scoutPlayId)
      setParent(game)
      setGameCard(null)
      setCardPlaybook(null)
      setPractice((current) => current ? { ...current, source: 'game' } : current)
      setView('teamSchedule')
      await openDesignerForRow('scoutPlay', game.id, row, game, !writable)
    } catch (failure) {
      setStatusError({ ...failure, message: `Unable to open Scout Play: ${failure.message}` })
    }
  }

  async function submitPracticeScoutRequest(event) {
    event.preventDefault()
    const game = practiceScoutGames.find((item) => item.id === selectedPracticeScoutGameId)
    if (!game || !practiceScoutRequest) return
    const request = practiceScoutRequest
    setPracticeScoutRequest(null)
    try {
      await beginPracticeScoutPlay(request.event, request.periodId, request.script, game)
    } catch (failure) {
      setStatusError({ ...failure, message: `Unable to prepare Scout Play: ${failure.message}` })
    }
  }

  // Load the selected grouping's rows and pass them to the print preview.
  async function handlePrintGrouping(parentId, grouping, collection) {
    try {
      const { items } = await api.listPlaybookRows(parentId)
      const groupingIndex = items.findIndex((item) => item.rowType === 'grouping' && item.id === grouping.id)
      if (groupingIndex < 0) throw new Error('Grouping was not found.')
      const nextGroupingIndex = items.findIndex((item, index) => index > groupingIndex && item.rowType === 'grouping')
      const endIndex = nextGroupingIndex < 0 ? items.length : nextGroupingIndex
      setPrintCollection({ collection: { ...collection, kind: 'playbook' }, plays: items.slice(groupingIndex, endIndex) })
    } catch (error) {
      setStatusError({ ...error, message: `Unable to load grouping: ${error.message}` })
    }
  }

  // Archive or restore the requested record and refresh its owning grid.
  async function handleRecordStatus(kind, row, parentId) {
    const restoring = row.recordStatus === 'Archived'
    if (!restoring && !window.confirm(`Archive "${row.name}"? It will be hidden from the default Active grid view. Its data will remain intact in the database and can be restored later.`)) return
    setStatusSaving(true)
    setStatusError(null)
    try {
      const payload = { recordStatus: restoring ? 'Active' : 'Archived' }
      if (kind === 'playbook') {
        await api.updatePlaybook(row.id, payload)
        setPlaybooksReloadToken((token) => token + 1)
      } else if (kind === 'play') {
        await api.updatePlay(parentId, row.id, { ...payload, _etag: row._etag })
        setPlaysReloadToken((token) => token + 1)
      } else {
        await api.updateScoutPlay(parentId, row.id, { ...payload, _etag: row._etag })
        setScoutPlaysReloadToken((token) => token + 1)
      }
    } catch (error) {
      setStatusError({ ...error, message: `Unable to ${restoring ? 'restore' : 'archive'} "${row.name}": ${error.message}` })
    } finally {
      setStatusSaving(false)
    }
  }

  function recordStatusAction(kind, row, parentId) {
    const restoring = row.recordStatus === 'Archived'
    return { key: restoring ? 'restore' : 'archive', label: restoring ? 'Restore' : 'Archive', icon: restoring ? ArchiveRestore : Archive, onClick: (item) => handleRecordStatus(kind, item, parentId) }
  }

  function collectionRowActions(kind) {
    return (row) => [
      { key: 'open', label: 'Open', icon: FolderOpen, onClick: (item) => { setGameCard(null); setParent({ ...item, kind }) } },
      ...(kind === 'playbook' && isInstallRecord(row) ? [{
        key: 'slideshow',
        label: 'Slideshow',
        icon: Presentation,
        onClick: (item) => requestLeave(() => {
          setGameCard(null)
          setParent({ ...item, kind })
          setSlideshow(true)
        }, 'Open slideshow'),
      }] : []),
      ...(writable ? [{ key: 'copy', label: 'Duplicate', icon: Copy, onClick: (row) => setDuplicateRequest({ onDuplicate: (name) => duplicateCollection(row, name) }) }] : []),
      { key: 'print', label: 'Print...', icon: Printer, onClick: (item) => handlePrintCollection(kind, item) },
      ...(writable ? [recordStatusAction(kind, row)] : []),
      ...(workspace.capabilities.delete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onClick: handleDeleteCollection }] : []),
    ]
  }

  async function appendPlayToGrouping(parentId, groupingId, playId) {
    const { items } = await api.listPlaybookRows(parentId)
    const rows = items.filter((item) => item.id !== playId)
    const groupingIndex = rows.findIndex((item) => item.id === groupingId)
    const play = items.find((item) => item.id === playId)
    if (groupingIndex < 0 || !play) return
    const nextGroupingIndex = rows.findIndex((item, index) => index > groupingIndex && item.rowType === 'grouping')
    const insertAt = nextGroupingIndex < 0 ? rows.length : nextGroupingIndex
    rows.splice(insertAt, 0, play)
    await api.reorderPlays(parentId, rows.map((item) => item.id))
  }

  // Create a play or scout play, link any originating script row, then open its designer.
  async function handleCreatePlay(name, gameType, templateId, theme, category, fieldDecoration, fieldOrientation, fieldZone, playerLabelOption, selectedPerspective) {
    const { target, parentId, unit, groupingId, practiceScriptRef, practiceScriptDraft, scoutingTendencies } = newDialog
    if (!practiceScriptRef) setNewDialog(null)
    const playName = practiceScriptDraft ? scoutPlayName(practiceScriptDraft) : name
    const collection = cardPlaybook?.id === parentId ? cardPlaybook : parent?.id === parentId ? parent : null
    const collectionCategory = newDialog.category || parent?.category
    const perspective = target === 'scoutPlay' || newDialog.practiceScript
      ? defaultPlayPerspective('Offense')
      : selectedPerspective || defaultPlayPerspective(collectionCategory)
    const playUnit = target === 'scoutPlay' ? unit || collectionCategory : undefined
    const designerParentCategory = target === 'scoutPlay' ? playUnit : collectionCategory
    const template = findPlayTemplate(templateId) || DEFAULT_PLAY_TEMPLATE
    const templateMarkers = fitMarkersToWindow(buildMarkersFromTemplate(template), fieldWindowForPlay({ category, fieldZone, fieldOrientation }))
    const initialMarkers = applyPlayerLabelOption(templateMarkers, playerLabelOption).map((marker) =>
      perspective === PLAY_PERSPECTIVES[1] ? { ...marker, x: 100 - marker.x, y: 100 - marker.y } : marker,
    )
    let record =
      target === 'play'
        ? await api.createPlay(parentId, {
          name: playName,
          gameType,
          template: templateId,
          theme,
          category,
          fieldDecoration,
          fieldOrientation,
          fieldZone,
          perspective,
          markers: initialMarkers,
          ...(practiceScriptDraft && {
            hash: practiceScriptDraft.hash,
            offFormation: practiceScriptDraft.offFormation,
            offPlay: practiceScriptDraft.offPlay,
            defFront: practiceScriptDraft.defFront,
            defStunt: practiceScriptDraft.defStunt,
            defCoverage: practiceScriptDraft.defCoverage,
            notes: practiceScriptDraft.notes,
          }),
        })
        : await api.createScoutPlay(parentId, {
          name,
          gameType,
          template: templateId,
          theme,
          category,
          fieldDecoration,
          fieldOrientation,
          fieldZone,
          perspective,
          unit: playUnit,
          markers: initialMarkers,
          ...(newDialog.scoutingReport && { scoutingTendencies }),
        })
    if (target === 'play' && groupingId) {
      await appendPlayToGrouping(parentId, groupingId, record.id)
      record = await api.getPlay(parentId, record.id)
      setPlaysReloadToken((token) => token + 1)
    }
    if (target === 'play' && practiceScriptDraft) {
      record = await api.getPlay(parentId, record.id)
      setPlaysReloadToken((token) => token + 1)
    }
    if (target === 'scoutPlay' && practiceScriptRef) {
      try {
        const practiceEvent = await api.getScheduleEvent(practiceScriptRef.eventId)
        const practiceSheet = practiceEvent.practiceSheet || { periods: [] }
        const periodIndex = practiceSheet.periods.findIndex((period, index) => (period.id || String(index)) === practiceScriptRef.periodId)
        if (periodIndex < 0) throw new Error('The practice period no longer exists.')
        const period = practiceSheet.periods[periodIndex]
        const scriptIndex = (period.scripts || []).findIndex((script) => script.id === practiceScriptRef.scriptId)
        if (scriptIndex < 0) throw new Error('The play script row no longer exists.')
        const scripts = [...period.scripts]
        scripts[scriptIndex] = { ...scripts[scriptIndex], scoutPlayId: record.id, scoutGamePlanId: parentId }
        const periods = [...practiceSheet.periods]
        periods[periodIndex] = { ...period, scripts }
        await api.updateScheduleEvent(practiceScriptRef.eventId, { practiceSheet: { ...practiceSheet, periods } })
        setPracticeSheetRevisionToken((value) => value + 1)
      } catch (failure) {
        await api.deleteScoutPlay(parentId, record.id).catch(() => {})
        throw failure
      }
    }
    if (practiceScriptRef) setNewDialog(null)
    setDesigner({
      kind: target,
      parentId,
      id: record.id,
      _etag: record._etag,
      name: record.name,
      gameType: record.gameType || template.gameType,
      initialMarkers: record.markers || initialMarkers,
      initialDrawings: record.drawings,
      initialTextAnnotations: record.textAnnotations,
      initialZones: record.zones,
      initialScoutingTendencies: record.scoutingTendencies,
      initialTheme: record.theme,
      showAssignments: record.showAssignments,
      template: record.template,
      category: record.category,
      parentCategory: designerParentCategory,
      parentCollectionName: collection?.name,
      fieldDecoration: record.fieldDecoration,
      fieldOrientation: record.fieldOrientation,
      fieldZone: record.fieldZone,
      perspective: record.perspective || perspective,
    })
  }

  async function handleSaveGrouping(payload) {
    const { parentId, grouping } = groupingDialog
    if (grouping) await api.updateGrouping(parentId, grouping.id, payload)
    else await api.createGrouping(parentId, payload)
    setGroupingDialog(null)
    setPlaysReloadToken((token) => token + 1)
  }

  function handleDeleteGrouping(parentId, grouping) {
    const selectedGroupings = Array.isArray(grouping) ? grouping : [grouping]
    setDeleteConfirmation({
      message: selectedGroupings.length === 1
        ? `Are you sure you want to delete grouping "${selectedGroupings[0].name}"? This cannot be undone.`
        : `Are you sure you want to delete these ${selectedGroupings.length} groupings? This cannot be undone.`,
      onConfirm: async ({ onProgress }) => {
        onProgress(0, selectedGroupings.length)
        for (const [index, selectedGrouping] of selectedGroupings.entries()) {
          await api.deleteGrouping(parentId, selectedGrouping.id)
          onProgress(index + 1, selectedGroupings.length)
        }
        setPlaysReloadToken((token) => token + 1)
      },
    })
  }

  // Fetch the complete play record and surface failures through the shared status dialog.
  async function loadPlayDetails(kind, parentId, row) {
    try {
      return kind === 'play' ? await api.getPlay(parentId, row.id) : await api.getScoutPlay(parentId, row.id)
    } catch (error) {
      setStatusError({ ...error, message: `Unable to load play: ${error.message}` })
      return null
    }
  }

  // Load the complete record and construct the designer's initial state.
  async function openDesignerForRow(kind, parentId, row, collection = parent, readOnly = false) {
    setLoadingPlay(true)
    try {
      row = await loadPlayDetails(kind, parentId, row)
      if (!row) return
      setSlideshow(false)
      const template = findPlayTemplate(row.template) || DEFAULT_PLAY_TEMPLATE
      setDesigner({
        kind,
        parentId,
        id: row.id,
        _etag: row._etag,
        name: row.name,
        gameType: row.gameType || template.gameType,
        readOnly,
        initialMarkers: row.markers || fitMarkersToWindow(buildMarkersFromTemplate(template), fieldWindowForPlay(row)),
        initialDrawings: row.drawings,
        initialTextAnnotations: row.textAnnotations,
        initialZones: row.zones,
        initialScoutingTendencies: row.scoutingTendencies,
        initialTheme: row.theme,
        showAssignments: row.showAssignments,
        template: row.template,
        category: row.category,
        parentCategory: collection?.kind === 'gamePlan' ? row.unit || collection.category : collection?.category,
        parentCollectionName: collection?.name,
        fieldDecoration: row.fieldDecoration,
        fieldOrientation: row.fieldOrientation,
        fieldZone: row.fieldZone,
        perspective: row.perspective || defaultPlayPerspective(collection?.category),
      })
    } finally {
      setLoadingPlay(false)
    }
  }

  // Resolve search results to their parent context before opening the selected record.
  function handleSearchOpen(result) {
    requestLeave(async () => {
      setSearchOpening(true)
      setStatusError(null)
      try {
        const isPlay = result.entityType === 'plays'
        const isReport = result.entityType === 'scoutPlays'
        const collection = isReport || result.entityType === 'gamePlans'
          ? { ...await api.getGamePlan(isReport ? result.parentId : result.id), kind: 'gamePlan' }
          : { ...await api.getPlaybook(isPlay ? result.parentId : result.id), kind: 'playbook' }
        const isScript = collection.kind === 'playbook' && collection.gameCardId?.endsWith('-scout')
        const scriptPracticeId = isScript ? linkedPracticeEventIds(collection)[0] : null
        const scriptPractice = scriptPracticeId ? await api.getScheduleEvent(scriptPracticeId) : null
        const contextId = Array.isArray(result.gamePlanContexts)
          ? result.gamePlanContexts.find((context) => context.id === parent?.id)?.id || result.gamePlanContexts[0]?.id
          : collection.gamePlanId
        const card = collection.kind === 'playbook' && (contextId || scriptPractice)
          ? GAME_CARD_VIEWS.find((item) => item.id === collection.gameCardId)
          : null
        const root = scriptPractice ? null : card ? { ...await api.getGamePlan(contextId), kind: 'gamePlan' } : collection
        const row = isPlay ? await api.getPlay(collection.id, result.id)
          : isReport ? await api.getScoutPlay(collection.id, result.id) : null
        setAccountDialog(null)
        setBoardBus(null)
        setScheduleEvent(null)
        setPractice(scriptPractice ? { id: scriptPractice.id, name: scriptPractice.name, source: 'schedule' } : null)
        setParentSettingsRequestId(null)
        setSlideshow(false)
        setDesigner(null)
        setView(scriptPractice || root.kind === 'gamePlan' ? 'teamSchedule' : 'playbooks')
        setParent(root)
        setGameCard(card || null)
        setCardPlaybook(card ? collection : null)
        if (card) {
          setGamePlanUnit(card.unit)
          setGamePlanTab(card.tab === 'installs' ? 'installs' : 'practiceScripts')
        } else if (isReport) {
          setGamePlanUnit(row.unit || root.category || 'Offense')
          setGamePlanTab('scoutingReports')
        } else if (root.kind === 'gamePlan') {
          setGamePlanTab('overview')
        }
        if (row) await openDesignerForRow(isReport ? 'scoutPlay' : 'play', collection.id, row, collection, card?.tab === 'installs')
      } catch (error) {
        setStatusError({ ...error, message: `Unable to open search result: ${error.message}` })
      } finally {
        setSearchOpening(false)
      }
    }, `Open ${result.name}`)
  }

  // Duplicate a play with its full design and keep it beside its original grouping.
  async function duplicatePlay(kind, parentId, row, name) {
    row = kind === 'play' ? await api.getPlay(parentId, row.id) : await api.getScoutPlay(parentId, row.id)
    let groupingId
    if (kind === 'play') {
      const { items } = await api.listPlaybookRows(parentId)
      const rowIndex = items.findIndex((item) => item.id === row.id)
      groupingId = items.slice(0, rowIndex).reverse().find((item) => item.rowType === 'grouping')?.id
    }
    const payload = {
      name,
      gameType: row.gameType || findPlayTemplate(row.template)?.gameType,
      ...(kind === 'scoutPlay' && { unit: row.unit }),
      template: row.template,
      theme: row.theme,
      category: row.category,
      fieldDecoration: row.fieldDecoration,
      fieldOrientation: row.fieldOrientation,
      fieldZone: row.fieldZone,
      perspective: row.perspective || defaultPlayPerspective(parent?.category),
      markers: row.markers,
      drawings: row.drawings,
      textAnnotations: row.textAnnotations,
      zones: row.zones,
    }
    if (kind === 'play') {
      const duplicate = await api.createPlay(parentId, payload)
      if (groupingId) await appendPlayToGrouping(parentId, groupingId, duplicate.id)
      setPlaysReloadToken((t) => t + 1)
    } else {
      await api.createScoutPlay(parentId, payload)
      setScoutPlaysReloadToken((t) => t + 1)
    }
  }

  // Delete selected plays or groupings while reporting batch progress.
  function handleDeletePlay(kind, parentId, row) {
    const selectedRows = Array.isArray(row) ? row : [row]
    setDeleteConfirmation({
      message: selectedRows.length === 1
        ? `Are you sure you want to delete "${selectedRows[0].name}"? This cannot be undone.`
        : `Are you sure you want to delete these ${selectedRows.length} items? This cannot be undone.`,
      onConfirm: async ({ onProgress }) => {
        onProgress(0, selectedRows.length)
        for (const [index, selectedRow] of selectedRows.entries()) {
          if (selectedRow.rowType === 'grouping') await api.deleteGrouping(parentId, selectedRow.id)
          else if (kind === 'play') await api.deletePlay(parentId, selectedRow.id)
          else await api.deleteScoutPlay(parentId, selectedRow.id)
          onProgress(index + 1, selectedRows.length)
        }
        if (kind === 'play') setPlaysReloadToken((t) => t + 1)
        else setScoutPlaysReloadToken((t) => t + 1)
      },
    })
  }

  // Restore the deepest saved workspace location whose records still exist.
  const restoreBreadcrumb = useEffectEvent(async (isActive) => {
    const { parent: storedParent, gameCardId, cardPlaybookId, designer: storedDesigner } = storedBreadcrumb
    try {
      const parentRecord = storedParent ? { ...(storedParent.kind === 'gamePlan' ? await api.getGamePlan(storedParent.id) : await api.getPlaybook(storedParent.id)), kind: storedParent.kind === 'gamePlan' ? 'gamePlan' : 'playbook' } : null
      if (!isActive()) return
      setParent(parentRecord)
      let collection = parentRecord
      const card = GAME_CARD_VIEWS.find((item) => item.id === gameCardId)
      if (card && cardPlaybookId && (parentRecord?.kind === 'gamePlan' || ['schedule', 'install'].includes(storedBreadcrumb.practice?.source))) {
        collection = { ...(await api.getPlaybook(cardPlaybookId)), kind: 'playbook' }
        if (!isActive()) return
        setGameCard(card)
        setCardPlaybook(collection)
      }
      if (storedBreadcrumb.slideshow) setSlideshow(storedBreadcrumb.slideshow)
      if (storedDesigner?.id) {
        const row = storedDesigner.kind === 'scoutPlay'
          ? await api.getScoutPlay(storedDesigner.parentId, storedDesigner.id)
          : await api.getPlay(storedDesigner.parentId, storedDesigner.id)
        if (!isActive()) return
        await openDesignerForRow(storedDesigner.kind === 'scoutPlay' ? 'scoutPlay' : 'play', storedDesigner.parentId, row, collection, Boolean(storedDesigner.readOnly))
      }
    } catch {
      // Records may have been deleted; keep the deepest level that could be restored.
    } finally {
      if (isActive()) setRestoring(false)
    }
  })

  useEffect(() => {
    let active = true
    if (storedBreadcrumb?.parent?.id || storedBreadcrumb?.cardPlaybookId) {
      Promise.resolve().then(() => {
        if (active) return restoreBreadcrumb(() => active)
        return undefined
      })
    }
    return () => { active = false }
  }, [storedBreadcrumb])

  const breadcrumbState = JSON.stringify({
    view,
    gamePlanUnit,
    gamePlanTab,
    parent: parent ? { kind: parent.kind, id: parent.id } : null,
    practice,
    boardBus,
    scheduleEvent,
    gameCardId: gameCard?.id ?? null,
    cardPlaybookId: cardPlaybook?.id ?? null,
    slideshow,
    designer: designer ? { kind: designer.kind, parentId: designer.parentId, id: designer.id, readOnly: Boolean(designer.readOnly) } : null,
  })

  useEffect(() => {
    if (restoring) return
    try { sessionStorage.setItem(breadcrumbKey, breadcrumbState) } catch { return }
  }, [restoring, breadcrumbKey, breadcrumbState])

  function playRowActions(kind, parentId) {
    const collection = cardPlaybook?.id === parentId ? cardPlaybook : parent
    return (row) => row.rowType === 'grouping' ? [
      ...(writable ? [{ key: 'add-play', label: 'Add Play', icon: Plus, onClick: (item) => setNewDialog({ target: 'play', parentId, groupingId: item.id }) }] : []),
      ...(kind === 'play' ? [{ key: 'print-grouping', label: 'Print Grouping', icon: Printer, onClick: (item) => handlePrintGrouping(parentId, item, collection) }] : []),
      ...(writable ? [{ key: 'edit-group-name', label: 'Edit Grouping', icon: Pencil, onClick: (item) => setGroupingDialog({ parentId, grouping: item }) }] : []),
      ...(workspace.capabilities.delete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onClick: (item) => handleDeletePlay(kind, parentId, item) }] : []),
    ] : [
      { key: 'open', label: 'Open', icon: FolderOpen, onClick: (r) => openDesignerForRow(kind, parentId, r, collection) },
      ...(kind === 'scoutPlay' ? [{ key: 'slideshow', label: 'Slideshow', icon: Presentation, onClick: (item) => requestLeave(() => {
        setDesigner(null)
        setSlideshow({ kind: 'scoutPlay', parentId, id: item.id, name: item.name, category: 'Offense' })
      }, 'Open slideshow') }] : []),
      ...(writable ? [{ key: 'copy', label: 'Duplicate', icon: Copy, onClick: (row) => setDuplicateRequest({ onDuplicate: (name) => duplicatePlay(kind, parentId, row, name) }) }] : []),
      { key: 'print', label: 'Print...', icon: Printer, onClick: async (r) => {
        const play = await loadPlayDetails(kind, parentId, r)
        if (play) setPrintPlay({
          play: { ...play, kind, perspective: play.perspective || defaultPlayPerspective(collection?.category) },
          collectionName: collection?.name,
        })
      } },
      ...(writable ? [recordStatusAction(kind, row, parentId)] : []),
      ...(workspace.capabilities.delete ? [{ key: 'delete', label: 'Delete', icon: Trash2, destructive: true, onClick: (r) => handleDeletePlay(kind, parentId, r) }] : []),
    ]
  }

  const parentPlaybookGameCard = parent?.kind === 'playbook' && parent.gameCardId
    ? GAME_CARD_VIEWS.find((item) => item.id === parent.gameCardId) || null
    : null
  const parentIsInstall = parentPlaybookGameCard?.tab === 'installs'
  const parentIsScript = parentPlaybookGameCard?.tab === 'scout'

  function handleOpenInstallPractice(practiceEvent) {
    setDesigner(null)
    setSlideshow(false)
    setView('teamSchedule')
    setPractice({ id: practiceEvent.id, name: practiceEvent.name, source: 'install' })
  }

  // Only the breadcrumb directly below Playbooks or Team Schedule can be pinned.
  const secondCrumb = parent
    ? { kind: parent.kind, id: parent.id, name: parent.name, opponent: parent.opponent, gameDate: parent.gameDate }
    : practice ? { kind: 'practice', id: practice.id, name: practice.name }
      : boardBus ? { kind: 'boardBus', id: boardBus.id, name: boardBus.name }
        : scheduleEvent ? { kind: 'scheduleEvent', id: scheduleEvent.id, name: scheduleEvent.name, eventType: scheduleEvent.eventType }
          : cardPlaybook ? { kind: 'cardPlaybook', id: cardPlaybook.id, name: cardPlaybook.name, gameCardId: cardPlaybook.gameCardId }
            : null
  const pinIsCurrent = Boolean(pin) && secondCrumb?.kind === pin.kind && secondCrumb.id === pin.id
  // Keep the pinned label in step with renames.
  if (pinIsCurrent && JSON.stringify(secondCrumb) !== JSON.stringify(pin)) setPin(secondCrumb)

  // Leave every record and show the owning top-level view.
  function returnToRoot() {
    setSlideshow(false)
    setDesigner(null)
    setParent(null)
    setGameCard(null)
    setCardPlaybook(null)
    setPractice(null)
    setBoardBus(null)
    setScheduleEvent(null)
    setView(parent?.kind === 'playbook' && (!practice || practice.source === 'install') ? 'playbooks' : 'teamSchedule')
  }

  // Return from a game-card item to the breadcrumb above it.
  function closeCardPlaybook() {
    setDesigner(null)
    setSlideshow(false)
    setGameCard(null)
    setCardPlaybook(null)
    if (practice?.source === 'install') setPractice(null)
  }

  // Reload the pinned record before navigating so deleted records drop their pin.
  function openPinned() {
    const target = pin
    requestLeave(async () => {
      let record = null
      try {
        if (target.kind === 'gamePlan') record = await api.getGamePlan(target.id)
        else if (target.kind === 'playbook' || target.kind === 'cardPlaybook') record = await api.getPlaybook(target.id)
        else record = await api.getScheduleEvent(target.id)
      } catch (failure) {
        if (failure.status === 404) setPin(null)
        setStatusError({ ...failure, message: `Unable to open pinned item: ${failure.message}` })
        return
      }
      returnToRoot()
      setAccountDialog(null)
      setParentSettingsRequestId(null)
      setView(target.kind === 'playbook' ? 'playbooks' : 'teamSchedule')
      if (target.kind === 'gamePlan' || target.kind === 'playbook') setParent({ ...record, kind: target.kind })
      else if (target.kind === 'practice') setPractice({ id: record.id, name: record.name, source: 'schedule' })
      else if (target.kind === 'boardBus') setBoardBus({ id: record.id, name: record.name })
      else if (target.kind === 'scheduleEvent') setScheduleEvent({ id: record.id, name: record.name, eventType: record.eventType })
      else {
        setGameCard(GAME_CARD_VIEWS.find((item) => item.id === record.gameCardId) || null)
        setCardPlaybook({ ...record, kind: 'playbook' })
      }
    }, 'Open pinned item')
  }

  // Build the right-click menu for a breadcrumb below the top level.
  function crumbMenu({ crumb, close }) {
    return (event) => {
      event.preventDefault()
      const item = event.currentTarget
      const bounds = item.getBoundingClientRect()
      const pinned = crumb && pin?.kind === crumb.kind && pin.id === crumb.id
      // Pinned tabs hide their edit button, so the menu clicks it instead.
      const editButton = pinned ? item.querySelector('.breadcrumb-settings-target button') : null
      setCrumbContextMenu({
        // Keyboard-invoked context menus report no pointer position.
        position: { left: event.clientX || bounds.left, top: event.clientY || bounds.bottom, trigger: item.querySelector(':scope > button') || item },
        actions: [
          ...(crumb ? [pinned
            ? { label: 'Unpin', icon: PinOff, onClick: () => setPin(null) }
            : { label: 'Pin', icon: Pin, disabled: Boolean(pin), onClick: () => setPin(crumb) }] : []),
          ...(editButton ? [{ label: 'Edit', icon: Pencil, disabled: editButton.disabled, onClick: () => editButton.click() }] : []),
          { label: 'Close', icon: X, disabled: busy, onClick: close },
        ],
      })
    }
  }

  // Closing a pinned tab also removes its pin once any unsaved-change prompt is accepted.
  const closeSecondCrumb = () => requestLeave(() => {
    if (pinIsCurrent) setPin(null)
    returnToRoot()
  }, 'Close breadcrumb')
  const secondCrumbProps = {
    'data-pinned': pinIsCurrent || undefined,
    className: pinIsCurrent ? 'breadcrumb-pinned' : undefined,
    // The current page is not a button; keep its menu reachable by keyboard.
    tabIndex: pinIsCurrent ? 0 : undefined,
    onContextMenu: crumbMenu({ crumb: secondCrumb, close: closeSecondCrumb }),
  }
  const PinnedIcon = pin ? ((pin.kind === 'scheduleEvent' ? EVENT_TYPE_ICONS[pin.eventType] : null) || PINNED_ICONS[pin.kind]) : null

  return (
    <BreadcrumbCacheContext value={api.breadcrumbCache}>
      <AppBar
        activeView={view}
        user={authUser}
        workspace={workspace}
        busy={busy}
        switchingSubscription={switchingSubscription}
        searchApi={api}
        onSearchOpen={handleSearchOpen}
        searchBusy={searchOpening || restoring}
        onWorkspaceChange={onWorkspaceChange}
        onSignOut={onSignOut}
        onAbout={() => setAboutOpen(true)}
        onAdministration={() =>
          requestLeave(() => setAdministrationOpen(true), 'Open Administrative Tools')
        }
        onNavigate={(nextView) =>
          requestLeave(
            () => {
              setPractice(null)
              setBoardBus(null)
              setScheduleEvent(null)
              setSlideshow(false)
              if (['settings', 'profile', 'billing', 'team'].includes(nextView)) {
                setDesigner(null)
                setParent(null)
                setGameCard(null)
                setCardPlaybook(null)
                if (['profile', 'team', 'billing'].includes(view)) setView('playbooks')
                setAccountDialog(nextView)
              } else {
                setAccountDialog(null)
                setDesigner(null)
                setParent(null)
                setGameCard(null)
                setCardPlaybook(null)
                setView(nextView)
              }
            },
            ['settings', 'profile', 'billing'].includes(nextView)
              ? `Open ${nextView}`
              : 'Leave this view',
          )
        }
      />

      <ResponsiveBreadcrumbs>
        {pin && !pinIsCurrent && (
          <li
            data-pinned
            className="breadcrumb-pinned"
            onContextMenu={crumbMenu({ crumb: pin, close: () => setPin(null) })}
          >
            <button type="button" disabled={busy || restoring} onClick={openPinned}>
              <BreadcrumbLabel icon={PinnedIcon}>
                {pin.kind === 'gamePlan' ? gameBreadcrumbLabel(pin) : pin.name}
              </BreadcrumbLabel>
            </button>
            <PinMarker />
          </li>
        )}
        <li>
          {parent || practice || boardBus || scheduleEvent ? (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                requestLeave(
                  returnToRoot,
                  parent?.kind === 'playbook' && (!practice || practice.source === 'install')
                    ? 'Leave playbook'
                    : 'Return to Team Schedule',
                )
              }
            >
              <BreadcrumbLabel
                icon={
                  parent?.kind === 'playbook' && (!practice || practice.source === 'install')
                    ? LibraryBig
                    : CalendarDays
                }
              >
                {parent?.kind === 'playbook' && (!practice || practice.source === 'install')
                  ? 'Playbooks'
                  : 'Team Schedule'}
              </BreadcrumbLabel>
            </button>
          ) : (
            <span aria-current="page">
              <BreadcrumbLabel icon={view === 'teamSchedule' ? CalendarDays : LibraryBig}>
                {view === 'teamSchedule' ? 'Team Schedule' : 'Playbooks'}
              </BreadcrumbLabel>
            </span>
          )}
        </li>
        {parent && (
          <li {...secondCrumbProps}>
            {parent.kind === 'gamePlan' && practice?.source === 'install' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  requestLeave(() => {
                    setPractice(null)
                    setGameCard(null)
                    setCardPlaybook(null)
                  }, 'Return to Game Plan')
                }
              >
                <BreadcrumbLabel icon={CalendarDays}>{gameBreadcrumbLabel(parent)}</BreadcrumbLabel>
              </button>
            ) : parent.kind === 'gamePlan' && practice?.source === 'game' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  requestLeave(() => {
                    setDesigner(null)
                    setSlideshow(false)
                    setPractice(null)
                    setGameCard(null)
                    setCardPlaybook(null)
                  }, 'Return to Game Plan')
                }
              >
                <BreadcrumbLabel icon={CalendarDays}>{gameBreadcrumbLabel(parent)}</BreadcrumbLabel>
              </button>
            ) : parent.kind === 'playbook' && practice?.source === 'install' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => requestLeave(() => setPractice(null), 'Return to Install')}
              >
                <BreadcrumbLabel icon={BookOpen}>{parent.name}</BreadcrumbLabel>
              </button>
            ) : parent.kind === 'gamePlan' && gameCard ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  requestLeave(() => {
                    setDesigner(null)
                    setSlideshow(false)
                    setGameCard(null)
                    setCardPlaybook(null)
                  }, 'Return to game cards')
                }
              >
                <BreadcrumbLabel icon={CalendarDays}>{gameBreadcrumbLabel(parent)}</BreadcrumbLabel>
              </button>
            ) : designer || slideshow ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  requestLeave(
                    () => {
                      setDesigner(null)
                      setSlideshow(false)
                    },
                    parent.kind === 'gamePlan' ? 'Return to game' : 'Return to playbook',
                  )
                }
              >
                <BreadcrumbLabel icon={parent.kind === 'gamePlan' ? CalendarDays : BookOpen}>
                  {parent.kind === 'gamePlan' ? gameBreadcrumbLabel(parent) : parent.name}
                </BreadcrumbLabel>
              </button>
            ) : (
              <span aria-current="page">
                <BreadcrumbLabel icon={parent.kind === 'gamePlan' ? CalendarDays : BookOpen}>
                  {parent.kind === 'gamePlan' ? gameBreadcrumbLabel(parent) : parent.name}
                </BreadcrumbLabel>
              </span>
            )}
            {!slideshow &&
              !practice &&
              ((parent.kind === 'gamePlan' && !gameCard) ||
                (parent.kind === 'playbook' && (!parent.gameCardId || isInstallRecord(parent)))) && (
                <div className="breadcrumb-settings-target" ref={setBreadcrumbSettingsTarget} />
              )}
            {pinIsCurrent && <PinMarker />}
          </li>
        )}
        {practice && !(practice.source === 'install' && cardPlaybook) && (
          <li
            {...(parent
              ? {
                  onContextMenu: crumbMenu({
                    close: () => requestLeave(() => {
                      closeCardPlaybook()
                      setPractice(null)
                    }, 'Close breadcrumb'),
                  }),
                }
              : secondCrumbProps)}
          >
            {designer || slideshow || cardPlaybook ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  requestLeave(() => {
                    setDesigner(null)
                    setSlideshow(false)
                    setGameCard(null)
                    setCardPlaybook(null)
                  }, 'Return to Practice Sheet')
                }
              >
                <BreadcrumbLabel icon={ClipboardList}>
                  {practice.name || 'Practice Sheet'}
                </BreadcrumbLabel>
              </button>
            ) : (
              <span aria-current="page">
                <BreadcrumbLabel icon={ClipboardList}>
                  {practice.name || 'Practice Sheet'}
                </BreadcrumbLabel>
              </span>
            )}
            {!designer && !slideshow && !cardPlaybook && (
              <div className="breadcrumb-settings-target" ref={setBreadcrumbSettingsTarget} />
            )}
            {!parent && pinIsCurrent && <PinMarker />}
          </li>
        )}
        {boardBus && (
          <li {...secondCrumbProps}>
            <span aria-current="page">
              <BreadcrumbLabel icon={Bus}>{boardBus.name || 'Board Bus'}</BreadcrumbLabel>
            </span>
            <div className="breadcrumb-settings-target" ref={setBreadcrumbSettingsTarget} />
            {pinIsCurrent && <PinMarker />}
          </li>
        )}
        {scheduleEvent && (
          <li {...secondCrumbProps}>
            <span aria-current="page">
              <BreadcrumbLabel icon={EVENT_TYPE_ICONS[scheduleEvent.eventType] || CalendarDays}>
                {scheduleEvent.name || scheduleEvent.eventType || 'Event'}
              </BreadcrumbLabel>
            </span>
            <div className="breadcrumb-settings-target" ref={setBreadcrumbSettingsTarget} />
            {pinIsCurrent && <PinMarker />}
          </li>
        )}
        {cardPlaybook && (
          <li
            {...(secondCrumb.kind === 'cardPlaybook'
              ? secondCrumbProps
              : { onContextMenu: crumbMenu({ close: () => requestLeave(closeCardPlaybook, 'Close breadcrumb') }) })}
          >
              {practice?.source === 'install' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => requestLeave(() => setPractice(null), 'Return to Install')}
                >
                  <BreadcrumbLabel icon={BookOpen}>{cardPlaybook.name}</BreadcrumbLabel>
                </button>
              ) : designer || slideshow ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  requestLeave(() => {
                    setDesigner(null)
                    setSlideshow(false)
                  }, 'Return to plays')
                }
              >
                <BreadcrumbLabel icon={BookOpen}>{cardPlaybook.name}</BreadcrumbLabel>
              </button>
            ) : (
              <span aria-current="page">
                <BreadcrumbLabel icon={BookOpen}>{cardPlaybook.name}</BreadcrumbLabel>
              </span>
            )}
            {!slideshow && (
              <div className="breadcrumb-settings-target" ref={setBreadcrumbSettingsTarget} />
            )}
            {secondCrumb.kind === 'cardPlaybook' && pinIsCurrent && <PinMarker />}
          </li>
        )}
        {practice?.source === 'install' && cardPlaybook && (
          <li onContextMenu={crumbMenu({ close: () => requestLeave(() => setPractice(null), 'Close breadcrumb') })}>
            <span aria-current="page">
              <BreadcrumbLabel icon={ClipboardList}>
                {practice.name || 'Practice Sheet'}
              </BreadcrumbLabel>
            </span>
            {!designer && !slideshow && (
              <div className="breadcrumb-settings-target" ref={setBreadcrumbSettingsTarget} />
            )}
          </li>
        )}
        {slideshow && (
          <li onContextMenu={crumbMenu({ close: () => requestLeave(() => setSlideshow(false), 'Close breadcrumb') })}>
            <span aria-current="page">
              <BreadcrumbLabel icon={Presentation}>
                {slideshow === true ? 'Slideshow' : `${slideshow.name} Slideshow`}
              </BreadcrumbLabel>
            </span>
          </li>
        )}
        {designer && (
          <li onContextMenu={crumbMenu({ close: () => requestLeave(() => setDesigner(null), 'Close breadcrumb') })}>
            <span aria-current="page">
              <BreadcrumbLabel icon={designer.kind === 'scoutPlay' ? ScanSearch : PlayDiagramIcon}>
                {designer.name}
                {designer.nameDirty ? '*' : ''}
              </BreadcrumbLabel>
            </span>
            <div className="breadcrumb-settings-target" ref={setDesignerBreadcrumbSettingsTarget} />
          </li>
        )}
      </ResponsiveBreadcrumbs>
      {crumbContextMenu && <BreadcrumbContextMenu {...crumbContextMenu} onClose={closeCrumbContextMenu} />}
      {loadingPlay && <LoadingIndicator className="play-opening-loading" label="Loading play..." />}

      {!writable && (
        <div className="workspace-read-only" role="status">
          {workspace.name}: read-only
        </div>
      )}
      <ErrorDialog
        error={statusError}
        message="We couldn't complete that action. Please try again."
      />

      <NewPlayDialog
        key={`${workspace.id}:${parent?.category}:${newDialog?.category}:${newDialog?.unit}:${newDialog?.initialName || ''}:${newDialog?.scoutingReport ? scoutingReportDefaultName(parent, newDialog.unit) : ''}:${defaults.gameType}:${defaults.theme}:${defaults.fieldOrientation}`}
        open={newDialog?.target === 'play' || newDialog?.target === 'scoutPlay'}
        titleLabel={
          newDialog?.scoutingReport
            ? 'New Scouting Report'
            : newDialog?.target === 'scoutPlay' || newDialog?.practiceScript
              ? 'New Scout Play'
              : 'New Play'
        }
        titleIcon={newDialog?.target === 'scoutPlay' ? ScanSearch : PlayDiagramIcon}
        initialName={
          newDialog?.initialName ||
          (newDialog?.scoutingReport ? scoutingReportDefaultName(parent, newDialog.unit) : undefined)
        }
        onCancel={() => setNewDialog(null)}
        onCreate={handleCreatePlay}
        defaultGameType={defaults.gameType}
        defaultTheme={defaults.theme}
        defaultFieldOrientation={defaults.fieldOrientation}
        defaultPerspective={defaultPlayPerspective(
          newDialog?.target === 'scoutPlay' || newDialog?.practiceScript
            ? 'Offense'
            : newDialog?.category || parent?.category,
        )}
        categoryOptions={playCategoriesForCollection(
          newDialog?.unit || newDialog?.category || parent?.category,
        )}
        showPlayerLabelOptions={newDialog?.target === 'play'}
        suggestionLists={workspace.suggestionLists || {}}
        suggestionCategory={
          newDialog?.target === 'play'
            ? newDialog?.unit || newDialog?.category || parent?.category
            : undefined
        }
      />
      {practiceScoutRequest && (
        <div
          className="schedule-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPracticeScoutRequest(null)
          }}
        >
          <form
            className="schedule-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="practice-scout-game-title"
            onSubmit={submitPracticeScoutRequest}
          >
            <header className="schedule-dialog-header">
              <div>
                <ScanSearch size={20} aria-hidden="true" />
                <h2 id="practice-scout-game-title">Create Scout Play</h2>
              </div>
              <DialogCloseButton onClick={() => setPracticeScoutRequest(null)} />
            </header>
            <div className="schedule-dialog-body">
              <p>Select the Game Plan that should own this Scout Play.</p>
              <label className="schedule-field">
                <span>Game Plan</span>
                <select
                  autoFocus
                  required
                  value={selectedPracticeScoutGameId}
                  onChange={(event) => setSelectedPracticeScoutGameId(event.target.value)}
                  disabled={!practiceScoutGames.length}
                >
                  <option value="">
                    {practiceScoutGames.length
                      ? 'Select a Game Plan'
                      : 'No active Game Plans available'}
                  </option>
                  {practiceScoutGames.map((game) => (
                    <option key={game.id} value={game.id}>
                      {game.opponent || game.name} · {game.gameDate}
                    </option>
                  ))}
                </select>
              </label>
              {!practiceScoutGames.length && (
                <p className="gp-empty">
                  Create a Game Plan before adding a Scout Play to this practice.
                </p>
              )}
            </div>
            <footer className="schedule-dialog-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setPracticeScoutRequest(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={!selectedPracticeScoutGameId}
              >
                Continue
              </button>
            </footer>
          </form>
        </div>
      )}
      {groupingDialog && (
        <GroupingDialog
          key={groupingDialog.grouping?.id || 'new-grouping'}
          grouping={groupingDialog.grouping}
          scoutGrouping={groupingDialog.scoutGrouping}
          onCancel={() => setGroupingDialog(null)}
          onSave={handleSaveGrouping}
        />
      )}
      {newDialog?.target === 'gameCardItem' && (
        <GameCardItemDialog
          game={newDialog.practiceEvent || parent}
          card={newDialog.card}
          practices={newDialog.practices}
          initialPracticeEventId={newDialog.practiceEventId}
          initialName={gameCardItemDefaultName(newDialog.practiceEvent || parent, newDialog.card)}
          onCancel={() => setNewDialog(null)}
          onCreate={handleCreateGameCardItem}
        />
      )}
      {showNewPlaybookDialog && (
        <NewCollectionDialog
          title="Add New Playbook"
          titleIcon={BookOpen}
          onCancel={() => setShowNewPlaybookDialog(false)}
          onCreate={handleCreatePlaybook}
        />
      )}
      {showNewInstallDialog && (
        <NewCollectionDialog
          title="Add New Install"
          titleIcon={BookOpenCheck}
          api={api}
          showPracticeLink
          errorLabel="install"
          onCancel={() => setShowNewInstallDialog(false)}
          onCreate={handleCreateInstall}
        />
      )}
      {printPlay && (
        <PrintPreviewDialog
          play={printPlay.play}
          parentCollectionName={printPlay.collectionName}
          onClose={() => setPrintPlay(null)}
        />
      )}
      {printCollection && (
        <PrintPreviewDialog
          key={`${printCollection.collection.id}-${printCollection.autoPrint ? 'auto' : 'manual'}`}
          api={api}
          plays={printCollection.plays}
          collection={printCollection.collection}
          autoPrint={printCollection.autoPrint}
          onAfterPrint={printCollection.autoPrint ? printNextPracticeAttachment : undefined}
          onClose={() => {
            setPrintCollection(null)
            setPracticePrintQueue([])
          }}
        />
      )}
      {shareTarget && (
        <ShareWithTeamDialog
          api={api}
          collection={shareTarget.collection}
          collectionLabel={shareTarget.label}
          onClose={() => setShareTarget(null)}
        />
      )}
      {reviewTarget && (
        <PlayerReviewDialog
          api={api}
          collection={reviewTarget.collection}
          collectionLabel={reviewTarget.label}
          onClose={() => setReviewTarget(null)}
        />
      )}

      {!restoring && slideshowCollection && (
        <PlaybookSlideshow
          key={`${slideshowCollection.kind}-${slideshowCollection.id}`}
          api={api}
          collection={slideshowCollection}
        />
      )}
      {!restoring && designer && (
        <PlayDesigner
          key={`${designer.kind}-${designer.id}`}
          record={designer}
          api={api}
          readOnly={!writable || designer.readOnly}
          canDelete={workspace.capabilities.delete}
          breadcrumbSettingsTarget={designerBreadcrumbSettingsTarget}
          parentSettingsBreadcrumbTarget={breadcrumbSettingsTarget}
          parentSettingsLabel={parentSettingsLabel}
          onEditParentSettings={() =>
            requestLeave(() => {
              setParentSettingsRequestId(cardPlaybook?.id ?? parent?.id)
              setDesigner(null)
            }, 'Edit parent settings')
          }
          onGuardChange={onGuardChange}
          onNameSaved={(name) =>
            setDesigner((current) => (current ? { ...current, name, nameDirty: false } : current))
          }
          onNameApplied={(name, dirty) =>
            setDesigner((current) => (current ? { ...current, name, nameDirty: dirty } : current))
          }
        />
      )}
      {!restoring && cardPlaybook && (
        <BreadcrumbView active={!designer && !slideshow && practice?.source !== 'install'}>
          <PlaysDrillthroughView
            active={!designer && !slideshow && practice?.source !== 'install'}
            key={`card-playbook-${cardPlaybook.id}`}
            reloadToken={playsReloadToken + cacheVersion}
            busy={statusSaving}
            parentRecord={cardPlaybook}
            parentLabel={gameCard?.tab === 'installs' ? 'Install' : 'Practice Script'}
            gameCard={gameCard}
            suggestionLists={workspace.suggestionLists || {}}
            breadcrumbSettingsTarget={breadcrumbSettingsTarget}
            openSettingsOnMount={parentSettingsRequestId === cardPlaybook.id}
            onSettingsClosed={() => setParentSettingsRequestId(null)}
            onParentUpdated={(updated) =>
              setCardPlaybook((current) => ({ ...current, ...updated, kind: 'playbook' }))
            }
            readOnly={!writable}
            timezone={authUser.preferences?.timezone}
            onGuardChange={onGuardChange}
            requestLeave={requestLeave}
            updateParent={api.updatePlaybook}
            api={viewApi}
            title="Plays"
            rowIcon={PlayDiagramIcon}
            rowType="Play"
            fetchRows={gameCard?.tab === 'scout' ? fetchCardPlaybookRows : fetchCardPlaybookPlays}
            onReorder={(ids) => api.reorderPlays(cardPlaybook.id, ids)}
            onSlideshow={
              gameCard?.tab === 'installs'
                ? () =>
                    requestLeave(() => {
                      setDesigner(null)
                      setSlideshow(true)
                    }, 'Open slideshow')
                : undefined
            }
            onShare={
              gameCard?.tab === 'installs'
                ? () => setShareTarget({ collection: cardPlaybook, label: 'Install' })
                : undefined
            }
            onPlayerReview={
              gameCard?.tab === 'installs'
                ? () => setReviewTarget({ collection: cardPlaybook, label: 'Install' })
                : undefined
            }
            onNew={
              writable && gameCard?.tab === 'scout'
                ? (practiceScriptDraft, groupingId) =>
                    setNewDialog({
                      target: 'play',
                      parentId: cardPlaybook.id,
                      category: cardPlaybook.category,
                      practiceScript: true,
                      practiceScriptDraft,
                      groupingId,
                      initialName: scoutPlayName(practiceScriptDraft),
                    })
                : undefined
            }
            onNewGrouping={
              writable && ['installs', 'scout'].includes(gameCard?.tab)
                ? () =>
                    setGroupingDialog({
                      parentId: cardPlaybook.id,
                      scoutGrouping: gameCard?.tab === 'scout',
                    })
                : undefined
            }
            onEditGrouping={(grouping) => setGroupingDialog({ parentId: cardPlaybook.id, grouping })}
            onDeleteGrouping={
              workspace.capabilities.delete
                ? (grouping) => handleDeleteGrouping(cardPlaybook.id, grouping)
                : undefined
            }
            newLabel="New Scout Play"
            onOpenPlay={(row) =>
              requestLeave(
                () =>
                  openDesignerForRow(
                    'play',
                    row.sourcePlaybookId || cardPlaybook.id,
                    row,
                    cardPlaybook,
                    gameCard?.tab === 'installs',
                  ),
                gameCard?.tab === 'installs' ? 'View installed play' : 'Open scout play',
              )
            }
            onPrintAll={() => handlePrintCollection('playbook', cardPlaybook)}
            onOpenPractice={handleOpenInstallPractice}
            rowActions={playRowActions('play', cardPlaybook.id)}
          />
        </BreadcrumbView>
      )}
      {!restoring && parent?.kind === 'playbook' && (
        <BreadcrumbView active={!designer && !slideshow && practice?.source !== 'install'}>
          <PlaysDrillthroughView
            active={!designer && !slideshow && practice?.source !== 'install'}
            key={`plays-${parent.id}`}
            reloadToken={playsReloadToken + cacheVersion}
            busy={statusSaving}
            parentRecord={parent}
            parentLabel={
              parentIsInstall ? 'Install' : parentIsScript ? 'Practice Script' : 'Playbook'
            }
            gameCard={parentPlaybookGameCard}
            suggestionLists={workspace.suggestionLists || {}}
            breadcrumbSettingsTarget={breadcrumbSettingsTarget}
            openSettingsOnMount={parentSettingsRequestId === parent.id}
            onSettingsClosed={() => setParentSettingsRequestId(null)}
            onParentUpdated={(updated) =>
              setParent((current) => ({ ...current, ...updated, kind: 'playbook' }))
            }
            readOnly={!writable}
            timezone={authUser.preferences?.timezone}
            onGuardChange={onGuardChange}
            requestLeave={requestLeave}
            updateParent={api.updatePlaybook}
            api={viewApi}
            title="Plays"
            rowIcon={PlayDiagramIcon}
            rowType="Play"
            fetchRows={parentIsScript ? fetchParentScriptRows : fetchPlays}
            onReorder={(ids) => api.reorderPlays(parent.id, ids)}
            onNew={
              writable && parentIsScript
                ? (practiceScriptDraft, groupingId) =>
                    setNewDialog({
                      target: 'play',
                      parentId: parent.id,
                      category: parent.category,
                      practiceScript: true,
                      practiceScriptDraft,
                      groupingId,
                      initialName: scoutPlayName(practiceScriptDraft),
                    })
                : writable && !parentIsInstall
                  ? () => setNewDialog({ target: 'play', parentId: parent.id })
                  : undefined
            }
            onNewGrouping={
              writable
                ? () => setGroupingDialog({ parentId: parent.id, scoutGrouping: parentIsScript })
                : undefined
            }
            onEditGrouping={
              writable && (parentIsInstall || parentIsScript)
                ? (grouping) => setGroupingDialog({ parentId: parent.id, grouping })
                : undefined
            }
            onDeleteGrouping={
              workspace.capabilities.delete && (parentIsInstall || parentIsScript)
                ? (grouping) => handleDeleteGrouping(parent.id, grouping)
                : undefined
            }
            newLabel={parentIsScript ? 'New Scout Play' : 'New Play'}
            onOpenPlay={(row) =>
              requestLeave(
                () =>
                  openDesignerForRow(
                    'play',
                    row.sourcePlaybookId || parent.id,
                    row,
                    parent,
                    parentIsInstall,
                  ),
                parentIsInstall
                  ? 'View installed play'
                  : parentIsScript
                    ? 'Open scout play'
                    : 'Open play',
              )
            }
            onPrintAll={() => handlePrintCollection('playbook', parent)}
            onSlideshow={
              parentIsScript
                ? undefined
                : () =>
                    requestLeave(() => {
                      setDesigner(null)
                      setSlideshow(true)
                    }, 'Open slideshow')
            }
            onShare={
              parentIsScript
                ? undefined
                : () => setShareTarget({
                    collection: parent,
                    label: parentIsInstall ? 'Install' : 'Playbook',
                  })
            }
            onPlayerReview={
              parentIsScript
                ? undefined
                : () => setReviewTarget({
                    collection: parent,
                    label: parentIsInstall ? 'Install' : 'Playbook',
                  })
            }
            onOpenPractice={parentIsInstall ? handleOpenInstallPractice : undefined}
            rowActions={playRowActions('play', parent.id)}
          />
        </BreadcrumbView>
      )}
      {!restoring && parent?.kind === 'gamePlan' && (
        <BreadcrumbView active={!designer && !cardPlaybook && !slideshow && practice?.source !== 'install'}>
          <PlaysDrillthroughView
            active={!designer && !cardPlaybook && !slideshow && !practice}
            key={`scoutPlays-${parent.id}`}
            busy={statusSaving}
            parentRecord={parent}
            parentLabel="Game"
            locationSuggestions={workspace.suggestionLists?.location || []}
            scoutingTendencies={workspace.scoutingTendencies || {}}
            gamePlanUnit={gamePlanUnit}
            gamePlanTab={gamePlanTab}
            showFreePlanUpgrade={workspace.subscription.kind === 'free'}
            upgradeBannerArea="gamePlan"
            onFreePlanUpgrade={() => setAccountDialog('billing')}
            breadcrumbSettingsTarget={breadcrumbSettingsTarget}
            openSettingsOnMount={parentSettingsRequestId === parent.id}
            onSettingsClosed={() => setParentSettingsRequestId(null)}
            onParentUpdated={(updated) =>
              setParent((current) => ({ ...current, ...updated, kind: 'gamePlan' }))
            }
            readOnly={!writable}
            timezone={authUser.preferences?.timezone}
            onGuardChange={onGuardChange}
            updateParent={api.updateGamePlan}
            api={viewApi}
            title="Scout Plays"
            rowIcon={ScanSearch}
            rowType="Scout Play"
            fetchRows={fetchScoutPlays}
            onReorder={(ids) => api.reorderScoutPlays(parent.id, ids)}
            onNew={
              writable
                ? (unit, tab, scoutingTemplate, tendencies) =>
                    setNewDialog({
                      target: 'scoutPlay',
                      parentId: parent.id,
                      unit,
                      scoutingReport: tab === 'scoutingReports',
                      scoutingTemplate,
                      scoutingTendencies: tendencies,
                    })
                : undefined
            }
            newLabel="Add Play"
            onOpenPlay={(row) =>
              requestLeave(
                () => openDesignerForRow('scoutPlay', parent.id, row),
                'Open scouting play',
              )
            }
            onPrintAll={() => handlePrintCollection('gamePlan', parent)}
            rowActions={playRowActions('scoutPlay', parent.id)}
            reloadToken={scoutPlaysReloadToken + playbooksReloadToken + cacheVersion}
            onAddGameCardItem={
              writable && hasQuotaCapacity(workspace.usage.playbooks, workspace.limits.playbooks)
                ? (card, practices, practiceEventId) =>
                    setNewDialog({ target: 'gameCardItem', card, practices, practiceEventId })
                : undefined
            }
            onOpenGameCardItem={handleOpenGameCardItem}
            onSlideshow={(card, item) => handleOpenGameCardItem(card, item, true)}
            onDuplicateGameCardItem={(item) =>
              setDuplicateRequest({ onDuplicate: (name) => duplicateGameCardItem(item, name) })
            }
            onDeleteGameCardItem={handleDeleteGameCardItem}
            canAddGameCardItem={
              writable && hasQuotaCapacity(workspace.usage.playbooks, workspace.limits.playbooks)
            }
            canDuplicateGameCardItem={
              writable && hasQuotaCapacity(workspace.usage.playbooks, workspace.limits.playbooks)
            }
            canDeleteGameCardItem={workspace.capabilities.delete}
            practiceId={practice?.source === 'game' ? practice.id : null}
            requestLeave={requestLeave}
            practiceBreadcrumbSettingsTarget={
              practice && !designer && !slideshow && !cardPlaybook ? breadcrumbSettingsTarget : null
            }
            onOpenPractice={(event) =>
              setPractice({ id: event.id, name: event.name, source: 'game' })
            }
            onPracticeLoaded={handlePracticeLoaded}
            onCreateScoutPlay={handleCreatePracticeScoutPlay}
            onOpenScoutPlay={handleOpenPracticeScoutPlay}
            onPrintPracticeAttachments={handlePrintPracticeAttachments}
            practiceSheetRevisionToken={practiceSheetRevisionToken}
          />
        </BreadcrumbView>
      )}
      {!restoring && boardBus && (
        <BreadcrumbView active={!parent && !designer && !slideshow}>
          <BoardBusView
            key={boardBus.id}
            api={api}
            eventId={boardBus.id}
            workspaceKind={workspace.kind}
            canEdit={writable}
            breadcrumbSettingsTarget={breadcrumbSettingsTarget}
            onEventLoaded={handleBoardBusLoaded}
            onGuardChange={onGuardChange}
            requestLeave={requestLeave}
            locationSuggestions={workspace.suggestionLists?.location || []}
          />
        </BreadcrumbView>
      )}
      {!restoring && scheduleEvent && (
        <BreadcrumbView active={!parent && !designer && !slideshow}>
          <ScheduleEventView
            key={scheduleEvent.id}
            api={api}
            eventId={scheduleEvent.id}
            workspaceKind={workspace.kind}
            canEdit={writable}
            canDelete={workspace.capabilities.delete}
            onEventLoaded={handleScheduleEventLoaded}
            onDeleted={() => {
              if (pinIsCurrent) setPin(null)
              returnToRoot()
            }}
            requestLeave={requestLeave}
            locationSuggestions={workspace.suggestionLists?.location || []}
          />
        </BreadcrumbView>
      )}
      {!restoring && (
        <BreadcrumbView
          active={
            !boardBus && !scheduleEvent && ((!parent && !cardPlaybook) || practice?.source === 'install') &&
            !designer && !slideshow
          }
        >
          {view === 'teamSchedule' && (
            <>
              {showFreePlanUpgrade && (
                <FreePlanUpgradeBanner
                  onUpgrade={() => setAccountDialog('billing')}
                  area="teamSchedule"
                />
              )}
              <TeamSchedule
                key="teamSchedule"
                api={viewApi}
                displayMode={scheduleDisplayMode}
                onDisplayModeChange={setScheduleDisplayMode}
                canEdit={writable}
                canDelete={workspace.capabilities.delete}
                canCreateGame={
                  writable && hasQuotaCapacity(workspace.usage.gamePlans, workspace.limits.gamePlans)
                }
                locationSuggestions={workspace.suggestionLists?.location || []}
                periodSuggestions={workspace.suggestionLists?.period || []}
                activityGroupSuggestions={workspace.suggestionLists?.activityGroup || []}
                onCreateGame={handleCreateScheduleGame}
                onOpenGame={(game) => {
                  setGameCard(null)
                  setGamePlanTab('overview')
                  setParent({ ...game, kind: 'gamePlan' })
                }}
                onWorkspaceUpdated={() => api.workspace().then(onWorkspaceUpdated)}
                practiceId={
                  practice?.source === 'schedule' || practice?.source === 'install'
                    ? practice.id
                    : null
                }
                requestLeave={requestLeave}
                practiceBreadcrumbSettingsTarget={
                  practice && !designer && !slideshow && (!cardPlaybook || practice.source === 'install')
                    ? breadcrumbSettingsTarget
                    : null
                }
                onOpenPractice={(event) =>
                  setPractice({ id: event.id, name: event.name, source: 'schedule' })
                }
                onOpenBoardBus={(event) =>
                  requestLeave(
                    () => setBoardBus({ id: event.id, name: event.name }),
                    'Open Board Bus',
                  )
                }
                onOpenScheduleEvent={(event) =>
                  requestLeave(
                    () => setScheduleEvent({ id: event.id, name: event.name, eventType: event.eventType }),
                    `Open ${event.eventType}`,
                  )
                }
                onClosePractice={() => setPractice(null)}
                onGuardChange={onGuardChange}
                onPracticeLoaded={handlePracticeLoaded}
                onCreateScoutPlay={handleCreatePracticeScoutPlay}
                onOpenScoutPlay={handleOpenPracticeScoutPlay}
                onOpenScript={handleOpenSchedulePracticeScript}
                onCreatePracticeScript={
                  writable && hasQuotaCapacity(workspace.usage.playbooks, workspace.limits.playbooks)
                    ? handleCreateSchedulePracticeScript
                    : undefined
                }
                onPrintPracticeAttachments={handlePrintPracticeAttachments}
                practiceSheetRevisionToken={practiceSheetRevisionToken}
              />
            </>
          )}

          {view === 'playbooks' && (
            <>
              {showFreePlanUpgrade && (
                <FreePlanUpgradeBanner
                  onUpgrade={() => setAccountDialog('billing')}
                  area="playbooks"
                />
              )}
              <DataGrid
                key="playbooks"
                reloadToken={playbooksReloadToken + cacheVersion}
                busy={statusSaving}
                title="Playbooks"
                openHintKey="playbooks"
                columns={timezoneColumns(PLAYBOOK_GRID_COLUMNS, authUser.preferences?.timezone)}
                rowIcon={BookOpen}
                getRowIcon={(row) => (isInstallRecord(row) ? BookOpenCheck : BookOpen)}
                rowType="Playbook"
                getRowType={(row) => (isInstallRecord(row) ? 'Install' : 'Playbook')}
                categoryOptions={COLLECTION_CATEGORIES}
                filterRows={(row) =>
                  (!row.gameCardId || isInstallRecord(row)) &&
                  (playbookTypeFilter === 'all' ||
                    (playbookTypeFilter === 'install' ? isInstallRecord(row) : !row.gameCardId))
                }
                statusFilter
                fetchRows={fetchPlaybooks}
                onNew={
                  writable && hasQuotaCapacity(workspace.usage.playbooks, workspace.limits.playbooks)
                    ? () => setShowNewPlaybookDialog(true)
                    : undefined
                }
                newLabel="New Playbook"
                newIcon={BookOpen}
                newIconPlus
                onSecondaryNew={writable ? () => setShowNewInstallDialog(true) : undefined}
                secondaryNewLabel="New Install"
                secondaryNewIcon={BookOpenCheck}
                secondaryNewIconPlus
                toolbarFilters={
                  <div
                    className="schedule-view-switch playbooks-type-filter"
                    role="group"
                    aria-label="Filter by type"
                  >
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'playbook', label: 'Playbooks' },
                      { id: 'install', label: 'Installs' },
                    ].map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={playbookTypeFilter === option.id}
                        onClick={() => setPlaybookTypeFilter(option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                }
                rowActions={collectionRowActions('playbook')}
                onRowDoubleClick={(row) => {
                  setGameCard(null)
                  setParent({ ...row, kind: 'playbook' })
                }}
              />
            </>
          )}
        </BreadcrumbView>
      )}
      {accountDialog && (
        <AccountViews
          key={accountDialog}
          view={accountDialog}
          user={authUser}
          workspace={workspace}
          api={api}
          onUserUpdated={onUserUpdated}
          onWorkspaceUpdated={onWorkspaceUpdated}
          onGuardChange={onGuardChange}
          onDismiss={() => requestLeave(() => setAccountDialog(null), `Close ${accountDialog}`)}
          onSaved={() => setAccountDialog(null)}
        />
      )}
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
      {administrationOpen && authUser.isProductOwner && (
        <AdministrativeToolsDialog api={api} onDismiss={() => setAdministrationOpen(false)} />
      )}
      {duplicateRequest && (
        <DuplicateItemDialog
          onCancel={() => setDuplicateRequest(null)}
          onDuplicate={duplicateRequest.onDuplicate}
        />
      )}
      {deleteConfirmation && (
        <DeleteConfirmationDialog
          message={deleteConfirmation.message}
          onCancel={() => setDeleteConfirmation(null)}
          onConfirm={deleteConfirmation.onConfirm}
        />
      )}
    </BreadcrumbCacheContext>
  )
}

/** Own authentication, workspace loading, invitations, and leave guards. */
function AppContent() {
  const [signedOut, setSignedOut] = useState(isSignedOut)
  const [user, setUser] = useState(null)
  const [entry, setEntry] = useState(null)
  const [error, setError] = useState(getAuthenticationError)
  const [loading, setLoading] = useState(true)
  const [mutations, setMutations] = useState(0)
  const [leave, setLeave] = useState(null)
  const [savingLeave, setSavingLeave] = useState(false)
  const [inviteToken, setInviteToken] = useState(pendingInvitation)
  const [playerShareToken] = useState(pendingPlayerShare)
  const [playerShareSession] = useState(storedPlayerShareSession)
  const [signingIn, setSigningIn] = useState(false)
  const guard = useRef(null)
  const generation = useRef(0)
  const pending = useRef(0)
  const entryRef = useRef(null)
  const selectedWorkspaceId = entry?.workspace.id

  // Track concurrent API mutations so workspace switching can be guarded.
  function mutationState(delta) {
    pending.current += delta
    setMutations(pending.current)
  }

  // Ignore stale workspace responses when a newer selection has already started loading.
  async function loadWorkspace(id) {
    const current = ++generation.current
    setLoading(true)
    setError(null)
    try {
      const client = createApi(id, mutationState)
      const workspace = await client.workspace()
      if (current !== generation.current) return
      const next = { workspace, api: client }
      entryRef.current = next
      setEntry(next)
      setUser((identity) => ({ ...identity, workspaces: identity.workspaces.map((item) => item.id === id ? workspace : item) }))
      try { localStorage.setItem('blitzboard:workspace', id) } catch { return }
    } catch (failure) {
      if (current === generation.current) {
        setError(failure)
        if (failure.status === 403) await recoverWorkspace(id)
      }
    } finally {
      if (current === generation.current) setLoading(false)
    }
  }

  // Recover from lost access by selecting another workspace the user can still open.
  async function recoverWorkspace(unavailableId) {
    entryRef.current = null
    setEntry(null)
    guard.current = null
    setLeave(null)
    const identity = await api.me()
    setUser(identity)
    const fallback = identity.workspaces.find((item) => item.kind === 'individual' && item.id !== unavailableId)
    if (fallback) await loadWorkspace(fallback.id)
  }

  useEffect(() => {
    if (signedOut) return
    let active = true
    api.me().then((identity) => {
      if (!active) return
      setUser(identity)
      if (!identity.workspaces?.length) {
        entryRef.current = null
        setEntry(null)
        guard.current = null
        try { localStorage.removeItem('blitzboard:workspace') } catch { }
        setLoading(false)
        return
      }
      let stored
      try { stored = localStorage.getItem('blitzboard:workspace') } catch { stored = null }
      const workspace = identity.workspaces.find((item) => item.id === stored)
        || identity.workspaces.find((item) => item.subscription.kind === selectedDevelopmentPlan())
        || identity.workspaces[0]
      if (!workspace) throw new Error('No accessible workspace')
      return loadWorkspace(workspace.id)
    }).catch((failure) => {
      if (active) {
        resetSession()
        setSignedOut(true)
        setError(failure.code === 'AUTH_INTERACTION_REQUIRED' ? null : failure)
        setLoading(false)
      }
    })
    return () => { active = false; generation.current += 1 }
  }, [signedOut])

  // Leave through the unsaved-changes guard before clearing the active session.
  function handleSignOut() {
    requestLeave(() => {
      try { Promise.resolve(signOut()).catch(setError) } catch (failure) { setError(failure) }
      generation.current += 1
      entryRef.current = null
      guard.current = null
      setEntry(null)
      setUser(null)
      setError(null)
      setLeave(null)
      setInviteToken(null)
      setLoading(false)
      setSignedOut(true)
      history.replaceState(null, '', location.pathname + location.search)
    }, 'Sign Out')
  }

  useEffect(() => {
    // Re-enable sign-in when Safari restores this page from the back-forward cache.
    const restore = (event) => { if (event.persisted) setSigningIn(false) }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])

  // Prevent duplicate sign-in redirects and handle local development auth separately.
  async function handleSignIn(plan) {
    if (signingIn) return
    setSigningIn(true)
    try {
      await signIn(plan)
      if (!isDevelopmentAuth) return
      setSigningIn(false)
      setError(null)
      setLoading(true)
      setSignedOut(false)
    } catch (failure) {
      setSigningIn(false)
      // A redirect is already underway; the first sign-in will complete.
      if (failure?.errorCode === 'interaction_in_progress') return
      setError(failure)
    }
  }

  // Delay navigation while work is pending or the current view has unsaved changes.
  function requestLeave(action, title) {
    if (pending.current || savingLeave || loading) return
    if (guard.current?.dirty) setLeave({ action, title, canSave: Boolean(guard.current.save) && guard.current.canSave !== false })
    else action()
  }

  function updateWorkspace(workspace) {
    if (entryRef.current?.workspace.id !== workspace.id) return
    const next = { ...entryRef.current, workspace }
    entryRef.current = next
    setEntry(next)
    setUser((identity) => ({ ...identity, workspaces: identity.workspaces.map((item) => item.id === workspace.id ? workspace : item) }))
  }

  // Refresh workspace state only when no mutation or loading operation is underway.
  const refreshWorkspace = useEffectEvent(async () => {
    const selected = entryRef.current
    if (!selected || pending.current || loading) return
    try {
      const workspace = await selected.api.workspace()
      if (entryRef.current?.api === selected.api) updateWorkspace(workspace)
    } catch (failure) {
      if (entryRef.current?.api === selected.api) {
        setError(failure)
        if (failure.status === 403) {
          try { await recoverWorkspace(selected.workspace.id) } catch (recoveryFailure) { setError(recoveryFailure) }
        }
      }
    }
  })

  useEffect(() => {
    if (!selectedWorkspaceId || mutations) return
    const initial = setTimeout(refreshWorkspace, 0)
    const timer = setInterval(refreshWorkspace, 60000)
    return () => { clearTimeout(initial); clearInterval(timer) }
  }, [selectedWorkspaceId, mutations])

  useEffect(() => {
    function beforeUnload(event) {
      if (guard.current?.dirty) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [])

  // Run the active view's save guard before continuing the deferred navigation.
  async function saveAndLeave() {
    setSavingLeave(true)
    try {
      const saved = await guard.current?.save()
      if (saved !== false) { setLeave(null); leave.action() }
    } finally {
      setSavingLeave(false)
    }
  }

  // Request the verification code required by some invitation flows.
  async function requestInviteCode() {
    setSavingLeave(true)
    setError(null)
    try {
      await api.requestInvitationCode(inviteToken)
      return true
    } catch (failure) {
      setError(failure)
      return false
    } finally {
      setSavingLeave(false)
    }
  }

  // Accept the invitation, update identity, and load the newly joined workspace.
  async function acceptInvite(code) {
    setSavingLeave(true)
    setError(null)
    try {
      const workspace = await api.acceptInvitation(inviteToken, code)
      setUser(await api.me())
      setInviteToken(null)
      clearPendingInvitation()
      history.replaceState(null, '', location.pathname + location.search)
      await loadWorkspace(workspace.id)
    } catch (failure) {
      if (failure.code === 'INVITATION_CODE_REQUIRED') return 'code-required'
      setError(failure)
    } finally {
      setSavingLeave(false)
    }
  }

  // Clear both in-memory and stored invitation state when the flow is dismissed.
  function cancelInvite() {
    setInviteToken(null)
    clearPendingInvitation()
    setError(null)
    history.replaceState(null, '', location.pathname + location.search)
  }

  if (playerShareToken || playerShareSession) {
    return <PlayerShareView token={playerShareToken} />
  }

  return <>
    {signedOut ? (
      <StartupPage
        development={isDevelopmentAuth}
        cloudAuth={isEntraAuth}
        invitation={Boolean(inviteToken)}
        onSignIn={handleSignIn}
        busy={signingIn}
      />
    ) : inviteToken && user ? (
      <>
        <AppBar user={null} />
        <TeamInvitationDialog
          key={inviteToken}
          api={api}
          token={inviteToken}
          user={user}
          saving={savingLeave}
          onAccept={acceptInvite}
          onCancel={cancelInvite}
          onRequestCode={requestInviteCode}
        />
      </>
    ) : isEntraAuth && user && !user.workspaces?.length ? (
      <>
        <AppBar user={null} />
        <main className="auth-state">
          <h1>Blitzboard Early Access is invite-only</h1>
          <p>Ask a Team Owner for an invitation to join a workspace.</p>
          <button type="button" className="dialog-cancel" onClick={handleSignOut}>
            <LogOut size={16} aria-hidden="true" />
            Sign Out
          </button>
        </main>
      </>
    ) : entry && user ? (
      <WorkspaceApp
        key={entry.workspace.id}
        authUser={user}
        workspace={entry.workspace}
        api={entry.api}
        onWorkspaceChange={(id) => {
          if (id !== entry.workspace.id)
            requestLeave(() => loadWorkspace(id), 'Switch subscription')
        }}
        onUserUpdated={setUser}
        onWorkspaceUpdated={updateWorkspace}
        onGuardChange={(value) => {
          guard.current = value
        }}
        onSignOut={handleSignOut}
        requestLeave={requestLeave}
        busy={loading || mutations > 0 || savingLeave}
        switchingSubscription={loading}
      />
    ) : (
      <>
        <AppBar user={null} />
        <main className="auth-state">
          {error ? <h1>Unable to sign in</h1> : <LoadingIndicator label="Signing in..." />}
        </main>
      </>
    )}
    <ErrorDialog
      error={error}
      message="We couldn't access your account or subscription. Please try again."
    />
    {leave && (
      <div className="dialog-overlay leave-confirmation-overlay">
        <section
          className="dialog-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-title"
        >
          <h2 id="leave-title">
            <Save size={22} aria-hidden="true" />
            {leave.title}
          </h2>
          <DialogCloseButton onClick={() => setLeave(null)} disabled={savingLeave} />
          <p>Save your changes before leaving?</p>
          <div className="dialog-actions">
            <button
              type="button"
              className="dialog-cancel secondary-button"
              disabled={savingLeave}
              autoFocus
              onClick={() => setLeave(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="dialog-cancel secondary-button"
              disabled={savingLeave}
              onClick={() => {
                setLeave(null)
                leave.action()
              }}
            >
              Discard
            </button>
            <button
              type="button"
              className="dialog-create primary-button"
              disabled={savingLeave || !leave.canSave}
              onClick={saveAndLeave}
            >
              <Save size={16} aria-hidden="true" />
              {savingLeave ? 'Saving...' : 'Save'}
            </button>
          </div>
        </section>
      </div>
    )}
  </>
}

/** Mount the application inside the shared error-dialog provider. */
export default function App() {
  return <ErrorDialogProvider>
    <AppContent />
  </ErrorDialogProvider>
}
