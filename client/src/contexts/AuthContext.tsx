import { FREE_FEYNMAN_LIMIT } from '../config/planLimits';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabase';
import { User } from '@supabase/supabase-js';
import { PLAN_LABELS, PLAN_LIMITS, PlanLimits, PlanName } from '../config/planLimits';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

// Definição dos tipos
type SubscriptionStatus = 'free' | 'starter' | 'pro' | 'premium';

type UserProfile = {
    id: string;
    email: string;
    full_name: string | null;
    avatar_url: string | null;
    study_area: string | null;
    study_purpose: string | null;
    subscription_status: SubscriptionStatus;
    mp_subscription_id?: string | null;
    asaas_subscription_id?: string | null;
    is_admin?: boolean;
    created_at: string;
};

type UserUsage = {
    user_id: string;
    month: string;
    roadmaps_created: number;
    feynman_used: number;
    pdf_exports: number;
    youtube_minutes_used: number;
    web_research_used: number;
    chat_messages: number;
    monthly_tokens_used: number;
    chat_tokens_used: number;
    updated_at: string;
};

type UsageLimits = PlanLimits;

type UsageMetric = keyof UserUsage;

interface AuthContextType {
    user: User | null;
    profile: UserProfile | null;
    usage: UserUsage | null;
    loading: boolean;
    planName: PlanName;
    planLabel: string;
    isPaid: boolean;
    isPro: boolean;
    isAdmin: boolean;
    limits: UsageLimits;
    canCreateStudy: () => boolean;
    canUseFeynman: () => boolean;
    incrementUsage: (updates: Partial<Record<UsageMetric, number>>) => Promise<void>;
    signOut: () => Promise<void>;
    refreshProfile: () => Promise<void>;
}

const USAGE_STORAGE_PREFIX = 'neurostudy_usage';
// TODO: localStorage é apenas fallback e não é seguro para planos pagos.
const USAGE_TIMEZONE = import.meta.env.VITE_USAGE_TIMEZONE || '';

const getMonthFromDate = (date: Date, timeZone?: string) => {
    if (!timeZone) return date.toISOString().substring(0, 7);

    try {
        const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone,
            year: 'numeric',
            month: '2-digit'
        }).formatToParts(date);

        const year = parts.find((part) => part.type === 'year')?.value;
        const month = parts.find((part) => part.type === 'month')?.value;

        if (year && month) {
            return `${year}-${month}`;
        }
    } catch {
        // fallback handled below
    }

    return date.toISOString().substring(0, 7);
};

const getCurrentMonth = () => {
    const now = new Date();

    if (USAGE_TIMEZONE) {
        return getMonthFromDate(now, USAGE_TIMEZONE);
    }

    const referenceDate = new Date(now.getTime() + 12 * 60 * 60 * 1000);
    return referenceDate.toISOString().substring(0, 7);
};

const AuthContext = createContext<AuthContextType>({
    user: null,
    profile: null,
    usage: null,
    loading: true,
    planName: 'free',
    planLabel: PLAN_LABELS.free,
    isPaid: false,
    isPro: false,
    isAdmin: false,
    limits: PLAN_LIMITS.free,
    canCreateStudy: () => true,
    canUseFeynman: () => true,
    incrementUsage: async () => { },
    signOut: async () => { },
    refreshProfile: async () => { },
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [usage, setUsage] = useState<UserUsage | null>(null);
    const [loading, setLoading] = useState(true);

    const activeUserId = useRef<string | null>(null);
    const lastProfileRefreshAt = useRef<number>(0);

    const resolvePlanName = (status?: SubscriptionStatus | null): PlanName => {
        if (status === 'starter' || status === 'pro' || status === 'free') return status;
        if (status === 'premium') return 'pro';
        return 'free';
    };

    const planName = resolvePlanName(profile?.subscription_status);
    const limits = PLAN_LIMITS[planName];
    const planLabel = PLAN_LABELS[planName];
    const isAdmin = Boolean(profile?.is_admin);
    const isPaid = isAdmin || planName !== 'free';
    const isPro = planName === 'pro';

    const createEmptyUsage = (userId: string, month: string): UserUsage => ({
        user_id: userId,
        month,
        roadmaps_created: 0,
        feynman_used: 0,
        pdf_exports: 0,
        youtube_minutes_used: 0,
        web_research_used: 0,
        chat_messages: 0,
        monthly_tokens_used: 0,
        chat_tokens_used: 0,
        updated_at: new Date().toISOString()
    });

    const normalizeUsage = (data: Partial<UserUsage> | null, userId: string, month: string) => {
        const base = createEmptyUsage(userId, month);
        if (!data || data.month !== month) {
            return base;
        }
        return { ...base, ...data, month };
    };

    const getUsageStorageKey = (userId: string, month: string) => `${USAGE_STORAGE_PREFIX}:${userId}:${month}`;

    const loadLocalUsage = (userId: string, month: string): UserUsage | null => {
        const raw = localStorage.getItem(getUsageStorageKey(userId, month));
        if (!raw) return null;
        try {
            return JSON.parse(raw) as UserUsage;
        } catch {
            return null;
        }
    };

    const saveLocalUsage = (data: UserUsage) => {
        localStorage.setItem(getUsageStorageKey(data.user_id, data.month), JSON.stringify(data));
    };

    const getSupabaseClient = () => {
        if (!supabase) {
            console.error('Supabase não configurado');
            return null;
        }
        return supabase;
    };

    useEffect(() => {
        if (!Capacitor.isNativePlatform()) return;
        const client = getSupabaseClient();
        if (!client) return;

        const handleUrl = async (url?: string) => {
            if (!url) return;
            console.log('[Auth] Deep link recebido:', url);

            // FIX: Manual parsing for Implicit Flow (Hashes) from Deep Links
            // getSessionFromUrl often fails with custom schemes in Capacitor
            if (url.includes('access_token') && (url.includes('#') || url.includes('?'))) {
                try {
                    console.log('🔵 [Auth] Tentando parse manual do token no deep link...');
                    // Extract the part after # or ?
                    const fragment = url.includes('#') ? url.split('#')[1] : url.split('?')[1];
                    const params = new URLSearchParams(fragment);
                    const access_token = params.get('access_token');
                    const refresh_token = params.get('refresh_token');

                    if (access_token && refresh_token) {
                        const { data, error } = await client.auth.setSession({ access_token, refresh_token });
                        if (error) throw error;
                        console.log('🟢 [Auth] Sessão via Deep Link definida com sucesso:', data.session?.user?.email);
                        return; // Sucesso, não precisa tentar os outros métodos
                    }
                } catch (err) {
                    console.error('🔴 [Auth] Erro no parse manual do deep link:', err);
                }
            }

            try {
                // Em v2, exchangeCodeForSession é para PKCE. Se falhar, tentamos o manual acima.
                // Se chegou aqui, talvez seja um link com 'code' (PKCE)
                if (url.includes('code=')) {
                    const { error } = await client.auth.exchangeCodeForSession(url);
                    if (error) throw error;
                }
            } catch (error) {
                console.error('Erro ao processar callback OAuth:', error);
            } finally {
                try {
                    await Browser.close();
                } catch {
                    // ignore
                }
            }
        };

        // Deep link quando o app já está aberto
        // App.addListener retorna uma Promise com o handle
        let listenerHandle: any;
        App.addListener('appUrlOpen', ({ url }) => handleUrl(url)).then(handle => {
            listenerHandle = handle;
        });

        // Deep link quando o app abre "frio"
        App.getLaunchUrl()
            .then((launchUrl) => {
                if (launchUrl && launchUrl.url) {
                    handleUrl(launchUrl.url);
                }
            })
            .catch((error) => console.error('Erro ao ler launchUrl:', error));

        return () => {
            if (listenerHandle) {
                listenerHandle.remove();
            }
        };
    }, []);

    const syncGoogleProfile = async (authUser: User) => {
        const client = getSupabaseClient();
        if (!client) return;

        const googleName = authUser.user_metadata?.full_name ||
            authUser.user_metadata?.name ||
            authUser.email?.split('@')[0];
        const googleAvatar = authUser.user_metadata?.avatar_url ||
            authUser.user_metadata?.picture;
        const googleEmail = authUser.email;

        try {
            const { data: existingProfile } = await client
                .from('users')
                .select('id, full_name, avatar_url')
                .eq('id', authUser.id)
                .single();

            if (activeUserId.current !== authUser.id) return;
            if (!existingProfile) {
                console.log('Criando novo perfil com dados do Google...');
                await client.from('users').insert({
                    id: authUser.id,
                    email: googleEmail,
                    full_name: googleName,
                    avatar_url: googleAvatar,
                    subscription_status: 'free'
                });
                // Send signup welcome email via API (fire-and-forget)
                client.auth.getSession().then(({ data }) => {
                    const token = data.session?.user.id === authUser.id ? data.session.access_token : undefined;
                    if (token) {
                        fetch('/api/onboarding', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                        }).catch(() => {});
                    }
                });
                return;
            }

            const updates: Record<string, string> = {};
            if (!existingProfile.full_name && googleName) updates.full_name = googleName;
            if (!existingProfile.avatar_url && googleAvatar) updates.avatar_url = googleAvatar;

            if (Object.keys(updates).length > 0) {
                console.log('Atualizando perfil com dados do Google:', updates);
                await client.from('users').update(updates).eq('id', authUser.id);
            }
        } catch (error) {
            console.error('Erro ao sincronizar perfil Google (ignorado):', error);
        }
    };

    const fetchUsage = async (userId: string) => {
        if (activeUserId.current !== userId) return;
        const client = getSupabaseClient();
        const currentMonth = getCurrentMonth();

        if (!client) {
            const localUsage = loadLocalUsage(userId, currentMonth);
            setUsage(normalizeUsage(localUsage, userId, currentMonth));
            return;
        }

        try {
            let { data, error } = await client
                .from('user_usage_monthly')
                .select('*')
                .eq('user_id', userId)
                .eq('month', currentMonth)
                .single();

            if (activeUserId.current !== userId) return;
            if (error && error.code === 'PGRST116') {
                const { data: newData, error: insertError } = await client
                    .from('user_usage_monthly')
                    .insert([createEmptyUsage(userId, currentMonth)])
                    .select()
                    .single();

                if (!insertError) data = newData;
            }

            if (activeUserId.current !== userId) return;
            if (data) {
                const normalized = normalizeUsage(data, userId, currentMonth);
                setUsage(normalized);
                saveLocalUsage(normalized);
            } else {
                setUsage(normalizeUsage(null, userId, currentMonth));
            }
        } catch (error) {
            console.error('Erro ao buscar consumo:', error);
            if (activeUserId.current !== userId) return;
            const localUsage = loadLocalUsage(userId, currentMonth);
            setUsage(normalizeUsage(localUsage, userId, currentMonth));
        }
    };

    const fetchProfile = async (userId: string) => {
        if (activeUserId.current !== userId) return;
        const client = getSupabaseClient();
        if (!client) return;

        try {
            const { data, error } = await client
                .from('users')
                .select('*')
                .eq('id', userId)
                .single();

            if (activeUserId.current !== userId) return;
            if (data) {
                setProfile(data);
                await fetchUsage(userId);
            } else {
                setProfile(null);
                setUsage(null);
            }
        } catch (error) {
            console.error('Erro crítico ao buscar perfil:', error);
            if (activeUserId.current !== userId) return;
            setProfile(null);
            setUsage(null);
        }
    };

    useEffect(() => {
        if (!user?.id || !usage?.month) return;
        const currentMonth = getCurrentMonth();
        if (usage.month !== currentMonth) {
            fetchUsage(user.id);
        }
    }, [user?.id, usage?.month]);

    useEffect(() => {
        const client = getSupabaseClient();
        if (!client) {
            setLoading(false);
            return;
        }

        let profileLoad: ReturnType<typeof setTimeout> | undefined;
        let authTimeout = setTimeout(() => setLoading(false), 12_000);
        const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
            const authUser = session?.user ?? null;
            const userId = authUser?.id ?? null;
            setUser(authUser);
            if (authUser && activeUserId.current === userId) return;
            activeUserId.current = userId;
            clearTimeout(profileLoad);
            clearTimeout(authTimeout);
            setProfile(null);
            setUsage(null);

            if (!authUser) {
                setLoading(false);
                return;
            }

            lastProfileRefreshAt.current = 0;
            setLoading(true);
            authTimeout = setTimeout(() => setLoading(false), 12_000);
            // Supabase holds its auth lock while notifying subscribers.
            profileLoad = setTimeout(() => {
                void syncGoogleProfile(authUser)
                    .then(() => fetchProfile(authUser.id))
                    .finally(() => {
                        if (activeUserId.current !== userId) return;
                        clearTimeout(authTimeout);
                        setLoading(false);
                    });
            }, 0);
        });

        return () => {
            activeUserId.current = null;
            clearTimeout(profileLoad);
            clearTimeout(authTimeout);
            subscription.unsubscribe();
        };
    }, []);

    const signOut = async () => {
        const client = getSupabaseClient();
        if (!client) return;
        setLoading(true);
        await client.auth.signOut();
        setUser(null);
        setProfile(null);
        setUsage(null);
        setLoading(false);
    };


    const refreshProfile = async () => {
        if (user) await fetchProfile(user.id);
    };

    const refreshProfileThrottled = async () => {
        if (!user) return;
        const now = Date.now();
        if (now - lastProfileRefreshAt.current < 15000) return; // 15s
        lastProfileRefreshAt.current = now;
        await fetchProfile(user.id);
    };

    // Auto-refresh do perfil ao voltar para o app/aba (ajuda a capturar upgrades via webhook)
    useEffect(() => {
        const onFocus = () => refreshProfileThrottled();
        const onVis = () => {
            if (document.visibilityState === 'visible') refreshProfileThrottled();
        };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVis);
        return () => {
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('visibilitychange', onVis);
        };
    }, [user?.id]);

    const canCreateStudy = () => {
        // Admin sempre pode criar
        if (isAdmin) return true;

        // Se perfil ainda não carregou, permite (evita falso bloqueio)
        if (!profile) {
            console.log('[canCreateStudy] Perfil não carregado, permitindo...');
            return true;
        }

        // Se usage não carregou, assume que pode criar
        if (!usage) {
            console.log('[canCreateStudy] Usage não carregado, permitindo...');
            return true;
        }

        const currentMonth = getCurrentMonth();
        if (usage.month !== currentMonth) {
            console.log('[canCreateStudy] Usage de outro mes, permitindo...');
            return true;
        }

        // Verifica limite considerando o plano
        const canCreate = usage.roadmaps_created < limits.roadmaps;
        console.log(`[canCreateStudy] Plan: ${planName}, Created: ${usage.roadmaps_created}, Limit: ${limits.roadmaps}, Can: ${canCreate}`);
        return canCreate;
    };

    const canUseFeynman = () => {
        if (isAdmin) return true;
        if (isPaid) return true;
        if (!usage) return true;
        return usage.month !== getCurrentMonth() || usage.feynman_used < FREE_FEYNMAN_LIMIT;
    };

    const incrementUsage = async (updates: Partial<Record<UsageMetric, number>>) => {
        if (!user) return;
        const client = getSupabaseClient();
        const currentMonth = getCurrentMonth();
        const current = normalizeUsage(usage, user.id, currentMonth);
        const updatedAt = new Date().toISOString();

        const nextUsage = { ...current, updated_at: updatedAt };
        Object.entries(updates).forEach(([key, value]) => {
            if (typeof value !== 'number') return;
            const typedKey = key as keyof UserUsage;
            const currentValue = (nextUsage[typedKey] as number) || 0;
            (nextUsage as Record<string, unknown>)[typedKey] = currentValue + value;
        });

        setUsage(nextUsage);
        saveLocalUsage(nextUsage);

        if (!client) return;

        try {
            const updateFields: Record<string, number | string> = { updated_at: updatedAt };
            Object.keys(updates).forEach((key) => {
                const typedKey = key as UsageMetric;
                updateFields[typedKey] = nextUsage[typedKey] as number;
            });
            await client
                .from('user_usage_monthly')
                .update(updateFields)
                .eq('user_id', user.id)
                .eq('month', currentMonth);
        } catch (error) {
            console.error('Erro ao incrementar uso:', error);
        }
    };

    return (
        <AuthContext.Provider value={{ user, profile, usage, loading, planName, planLabel, isPaid, isPro, isAdmin, limits, canCreateStudy, canUseFeynman, incrementUsage, signOut, refreshProfile }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
