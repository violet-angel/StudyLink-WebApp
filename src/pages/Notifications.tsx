
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/apiClient';
import '../styles/NotificationsDesign.css';

type Notice = {
  id: number;
  kind: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt: string | null;
};

type Filter = 'all' | 'unread' | 'read';

type HistoryResponse = {
  notifications: Notice[];
  counts: {
    total: number;
    unread: number;
    read: number;
  };
  page: number;
  pageSize: number;
  totalPages: number;
  matching: number;
};

const emptyCounts = { total: 0, unread: 0, read: 0 };

function dateLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Other dates';

  const today = new Date();
  const todayStart = new Date(
    today.getFullYear(), today.getMonth(), today.getDate()
  );
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);

  if (date >= todayStart) return 'Today';
  if (date >= yesterdayStart) return 'Yesterday';

  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

function safeNotificationHref(href: string) {
  // Only allow links within StudyLink.
  if (!href || !href.startsWith('/') || href.startsWith('//')) {
    return '/dashboard';
  }
  return href;
}

export default function Notifications() {
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await apiFetch(
        `/api/student/notifications/history?filter=${filter}&page=${page}`
      );

      if (!response.ok) {
        throw new Error('Unable to load notifications.');
      }

      const result: HistoryResponse = await response.json();
      setData(result);

      if (page > result.totalPages) {
        setPage(result.totalPages);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load notifications.'
      );
    } finally {
      setLoading(false);
    }
  }, [filter, page]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const changeFilter = (next: Filter) => {
    setFilter(next);
    setPage(1);
  };

  const markRead = async (notice: Notice) => {
    if (notice.readAt) return;

    try {
      const response = await apiFetch(
        `/api/student/notifications/${notice.id}/read`,
        { method: 'PATCH' }
      );

      if (!response.ok) {
        throw new Error('Unable to mark notification as read.');
      }

      await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Update failed.'
      );
    }
  };

  const markAllRead = async () => {
    if (!data?.counts.unread || busy) return;

    setBusy(true);
    setError('');
    window.dispatchEvent(
      new Event('studylink:notifications-changed')
    );

    try {
      const response = await apiFetch(
        '/api/student/notifications/read-all',
        { method: 'PATCH' }
      );

      if (!response.ok) {
        throw new Error('Unable to mark all notifications as read.');
      }

      if (filter === 'all' && page === 1) {
        window.dispatchEvent(
          new Event('studylink:notifications-changed')
        );
        await refresh();
        } else {
        setFilter('all');
        setPage(1);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Update failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const notices = data?.notifications || [];
  const counts = data?.counts || emptyCounts;

  const groups: { label: string; items: Notice[] }[] = [];

  for (const notice of notices) {
    const label = dateLabel(notice.createdAt);
    const previous = groups[groups.length - 1];

    if (previous?.label === label) {
      previous.items.push(notice);
    } else {
      groups.push({ label, items: [notice] });
    }
  }

  return (
    <section className="workspace-page notification-center">
      <div className="notification-center-container">
        <header className="notification-center-header">
          <div>
            <p className="notification-eyebrow">StudyLink Updates</p>
            <h1>Notification Center</h1>
            <p>
              Review new activity, study-group updates,
              sessions and shared resources.
            </p>
          </div>

          <button
            type="button"
            className="button button-primary"
            disabled={busy || counts.unread === 0}
            onClick={() => void markAllRead()}
          >
            {busy ? 'Updating...' : 'Mark All as Read'}
          </button>
        </header>

        <div className="notification-summary">
          <div>
            <span>Total Notifications</span>
            <strong>{counts.total}</strong>
          </div>
          <div>
            <span>Unread</span>
            <strong>{counts.unread}</strong>
          </div>
          <div>
            <span>Read</span>
            <strong>{counts.read}</strong>
          </div>
        </div>

        <div className="notification-tabs" role="group"
             aria-label="Filter notifications">
          {([
            ['all', 'All', counts.total],
            ['unread', 'Unread', counts.unread],
            ['read', 'Read', counts.read]
          ] as const).map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? 'active' : ''}
              aria-pressed={filter === value}
              onClick={() => changeFilter(value)}
            >
              {label} <span>{count}</span>
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="notification-error">
            {error}
            <button type="button" onClick={() => void refresh()}>
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <p className="notification-empty" role="status">
            Loading notifications...
          </p>
        ) : notices.length === 0 ? (
          <p className="notification-empty">
            {filter === 'unread'
              ? 'You have no unread notifications.'
              : filter === 'read'
              ? 'No read notifications yet.'
              : 'No notifications yet.'}
          </p>
        ) : (
          <div className="notification-history">
            {groups.map((group, index) => (
              <section key={`${group.label}-${index}`}>
                <h2 className="notification-date-heading">
                  {group.label}
                </h2>

                {group.items.map((notice) => (
                  <article
                    key={notice.id}
                    className={`notification-history-item ${
                      notice.readAt ? 'is-read' : 'is-unread'
                    }`}
                  >
                    <div className="notification-history-icon"
                         aria-hidden="true">
                      {notice.readAt ? '✓' : '●'}
                    </div>

                    <div className="notification-history-body">
                      <Link
                        to={safeNotificationHref(notice.href)}
                        onClick={() => void markRead(notice)}
                      >
                        {notice.title}
                      </Link>

                      <p>{notice.body}</p>

                      <time dateTime={notice.createdAt}>
                        {new Date(
                          notice.createdAt
                        ).toLocaleString()}
                      </time>
                    </div>

                    {!notice.readAt && (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => void markRead(notice)}
                      >
                        Mark Read
                      </button>
                    )}
                  </article>
                ))}
              </section>
            ))}
          </div>
        )}

        {!loading && data && data.matching > 0 && (
          <nav className="notification-pager"
               aria-label="Notification pages">
            <span>
              Showing{' '}
              {(data.page - 1) * data.pageSize + 1}
              {'–'}
              {Math.min(
                data.page * data.pageSize,
                data.matching
              )} of {data.matching}
            </span>

            <div>
              <button
                type="button"
                className="button button-secondary"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                Previous
              </button>

              <span>
                Page {data.page} of {data.totalPages}
              </span>

              <button
                type="button"
                className="button button-secondary"
                disabled={page >= data.totalPages}
                onClick={() => setPage(p => p + 1)}
              >
                Next
              </button>
            </div>
          </nav>
        )}

        <Link to="/dashboard" className="notification-back-link">
          Back to Dashboard
        </Link>
      </div>
    </section>
  );
}
