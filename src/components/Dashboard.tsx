import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

interface DashboardProps {
  onLogout: () => void;
}

/** TradeLocker account as displayed in the dashboard. */
interface DashboardTLAccount {
  id: string;
  challengeSize: string;
  login: string;
  server: string;
  platform: string;
  accountType: string;
  status: string;
  createdAt: string;
  accountId: string;
  challenge: {
    market: string;
    steps: string;
    capitalSize: string;
    status: string;
  } | null;
}

interface Signal {
  id: string;
  asset: string;
  type: 'BUY' | 'SELL';
  entry: string;
  target: string;
  sl: string;
  time: string;
  status: 'Active' | 'Target Hit' | 'SL Hit';
}

interface Position {
  id: string;
  asset: string;
  type: 'BUY' | 'SELL';
  size: string;
  entry: number;
  current: number;
  pnl: number;
  isUp: boolean;
}

export const Dashboard: React.FC<DashboardProps> = ({ onLogout }) => {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [balance, setBalance] = useState(124560.85);

  // Sidebar navigation states
  const [activeTab, setActiveTab] = useState<'terminal' | 'signals' | 'positions' | 'security' | 'settings' | 'trading-accounts'>('terminal');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [clientFilter, setClientFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Purchase Modal states
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [modalMarket, setModalMarket] = useState<'Forex' | 'Futures'>('Forex');
  const [modalSteps, setModalSteps] = useState<'Instant' | '1 Step' | '2 Step' | '3 Step' | 'Crypto'>('2 Step');
  const [modalType, setModalType] = useState<'Standard' | 'Pro'>('Standard');
  const [modalCapital, setModalCapital] = useState<'$10,000' | '$25,000' | '$50,000' | '$100,000'>('$25,000');

  // Settings tab states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [settingsAlert, setSettingsAlert] = useState<{ message: string; type: 'success' | 'error' } | null>(null);


  const [tradeAlert, setTradeAlert] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // TradeLocker accounts state
  const [tlAccounts, setTlAccounts] = useState<DashboardTLAccount[]>([]);
  const [tlLoading, setTlLoading] = useState(false);
  const [tlError, setTlError] = useState<string | null>(null);

  // Active positions loaded from Supabase or LocalStorage
  const [positions, setPositions] = useState<Position[]>([]);

  // VIP signals log
  const [signals] = useState<Signal[]>([
    { id: 'sig1', asset: 'BTC/USD', type: 'BUY', entry: '67,100', target: '68,500', sl: '66,200', time: '10 mins ago', status: 'Active' },
    { id: 'sig2', asset: 'GOLD', type: 'BUY', entry: '2,340', target: '2,365', sl: '2,328', time: '42 mins ago', status: 'Target Hit' },
    { id: 'sig3', asset: 'EUR/USD', type: 'SELL', entry: '1.0860', target: '1.0810', sl: '1.0895', time: '1 hr ago', status: 'Active' },
    { id: 'sig4', asset: 'GBP/USD', type: 'BUY', entry: '1.2710', target: '1.2820', sl: '1.2660', time: '3 hrs ago', status: 'Target Hit' },
    { id: 'sig5', asset: 'ETH/USD', type: 'BUY', entry: '3,490', target: '3,600', sl: '3,440', time: '5 hrs ago', status: 'Active' },
  ]);

  // Load User & Positions on mount
  useEffect(() => {
    const initData = async () => {
      let localUser: any = null;
      try {
        const userStr = localStorage.getItem('vip_current_user');
        if (userStr) {
          localUser = JSON.parse(userStr);
          setCurrentUser(localUser);
          setBalance(localUser.balance !== undefined ? localUser.balance : 150000.00);
        }
      } catch (e) {
        console.error(e);
      }

      // 1. Sync from Supabase if configured
      if (supabase && localUser) {
        try {
          // Fetch real-time balance from profiles table
          const { data: profile, error: pError } = await supabase
            .from('profiles')
            .select('*')
            .eq('email', localUser.email.toLowerCase())
            .maybeSingle();

          if (!pError && profile) {
            setBalance(parseFloat(profile.balance || '150000.00'));
            const mergedUser = { ...localUser, balance: parseFloat(profile.balance || '150000.00') };
            setCurrentUser(mergedUser);
            localStorage.setItem('vip_current_user', JSON.stringify(mergedUser));
          }

          // Fetch active positions from positions table
          const { data: dbPos, error: posError } = await supabase
            .from('positions')
            .select('*')
            .eq('user_email', localUser.email.toLowerCase());

          if (!posError && dbPos) {
            const mappedPositions: Position[] = dbPos.map((p: any) => ({
              id: p.id,
              asset: p.asset,
              type: p.type as 'BUY' | 'SELL',
              size: p.size,
              entry: parseFloat(p.entry),
              current: parseFloat(p.current || p.entry),
              pnl: parseFloat(p.pnl || '0.00'),
              isUp: parseFloat(p.pnl || '0.00') >= 0
            }));
            setPositions(mappedPositions);
            localStorage.setItem('vip_positions', JSON.stringify(mappedPositions));
            return; // Exit, Supabase sync complete
          }
        } catch (err) {
          console.warn('Failed to sync with Supabase on mount, falling back to LocalStorage', err);
        }
      }

      // 2. Fallback to LocalStorage
      try {
        const savedPos = localStorage.getItem('vip_positions');
        if (savedPos) {
          setPositions(JSON.parse(savedPos));
        } else {
          const initialPos: Position[] = [
            { id: '1', asset: 'BTC/USD', type: 'BUY', size: '1.5 BTC', entry: 67200.00, current: 67420.00, pnl: 330.00, isUp: true },
            { id: '2', asset: 'GOLD', type: 'BUY', size: '100 Oz', entry: 2342.10, current: 2345.80, pnl: 370.00, isUp: true },
            { id: '3', asset: 'EUR/USD', type: 'SELL', size: '200k', entry: 1.0855, current: 1.0842, pnl: 260.00, isUp: true },
          ];
          setPositions(initialPos);
          localStorage.setItem('vip_positions', JSON.stringify(initialPos));
        }
      } catch (e) {
        console.error('Failed to load storage on Dashboard mount fallback', e);
      }
    };

    initData();
  }, []);

  // Fetch TradeLocker accounts when the Trading Accounts tab is active
  useEffect(() => {
    if (activeTab !== 'trading-accounts') return;
    if (!currentUser?.email) return;

    const fetchTLAccounts = async () => {
      setTlLoading(true);
      setTlError(null);
      try {
        const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
        const res = await fetch(`${backendUrl}/api/tradelocker/accounts/${encodeURIComponent(currentUser.email)}`);
        const data = await res.json();
        if (data.success && Array.isArray(data.accounts)) {
          setTlAccounts(data.accounts);
        } else {
          setTlAccounts([]);
        }
      } catch (err) {
        console.error('Failed to fetch TradeLocker accounts:', err);
        setTlError('Unable to load trading accounts. Please try again.');
      } finally {
        setTlLoading(false);
      }
    };

    fetchTLAccounts();
  }, [activeTab, currentUser?.email]);



  // Live Position Price & P&L Updates
  useEffect(() => {
    const timer = setInterval(() => {
      // Fluctuate balance slightly
      const balanceChange = (Math.random() - 0.45) * 4;
      setBalance((b) => {
        const next = b + balanceChange;
        if (currentUser) {
          try {
            const updated = { ...currentUser, balance: next };
            localStorage.setItem('vip_current_user', JSON.stringify(updated));
            // Periodically sync balance back to database
            if (supabase) {
              supabase.from('profiles').update({ balance: next }).eq('email', currentUser.email.toLowerCase()).then();
            }
          } catch (e) {
            console.error(e);
          }
        }
        return next;
      });


      // Fluctuate position prices
      setPositions((prev) => {
        const updated = prev.map((pos) => {
          const tickPct = (Math.random() - 0.5) * 0.001;
          const newCurrent = pos.current * (1 + tickPct);
          let pnlChange = 0;

          if (pos.type === 'BUY') {
            pnlChange = (newCurrent - pos.entry) * (pos.asset === 'BTC/USD' ? 1.5 : pos.asset === 'GOLD' ? 100 : 200000);
          } else {
            pnlChange = (pos.entry - newCurrent) * (pos.asset === 'OIL/WTI' ? 500 : 200000);
          }
          if (pos.asset === 'EUR/USD' || pos.asset === 'GBP/USD') pnlChange /= 100;

          return {
            ...pos,
            current: newCurrent,
            pnl: pnlChange,
            isUp: pnlChange >= 0,
          };
        });

        try {
          localStorage.setItem('vip_positions', JSON.stringify(updated));
        } catch (e) {
          console.error(e);
        }
        return updated;
      });
    }, 2000);

    return () => clearInterval(timer);
  }, [currentUser]);

  // Close active position & realize P&L
  const closePosition = async (id: string) => {
    const target = positions.find((p) => p.id === id);
    const filtered = positions.filter((p) => p.id !== id);

    setPositions(filtered);
    try {
      localStorage.setItem('vip_positions', JSON.stringify(filtered));
    } catch (e) {
      console.error(e);
    }

    if (target) {
      const nextBalance = balance + target.pnl;
      setBalance(nextBalance);

      if (currentUser) {
        try {
          const updated = { ...currentUser, balance: nextBalance };
          localStorage.setItem('vip_current_user', JSON.stringify(updated));
        } catch (e) {
          console.error(e);
        }
      }

      // Supabase Close DB Sync
      if (supabase && currentUser) {
        try {
          // Delete from positions table
          await supabase.from('positions').delete().eq('id', id);
          // Update profile balance
          await supabase.from('profiles').update({ balance: nextBalance }).eq('email', currentUser.email.toLowerCase());
        } catch (err) {
          console.warn('Failed to sync close position to Supabase:', err);
        }
      }
    }
  };

  // Follow VIP Signal Trade directly
  const followSignal = async (sig: Signal) => {
    if (sig.status !== 'Active') return;

    const isDup = positions.some((p) => p.asset === sig.asset && p.type === sig.type);
    if (isDup) {
      setTradeAlert({ message: `⚠ Position for ${sig.asset} (${sig.type}) already active!`, type: 'error' });
      return;
    }

    const entryNum = parseFloat(sig.entry.replace(/,/g, ''));
    const sizeStr = sig.asset === 'BTC/USD' ? '1.0 BTC' : sig.asset === 'GOLD' ? '100 Oz' : sig.asset === 'EUR/USD' ? '100k' : '50k';

    const newPos: Position = {
      id: Date.now().toString(),
      asset: sig.asset,
      type: sig.type,
      size: sizeStr,
      entry: entryNum,
      current: entryNum,
      pnl: 0,
      isUp: true,
    };

    const updated = [...positions, newPos];
    setPositions(updated);
    try {
      localStorage.setItem('vip_positions', JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }

    // Supabase Insert DB Sync
    if (supabase && currentUser) {
      try {
        await supabase.from('positions').insert({
          id: newPos.id,
          user_email: currentUser.email.toLowerCase(),
          asset: newPos.asset,
          type: newPos.type,
          size: newPos.size,
          entry: newPos.entry,
          current: newPos.current,
          pnl: newPos.pnl
        });
      } catch (err) {
        console.warn('Failed to sync new position to Supabase:', err);
      }
    }

    setTradeAlert({ message: `✓ Copied VIP Signal! Opened ${sig.type} position for ${sig.asset}.`, type: 'success' });
    setTimeout(() => setTradeAlert(null), 4000);
  };


  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsAlert(null);

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      setSettingsAlert({ message: '⚠ Please fill in all password fields.', type: 'error' });
      return;
    }

    // 1. Verify current password
    let actualPassword = '';

    // Check database if Supabase is available
    if (supabase && currentUser) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('password')
          .eq('email', currentUser.email.toLowerCase())
          .maybeSingle();
        
        if (!error && data) {
          actualPassword = data.password;
        }
      } catch (err) {
        console.warn('Failed to verify password with Supabase, using local fallback:', err);
      }
    }

    // Local fallback if not verified via DB
    if (!actualPassword) {
      try {
        const usersStr = localStorage.getItem('vip_users');
        if (usersStr) {
          const users = JSON.parse(usersStr);
          const dbUser = users.find((u: any) => u.email.toLowerCase() === currentUser.email.toLowerCase());
          if (dbUser) {
            actualPassword = dbUser.password;
          }
        }
      } catch (e) {
        console.error(e);
      }
    }

    // Seeded user fallback
    if (!actualPassword && currentUser?.email?.toLowerCase() === 'test@example.com') {
      actualPassword = 'password123';
    }

    // Check if correct current password is provided
    if (actualPassword && actualPassword !== currentPassword) {
      setSettingsAlert({ message: '⚠ Incorrect current password. Please try again.', type: 'error' });
      return;
    }

    if (newPassword.length < 6) {
      setSettingsAlert({ message: '⚠ New password must be at least 6 characters long.', type: 'error' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSettingsAlert({ message: '⚠ Passwords do not match.', type: 'error' });
      return;
    }

    if (supabase && currentUser) {
      try {
        const { error } = await supabase
          .from('profiles')
          .update({ password: newPassword })
          .eq('email', currentUser.email.toLowerCase());

        if (error) throw error;
      } catch (err: any) {
        console.warn('Failed to update password in Supabase:', err);
        setSettingsAlert({ message: '⚠ Failed to sync password to cloud. Saving locally.', type: 'error' });
      }
    }

    // LocalStorage Sync
    try {
      const usersStr = localStorage.getItem('vip_users');
      if (usersStr) {
        const users = JSON.parse(usersStr);
        const idx = users.findIndex((u: any) => u.email.toLowerCase() === currentUser.email.toLowerCase());
        if (idx !== -1) {
          users[idx].password = newPassword;
          localStorage.setItem('vip_users', JSON.stringify(users));
        }
      }
    } catch (e) {
      console.error(e);
    }

    setSettingsAlert({ message: '✓ Password updated successfully!', type: 'success' });
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
  };

  const renderTerminal = () => (
    <div className="tab-pane fade-in">
      <div className="client-area-welcome">
        <span className="breadcrumb">Home / Client Area</span>
        <h1 className="welcome-title">Welcome, {currentUser?.firstName || 'mohd ismail'} {currentUser?.lastName || 'mohd israil'}!</h1>
      </div>

      <div className="client-filter-bar">
        <button
          className={`filter-btn ${clientFilter === 'all' ? 'active' : ''}`}
          onClick={() => setClientFilter('all')}
        >
          ALL
        </button>
        <button
          className={`filter-btn ${clientFilter === 'active' ? 'active' : ''}`}
          onClick={() => setClientFilter('active')}
        >
          ACTIVE
        </button>
        <button
          className={`filter-btn ${clientFilter === 'inactive' ? 'active' : ''}`}
          onClick={() => setClientFilter('inactive')}
        >
          INACTIVE
        </button>
      </div>

      <div className="account-cards-grid">
        {(clientFilter === 'all' || clientFilter === 'active') && (
          <div className="account-data-card">
            <h4 className="account-card-title">Account Data</h4>
            <div className="account-card-row">
              <span className="label">Login</span>
              <span className="value">#461310</span>
            </div>
            <div className="account-card-row">
              <span className="label">Start</span>
              <span className="value">08-06-2026</span>
            </div>
            <div className="account-card-row">
              <span className="label">Account Size</span>
              <span className="value">${balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
            <div className="account-card-row">
              <span className="label">Result</span>
              <span className="value active-status">ACTIVE</span>
            </div>
            <div className="account-card-actions">
              <button className="btn-card-action primary" onClick={() => setActiveTab('positions')}>
                Credentials
              </button>
              <button className="btn-card-action secondary">
                Share Metrics
              </button>
              <button className="btn-card-action secondary">
                Metrics
              </button>
            </div>
          </div>
        )}


      </div>

      {/* Quick link to Trading Accounts tab */}
      <div style={{ marginTop: '24px' }}>
        <button
          className="btn-card-action primary"
          onClick={() => setActiveTab('trading-accounts')}
          style={{ padding: '12px 28px' }}
        >
          📊 View Trading Accounts
        </button>
      </div>
    </div>
  );

  const renderSignals = () => (
    <div className="tab-pane fade-in">
      
      <div className="signals-grid-large">
        {signals.map((sig) => (
          <div className="signal-card-large" key={sig.id}>
            <div className="sig-header">
              <span className="sig-asset">{sig.asset}</span>
              <span className={`sig-badge ${sig.type === 'BUY' ? 'buy' : 'sell'}`}>{sig.type}</span>
            </div>
            <div className="sig-body-stats">
              <div>
                <span className="lbl">Entry</span>
                <span className="val">{sig.entry}</span>
              </div>
              <div>
                <span className="lbl">Target</span>
                <span className="val highlight-gold">{sig.target}</span>
              </div>
              <div>
                <span className="lbl">SL</span>
                <span className="val negative-text">{sig.sl}</span>
              </div>
            </div>
            <div className="sig-footer-row">
              <span className="sig-time">⏱ {sig.time}</span>
              <div className="sig-actions-col">
                <span className={`status-pill ${sig.status === 'Active' ? 'active' : 'hit'}`}>
                  ● {sig.status}
                </span>
                {sig.status === 'Active' && (
                  <button className="btn-follow-sig-large" onClick={() => followSignal(sig)}>
                    Follow Trade
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderPositions = () => (
    <div className="tab-pane fade-in">
      

      {positions.length === 0 ? (
        <div className="empty-positions-state">
          <div className="empty-icon">📂</div>
          <p>No active positions. Follow a signal or submit a quick order to open a trade!</p>
        </div>
      ) : (
        <div className="table-responsive-large">
          <table className="positions-table-large">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Type</th>
                <th>Size</th>
                <th>Entry Price</th>
                <th>Current Price</th>
                <th>P&L ($)</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {positions.map((pos) => (
                <tr key={pos.id}>
                  <td className="bold-text">{pos.asset}</td>
                  <td>
                    <span className={`sig-badge mini ${pos.type === 'BUY' ? 'buy' : 'sell'}`}>
                      {pos.type}
                    </span>
                  </td>
                  <td>{pos.size}</td>
                  <td>
                    {pos.asset === 'EUR/USD' || pos.asset === 'GBP/USD'
                      ? pos.entry.toFixed(4)
                      : pos.entry.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="ticker-val-style">
                    {pos.asset === 'EUR/USD' || pos.asset === 'GBP/USD'
                      ? pos.current.toFixed(4)
                      : pos.current.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className={`bold-text ${pos.pnl >= 0 ? 'positive-text' : 'negative-text'}`}>
                    {pos.pnl >= 0 ? '+' : ''}
                    ${pos.pnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn-close-position-large" onClick={() => closePosition(pos.id)}>
                      Close Position
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const renderSecurity = () => (
    <div className="tab-pane fade-in">
      <div className="panel-header-simple">
        <h3 className="box-title">Account Security</h3>
        <p className="box-sub">Manage and update your secure password</p>
      </div>

      <div className="settings-card form-card" style={{ maxWidth: '600px', margin: '0 auto' }}>
        <h4 className="settings-section-title">Update Security Password</h4>
        
        {settingsAlert && (
          <div className={`alert ${settingsAlert.type}`} style={{ marginBottom: '16px' }}>
            <span>{settingsAlert.message}</span>
          </div>
        )}

        <form onSubmit={handlePasswordUpdate} className="settings-password-form">
          <div className="form-group-flex">
            <label>Current Password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="form-input"
              placeholder="Enter your current password"
              required
            />
          </div>
          <div className="form-group-flex">
            <label>New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="form-input"
              placeholder="Minimum 6 characters"
              required
            />
          </div>
          <div className="form-group-flex">
            <label>Confirm New Password</label>
            <input
              type="password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="form-input"
              placeholder="Re-enter new password"
              required
            />
          </div>
          <button type="submit" className="btn-primary-large">
            Update Password
          </button>
        </form>
      </div>
    </div>
  );

  const renderSettings = () => (
    <div className="tab-pane fade-in">
      <div className="panel-header-simple">
        <h3 className="box-title">VIP Account Settings</h3>
        <p className="box-sub">Manage your profile details and preferences</p>
      </div>

      <div className="settings-card info-card" style={{ maxWidth: '600px', margin: '0 auto' }}>
        <h4 className="settings-section-title">Profile Information</h4>
        <div className="profile-details-list">
          <div className="profile-detail-item">
            <span className="label">Name</span>
            <span className="value">{currentUser?.firstName} {currentUser?.lastName}</span>
          </div>
          <div className="profile-detail-item">
            <span className="label">Email Address</span>
            <span className="value">{currentUser?.email}</span>
          </div>
          <div className="profile-detail-item">
            <span className="label">Phone Number</span>
            <span className="value">{currentUser?.phone || 'Not provided'}</span>
          </div>
          <div className="profile-detail-item">
            <span className="label">Access Plan</span>
            <span className="value highlight-gold">{planLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );

  const planLabel = 'Alt-mash personal Member';

  // --- Open TradeLocker handler ---
  const handleOpenTradeLocker = async (account: DashboardTLAccount) => {
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
      const res = await fetch(`${backendUrl}/api/tradelocker/login-url/${encodeURIComponent(account.id)}`);
      const data = await res.json();
      if (data.success && data.loginUrl) {
        window.open(data.loginUrl, '_blank', 'noopener,noreferrer');
      } else {
        // Fallback: open the main TradeLocker site
        window.open('https://app.tradelocker.com', '_blank', 'noopener,noreferrer');
      }
    } catch {
      window.open('https://app.tradelocker.com', '_blank', 'noopener,noreferrer');
    }
  };

  // --- Trading Accounts Tab Renderer ---
  const renderTradingAccounts = () => {
    // Loading state
    if (tlLoading) {
      return (
        <div className="tab-pane fade-in">
          <div className="trading-accounts-header">
            <h2>Trading Accounts</h2>
            <p>Loading your TradeLocker accounts...</p>
          </div>
          <div className="tl-skeleton-grid">
            {[1, 2].map((i) => (
              <div className="tl-skeleton-card" key={i}>
                <div className="tl-skeleton-line w60"></div>
                <div className="tl-skeleton-line tall w100"></div>
                <div className="tl-skeleton-line w80"></div>
                <div className="tl-skeleton-line w40"></div>
                <div className="tl-skeleton-line w60"></div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // Error state
    if (tlError) {
      return (
        <div className="tab-pane fade-in">
          <div className="trading-accounts-header">
            <h2>Trading Accounts</h2>
          </div>
          <div className="alert error" style={{ margin: '16px 0' }}>
            <span>{tlError}</span>
          </div>
        </div>
      );
    }

    // Empty state
    if (tlAccounts.length === 0) {
      return (
        <div className="tab-pane fade-in">
          <div className="trading-accounts-header">
            <h2>Trading Accounts</h2>
            <p>Your provisioned trading accounts will appear here.</p>
          </div>
          <div className="tl-empty-state">
            <div className="tl-empty-icon">📈</div>
            <div className="tl-empty-title">No Trading Accounts Yet</div>
            <div className="tl-empty-desc">
              Purchase a trading challenge to get started. Once payment is confirmed,
              your TradeLocker account will be automatically created.
            </div>
            <button className="btn-purchase-empty" onClick={() => setShowPurchaseModal(true)}>
              🚀 Purchase Your First Challenge
            </button>
          </div>
        </div>
      );
    }

    // Accounts list
    return (
      <div className="tab-pane fade-in">
        <div className="trading-accounts-header">
          <h2>Trading Accounts</h2>
          <p>Manage your TradeLocker trading accounts below.</p>
        </div>

        <div className="tl-accounts-grid">
          {tlAccounts.map((acc) => (
            <div className="tl-account-card" key={acc.id}>
              {/* Card Header */}
              <div className="tl-card-header">
                <div className="tl-card-platform">
                  <div className="tl-platform-icon">📊</div>
                  <div>
                    <div className="tl-platform-name">{acc.platform}</div>
                    <div className="tl-challenge-label">{acc.challengeSize} Challenge</div>
                  </div>
                </div>
                <span className={`tl-status-badge ${acc.status}`}>
                  {acc.status === 'active' && 'Active'}
                  {acc.status === 'breached' && 'Breached'}
                  {acc.status === 'passed' && 'Passed'}
                  {acc.status === 'suspended' && 'Suspended'}
                  {acc.status === 'provisioning_failed' && 'Pending'}
                  {!['active', 'breached', 'passed', 'suspended', 'provisioning_failed'].includes(acc.status) && acc.status}
                </span>
              </div>

              {/* Card Body — Credential Info */}
              <div className="tl-card-body">
                <div className="tl-info-grid">
                  <div className="tl-info-item">
                    <span className="tl-info-label">Account Number</span>
                    <span className="tl-info-value gold">#{acc.login}</span>
                  </div>
                  <div className="tl-info-item">
                    <span className="tl-info-label">Server</span>
                    <span className="tl-info-value">{acc.server}</span>
                  </div>
                  <div className="tl-info-item">
                    <span className="tl-info-label">Account Type</span>
                    <span className="tl-info-value">{acc.accountType}</span>
                  </div>
                  <div className="tl-info-item">
                    <span className="tl-info-label">Challenge Size</span>
                    <span className="tl-info-value gold">{acc.challengeSize}</span>
                  </div>
                  {acc.challenge && (
                    <>
                      <div className="tl-info-item">
                        <span className="tl-info-label">Market</span>
                        <span className="tl-info-value">{acc.challenge.market}</span>
                      </div>
                      <div className="tl-info-item">
                        <span className="tl-info-label">Steps</span>
                        <span className="tl-info-value">{acc.challenge.steps}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="tl-card-footer">
                <span className="tl-created-date">
                  Created {new Date(acc.createdAt).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
                <button
                  className="btn-open-tradelocker"
                  onClick={() => handleOpenTradeLocker(acc)}
                  id={`open-tl-${acc.id}`}
                >
                  <span className="tl-btn-icon">🔗</span>
                  <span className="tl-btn-text">Open TradeLocker</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderPurchaseModal = () => {
    let price = '$229.00';
    if (modalCapital === '$10,000') price = '$99.00';
    else if (modalCapital === '$25,000') price = '$229.00';
    else if (modalCapital === '$50,000') price = '$349.00';
    else if (modalCapital === '$100,000') price = '$549.00';

    return (
      <div className="purchase-modal-backdrop" onClick={() => setShowPurchaseModal(false)}>
        <div className="purchase-modal-box" onClick={(e) => e.stopPropagation()}>
          <button className="modal-close-btn" onClick={() => setShowPurchaseModal(false)}>✕</button>
          
          <div className="purchase-modal-header">
            <div className="modal-header-left">
              <img
                src="/logo.png"
                alt="Alt-Mash Trader"
                className="modal-header-logo"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                  const fallback = document.getElementById('modal-logo-fb');
                  if (fallback) fallback.style.display = 'inline-flex';
                }}
              />
              <div id="modal-logo-fb" className="modal-logo-fallback" style={{ display: 'none' }}>
                AM
              </div>
              <span className="modal-header-brand-name">Alt-Mash Trader</span>
              <span className="modal-header-divider">|</span>
              <span className="modal-session-info">Session 14:53</span>
              <span className="modal-header-divider">|</span>
              <span className="modal-session-info">IP: 152.58.32.218</span>
            </div>
          </div>

          <div className="modal-wizard-steps">
            <div className="wizard-step active">
              <span className="wizard-step-num">1</span>
              <span>Select Account</span>
            </div>
            <div className="wizard-step-line"></div>
            <div className="wizard-step">
              <span className="wizard-step-num">2</span>
              <span>Addons (Optional)</span>
            </div>
            <div className="wizard-step-line"></div>
            <div className="wizard-step">
              <span className="wizard-step-num">3</span>
              <span>Apply Coupon</span>
            </div>
          </div>

          <div className="modal-grid-body">
            <div className="modal-options-pane">
              <div className="options-group">
                <span className="options-group-title">Select Market Forex</span>
                <div className="options-buttons-flex">
                  {(['Forex', 'Futures'] as const).map((m) => (
                    <button
                      key={m}
                      className={`option-btn ${modalMarket === m ? 'selected' : ''}`}
                      onClick={() => setModalMarket(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="options-group">
                <span className="options-group-title">Challenge Steps</span>
                <div className="options-buttons-flex">
                  {(['Instant', '1 Step', '2 Step', '3 Step', 'Crypto'] as const).map((s) => (
                    <button
                      key={s}
                      className={`option-btn ${modalSteps === s ? 'selected' : ''}`}
                      onClick={() => setModalSteps(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="options-group">
                <span className="options-group-title">Account Type</span>
                <div className="options-buttons-flex">
                  {(['Standard', 'Pro'] as const).map((t) => (
                    <button
                      key={t}
                      className={`option-btn ${modalType === t ? 'selected' : ''}`}
                      onClick={() => setModalType(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="options-group">
                <span className="options-group-title">Trading Capital</span>
                <div className="options-buttons-flex">
                  {(['$10,000', '$25,000', '$50,000', '$100,000'] as const).map((c) => (
                    <button
                      key={c}
                      className={`option-btn ${modalCapital === c ? 'selected' : ''}`}
                      onClick={() => setModalCapital(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="modal-summary-pane">
              <div>
                <div className="summary-info-wrap">
                  <h4 className="summary-title">
                    {modalMarket} - {modalSteps} {modalType} - {modalCapital}
                  </h4>
                  <span className="summary-subtitle">- TradeLocker</span>
                </div>
                <div className="summary-price-display">{price}</div>
                
                <div className="summary-rows">
                  <div className="summary-row">
                    <span>Challenge</span>
                    <span>{price}</span>
                  </div>
                  <div className="summary-row total">
                    <span>Total</span>
                    <span>{price}</span>
                  </div>
                </div>
              </div>

              <button
                className="btn-modal-checkout"
                onClick={async () => {
                  try {
                    const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
                    const res = await fetch(`${backendUrl}/api/stripe/create-checkout`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        email: currentUser?.email || '',
                        firstName: currentUser?.firstName || '',
                        lastName: currentUser?.lastName || '',
                        phone: currentUser?.phone || '',
                        market: modalMarket,
                        steps: modalSteps,
                        accountType: modalType,
                        capitalSize: modalCapital,
                      }),
                    });
                    const data = await res.json();
                    if (data.success && data.url) {
                      // Redirect to Stripe Checkout
                      window.location.href = data.url;
                    } else {
                      alert(`Payment setup failed: ${data.message || 'Unknown error'}. Please try again.`);
                    }
                  } catch (err) {
                    console.error('Failed to create checkout session:', err);
                    alert('Failed to initiate payment. Please check your connection and try again.');
                  }
                  setShowPurchaseModal(false);
                }}
              >
                Purchase Challenge
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`dashboard-wrapper ${sidebarOpen ? 'sidebar-expanded' : 'sidebar-collapsed'} ${isDarkMode ? 'dark-theme' : 'light-theme'}`}>
      {/* Dynamic corner glow lights (ambient color blushes) */}
      <div className="corner-glow top-left"></div>
      <div className="corner-glow top-right"></div>
      <div className="corner-glow bottom-left"></div>
      <div className="corner-glow bottom-right"></div>

      {/* LEFT SIDEBAR NAVIGATION */}
      {sidebarOpen && (
        <div className="sidebar-mobile-backdrop" onClick={() => setSidebarOpen(false)}></div>
      )}
      <aside className="dash-sidebar">
        <div className="sidebar-brand">
          <img
            src="/logo.png"
            alt="Alt-Mash Trader"
            className="dash-logo"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
              const fallback = document.getElementById('sidebar-logo-fb');
              if (fallback) fallback.style.display = 'flex';
            }}
          />
          <div id="sidebar-logo-fb" className="dash-logo-fallback" style={{ display: 'none' }}>
            AM
          </div>
        </div>

        {/* Nav Links */}
        <nav className="sidebar-nav">
          <button
            className={`nav-item ${activeTab === 'terminal' ? 'active' : ''}`}
            onClick={() => setActiveTab('terminal')}
          >
            <span className="nav-icon">🖥️</span>
            <span className="nav-text">Client Area</span>
          </button>

          <button
            className={`nav-item ${activeTab === 'trading-accounts' ? 'active' : ''}`}
            onClick={() => setActiveTab('trading-accounts')}
          >
            <span className="nav-icon">📊</span>
            <span className="nav-text">Trading Accounts</span>
          </button>

          <button
            className={`nav-item ${activeTab === 'security' ? 'active' : ''}`}
            onClick={() => setActiveTab('security')}
          >
            <span className="nav-icon">🔒</span>
            <span className="nav-text">Security</span>
          </button>

          <button
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span className="nav-icon">⚙️</span>
            <span className="nav-text">Settings</span>
          </button>
        </nav>

        {/* Bottom logout */}
        <div className="sidebar-footer">
          <button className="btn-purchase-challenge" onClick={() => setShowPurchaseModal(true)}>
            Purchase Challenge <span className="arrow">›</span>
          </button>
          <button className="btn-sidebar-theme-toggle" onClick={() => setIsDarkMode(!isDarkMode)}>
            Theme Mode: {isDarkMode ? '☀️ Light' : '🌙 Dark'}
          </button>
          <button className="btn-logout-sidebar" onClick={onLogout}>
            Sign Out
          </button>
        </div>
      </aside>

      {/* RIGHT MAIN PANEL */}
      <div className="dash-main-content">
        <header className="dash-top-bar">
          <button className="btn-toggle-sidebar" onClick={() => setSidebarOpen(!sidebarOpen)}>
            ☰
          </button>
          
          <div className="top-bar-tab-title" key={activeTab}>
            {activeTab === 'terminal' && 'Client Area'}
            {activeTab === 'trading-accounts' && 'Trading Accounts'}
            {activeTab === 'signals' && 'Account Buy'}
            {activeTab === 'positions' && 'My Active Positions'}
            {activeTab === 'security' && 'Account Security'}
            {activeTab === 'settings' && 'Account Settings'}
          </div>

          <div className="top-bar-right-controls">
            <div className="top-bar-profile-widget" onClick={() => setActiveTab('settings')}>
              <div className="profile-avatar-circle">
                {currentUser?.firstName ? currentUser.firstName[0].toUpperCase() : 'U'}
              </div>
              <div className="profile-user-info">
                <span className="profile-name">
                  {currentUser?.firstName || 'mohd ismail'} {currentUser?.lastName || 'mohd israil'}
                </span>
                <span className="profile-email">
                  {currentUser?.email || 'altamashkhan49234@gmail.com'}
                </span>
              </div>
              <span className="profile-chevron">▼</span>
            </div>
          </div>
        </header>

        {/* Global Action Alerts */}
        {tradeAlert && (
          <div className={`alert ${tradeAlert.type}`} style={{ margin: '16px' }}>
            <span>{tradeAlert.message}</span>
          </div>
        )}

        {/* Content Pane */}
        <div className="dash-content-area">
          {activeTab === 'terminal' && renderTerminal()}
          {activeTab === 'trading-accounts' && renderTradingAccounts()}
          {activeTab === 'signals' && renderSignals()}
          {activeTab === 'positions' && renderPositions()}
          {activeTab === 'security' && renderSecurity()}
          {activeTab === 'settings' && renderSettings()}
        </div>
      </div>

      {/* Purchase Modal Pop-up Overlay */}
      {showPurchaseModal && renderPurchaseModal()}
    </div>
  );
};
