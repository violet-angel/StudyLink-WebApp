
import { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';
import { apiFetch } from '../lib/apiClient';
import '../styles/AdminRatingsDesign.css';

type RatingItem = {
  id: number;
  studentId: number;
  studentName: string;
  studentEmail: string;
  rating: number;
  feedback: string;
  createdAt: string;
  updatedAt: string;
};

type RatingSummary = {
  totalRatings: number;
  averageRating: number | null;
  distribution: Record<string, number>;
};

type RatingsResponse = {
  ratings: RatingItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type TrendPoint = {
  label: string;
  ratings: number;
  averageRating: number | null;
};

export default function AdminRatings() {
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [ratings, setRatings] = useState<RatingItem[]>([]);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  // Search after typing stops, without needing Enter.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [search]);

  const loadRatings = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        page: String(page),
        search: debouncedSearch
      });

      const [summaryResponse, ratingsResponse, trendResponse] =
        await Promise.all([
          apiFetch('/api/admin/ratings/summary'),
          apiFetch(`/api/admin/ratings?${params.toString()}`),
          apiFetch('/api/admin/ratings/trend')
        ]);

      if (
        !summaryResponse.ok ||
        !ratingsResponse.ok ||
        !trendResponse.ok
      ) {
        throw new Error('Unable to load student ratings.');
      }

      const summaryResult = await summaryResponse.json();
      const ratingsResult: RatingsResponse =
        await ratingsResponse.json();
      const trendResult = await trendResponse.json();

      setSummary(summaryResult.summary);
      setRatings(ratingsResult.ratings || []);
      setTotal(Number(ratingsResult.total) || 0);
      setTotalPages(Math.max(1, ratingsResult.totalPages || 1));
      setTrend(trendResult.trends || []);

      if (page > ratingsResult.totalPages) {
        setPage(Math.max(1, ratingsResult.totalPages));
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load ratings.'
      );
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    void loadRatings();
  }, [loadRatings, refreshKey]);

  const pageSize = 10;
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <section className="admin-ratings-panel" id="admin-ratings">
      <header className="admin-ratings-header">
        <div>
          <span className="admin-ratings-eyebrow">
            STUDENT EXPERIENCE
          </span>
          <h2>Student Ratings & Feedback</h2>
          <p>
            Private feedback visible only to System Admin.
          </p>
        </div>

        <button
          type="button"
          className="button button-secondary"
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loading}
        >
          Refresh Ratings
        </button>
      </header>

      {error && (
        <div role="alert" className="admin-ratings-error">
          {error}
          <button
            type="button"
            onClick={() => setRefreshKey((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {loading && (
        <p role="status" className="admin-ratings-loading">
          Loading student ratings...
        </p>
      )}

      {summary && (
        <>
          <div className="admin-ratings-stats">
            <div>
              <span>Average Rating</span>
              <strong>
                {summary.averageRating === null
                  ? '—'
                  : summary.averageRating.toFixed(2)}
                <small> / 5</small>
              </strong>
            </div>

            <div>
              <span>Total Ratings</span>
              <strong>{summary.totalRatings}</strong>
            </div>

            <div>
              <span>Five-Star Ratings</span>
              <strong>{summary.distribution['5'] ?? 0}</strong>
            </div>
          </div>

          <div className="admin-ratings-analytics">
            <div className="admin-ratings-chart">
              <h3>Weekly Rating Activity</h3>
              <p>Ratings submitted or updated in the last eight weeks</p>

              <div className="admin-ratings-chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend}>
                    <CartesianGrid
                      stroke="#e2e8f0"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10 }}
                    />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="ratings"
                      name="Ratings"
                      stroke="#2563eb"
                      strokeWidth={3}
                      strokeLinecap="round"
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="admin-ratings-distribution">
              <h3>Rating Distribution</h3>

              {[5, 4, 3, 2, 1].map((stars) => {
                const count =
                  summary.distribution[String(stars)] ?? 0;

                const percentage = summary.totalRatings
                  ? (count / summary.totalRatings) * 100
                  : 0;

                return (
                  <div key={stars} className="admin-rating-band">
                    <span>{stars} ★</span>
                    <div className="admin-rating-track">
                      <div
                        className="admin-rating-fill"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <strong>{count}</strong>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      <div className="admin-ratings-feedback">
        <div className="admin-ratings-feedback-heading">
          <h3>Student Feedback</h3>

          <input
            type="search"
            aria-label="Search student ratings"
            placeholder="Search student name or email..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {!loading && ratings.length === 0 ? (
          <p className="admin-ratings-empty">
            {debouncedSearch
              ? 'No ratings match your search.'
              : 'No student ratings have been submitted yet.'}
          </p>
        ) : (
          <div className="admin-ratings-feedback-list">
            {ratings.map((item) => (
              <article
                className="admin-rating-feedback-card"
                key={item.id}
              >
                <div className="admin-rating-student">
                  <div>
                    <strong>{item.studentName}</strong>
                    <span>{item.studentEmail}</span>
                  </div>

                  <span
                    className="admin-rating-stars"
                    aria-label={`${item.rating} out of 5 stars`}
                  >
                    {'★'.repeat(item.rating)}
                    {'☆'.repeat(5 - item.rating)}
                  </span>
                </div>

                <p>
                  {item.feedback.trim()
                    ? item.feedback
                    : 'No written feedback provided.'}
                </p>

                <time dateTime={item.updatedAt}>
                  {new Date(item.updatedAt).toLocaleString()}
                </time>
              </article>
            ))}
          </div>
        )}

        {!loading && total > 0 && (
          <nav
            className="admin-ratings-pagination"
            aria-label="Student ratings pages"
          >
            <span>
              Showing {start}–{end} of {total} ratings
            </span>

            <div>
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
          </nav>
        )}
      </div>
    </section>
  );
}
