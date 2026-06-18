import React, { useState } from 'react';
import { supabase } from '../supabaseClient';

interface SignUpProps {
  onNavigateToSignIn: () => void;
  onSignUpSuccess: () => void;
}

export const SignUp: React.FC<SignUpProps> = ({ onNavigateToSignIn, onSignUpSuccess }) => {
  // Personal Info states
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referral, setReferral] = useState('');

  // Status and loading alerts
  const [alert, setAlert] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlert(null);

    // Validation
    if (!firstName.trim() || !lastName.trim() || !email.trim() || !phone.trim() || !password || !confirmPassword) {
      setAlert('⚠ Please fill in all required fields.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAlert('⚠ Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setAlert('⚠ Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setAlert('⚠ Passwords do not match.');
      return;
    }

    setLoading(true);

    // Duplicate check in Supabase (uniqueness verification)
    if (supabase) {
      try {
        const { data: dupEmail } = await supabase
          .from('profiles')
          .select('email')
          .eq('email', email.toLowerCase())
          .maybeSingle();

        if (dupEmail) {
          setAlert('⚠ This email address is already registered.');
          setLoading(false);
          return;
        }

        const { data: dupPhone } = await supabase
          .from('profiles')
          .select('phone')
          .eq('phone', phone.trim())
          .maybeSingle();

        if (dupPhone) {
          setAlert('⚠ This phone number is already registered.');
          setLoading(false);
          return;
        }
      } catch (err) {
        console.warn('Supabase duplicate check failed, using local check:', err);
      }
    }

    // Duplicate check in LocalStorage
    try {
      const usersStr = localStorage.getItem('vip_users');
      const users = usersStr ? JSON.parse(usersStr) : [];
      
      const localDupEmail = users.some((u: any) => u.email.toLowerCase() === email.toLowerCase());
      if (localDupEmail) {
        setAlert('⚠ This email address is already registered.');
        setLoading(false);
        return;
      }

      const localDupPhone = users.some((u: any) => u.phone.trim() === phone.trim());
      if (localDupPhone) {
        setAlert('⚠ This phone number is already registered.');
        setLoading(false);
        return;
      }
    } catch (e) {
      console.error(e);
    }

    const newUser = {
      firstName,
      lastName,
      email: email.toLowerCase(),
      phone,
      username: email.split('@')[0], // auto-generate username
      password,
      selectedPlan: 'gold', // Gold VIP Plan
      tradingExp: 'intermediate',
      investmentGoal: 'growth',
      balance: 150000.00, // default account balance $150k
    };

    // 1. Sync to Supabase Postgres database if configured
    if (supabase) {
      try {
        const { error } = await supabase
          .from('profiles')
          .upsert({
            email: newUser.email,
            first_name: newUser.firstName,
            last_name: newUser.lastName,
            phone: newUser.phone,
            password: newUser.password,
            selected_plan: newUser.selectedPlan,
            balance: newUser.balance
          });
        
        if (error) {
          console.warn('Supabase DB write error, falling back to LocalStorage:', error);
        }
      } catch (err) {
        console.warn('Supabase request failed, falling back to LocalStorage:', err);
      }
    }

    // 2. Sync to LocalStorage (retained as robust fallback)
    try {
      const existingUsersStr = localStorage.getItem('vip_users');
      const existingUsers = existingUsersStr ? JSON.parse(existingUsersStr) : [];
      const filteredUsers = existingUsers.filter((u: any) => u.email.toLowerCase() !== email.toLowerCase());
      filteredUsers.push(newUser);
      localStorage.setItem('vip_users', JSON.stringify(filteredUsers));

      // Save current logged-in session
      localStorage.setItem('vip_current_user', JSON.stringify(newUser));
    } catch (err) {
      console.error('LocalStorage write error during enrollment:', err);
    }

    setLoading(false);
    onSignUpSuccess();
  };

  return (
    <div className="signup-card">
      {/* HEADER */}
      <div className="card-header">
        <div className="header-brand">
          <img
            src="/logo.png"
            alt="Alt-Mash Trader"
            className="header-logo"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
              const fb = document.getElementById('logo-fb');
              if (fb) fb.style.display = 'flex';
            }}
          />
          <div id="logo-fb" className="header-logo-fallback-style" style={{ display: 'none' }}>
            AM
          </div>
          <div className="header-brand-text">
            <div className="header-brand-name">Alt-Mash Trader</div>
            <div className="header-brand-sub">Premium Investment Platform</div>
          </div>
        </div>

        <div className="header-badge">◆ VIP Enrollment</div>
      </div>

      {/* FORM BODY */}
      <div className="card-body">
        {alert && <div className="alert error">{alert}</div>}

        <form onSubmit={handleSubmit} noValidate>
          <h2 className="step-title">
            Create Your <span>VIP Account</span>
          </h2>
          <p className="step-sub">Enter details to unlock real-time signals & terminal console instantly</p>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="first-name">
                First Name
              </label>
              <div className="input-wrap">
                <span className="input-icon">👤</span>
                <input
                  id="first-name"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Altamash"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="last-name">
                Last Name
              </label>
              <div className="input-wrap">
                <span className="input-icon">👤</span>
                <input
                  id="last-name"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Trader"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="form-group full">
              <label className="form-label" htmlFor="email">
                Email Address
              </label>
              <div className="input-wrap">
                <span className="input-icon">✉</span>
                <input
                  id="email"
                  type="email"
                  className="form-input"
                  placeholder="e.g. member@altamashtrader.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>
             <div className="form-group">
              <label className="form-label" htmlFor="phone">
                Phone Number
              </label>
              <div className="input-wrap">
                <span className="input-icon">📱</span>
                <input
                  id="phone"
                  type="tel"
                  className="form-input"
                  placeholder="e.g. 0300 0000000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="referral">
                Referral Code (Optional)
              </label>
              <div className="input-wrap">
                <span className="input-icon">🎟</span>
                <input
                  id="referral"
                  type="text"
                  className="form-input"
                  placeholder="VIP-XXXXX"
                  value={referral}
                  onChange={(e) => setReferral(e.target.value)}
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="password">
                Password
              </label>
              <div className="input-wrap">
                <span className="input-icon">🔒</span>
                <input
                  id="password"
                  type="password"
                  className="form-input"
                  placeholder="Set a secure password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="confirm-password">
                Confirm Password
              </label>
              <div className="input-wrap">
                <span className="input-icon">🔒</span>
                <input
                  id="confirm-password"
                  type="password"
                  className="form-input"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>
          </div>

          <div className="form-nav">
            <button type="submit" className="btn-next" disabled={loading}>
              <div className="btn-shine"></div>
              {!loading && <span className="btn-text">Create VIP Account & Access Terminal 🏆</span>}
              {loading && <div className="spinner" style={{ display: 'block' }}></div>}
            </button>
          </div>
        </form>
      </div>

      <div className="card-footer-link">
        Already have an account?{' '}
        <button onClick={onNavigateToSignIn} className="link-gold-btn">
          Sign In →
        </button>
      </div>
    </div>
  );
};
