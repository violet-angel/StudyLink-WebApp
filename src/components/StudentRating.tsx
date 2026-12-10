
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../lib/apiClient';
import '../styles/StudentRatingDesign.css';

type RatingRecord = {
  id: number;
  rating: number;
  feedback: string;
  updatedAt: string;
};

export default function StudentRating() {
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [existingRating, setExistingRating] =
    useState<RatingRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadRating() {
      try {
        const response = await apiFetch('/api/student/my-rating');

        if (!response.ok) {
          throw new Error('Unable to load your rating.');
        }

        const data = await response.json();

        if (!active) return;

        const record = data.rating ?? null;

        setExistingRating(record);
        setRating(record?.rating ?? 0);
        setFeedback(record?.feedback ?? '');
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load rating.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadRating();

    return () => {
      active = false;
    };
  }, []);

  async function saveRating(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setError('');

    if (rating < 1 || rating > 5) {
      setError('Please select a rating.');
      return;
    }

    setSaving(true);

    try {
      const response = await apiFetch('/api/student/my-rating', {
        method: 'PUT',
        body: JSON.stringify({
          rating,
          feedback: feedback.trim()
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Unable to save rating.');
      }

      setExistingRating(data.rating);
      setMessage('Thank you. Your feedback has been submitted.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save rating.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="student-rating-card" aria-labelledby="rating-title">
      <div className="student-rating-heading">
        <div>
          <span className="student-rating-eyebrow">STUDYLINK FEEDBACK</span>
          <h2 id="rating-title">Rate Your Experience</h2>
          <p>
            Help us improve StudyLink. Your rating and feedback
            are visible only to System Admin.
          </p>
        </div>
      </div>

      {loading ? (
        <p role="status">Loading your rating...</p>
      ) : (
        <form onSubmit={saveRating}>
          <label className="student-rating-label">
            How would you rate StudyLink?
          </label>

          <div
            className="student-rating-stars"
            role="group"
            aria-label="Rate StudyLink from one to five stars"
          >
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                className={star <= rating ? 'selected' : ''}
                aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                aria-pressed={rating === star}
                onClick={() => {
                  setRating(star);
                  setMessage('');
                }}
              >
                ★
              </button>
            ))}
          </div>

          <span className="student-rating-selection">
            {rating === 0
              ? 'Select your rating'
              : `${rating} out of 5 stars`}
          </span>

          <label htmlFor="student-rating-feedback">
            Additional feedback (optional)
          </label>

          <textarea
            id="student-rating-feedback"
            value={feedback}
            onChange={(event) => {
              setFeedback(event.target.value);
              setMessage('');
            }}
            placeholder="Tell us what you like or what we can improve..."
            maxLength={1000}
            rows={3}
          />

          <div className="student-rating-footer">
            <span>{feedback.length}/1000 characters</span>
            <button
              type="submit"
              className="button button-primary"
              disabled={saving || rating === 0}
            >
              {saving
                ? 'Saving...'
                : existingRating
                  ? 'Update Rating'
                  : 'Submit Rating'}
            </button>
          </div>

          {message && (
            <p className="student-rating-success" role="status">
              {message}
            </p>
          )}

          {error && (
            <p className="student-rating-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
