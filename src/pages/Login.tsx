import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { apiFetch } from '../lib/apiClient';
import '../styles/GoogleSignInDesign.css';
import { getStoredUser, setStoredAuth } from '../lib/session';
type LoginProps = {
  onAuthSuccess: () => void;
};

function Login({ onAuthSuccess }: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [invalidFields, setInvalidFields] = useState<{ email?: boolean; password?: boolean }>({});
  const navigate = useNavigate();
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleLinkCredential, setGoogleLinkCredential] = useState('');

  useEffect(() => {
    if (getStoredUser()) {
      navigate('/dashboard');
    }
  }, [navigate]);


/* GOOGLE SIGN-IN */

const finishGoogleSignIn = useCallback(
  async (credential: string, existingPassword?: string) => {
    setGoogleBusy(true);
    setError('');

    try {
      const response = await apiFetch('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          credential,
          ...(existingPassword ? { existingPassword } : {})
        })
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (
          response.status === 409 &&
          result.code === 'LINK_PASSWORD_REQUIRED'
        ) {
          setGoogleLinkCredential(credential);
          setError(result.message);
          return;
        }

        throw new Error(
          result.message || 'Google sign-in failed.'
        );
      }

      setGoogleLinkCredential('');
      setStoredAuth(result.user, result.token);
      onAuthSuccess();
      navigate('/dashboard');

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in with Google.'
      );
    } finally {
      setGoogleBusy(false);
    }
  },
  [navigate, onAuthSuccess]
);

useEffect(() => {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const container = googleButtonRef.current;

  if (!clientId || !container) return;

  let cancelled = false;

  type GoogleIdentity = {
    accounts: {
      id: {
        initialize: (config: {
          client_id: string;
          callback: (response: { credential: string }) => void;
        }) => void;
        renderButton: (
          element: HTMLElement,
          options: Record<string, string>
        ) => void;
      };
    };
  };

  const getGoogle = () =>
    (window as Window & { google?: GoogleIdentity }).google;

  const renderGoogleButton = () => {
    if (cancelled || !getGoogle() || !container) return;

    const google = getGoogle()!;
    container.replaceChildren();

    google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response.credential) {
          void finishGoogleSignIn(response.credential);
        }
      }
    });

    google.accounts.id.renderButton(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width: '300'
    });
  };

  if (getGoogle()) {
    renderGoogleButton();
    return () => {
      cancelled = true;
    };
  }

  const scriptId = 'studylink-google-identity-script';

  let script = document.getElementById(
    scriptId
  ) as HTMLScriptElement | null;

  if (!script) {
    script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    document.head.appendChild(script);
  }

  script.addEventListener('load', renderGoogleButton);

  return () => {
    cancelled = true;
    script?.removeEventListener('load', renderGoogleButton);
  };
}, [finishGoogleSignIn]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setInvalidFields({});

    try {
      const response = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });

      if (!response.ok) {
        const data = await response.json();
        const message = data.message || 'Login failed';
        setError(message);
        if (response.status === 401) {
          setInvalidFields({ email: true, password: true });
        } else if (response.status === 400) {
          setInvalidFields({ email: !email.trim(), password: !password });
        }
        return;
      }

      const data = await response.json();
      setStoredAuth(data.user, data.token);
      onAuthSuccess();
      navigate('/dashboard');
    } catch (err) {
      setError('Unable to connect to the backend.');
    }
  };

  return (
    <section className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1>Welcome back</h1>
          <p className="auth-subtitle">Sign in to continue to StudyLink</p>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label>Email</label>
              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (invalidFields.email) {
                    setInvalidFields((current) => ({ ...current, email: false }));
                  }
                }}
                className={`form-input ${invalidFields.email ? 'input-invalid' : ''}`}
                required
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              
<div className="password-field">
  <input
    type={showPassword ? 'text' : 'password'}
    placeholder="Enter your password"
    value={password}
    onChange={(e) => {
      setPassword(e.target.value);
      if (invalidFields.password) {
        setInvalidFields((current) => ({
          ...current,
          password: false
        }));
      }
    }}
    className={`form-input ${
      invalidFields.password ? 'input-invalid' : ''
    }`}
    autoComplete="current-password"
    required
  />
  <button
    type="button"
    className="password-toggle"
    onClick={() => setShowPassword((previous) => !previous)}
    aria-label={showPassword ? 'Hide password' : 'Show password'}
    aria-pressed={showPassword}
  >
    {showPassword ? 'Hide' : 'Show'}
  </button>
</div>
              <Link to="/forgot-password" className="auth-link">
                Forgot Password?
              </Link>
            </div>

            {error ? <p className="auth-error">{error}</p> : null}

            <button type="submit" className="button button-primary auth-button">Sign in</button>
          </form>

          
<div className="google-login-section">
  <div className="google-login-divider">
    <span>OR</span>
  </div>

  <div
    ref={googleButtonRef}
    className="google-signin-button"
  />

  {!import.meta.env.VITE_GOOGLE_CLIENT_ID && (
    <p className="auth-error">
      Google Sign-In is not configured.
    </p>
  )}

  {googleLinkCredential && (
    <div className="google-link-panel">
      <p>
        To link this Google account, enter your existing
        StudyLink password above.
      </p>

      <button
        type="button"
        className="button button-primary"
        disabled={googleBusy || !password}
        onClick={() =>
          void finishGoogleSignIn(
            googleLinkCredential,
            password
          )
        }
      >
        {googleBusy
          ? 'Linking account...'
          : 'Link Google & Sign In'}
      </button>
    </div>
  )}

  {googleBusy && (
    <p role="status">Verifying Google account...</p>
  )}
</div>

          <p className="auth-footer">
            New to StudyLink? <Link to="/signup" className="auth-link">Create an account</Link>
          </p>
        </div>
      </div>
    </section>
  );
}

export default Login;
