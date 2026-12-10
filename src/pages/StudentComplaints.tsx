
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../lib/apiClient';
import '../styles/StudentComplaintsDesign.css';

type Complaint = {
  id: number;
  category: string;
  subject: string;
  description: string;
  status: 'Pending' | 'In Progress' | 'Resolved';
  adminResponse: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

const categories = [
  'Technical Issue',
  'Account & Login',
  'Courses & Resources',
  'Study Groups & Sessions',
  'Messaging & Notifications',
  'Other'
];

const PAGE_SIZE = 6;

export default function StudentComplaints() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [category, setCategory] = useState(categories[0]);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadComplaints = useCallback(async () => {
    try {
      const response = await apiFetch('/api/student/complaints');
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load complaints.');
      }

      setComplaints(data.complaints || []);
      setError('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load complaints.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadComplaints();
  }, [loadComplaints]);

  async function submitComplaint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (subject.trim().length < 5 || description.trim().length < 10) {
      setError('Enter a subject and a detailed description.');
      return;
    }

    setSaving(true);

    try {
      const response = await apiFetch('/api/student/complaints', {
        method: 'POST',
        body: JSON.stringify({
          category,
          subject: subject.trim(),
          description: description.trim()
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Unable to submit complaint.');
      }

      setSubject('');
      setDescription('');
      setCategory(categories[0]);
      setSearch('');
      setStatusFilter('All');
      setPage(1);
      setSuccess('Your complaint has been submitted successfully.');

      await loadComplaints();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit complaint.'
      );
    } finally {
      setSaving(false);
    }
  }

  const filtered = complaints.filter((complaint) => {
    const matchesStatus =
      statusFilter === 'All' || complaint.status === statusFilter;

    const text = [
      complaint.subject,
      complaint.category,
      complaint.description
    ].join(' ').toLowerCase();

    return matchesStatus && text.includes(search.toLowerCase().trim());
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  return (
    <section className="workspace-page complaints-page">
      <div className="container workspace-stack">
        <header className="complaints-hero">
          <span className="complaints-eyebrow">STUDENT SUPPORT</span>
          <h1>Complaints & Support</h1>
          <p>
            Report a problem, track its progress and review responses
            from the StudyLink System Admin.
          </p>
        </header>

        <div className="complaints-layout">
          <section className="complaints-card">
            <h2>Submit a Complaint</h2>
            <p>Describe the issue so the administrator can assist you.</p>

            <form onSubmit={submitComplaint} className="complaints-form">
              <label htmlFor="complaint-category">Category</label>
              <select
                id="complaint-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <label htmlFor="complaint-subject">Subject</label>
              <input
                id="complaint-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Briefly describe your concern"
                minLength={5}
                maxLength={150}
                required
              />

              <label htmlFor="complaint-description">
                Complaint Description
              </label>
              <textarea
                id="complaint-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain the problem and what happened..."
                minLength={10}
                maxLength={3000}
                rows={5}
                required
              />

              <span className="complaints-character-count">
                {description.length}/3000 characters
              </span>

              <button
                type="submit"
                className="button button-primary"
                disabled={saving}
              >
                {saving ? 'Submitting...' : 'Submit Complaint'}
              </button>
            </form>

            {success && (
              <p className="complaints-success" role="status">{success}</p>
            )}

            {error && (
              <p className="complaints-error" role="alert">{error}</p>
            )}
          </section>

          <section className="complaints-card complaints-history">
            <div className="complaints-history-heading">
              <div>
                <h2>My Complaints</h2>
                <p>Only you and System Admin can access your complaints.</p>
              </div>

              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  setLoading(true);
                  void loadComplaints();
                }}
              >
                Refresh
              </button>
            </div>

            <div className="complaints-filters">
              <input
                type="search"
                placeholder="Search my complaints..."
                aria-label="Search complaints"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />

              <select
                aria-label="Filter complaint status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                {['All', 'Pending', 'In Progress', 'Resolved'].map(
                  (item) => <option key={item}>{item}</option>
                )}
              </select>
            </div>

            {loading ? (
              <p className="complaints-empty">Loading complaints...</p>
            ) : visible.length === 0 ? (
              <p className="complaints-empty">
                {complaints.length === 0
                  ? 'No complaints submitted yet.'
                  : 'No complaints match your filters.'}
              </p>
            ) : (
              <div className="complaints-list">
                {visible.map((complaint) => (
                  <article className="complaint-item" key={complaint.id}>
                    <div className="complaint-item-top">
                      <div>
                        <span className="complaint-reference">
                          Complaint #{complaint.id}
                        </span>
                        <h3>{complaint.subject}</h3>
                      </div>

                      <span
                        className={`complaint-status status-${
                          complaint.status.toLowerCase().replace(/ /g, '-')
                        }`}
                      >
                        {complaint.status}
                      </span>
                    </div>

                    <span className="complaint-category">
                      {complaint.category}
                    </span>

                    <p className="complaint-description">
                      {complaint.description}
                    </p>

                    {complaint.adminResponse && (
                      <div className="complaint-admin-response">
                        <strong>System Admin Response</strong>
                        <p>{complaint.adminResponse}</p>
                      </div>
                    )}

                    <span className="complaint-date">
                      Submitted: {new Date(complaint.createdAt).toLocaleString()}
                    </span>
                  </article>
                ))}
              </div>
            )}

            {filtered.length > PAGE_SIZE && (
              <div className="complaints-pagination">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>

                <span>Page {page} of {totalPages}</span>

                <button
                  type="button"
                  className="button button-secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
