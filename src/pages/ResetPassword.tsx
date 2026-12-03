
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/apiClient';

export default function ResetPassword() {
  const [token] = useState(() => {
    const fragment = window.location.hash.slice(1);
    return new URLSearchParams(fragment).get('token') || '';
  });

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    if (password.length < 8 || password.length > 128) {
      setError('Use a password between 8 and 128 characters.');
      return;
    }

    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);

    try {
      const response = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword: password })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Unable to reset password.');
      }

      setPassword('');
      setConfirm('');
      setSuccess(true);

      // Remove the one-time token from the visible URL.
      window.history.replaceState({}, '', '/reset-password');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Password reset failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1>Reset Password</h1>

          {success ? (
            <>
              <p role="status">
                Your password has been changed successfully.
              </p>
              <Link to="/login" className="button button-primary">
                Sign In
              </Link>
            </>
          ) : !token ? (
            <>
              <p className="auth-error">
                This reset link is missing or invalid.
              </p>
              <Link to="/forgot-password" className="auth-link">
                Request a new link
              </Link>
            </>
          ) : (
            <form className="auth-form" onSubmit={submit}>
              <div className="form-group">
                <label htmlFor="new-password">New Password</label>
                <input
                  id="new-password"
                  className="form-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="confirm-password">
                  Confirm New Password
                </label>
                <input
                  id="confirm-password"
                  className="form-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                />
              </div>

              <label>
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(e) => setShowPassword(e.target.checked)}
                />
                {' '}Show passwords
              </label>

              {error && (
                <p className="auth-error" role="alert">{error}</p>
              )}

              <button
                className="button button-primary auth-button"
                type="submit"
                disabled={busy}
              >
                {busy ? 'Updating...' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
