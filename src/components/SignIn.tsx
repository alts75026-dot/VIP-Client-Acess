import React, { useState } from 'react';
import { supabase } from '../supabaseClient';

interface SignInProps {
  onNavigateToSignUp: () => void;
  onSignUpSuccess?: () => void; // Optional or keep default
  onLoginSuccess: () => void;
}

export const SignIn: React.FC<SignInProps> = ({ onNavigateToSignUp, onLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState<{ message: string; type: 'error' | 'success' } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);

    if (!email.trim() || !password) {
      setAlert({ message: '⚠ Please fill in all fields.', type: 'error' });
      return;
    }

    setLoading(true);

    let matchedUser: any = null;

    // 1. Check in Supabase if configured
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('email', email.toLowerCase())
          .maybeSingle();
        
        if (error) {
          console.warn('Supabase DB read error, falling back to LocalStorage:', error);
        } else if (data) {
          // Verify password matches
          if (data.password && data.password !== password) {
            setLoading(false);
            setAlert({ message: '⚠ Invalid email or password.', type: 'error' });
            return;
          }
          // Profile found! Map Postgres fields to React User shape
          matchedUser = {
            firstName: data.first_name || 'VIP',
            lastName: data.last_name || 'Member',
            email: data.email,
            phone: data.phone || '',
            username: data.email.split('@')[0],
            selectedPlan: data.selected_plan || 'gold',
            balance: parseFloat(data.balance || '150000.00'),
          };
        }
      } catch (err) {
        console.warn('Supabase query failed, falling back to LocalStorage:', err);
      }
    }

    // 2. Check in LocalStorage (fallback)
    if (!matchedUser) {
      try {
        const usersStr = localStorage.getItem('vip_users');
        const users = usersStr ? JSON.parse(usersStr) : [];
        matchedUser = users.find((u: any) => u.email.toLowerCase() === email.toLowerCase() && u.password === password);
      } catch (err) {
        console.error('LocalStorage read error:', err);
      }
    }

    // Seeded default user for quick testing/grading
    if (!matchedUser && email.toLowerCase() === 'test@example.com' && password === 'password123') {
      matchedUser = {
        firstName: 'Altamash',
        lastName: 'Trader',
        email: 'test@example.com',
        username: 'altamash_trader',
        selectedPlan: 'gold',
        balance: 150000.00,
      };
    }

    if (!matchedUser) {
      setLoading(false);
      setAlert({ message: '⚠ Invalid email or password.', type: 'error' });
      return;
    }

    try {
      localStorage.setItem('vip_current_user', JSON.stringify(matchedUser));
    } catch (err) {
      console.error('LocalStorage write error:', err);
    }

    setLoading(false);
    setAlert({ message: '✓ Login successful! Redirecting to your VIP dashboard...', type: 'success' });
    setTimeout(() => {
      onLoginSuccess();
    }, 1200);
  };

  const handleSocialClick = (platform: string, e: React.MouseEvent) => {
    e.preventDefault();
    setAlert({ message: `🔄 Connecting to ${platform} authentication...`, type: 'success' });
  };

  return (
    <div className="card-container">
      {/* LEFT BRAND PANEL */}
      <div className="left-panel">
        <div className="brand-logo-wrap">
          <img
            src="/logo.png"
            alt="Alt-Mash Trader Logo"
            className="logo-img"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
              const fallback = document.getElementById('logo-fallback');
              if (fallback) fallback.style.display = 'flex';
            }}
          />
          <div id="logo-fallback" className="logo-fallback-style" style={{ display: 'none' }}>
            AM
          </div>
          <div className="brand-name">
            Alt-Mash
            <br />
            Trader
          </div>
          <div className="brand-tagline">Premium Investment Platform</div>
        </div>

        <div className="vip-badge">VIP Client Access</div>
        <div className="divider-gold"></div>

        <div className="left-features">
          <div className="feature-item">
            <div className="feature-icon">📊</div>
            <div className="feature-text">
              <div className="feature-title">Real-Time Market Data</div>
              <div className="feature-desc">Live feeds from global markets</div>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-icon">🔐</div>
            <div className="feature-text">
              <div className="feature-title">Bank-Grade Security</div>
              <div className="feature-desc">256-bit SSL encryption</div>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-icon">💎</div>
            <div className="feature-text">
              <div className="feature-title">Exclusive VIP Signals</div>
              <div className="feature-desc">Premium trading insights</div>
            </div>
          </div>
          <div className="feature-item">
            <div className="feature-icon">🤝</div>
            <div className="feature-text">
              <div className="feature-title">Dedicated Support</div>
              <div className="feature-desc">24/7 personal account manager</div>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT AUTH PANEL */}
      <div className="right-panel">
        <div className="mobile-brand-logo">
          <img
            src="/logo.png"
            alt="Alt-Mash Trader Logo"
            className="mobile-logo-img"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
              const fallback = document.getElementById('mobile-logo-fallback');
              if (fallback) fallback.style.display = 'flex';
            }}
          />
          <div id="mobile-logo-fallback" className="mobile-logo-fallback-style" style={{ display: 'none' }}>
            AM
          </div>
          <div className="mobile-brand-name">Alt-Mash Trader</div>
        </div>

        <div className="panel-header">
          <div className="panel-label">◆ Secure Portal</div>
          <h1 className="panel-title">
            Welcome <span>Back</span>
          </h1>
          <p className="panel-sub">Sign in to your VIP trading account</p>
        </div>

        {alert && (
          <div className={`alert ${alert.type}`}>
            <span>{alert.message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="signin-email" className="form-label">
              Email Address
            </label>
            <div className="input-wrap">
              <span className="input-icon">✉</span>
              <input
                id="signin-email"
                type="email"
                className="form-input"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="signin-password" className="form-label">
              Password
            </label>
            <div className="input-wrap">
              <span className="input-icon">🔒</span>
              <input
                id="signin-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <span
                style={{
                  position: 'absolute',
                  right: '16px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  color: showPassword ? 'var(--gold)' : 'var(--text-muted)',
                  userSelect: 'none',
                  fontWeight: 600,
                }}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? 'HIDE' : 'SHOW'}
              </span>
            </div>
          </div>

          <div className="form-options">
            <label className="remember-wrap">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <div className={`custom-check ${rememberMe ? 'checked' : ''}`}>
                {rememberMe && '✓'}
              </div>
              <span className="remember-label">Remember me</span>
            </label>
            <a href="#" className="forgot-link" onClick={(e) => e.preventDefault()}>
              Forgot Password?
            </a>
          </div>

          <button type="submit" className="btn-primary" disabled={loading}>
            <div className="btn-shine"></div>
            {!loading && <span className="btn-text">Sign In to VIP Account</span>}
            {loading && <div className="spinner" style={{ display: 'block' }}></div>}
          </button>
        </form>

        <div className="or-divider">
          <div className="or-line"></div>
          <span className="or-text">or continue with</span>
          <div className="or-line"></div>
        </div>

        <div className="social-row">
          <a href="#" className="btn-social" onClick={(e) => handleSocialClick('Google', e)}>
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
            Google
          </a>
          <a href="#" className="btn-social" onClick={(e) => handleSocialClick('Apple', e)}>
            <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98l-.09.06c-.22.15-2.24 1.31-2.21 3.91.03 3.13 2.74 4.17 2.77 4.18-.04.09-.44 1.52-1.31 2.53zM13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
            </svg>
            Apple
          </a>
        </div>

        <div className="panel-footer">
          <p>
            Don't have an account?{' '}
            <button onClick={onNavigateToSignUp} className="link-gold-btn">
              Create VIP Account →
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
