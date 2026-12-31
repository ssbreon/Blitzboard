/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { useEffect, useState } from 'react'
import { CalendarDays, Clock3, MapPin, Pencil, UserCheck } from 'lucide-react'
import { AttendanceDialog } from './AttendanceDialog'
import { DeleteConfirmationDialog } from './DeleteConfirmationDialog'
import { ErrorDialog } from './ErrorDialog'
import { LoadingIndicator } from './LoadingIndicator'
import { ScheduleEventDialog } from './TeamSchedule'
import { practiceSheetDateLabel, practiceSheetTimeLabel } from '../utils/practiceSheet.jsx'
import './PracticeSheet.css'
import './ScheduleEventView.css'

const EVENT_TYPE_SLUGS = {
  'Film Review': 'film-review',
  'Team Meal': 'team-meal',
  'Team Meeting': 'team-meeting',
  Scrimmage: 'scrimmage',
  '7v7': '7v7',
  Other: 'other',
}

/** Display a schedule event header, metadata overlay, Edit Event dialog, and attendance action. */
export function ScheduleEventView({
  api,
  eventId,
  workspaceKind,
  canEdit,
  canDelete = false,
  onEventLoaded,
  onDeleted,
  requestLeave,
  locationSuggestions = [],
}) {
  const [event, setEvent] = useState(null)
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(false)
  const [eventToDelete, setEventToDelete] = useState(null)
  const [attendanceDialogOpen, setAttendanceDialogOpen] = useState(false)

  useEffect(() => {
    // Ignore responses from an earlier event or an unmounted view.
    let active = true
    api.getScheduleEvent(eventId)
      .then((record) => {
        if (!active) return
        setEvent(record)
        setError(null)
        onEventLoaded?.(record)
      })
      .catch((failure) => { if (active) setError(failure) })
    return () => { active = false }
  }, [api, eventId, onEventLoaded])

  if (!event) {
    return (
      <main className="schedule-event-view">
        <ErrorDialog error={error} message="We couldn't load this event." />
        {!error && <LoadingIndicator label="Loading event..." />}
      </main>
    )
  }

  const eventSlug = EVENT_TYPE_SLUGS[event.eventType] || 'other'
  const canTakeAttendance = canEdit && typeof api.roster === 'function' && workspaceKind !== 'individual'
  const attendanceStatuses = event.attendance?.complete ? Object.values(event.attendance.entries) : null
  const attendanceLabel = attendanceStatuses
    && `Attendance taken: ${attendanceStatuses.filter((status) => status === 'present').length} present, ${attendanceStatuses.filter((status) => status === 'absent').length} absent`

  return (
    <main className="schedule-event-view">
      <ErrorDialog error={error} message="We couldn't update this event." />
      <section
        className={`schedule-event-section schedule-event-view-${eventSlug}`}
        aria-label={event.eventType || 'Schedule event'}
      >
        <header className={`practice-sheet-header schedule-event-header schedule-event-header-${eventSlug}`}>
          <div className="practice-sheet-header-details">
            <p className="practice-sheet-eyebrow">{event.eventType}</p>
            <h1>{event.name}</h1>
            <div className="practice-sheet-header-meta-overlay">
              <div className="practice-sheet-meta">
                <span>
                  <CalendarDays size={15} aria-hidden="true" /> {practiceSheetDateLabel(event.eventDate)}
                </span>
                {(event.startTime || event.endTime) && (
                  <span>
                    <Clock3 size={15} aria-hidden="true" />
                    {event.startTime && practiceSheetTimeLabel(event.startTime)}
                    {event.startTime && event.endTime && ' - '}
                    {event.endTime && practiceSheetTimeLabel(event.endTime)}
                  </span>
                )}
                {event.location && (
                  <span>
                    <MapPin size={15} aria-hidden="true" /> {event.location}
                  </span>
                )}
              </div>
              {(event.opponent || event.notes) && (
                <div className="practice-sheet-dress-row">
                  {event.opponent && (
                    <p className="practice-sheet-dress">
                      <strong>Opponent</strong>
                      <span>{event.opponent}</span>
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
              {attendanceLabel && (
                canTakeAttendance ? (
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
                )
              )}
            </div>
          </div>
          {canEdit && (
            <button
              type="button"
              className="primary-button practice-sheet-edit-event"
              onClick={() => (requestLeave ? requestLeave(() => setEditing(true), 'Edit Event') : setEditing(true))}
            >
              <Pencil size={16} aria-hidden="true" />
              Edit Event
            </button>
          )}
        </header>
        <div className="schedule-event-body">
          {canTakeAttendance && (
            <button
              type="button"
              className="primary-button schedule-event-attendance-button"
              onClick={() => setAttendanceDialogOpen(true)}
            >
              <UserCheck size={16} aria-hidden="true" />
              Take Attendance
            </button>
          )}
        </div>
      </section>
      {attendanceDialogOpen && (
        <AttendanceDialog
          api={api}
          attendance={event.attendance}
          onClose={() => setAttendanceDialogOpen(false)}
          onSave={async (attendance) => {
            const updated = await api.updateScheduleEvent(event.id, { attendance })
            setEvent(updated)
            onEventLoaded?.(updated)
          }}
        />
      )}
      {editing && (
        <ScheduleEventDialog
          api={api}
          initialEvent={{ ...event, kind: 'event' }}
          canEdit={canEdit}
          canCreateGame={false}
          canDelete={canDelete}
          locationSuggestions={locationSuggestions}
          onCancel={() => setEditing(false)}
          onDelete={() => setEventToDelete(event)}
          onSave={async (values) => {
            const updated = await api.updateScheduleEvent(event.id, {
              name: values.name,
              eventType: values.eventType,
              eventDate: values.eventDate,
              startTime: values.startTime,
              endTime: values.endTime,
              location: values.location,
              notes: values.notes,
              ...((values.eventType === 'Scrimmage' || values.eventType === '7v7') && { opponent: values.opponent }),
              gamePlanIds: values.gamePlanIds,
            })
            setEvent(updated)
            onEventLoaded?.(updated)
            setEditing(false)
          }}
        />
      )}
      {eventToDelete && (
        <DeleteConfirmationDialog
          message={`Are you sure you want to delete "${eventToDelete.name}"? This cannot be undone.`}
          onCancel={() => setEventToDelete(null)}
          onConfirm={async () => {
            await api.deleteScheduleEvent(eventToDelete.id)
            setEventToDelete(null)
            setEditing(false)
            onDeleted?.()
          }}
        />
      )}
    </main>
  )
}
