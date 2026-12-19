import { createClient, SupabaseClient } from '@supabase/supabase-js';

const authErrorParams = ['error', 'error_code', 'error_description'];
const authReturnParams = [
  'code', 'access_token', 'refresh_token', 'provider_token', 'provider_refresh_token',
  'expires_at', 'expires_in', 'token_type', ...authErrorParams,
];

const readAuthReturn = () => {
  if (typeof window === 'undefined') return null;
  const { searchParams, hash } = new URL(window.location.href);
  const fragment = new URLSearchParams(hash.slice(1));
  if (authErrorParams.some(key => searchParams.has(key) || fragment.has(key))) return 'error';
  if (searchParams.has('code') || searchParams.has('access_token') || fragment.has('access_token')) return 'session';
  return null;
};

// The SDK may clean the callback URL before React renders.
export const initialAuthReturn = readAuthReturn();

export const clearAuthReturn = () => {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  for (const key of authReturnParams) url.searchParams.delete(key);
  if (authReturnParams.some(key => fragment.has(key))) url.hash = '';
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
};

// Essas variáveis vêm do Vite quando configuradas no .env
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// Log para debug
console.log('Supabase URL:', supabaseUrl ? 'configurado' : 'NÃO ENCONTRADO');
console.log('Supabase Key:', supabaseKey ? 'configurado' : 'NÃO ENCONTRADO');

// Só cria o cliente Supabase se as variáveis de ambiente existirem
let supabase: SupabaseClient | null = null;

if (supabaseUrl && supabaseKey) {
  supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true
    }
  });
  console.log('✅ Cliente Supabase criado com sucesso');
} else {
  console.error('❌ Variáveis de ambiente do Supabase não encontradas!');
  console.error('Certifique-se de que o arquivo .env existe na raiz do projeto com:');
  console.error('VITE_SUPABASE_URL=https://seu-projeto.supabase.co');
  console.error('VITE_SUPABASE_ANON_KEY=sua-chave-anon');
}

export { supabase };
