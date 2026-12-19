import React, { useState } from 'react';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Loader2 } from 'lucide-react';
import { supabase } from '../services/supabase';
import { SITE_URL } from '../config/product';
import { PublicFooter, PublicHeader } from './PublicPages';
import { ActionError } from '../components/ActionError';

export function LoginPage({ callbackFailed = false }: { callbackFailed?: boolean }) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState<'google' | 'email' | null>(null);
  const [failure, setFailure] = useState<'google' | 'email' | null>(null);
  const [sent, setSent] = useState(false);
  const [showCallbackError, setShowCallbackError] = useState(callbackFailed);
  const isNative = Capacitor.isNativePlatform();
  const redirectTo = isNative ? 'neurostudy://auth'
    : ['neurostudy.com.br', 'www.neurostudy.com.br'].includes(window.location.hostname) ? SITE_URL : window.location.origin;

  const authenticate = async (method: 'google' | 'email') => {
    setLoading(method);
    setShowCallbackError(false);
    setFailure(null);
    setSent(false);
    try {
      if (!supabase) throw new Error('Auth indisponível');
      if (method === 'google') {
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google', options: { redirectTo, skipBrowserRedirect: isNative },
        });
        if (error) throw error;
        if (!isNative) return;
        if (!data.url) throw new Error('OAuth não retornou URL');
        await Browser.open({ url: data.url });
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        setSent(true);
      }
    } catch (error) {
      console.error('[auth]', method, error);
      setFailure(method);
    }
    setLoading(null);
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-stone-900">
      <PublicHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-5 py-10 sm:py-16">
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8">
          <h1 className="font-serif text-3xl font-bold">Acesse sua conta</h1>
          <p className="my-4 text-stone-700">Entre ou crie sua conta gratuita para começar a estudar.</p>
          <button type="button" disabled={!!loading} onClick={() => void authenticate('google')} className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded border border-[#747775] bg-white px-3 text-sm font-medium text-[#1f1f1f] hover:bg-stone-50 disabled:opacity-60">
            {loading === 'google' ? <Loader2 aria-hidden="true" className="h-[18px] w-[18px] animate-spin" /> : <img alt="" src="/google-g.png" width="18" height="18" className="h-[18px] w-[18px] object-contain" />} Fazer login com o Google
          </button>
          <form className="mt-5 space-y-2 border-t border-stone-200 pt-5" onSubmit={event => { event.preventDefault(); void authenticate('email'); }}>
            <label htmlFor="login-email" className="block font-semibold">E-mail</label>
            <input id="login-email" autoComplete="email" type="email" required value={email} onChange={event => { setEmail(event.target.value); setFailure(null); }} className="min-h-11 w-full rounded-lg border border-stone-400 px-3 text-stone-900" />
            <button type="submit" disabled={!!loading} className="min-h-11 w-full rounded-lg bg-teal-800 px-4 font-semibold text-white hover:bg-teal-900 disabled:opacity-60">
              {loading === 'email' ? 'Enviando link…' : 'Enviar link de acesso'}
            </button>
          </form>
          {showCallbackError && <div className="mt-4"><ActionError
            message="O link de acesso expirou ou o login foi interrompido. Peça outro link pelo e-mail ou entre com o Google."
            onRetry={() => document.getElementById('login-email')?.focus()}
            onDismiss={() => setShowCallbackError(false)}
          /></div>}
          {sent && <p role="status" className="mt-4 text-sm font-semibold text-teal-900">Link enviado. Confira a caixa de entrada e o spam.</p>}
          {failure && <div className="mt-4"><ActionError
            message={failure === 'google' ? 'Não conseguimos abrir o acesso pelo Google. Tente novamente ou use seu e-mail.' : 'Não conseguimos enviar o link. Confira o endereço de e-mail e tente novamente.'}
            onRetry={() => void authenticate(failure)}
          /></div>}
          <p className="mt-4 text-sm leading-relaxed text-stone-700">Ao entrar, você concorda com os <a href="/termos" className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline">Termos de Uso</a> e pode consultar a <a href="/privacidade" className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline">Política de Privacidade</a>.</p>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
