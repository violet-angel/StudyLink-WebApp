
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import '../styles/AdminComplaintsDesign.css';

type Status = 'Pending' | 'In Progress' | 'Resolved';

type Complaint = {
  id: number;
  studentName: string;
  studentEmail: string;
  category: string;
  subject: string;
  description: string;
  status: Status;
  adminResponse: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

type Summary = {
  total: number;
  pending: number;
  inProgress: number;
  resolved: number;
};

type Draft = {
  status: Status;
  adminResponse: string;
};

const statuses: Status[] = ['Pending', 'In Progress', 'Resolved'];

export default function AdminComplaints() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError('');

      try {
        const params = new URLSearchParams({
          page: String(page),
          search: search.trim(),
          status: statusFilter
        });

        const [summaryRes, listRes] = await Promise.all([
          apiFetch('/api/admin/complaints/summary', {
            signal: controller.signal
          }),
          apiFetch(`/api/admin/complaints?${params}`, {
            signal: controller.signal
          })
        ]);

        const summaryData = await summaryRes.json();
        const listData = await listRes.json();

        if (!summaryRes.ok || !listRes.ok) {
          throw new Error(
            listData.message ||
            summaryData.message ||
            'Unable to load complaints.'
          );
        }

        if (controller.signal.aborted) return;

        const items: Complaint[] = listData.complaints || [];

        setSummary(summaryData.summary);
        setComplaints(items);
        setTotal(Number(listData.total) || 0);
        setTotalPages(Math.max(1, Number(listData.totalPages) || 1));

        setDrafts(
            Object.fromEntries(
                items.map((item) => [
                item.id,
                {
                    status: item.status,
                    adminResponse: ''
                }
                ])
            ) as Record<number, Draft>
        );
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load complaints.'
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [page, search, statusFilter, refresh]);

  function updateDraft(id: number, changes: Partial<Draft>) {
    setDrafts((previous) => ({
      ...previous,
      [id]: {
        ...previous[id],
        ...changes
      }
    }));
    setNotice('');
  }

  async function saveComplaint(item: Complaint) {
    const draft = drafts[item.id];

    if (!draft) return;

    if (draft.status === 'Resolved' && !draft.adminResponse.trim()) {
      setError('Provide an admin response before resolving a complaint.');
      return;
    }

    setSavingId(item.id);
    setError('');
    setNotice('');

    try {
      const response = await apiFetch(
        `/api/admin/complaints/${item.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
  status: draft.status,
  adminResponse:
    draft.adminResponse.trim() ||
    item.adminResponse ||
    ''
})
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Unable to update complaint.');
      }

      setDrafts((previous) => ({
        ...previous,
        [item.id]: {
            status: result.complaint.status,
            adminResponse: ''
        }
      }));

      setNotice(
  result.notified === true
    ? `Complaint #${item.id} updated. Student notification created.`
    : `Complaint #${item.id} saved, but no notification was created.`
);
      setRefresh((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save complaint.'
      );
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="admin-complaints-panel" id="admin-complaints">
      <header className="admin-complaints-header">
        <div>
          <span className="admin-complaints-eyebrow">
            STUDENT SUPPORT MANAGEMENT
          </span>
          <h2>Complaints Management</h2>
          <p>Review student concerns, respond and track resolutions.</p>
        </div>

        <button
          type="button"
          className="button button-secondary"
          onClick={() => {
            setNotice('');
            setRefresh((value) => value + 1);
          }}
          disabled={loading}
        >
          Refresh
        </button>
      </header>

      {summary && (
        <div className="admin-complaints-stats">
          {[
            ['Total', summary.total],
            ['Pending', summary.pending],
            ['In Progress', summary.inProgress],
            ['Resolved', summary.resolved]
          ].map(([label, value]) => (
            <div key={String(label)}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}

      <div className="admin-complaints-filters">
        <input
          type="search"
          aria-label="Search complaints"
          placeholder="Search student, email or subject..."
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />

        <select
          aria-label="Filter complaints by status"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
        >
          {['All', ...statuses].map((status) => (
            <option value={status} key={status}>
              {status === 'All' ? 'All Statuses' : status}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="admin-complaints-error" role="alert">{error}</p>
      )}

      {notice && (
        <p className="admin-complaints-success" role="status">
          {notice}
        </p>
      )}

      {loading ? (
        <p className="admin-complaints-empty">Loading complaints...</p>
      ) : complaints.length === 0 ? (
        <p className="admin-complaints-empty">
          No complaints match the selected filters.
        </p>
      ) : (
        <div className="admin-complaints-list">
          {complaints.map((item) => {
            const draft = drafts[item.id] || {
              status: item.status,
              adminResponse: item.adminResponse || ''
            };

            const isUnchanged =
  draft.status === item.status &&
  (
    !draft.adminResponse.trim() ||
    draft.adminResponse.trim() ===
      (item.adminResponse || '').trim()
  );

            return (
              <article className="admin-complaint-item" key={item.id}>
                <div className="admin-complaint-top">
                  <div>
                    <span className="admin-complaint-ref">
                      Complaint #{item.id} · {item.category}
                    </span>
                    <h3>{item.subject}</h3>
                    <p className="admin-complaint-student">
                      {item.studentName} · {item.studentEmail}
                    </p>
                  </div>

                  <span className={`admin-complaint-badge badge-${
                    item.status.toLowerCase().replace(/ /g, '-')
                  }`}>
                    {item.status}
                  </span>
                </div>

                <p className="admin-complaint-description">
                  {item.description}
                </p>

                <div className="admin-complaint-fields">
                    {item.adminResponse && (
                        <div className="complaint-admin-response">
                            <strong>Previous Admin Response</strong>
                            <p>{item.adminResponse}</p>
                        </div>
                )}
                  <div>
                    <label htmlFor={`complaint-status-${item.id}`}>
                      Complaint Status
                    </label>
                    <select
                      id={`complaint-status-${item.id}`}
                      value={draft.status}
                      onChange={(event) =>
                        updateDraft(item.id, {
                          status: event.target.value as Status
                        })
                      }
                    >
                      {statuses.map((status) => (
                        <option value={status} key={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`complaint-response-${item.id}`}>
                      Response to Student
                    </label>
                    <textarea
                      id={`complaint-response-${item.id}`}
                      rows={3}
                      maxLength={3000}
                      value={draft.adminResponse}
                      placeholder="Write your response to the student..."
                      onChange={(event) =>
                        updateDraft(item.id, {
                          adminResponse: event.target.value
                        })
                      }
                    />
                  </div>
                </div>

                <div className="admin-complaint-footer">
                  <span>
                    Submitted: {new Date(item.createdAt).toLocaleString()}
                  </span>

                  <button
                    type="button"
                    className="button button-primary"
                    disabled={savingId !== null || isUnchanged}
                    onClick={() => void saveComplaint(item)}
                  >
                    {savingId === item.id ? 'Saving...' : 'Save Response'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && total > 0 && (
        <div className="admin-complaints-pagination">
          <span>
            Page {page} of {totalPages} · {total} complaints
          </span>
          <div>
            <button
              type="button"
              className="button button-secondary"
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
