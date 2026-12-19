import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { ErrorBoundary } from './ErrorBoundary';
import { PublicPage, isInfoPage } from './pages/PublicPages';
import { supabase } from './services/supabase';
import './styles.css';

const LoginPage = React.lazy(() => import('./pages/LoginPage').then(module => ({ default: module.LoginPage })));
const App = React.lazy(() => import('./App').then(module => ({ default: module.App })));

function Entry() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const search = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const authReturn = search.has('code') || hash.has('access_token');
  const authFailed = [search, hash].some(params => params.has('error') || params.has('error_code'));
  const native = Capacitor.isNativePlatform();
  const [signedIn, setSignedIn] = React.useState(false);
  const [sessionChecked, setSessionChecked] = React.useState(!supabase);

  React.useEffect(() => {
    if (native || authReturn || isInfoPage(path) || !supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.session));
    }).catch(error => console.error('[auth.session]', error)).finally(() => {
      if (active) setSessionChecked(true);
    });
    return () => { active = false; };
  }, [authReturn, native, path]);

  if (isInfoPage(path)) return <PublicPage path={path} />;
  if (native || authReturn || signedIn) return <App />;
  if (path === '/entrar' || authFailed) return <LoginPage callbackFailed={authFailed} />;
  return <PublicPage path="/" trackVisit={sessionChecked} />;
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
