import React, { useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/auth';
import { CheckSquare, UserPlus, Activity, Clock, Sparkles } from 'lucide-react';
import ReCAPTCHA from 'react-google-recaptcha';

export default function Register() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleClientId, setGoogleClientId] = useState(null);
  const [recaptchaSiteKey, setRecaptchaSiteKey] = useState(null);
  const { register, loginWithGoogle, startDemo } = useAuth();
  const navigate = useNavigate();
  const recaptchaRef = useRef(null);

  React.useEffect(() => {
    // Fetch Google Client ID from backend
    const fetchConfig = async () => {
      try {
        const res = await fetch('/api/auth/config');
        if (res.ok) {
          const data = await res.json();
          setGoogleClientId(data.googleClientId);
          setRecaptchaSiteKey(data.recaptchaSiteKey);
        }
      } catch (err) {
        console.error('Failed to fetch authentication config:', err);
      }
    };
    fetchConfig();
  }, []);

  React.useEffect(() => {
    if (!googleClientId) return;

    let timer;
    let attempts = 0;
    const initGoogle = () => {
      if (!window.google) {
        if (attempts++ < 50) timer = setTimeout(initGoogle, 100);
        else setError('Google sign-in could not load.');
        return;
      }

      const handleCredentialResponse = async (response) => {
        setSubmitting(true);
        setError('');
        const res = await loginWithGoogle(response.credential);
        setSubmitting(false);
        if (res.success) {
          navigate('/');
        } else {
          setError(res.error || 'Google login failed');
        }
      };

      try {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: handleCredentialResponse,
        });

        const btnElem = document.getElementById('google-signin-button');
        if (btnElem) {
          window.google.accounts.id.renderButton(
            btnElem,
            { theme: 'filled_blue', size: 'large', width: '360' }
          );
        }

        window.google.accounts.id.prompt();
      } catch (err) {
        console.error('Error rendering Google Sign-In:', err);
      }
    };

    initGoogle();
    return () => clearTimeout(timer);
  }, [googleClientId, loginWithGoogle, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password || !confirmPassword) {
      setError('Please fill in all fields');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (!captchaToken) {
      setError(recaptchaSiteKey ? 'Please complete the reCAPTCHA verification' : 'Email sign-in is unavailable.');
      return;
    }
    setError('');
    setSubmitting(true);

    const res = await register(email, password, captchaToken);
    setSubmitting(false);

    if (res.success) {
      navigate('/');
    } else {
      setError(res.error || 'Registration failed');
      if (recaptchaRef.current) {
        recaptchaRef.current.reset();
      }
      setCaptchaToken(null);
    }
  };

  async function handleDemo() {
    setSubmitting(true);
    setError('');
    const result = await startDemo();
    setSubmitting(false);
    if (result.success) navigate('/');
    else setError(result.error);
  }

  return (
    <div className="split-container">
      {/* Left Column: Form */}
      <div className="form-side">
        <div className="auth-card">
          <div className="form-box">
            {/* Logo */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <CheckSquare size={26} color="#ffffff" />
              </div>
              <h1 style={{ fontSize: '24px', fontWeight: 700, marginTop: '8px' }}>Create account</h1>
              <p style={{ fontSize: '14px', color: 'var(--text-muted)' }}>Get started with your task dashboard</p>
            </div>

            {error && (
              <div style={{
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.2)',
                borderRadius: '8px',
                padding: '12px 16px',
                fontSize: '13px',
                color: '#fca5a5',
                lineHeight: 1.4
              }}>
                {error}
              </div>
            )}

            {/* 1. Google Sign-In Button */}
            <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
              {googleClientId && (
                <div style={{ colorScheme: 'light', width: '100%' }}>
                  <div id="google-signin-button" style={{ width: '100%', minHeight: '40px' }}></div>
                </div>
              )}
            </div>

            <button type="button" className="secondary-btn" onClick={handleDemo} disabled={submitting}>Try a demo account</button>

            {/* 2. Divider Line */}
            <div className="divider-container">
              <div className="divider-line"></div>
              <span className="divider-text">Or sign up with email</span>
              <div className="divider-line"></div>
            </div>

            {/* 3. Form Inputs */}
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="auth-email">Email Address</label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="auth-password">Password</label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Min. 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Confirm Password</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="form-input"
                  required
                />
              </div>

              {/* 4. reCAPTCHA */}
              <div className="recaptcha-container" style={{ colorScheme: 'light' }}>
                {recaptchaSiteKey && <ReCAPTCHA
                  ref={recaptchaRef}
                  sitekey={recaptchaSiteKey}
                  onChange={(token) => setCaptchaToken(token)}
                  onExpired={() => setCaptchaToken(null)}
                  theme="dark"
                />}
              </div>

              {/* 5. Submit Button */}
              <button
                type="submit"
                disabled={submitting}
                className="primary-btn"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  height: '46px',
                  marginTop: '8px'
                }}
              >
                <UserPlus size={18} />
                {submitting ? 'Creating account...' : 'Sign Up'}
              </button>
            </form>

            {/* 6. Terms disclaimer */}
            <p className="agreement-text">
              I agree to abide by MissionChecked's <Link to="#">Terms of Service</Link> and its <Link to="#">Privacy Policy</Link>
            </p>

            {/* 7. Link to login */}
            <div style={{
              textAlign: 'center',
              fontSize: '14px',
              color: 'var(--text-muted)',
              marginTop: '8px'
            }}>
              Already have an account?{' '}
              <Link to="/login" style={{ color: 'var(--primary-color)', textDecoration: 'none', fontWeight: 600 }}>
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Visual Graphics */}
      <div className="graphic-side">
        <div className="glowing-orb orb-primary"></div>
        <div className="glowing-orb orb-secondary"></div>
        
        <div className="glass-container">
          <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '18px 24px' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <Sparkles size={20} color="#ffffff" />
            </div>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: '#ffffff' }}>MissionChecked Workspace</h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '2px 0 0 0' }}>Manage tasks with AI-powered automation</p>
            </div>
          </div>

          <div className="glass-card">
            <div className="glass-card-title">
              <Activity size={16} color="var(--primary-color)" />
              Weekly Completion Rate
            </div>
            <div className="glass-card-body">
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
                <span style={{ fontSize: '28px', fontWeight: 800, color: 'var(--text-main)' }}>84%</span>
                <span style={{ fontSize: '12px', color: '#10b981', fontWeight: 600 }}>+4% this week</span>
              </div>
              <div style={{ width: '100%', height: '6px', backgroundColor: 'rgba(255, 255, 255, 0.05)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ width: '84%', height: '100%', backgroundColor: 'var(--primary-color)', borderRadius: '3px' }}></div>
              </div>
            </div>
          </div>

          <div className="glass-card">
            <div className="glass-card-title">
              <Clock size={16} color="var(--in-progress-color)" />
              Overdue Tasks
            </div>
            <div className="glass-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span>Database migration</span>
                <span style={{ color: 'var(--todo-color)', fontWeight: 600 }}>Overdue</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                <span>Email automation test</span>
                <span style={{ color: 'var(--in-progress-color)', fontWeight: 600 }}>Today</span>
              </div>
            </div>
          </div>

          <div className="glass-card">
            <div className="glass-card-title" style={{ color: '#a5b4fc' }}>
              <Sparkles size={16} color="var(--primary-color)" />
              AI Copilot Enabled
            </div>
            <div className="glass-card-body">
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                Prioritizing boards, generating subtasks checklists, and estimating effort sizes dynamically.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
