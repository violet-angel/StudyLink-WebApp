
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/apiClient';
import '../styles/PasswordRecoveryDesign.css';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');

    try {
      const response = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || 'Unable to send reset email.');
      }

      setMessage(data.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Request failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1>Forgot Password?</h1>
          <p className="auth-subtitle">
            Enter your registered email address to request a password
            reset link.
          </p>

          <form className="auth-form" onSubmit={submit}>
            <div className="form-group">
              <label htmlFor="recovery-email">Email address</label>
              <input
                id="recovery-email"
                className="form-input"
                type="email"
                autoComplete="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            
{message && (
  <div className="password-recovery-success" role="status">
    <span className="password-recovery-icon" aria-hidden="true">
      ✓
    </span>

    <div>
      <h3>Check Your Email</h3>
      <p>{message}</p>
      <p className="password-recovery-tip">
        Didn't receive an email? Check your spam folder or verify
        that you entered the correct email address.
      </p>
    </div>
  </div>
)}

            {error && <p className="auth-error" role="alert">{error}</p>}

            <button
              type="submit"
              className="button button-primary auth-button"
              disabled={busy}
            >
              {busy ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>

          <p className="auth-footer">
            <Link to="/login" className="auth-link">
              Back to Login
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
