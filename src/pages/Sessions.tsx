import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import { addNotification } from '../lib/notifications';
import ListPagination, { useListPagination } from '../components/ListPagination';

interface Session {
  id: number;
  title: string;
  attendanceStatus?: 'present' | 'absent' | 'late' | 'unmarked';
  startsAt?: string;
  time?: string;
  location?: string;
  group?: string;
  groupId?: number;
  courseCode?: string;
  date?: string;
  dayOfWeek?: string;
  month?: string;
  status?: 'Upcoming' | string;
  agenda?: string[];
  prepNotes?: string[];
  attendanceRules?: string[];
  enrolledCount?: number;
  isEnrolled?: boolean;
  isHost?: boolean;
}

function Sessions() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [attendanceSessionId, setAttendanceSessionId] = useState<number | null>(null);

const [attendanceRows, setAttendanceRows] = useState<any[]>([]);

const [attendanceLoading, setAttendanceLoading] = useState(false);

const [attendanceError, setAttendanceError] = useState('');

const [savingAttendanceUserId, setSavingAttendanceUserId] = useState<number | null>(null);
  const [groups, setGroups] = useState<any[]>([]);
  const managedGroups = groups.filter(
  (group) => group.isOwner === true
  );
  const [loading, setLoading] = useState(true);
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [enrollingSessionIds, setEnrollingSessionIds] = useState<number[]>([]);
  const [enrolledSessionIds, setEnrolledSessionIds] = useState<number[]>([]);
  const [sessionForm, setSessionForm] = useState({
    groupId: '',
    title: '',
    startsAt: '',
    location: '',
    status: 'Upcoming',
    agenda: '',
    prepNotes: '',
    attendanceRules: '',
  });

  const loadSessions = async () => {
    try {
      const [sessionsResponse, groupsResponse] = await Promise.all([
        apiFetch('/api/sessions').then((response) => response.json()),
        apiFetch('/api/groups').then((response) => response.json()),
      ]);
      setSessions(sessionsResponse.sessions || []);
      setGroups(groupsResponse.groups || []);
    } catch {
      setSessions([]);
      setGroups([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const sessionPagination = useListPagination(
  sessions,
  10
);
  const upcomingCount = useMemo(
    () => sessions.filter((session) => session.status !== 'Completed').length,
    [sessions],
  );

  const resetSessionForm = () => {
    setEditingSessionId(null);
    setShowSessionForm(false);
    setSessionForm({
      groupId: '',
      title: '',
      startsAt: '',
      location: '',
      status: 'Upcoming',
      agenda: '',
      prepNotes: '',
      attendanceRules: '',
    });
  };

  const loadSessionIntoForm = (session: Session) => {
    setEditingSessionId(session.id);
    setShowSessionForm(true);
    setSessionForm({
      groupId: String(session.groupId || ''),
      title: session.title || '',
      startsAt: session.startsAt ? session.startsAt.slice(0, 16) : '',
      location: session.location || '',
      status: session.status || 'Upcoming',
      agenda: (session.agenda || []).join('\n'),
      prepNotes: (session.prepNotes || []).join('\n'),
      attendanceRules: (session.attendanceRules || []).join('\n'),
    });
  };

  const saveSession = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const payload = {
      groupId: sessionForm.groupId,
      title: sessionForm.title,
      startsAt: sessionForm.startsAt,
      location: sessionForm.location,
      status: sessionForm.status,
      agenda: sessionForm.agenda.split('\n').map((value) => value.trim()).filter(Boolean),
      prepNotes: sessionForm.prepNotes.split('\n').map((value) => value.trim()).filter(Boolean),
      attendanceRules: sessionForm.attendanceRules.split('\n').map((value) => value.trim()).filter(Boolean),
    };

    try {
      const response = await apiFetch(editingSessionId ? `/api/sessions/${editingSessionId}` : '/api/sessions', {
        method: editingSessionId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error('Unable to save session');
      }

      await loadSessions();
      resetSessionForm();
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
      alert('Could not save the session. Please try again.');
    }
  };

  const deleteSession = async (sessionId: number) => {
    if (!window.confirm('Delete this session?')) {
      return;
    }

    try {
      const response = await apiFetch(`/api/sessions/${sessionId}`, { method: 'DELETE' });
      if (!response.ok && response.status !== 204) {
        throw new Error('Unable to delete session');
      }

      await loadSessions();
      if (editingSessionId === sessionId) {
        resetSessionForm();
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
      alert('Could not delete the session.');
    }
  };


const openAttendance = async (sessionId: number) => {
  if (attendanceSessionId === sessionId) {
    setAttendanceSessionId(null);
    return;
  }

  setAttendanceSessionId(sessionId);
  setAttendanceLoading(true);
  setAttendanceError('');
  setAttendanceRows([]);

  try {
    const response = await apiFetch(
      `/api/sessions/${sessionId}/attendance`
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || 'Unable to load attendance.');
    }

    setAttendanceRows(data.attendance || []);
  } catch (error) {
    setAttendanceError(
      error instanceof Error
        ? error.message
        : 'Unable to load attendance.'
    );
  } finally {
    setAttendanceLoading(false);
  }
};

const markAttendance = async (
  sessionId: number,
  userId: number,
  status: 'present' | 'absent' | 'late'
) => {
  setSavingAttendanceUserId(userId);
  setAttendanceError('');

  try {
    const response = await apiFetch(
      `/api/sessions/${sessionId}/attendance/${userId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || 'Unable to save attendance.');
    }

    setAttendanceRows((current) =>
      current.map((student) =>
        Number(student.userId) === userId
          ? { ...student, status }
          : student
      )
    );
  } catch (error) {
    setAttendanceError(
      error instanceof Error
        ? error.message
        : 'Unable to save attendance.'
    );
  } finally {
    setSavingAttendanceUserId(null);
  }
};

  
  const handleEnroll = async (id: number) => {
    setEnrollingSessionIds((current) => Array.from(new Set([...current, id])));

    try {
      const response = await apiFetch(`/api/sessions/${id}/enroll`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.message || 'Enroll failed');
      }

      setEnrolledSessionIds((current) => Array.from(new Set([...current, id])));
      addNotification({
        id: `session-enroll-${id}-${Date.now()}`,
        title: 'Session enrolled',
        message: `You are now enrolled in the session "${data.session?.title || 'session'}".`,
        createdAt: new Date().toISOString(),
      });
      await loadSessions();
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
      alert(error instanceof Error ? error.message : 'Failed to enroll. Please try again.');
    } finally {
      setEnrollingSessionIds((current) => current.filter((sessionId) => sessionId !== id));
    }
  };

  return (
    <section className="sessions-page workspace-page">
      <div className="container workspace-stack">
        <section className="workspace-hero workspace-hero-sessions">
          <div>
            <p className="workspace-eyebrow">Study Sessions</p>
            <h1>Schedule sharper sessions with real attendance counts and better study context.</h1>
          </div>
          <div className="hero-stat-grid">
            <article className="hero-stat-card">
              <span className="hero-stat-value">{sessions.length}</span>
              <span className="hero-stat-label">Total sessions</span>
            </article>
            <article className="hero-stat-card">
              <span className="hero-stat-value">{upcomingCount}</span>
              <span className="hero-stat-label">Upcoming and open</span>
            </article>
            <article className="hero-stat-card">
              <span className="hero-stat-value">{sessions.reduce((sum, session) => sum + (session.enrolledCount || 0), 0)}</span>
              <span className="hero-stat-label">Saved enrollments</span>
            </article>
          </div>
        </section>

        <div className="groups-header">
          <div className="page-header">
            <h2>Schedule sessions</h2>
            <p className="page-description">Only open the session form when you're ready to create or edit a schedule.</p>
          </div>
          {managedGroups.length > 0 && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => setShowSessionForm(true)}
          >
            {editingSessionId ? 'Edit session' : 'New session'}
          </button>
        )}
        </div>

        {showSessionForm ? (
          <div className="management-panel">
            <div className="section-header">
              <h2>{editingSessionId ? 'Edit Session' : 'Create Session'}</h2>
              <button className="text-button" onClick={resetSessionForm}>{editingSessionId ? 'Cancel editing' : 'Close form'}</button>
            </div>

            <form className="management-form" onSubmit={saveSession}>
            <div className="form-grid form-grid-two">
              <label>
                <span>Group</span>
                <select value={sessionForm.groupId} onChange={(event) => setSessionForm((current) => ({ ...current, groupId: event.target.value }))} required>
                  <option value="">Select a group</option>
                  {managedGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
                </select>
              </label>
              <label>
                <span>Status</span>
                <select value={sessionForm.status} onChange={(event) => setSessionForm((current) => ({ ...current, status: event.target.value }))}>
                  <option>Upcoming</option>
                  <option>Open</option>
                  <option>Full</option>
                  <option>Completed</option>
                </select>
              </label>
            </div>

            <div className="form-grid form-grid-two">
              <label>
                <span>Title</span>
                <input value={sessionForm.title} onChange={(event) => setSessionForm((current) => ({ ...current, title: event.target.value }))} required />
              </label>
              <label>
                <span>Start time</span>
                <input type="datetime-local" value={sessionForm.startsAt} onChange={(event) => setSessionForm((current) => ({ ...current, startsAt: event.target.value }))} required />
              </label>
            </div>

            <div className="form-grid form-grid-two">
              <label>
                <span>Location</span>
                <input value={sessionForm.location} onChange={(event) => setSessionForm((current) => ({ ...current, location: event.target.value }))} />
              </label>
              <label>
                <span>Agenda</span>
                <textarea value={sessionForm.agenda} onChange={(event) => setSessionForm((current) => ({ ...current, agenda: event.target.value }))} rows={3} placeholder="One agenda item per line" />
              </label>
            </div>

            <div className="form-grid form-grid-two">
              <label>
                <span>Prep notes</span>
                <textarea value={sessionForm.prepNotes} onChange={(event) => setSessionForm((current) => ({ ...current, prepNotes: event.target.value }))} rows={3} placeholder="One prep note per line" />
              </label>
              <label>
                <span>Attendance rules</span>
                <textarea value={sessionForm.attendanceRules} onChange={(event) => setSessionForm((current) => ({ ...current, attendanceRules: event.target.value }))} rows={3} placeholder="One rule per line" />
              </label>
            </div>

            <div className="form-actions">
              <button type="submit" className="button button-primary">{editingSessionId ? 'Update session' : 'Create session'}</button>
              {editingSessionId ? <button type="button" className="button button-secondary" onClick={resetSessionForm}>Reset</button> : null}
            </div>
          </form>
        </div>
        ) : null}

        {loading ? (
          <div className="workspace-loading-card">
            <p>Loading sessions...</p>
          </div>
        ) : (
          <div className="sessions-list session-board">
            {sessionPagination.paginatedItems.map((session) => (
 
              <article key={session.id} className="session-card polished-session-card">
                <div className="session-date-block">
                  <p className="session-month">{session.month || new Date(session.startsAt || Date.now()).toLocaleDateString(undefined, { month: 'short' })}</p>
                  <p className="session-day">{session.date || new Date(session.startsAt || Date.now()).getDate()}</p>
                </div>

                <div className="session-content">
                  <div className="session-heading-row">
                    <div>
                      <p className="session-course-tag">{session.courseCode || 'Study Session'}</p>
                      <h3 className="session-title">{session.title}</h3>
                    </div>
                    <span className="session-status session-status-badge">{session.status}</span>
                  </div>

                  {(session.isEnrolled || session.isHost) && (
                    <p className="session-attendance-status">
                      <strong>My Attendance: </strong>
                      {session.attendanceStatus === 'present'
                        ? 'Present'
                        : session.attendanceStatus === 'absent'
                          ? 'Absent'
                          : session.attendanceStatus === 'late'
                            ? 'Late'
                            : 'Not Marked'}
                    </p>
                  )}

                  <div className="session-meta">
                    <span>{session.startsAt ? new Date(session.startsAt).toLocaleString() : session.time}</span>
                    <span>{session.location || 'Location pending'}</span>
                    <span>{session.group || 'Group pending'}</span>
                  </div>

                  <div className="session-detail-grid">
                    <article>
                      <span className="mini-label">Enrolled</span>
                      <strong>{session.enrolledCount ?? 0}</strong>
                    </article>
                    <article>
                      <span className="mini-label">Prep notes</span>
                      <strong>{session.prepNotes?.length || 0}</strong>
                    </article>
                    <article>
                      <span className="mini-label">Agenda items</span>
                      <strong>{session.agenda?.length || 0}</strong>
                    </article>
                  </div>

                  {session.prepNotes && session.prepNotes.length > 0 ? (
                    <div className="session-notes">
                      <strong>Prep notes</strong>
                      <ul>
                        {session.prepNotes.map((note) => <li key={note}>{note}</li>)}
                      </ul>
                    </div>
                  ) : null}
                </div>

                <div className="session-actions session-actions-column">
        
                {!session.isHost && !groups.some(
                  (group) =>
                    Number(group.id) === Number(session.groupId) &&
                    (group.isMember === true || group.isOwner === true)
                ) && !session.isEnrolled ? (

                  <a
                    href={`/groups/${session.groupId}`}
                    className="button button-secondary"
                  >
                    Join Study Group First
                  </a>
                ) : (
                  
                <button
                  className="button button-primary"
                  type="button"
                  disabled={
                    session.isHost === true ||
                    session.isEnrolled === true ||
                    enrollingSessionIds.includes(session.id) ||
                    enrolledSessionIds.includes(session.id) ||
                    session.status === 'Completed' ||
                    session.status === 'Full'
                  }
                  onClick={() => handleEnroll(session.id)}
                >
                  {session.isHost
                    ? 'Session Host'
                    : session.isEnrolled || enrolledSessionIds.includes(session.id)
                      ? 'Enrolled'
                      : enrollingSessionIds.includes(session.id)
                        ? 'Enrolling...'
                        : session.status === 'Completed' || session.status === 'Full'
                          ? 'Registration Closed'
                          : 'Enrol'}
                </button>

                )}


                  
                  {managedGroups.some(
                    (group) => Number(group.id) === Number(session.groupId)
                  ) && (
                    <>
                    <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => openAttendance(session.id)}
                  >
                    {attendanceSessionId === session.id
                      ? 'Close Attendance'
                      : 'Manage Attendance'}
                  </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => {
                          loadSessionIntoForm(session);
                          setShowSessionForm(true);
                        }}
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        className="button button-secondary action-danger"
                        onClick={() => deleteSession(session.id)}
                      >
                        Delete
                      </button>
                    </>
                  )}

                </div>
              </article>
))}
          </div>
        )}

{!loading && (
  <ListPagination
    totalItems={sessions.length}
    page={sessionPagination.page}
    pageSize={10}
    onPageChange={sessionPagination.setPage}
    label="sessions"
  />
)}
{attendanceSessionId !== null && (
  <section className="detail-panel">
    <div className="section-header">
      <h2>Session Attendance Register</h2>

      <button
        type="button"
        className="button button-secondary"
        onClick={() => setAttendanceSessionId(null)}
      >
        Close
      </button>
    </div>

    {attendanceLoading ? (
      <p>Loading enrolled students...</p>
    ) : (
      <>
        {attendanceError && (
          <p className="form-error" role="alert">
            {attendanceError}
          </p>
        )}

        {attendanceRows.length === 0 ? (
          <p>No enrolled students found.</p>
        ) : (
          <div className="member-list">
            {attendanceRows.map((student) => (
              <article
                key={student.userId}
                className="member-list-card"
              >
                <div>
                  <strong>{student.studentName}</strong>
                  <p>{student.email}</p>
                </div>

                <div>
                  <select
                    className="filter-select"
                    value={student.status || 'unmarked'}
                    disabled={savingAttendanceUserId !== null}
                    onChange={(event) =>
                      markAttendance(
                        attendanceSessionId,
                        Number(student.userId),
                        event.target.value as
                          'present' | 'absent' | 'late'
                      )
                    }
                  >
                    <option value="unmarked" disabled>
                      Not Marked
                    </option>
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="late">Late</option>
                  </select>
                </div>
              </article>
            ))}
          </div>
        )}
      </>
    )}
  </section>
)}


{attendanceSessionId !== null && (
  <section className="detail-panel">
    <div className="section-header">
      <h2>Session Attendance Register</h2>
      <button
        type="button"
        className="button button-secondary"
        onClick={() => setAttendanceSessionId(null)}
      >
        Close
      </button>
    </div>

    {attendanceLoading ? (
      <p>Loading enrolled students...</p>
    ) : (
      <>
        {attendanceError && (
          <p className="form-error" role="alert">
            {attendanceError}
          </p>
        )}

        {attendanceRows.length === 0 ? (
          <p>No enrolled students found.</p>
        ) : (
          <div className="member-list">
            {attendanceRows.map((student) => (
              <article key={student.userId} className="member-list-card">
                <div>
                  <strong>{student.studentName}</strong>
                  <p>{student.email}</p>
                </div>
                <select
                  className="filter-select"
                  value={student.status || 'unmarked'}
                  disabled={savingAttendanceUserId !== null}
                  onChange={(event) =>
                    markAttendance(
                      attendanceSessionId,
                      Number(student.userId),
                      event.target.value as 'present' | 'absent' | 'late'
                    )
                  }
                >
                  <option value="unmarked" disabled>Not Marked</option>
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="late">Late</option>
                </select>
              </article>
            ))}
          </div>
        )}
      </>
    )}
  </section>
)}

      </div>
    </section>
  );
}

export default Sessions;
