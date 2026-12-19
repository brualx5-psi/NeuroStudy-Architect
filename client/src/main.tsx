import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { ErrorBoundary } from './ErrorBoundary';
import { PublicPage, isInfoPage } from './pages/PublicPages';
import { clearAuthReturn, initialAuthReturn, supabase } from './services/supabase';
import './styles.css';

const LoginPage = React.lazy(() => import('./pages/LoginPage').then(module => ({ default: module.LoginPage })));
const App = React.lazy(() => import('./App').then(module => ({ default: module.App })));

function Entry() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const native = Capacitor.isNativePlatform();
  const infoPage = isInfoPage(path);
  const [authReturn, setAuthReturn] = React.useState(initialAuthReturn);
  const [session, setSession] = React.useState<'checking' | 'signedIn' | 'signedOut'>(supabase ? 'checking' : 'signedOut');

  React.useEffect(() => {
    if (native || infoPage || !supabase) return;
    const timeout = initialAuthReturn === 'session'
      ? window.setTimeout(() => setSession(previous => previous === 'checking' ? 'signedOut' : previous), 12_000)
      : undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, authSession) => {
      window.clearTimeout(timeout);
      setSession(authSession ? 'signedIn' : 'signedOut');
      if (authSession) setAuthReturn(null);
    });
    return () => {
      window.clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, [native, infoPage]);

  React.useEffect(() => {
    if (!native && !infoPage && initialAuthReturn && session !== 'checking') clearAuthReturn();
  }, [native, infoPage, session]);

  if (infoPage) return <PublicPage path={path} />;
  if (native || session === 'signedIn') return <App />;
  if (authReturn === 'session' && session === 'checking') {
    return <p role="status" className="p-6 text-stone-700">Confirmando seu acesso…</p>;
  }
  if (path === '/entrar' || authReturn) return <LoginPage callbackFailed={Boolean(authReturn)} />;
  return <PublicPage path="/" trackVisit={session !== 'checking'} />;
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing application root');

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <React.Suspense fallback={<p role="status" className="p-6 text-stone-700">Carregando NeuroStudy…</p>}>
        <Entry />
      </React.Suspense>
    </ErrorBoundary>
  </React.StrictMode>
);
