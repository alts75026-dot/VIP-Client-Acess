import { useState, useEffect } from 'react';
import { Background } from './components/Background';
import { MarketTicker } from './components/MarketTicker';
import { SignIn } from './components/SignIn';
import { SignUp } from './components/SignUp';
import { Dashboard } from './components/Dashboard';

type ViewState = 'signin' | 'signup' | 'dashboard';

function App() {
  const [view, setView] = useState<ViewState>('signin');

  useEffect(() => {
    try {
      const activeUser = localStorage.getItem('vip_current_user');
      if (activeUser) {
        setView('dashboard');
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  const handleLogout = () => {
    try {
      localStorage.removeItem('vip_current_user');
    } catch (err) {
      console.error(err);
    }
    setView('signin');
  };

  return (
    <>
      {/* Background (particles, blur orbs, grid lines) */}
      <Background />

      <div className="app-wrapper">
        {view === 'signin' && (
          <SignIn
            onNavigateToSignUp={() => setView('signup')}
            onLoginSuccess={() => setView('dashboard')}
          />
        )}

        {view === 'signup' && (
          <SignUp
            onNavigateToSignIn={() => setView('signin')}
            onSignUpSuccess={() => setView('dashboard')}
          />
        )}

        {view === 'dashboard' && (
          <Dashboard onLogout={handleLogout} />
        )}
      </div>

      {/* Market ticker bar */}
      <MarketTicker />
    </>
  );
}

export default App;
