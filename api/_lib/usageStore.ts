import { getSupabaseAdmin } from './supabase.js';
import { PlanName } from './planLimits.js';
import { UsageSnapshot } from './usageLimits.js';

export type UsageRow = {
  id?: string;
  user_id: string;
  month: string;
  plan: PlanName;
  roadmaps_created: number;
  web_searches_used: number;
  youtube_minutes_used: number;
  chat_messages: number;
  tokens_estimated: number;
  tokens_used: number;
  chat_tokens_estimated: number;
  chat_tokens_used: number;
  created_at?: string;
  updated_at?: string;
};

export type UserAccess = {
  planName: PlanName;
  isAdmin: boolean;
};

export type UsageDeltas = Partial<
  Pick<
    UsageRow,
    | 'roadmaps_created'
    | 'web_searches_used'
    | 'youtube_minutes_used'
    | 'chat_messages'
    | 'tokens_estimated'
    | 'tokens_used'
    | 'chat_tokens_estimated'
    | 'chat_tokens_used'
  >
>;

const globalStore = globalThis as typeof globalThis & { __usageStore?: Map<string, UsageRow> };
const localStore = globalStore.__usageStore || new Map<string, UsageRow>();
globalStore.__usageStore = localStore;

const toNumber = (value: unknown): number => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const normalizeUsageRow = (row: UsageRow): UsageRow => ({
  ...row,
  roadmaps_created: toNumber(row.roadmaps_created),
  web_searches_used: toNumber(row.web_searches_used),
  youtube_minutes_used: toNumber(row.youtube_minutes_used),
  chat_messages: toNumber(row.chat_messages),
  tokens_estimated: toNumber(row.tokens_estimated),
  tokens_used: toNumber(row.tokens_used),
  chat_tokens_estimated: toNumber(row.chat_tokens_estimated),
  chat_tokens_used: toNumber(row.chat_tokens_used)
});

const mapPlanName = (status?: string | null): PlanName => {
  if (status === 'starter' || status === 'pro' || status === 'free') return status;
  if (status === 'premium') return 'pro';
  return 'free';
};

const createEmptyUsage = (userId: string, month: string, plan: PlanName): UsageRow => ({
  user_id: userId,
  month,
  plan,
  roadmaps_created: 0,
  web_searches_used: 0,
  youtube_minutes_used: 0,
  chat_messages: 0,
  tokens_estimated: 0,
  tokens_used: 0,
  chat_tokens_estimated: 0,
  chat_tokens_used: 0,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
});

const parseIsoTime = (iso?: string | null): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

const getEffectivePlan = (row: any): PlanName => {
  const override = mapPlanName(row?.manual_plan_override);
  const exp = parseIsoTime(row?.manual_override_expires_at);
  const now = Date.now();
  if (row?.manual_plan_override && override && exp && exp > now) {
    return override;
  }
  return mapPlanName(row?.subscription_status);
};

export const getUserPlan = async (userId: string): Promise<PlanName> => {
  const supabase = getSupabaseAdmin();
  if (!supabase) return 'free';
  const { data, error } = await supabase
    .from('users')
    .select('subscription_status, manual_plan_override, manual_override_expires_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    console.warn('[usageStore] getUserPlan fallback to free', error.message);
    return 'free';
  }
  return getEffectivePlan(data);
};

export const getUserAccess = async (userId: string): Promise<UserAccess> => {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { planName: 'free', isAdmin: false };
  const { data, error } = await supabase
    .from('users')
    .select('subscription_status, is_admin, manual_plan_override, manual_override_expires_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    console.warn('[usageStore] getUserAccess fallback to free', error.message);
    return { planName: 'free', isAdmin: false };
  }
  return {
    planName: getEffectivePlan(data),
    isAdmin: Boolean(data?.is_admin)
  };
};

const getMonthFromDate = (date: Date, timeZone?: string): string => {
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
    // Fallback handled below if timezone is invalid
  }

  return date.toISOString().substring(0, 7);
};

export const getCurrentMonth = () => {
  const timeZone = process.env.USAGE_TIMEZONE || process.env.TZ;
  const now = new Date();

  if (timeZone) {
    return getMonthFromDate(now, timeZone);
  }

  const referenceDate = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  return referenceDate.toISOString().substring(0, 7);
};

export const ensureUsageRow = async (
  userId: string,
  month: string,
  plan: PlanName
): Promise<UsageRow> => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const key = `${userId}:${month}`;
    const existing = localStore.get(key);
    if (existing) return existing;
    const created = createEmptyUsage(userId, month, plan);
    localStore.set(key, created);
    return created;
  }

  try {
    const { data, error } = await supabase
      .from('user_usage_monthly')
      .select('*')
      .eq('user_id', userId)
      .eq('month', month)
      .single();

    if (data && !error) {
      return normalizeUsageRow(data as UsageRow);
    }

    // When creating new record, fetch actual plan from users table to avoid using default 'free'
    const actualPlan = await getUserPlan(userId);
    const fresh = createEmptyUsage(userId, month, actualPlan);
    const { data: inserted, error: insertError } = await supabase
      .from('user_usage_monthly')
      .insert([fresh])
      .select()
      .single();

    if (insertError || !inserted) {
      const key = `${userId}:${month}`;
      localStore.set(key, fresh);
      return fresh;
    }

    return normalizeUsageRow(inserted as UsageRow);
  } catch {
    const key = `${userId}:${month}`;
    const existing = localStore.get(key);
    if (existing) return existing;
    const created = createEmptyUsage(userId, month, plan);
    localStore.set(key, created);
    return created;
  }
};

export const getUsage = async (userId: string, month: string): Promise<UsageRow | null> => {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return localStore.get(`${userId}:${month}`) || null;
  }

  try {
    const { data, error } = await supabase
      .from('user_usage_monthly')
      .select('*')
      .eq('user_id', userId)
      .eq('month', month)
      .single();

    if (error || !data) return null;
    return normalizeUsageRow(data as UsageRow);
  } catch {
    return localStore.get(`${userId}:${month}`) || null;
  }
};

const addUsageDeltas = (current: UsageRow, deltas: UsageDeltas): UsageRow => {
  const updatedAt = Math.max(Date.now(), (parseIsoTime(current.updated_at) ?? 0) + 1);
  const next = { ...current, updated_at: new Date(updatedAt).toISOString() };
  for (const key of Object.keys(deltas) as (keyof UsageDeltas)[]) {
    const delta = deltas[key];
    if (typeof delta === 'number') next[key] = current[key] + delta;
  }
  return next;
};

export const incrementUsage = async (
  userId: string,
  month: string,
  plan: PlanName,
  deltas: UsageDeltas,
  { requirePersisted = false } = {}
): Promise<UsageRow> => {
  const supabase = getSupabaseAdmin();
  const key = `${userId}:${month}`;
  if (!supabase) {
    const current = localStore.get(key) || createEmptyUsage(userId, month, plan);
    const next = addUsageDeltas(current, deltas);
    localStore.set(key, next);
    return next;
  }

  let current = await ensureUsageRow(userId, month, plan);
  try {
    // Re-read after a concurrent update instead of replacing another request's counters.
    for (let attempt = 0; attempt < 4; attempt++) {
      const next = addUsageDeltas(current, deltas);
      const { data, error } = await supabase
        .from('user_usage_monthly')
        .update({
          roadmaps_created: next.roadmaps_created,
          web_searches_used: next.web_searches_used,
          youtube_minutes_used: next.youtube_minutes_used,
          chat_messages: next.chat_messages,
          tokens_estimated: next.tokens_estimated,
          tokens_used: next.tokens_used,
          chat_tokens_estimated: next.chat_tokens_estimated,
          chat_tokens_used: next.chat_tokens_used,
          updated_at: next.updated_at
        })
        .eq('user_id', userId)
        .eq('month', month)
        .eq('updated_at', current.updated_at)
        .select();
      if (error) throw error;
      const [saved] = data ?? [];
      if (!saved) {
        current = await ensureUsageRow(userId, month, plan);
        continue;
      }

      try {
        await supabase
          .from('user_usage')
          .update({
            roadmaps_created: next.roadmaps_created,
            youtube_minutes_used: next.youtube_minutes_used,
            web_research_used: next.web_searches_used,
            chat_messages: next.chat_messages,
            monthly_tokens_used: next.tokens_used || next.tokens_estimated,
            chat_tokens_used: next.chat_tokens_used || next.chat_tokens_estimated,
            updated_at: next.updated_at
          })
          .eq('user_id', userId)
          .eq('month', month)
          .lt('updated_at', next.updated_at);
      } catch {
        // The legacy mirror is best effort. The monthly row has already been updated.
      }
      return normalizeUsageRow(saved as UsageRow);
    }
    throw new Error('Monthly usage update conflicted repeatedly');
  } catch (error) {
    if (requirePersisted) throw error;
    console.error('[incrementUsage] Failed to persist monthly usage:', error);
    const next = addUsageDeltas(current, deltas);
    localStore.set(key, next);
    return next;
  }
};

export const toUsageSnapshot = (row: UsageRow | null): UsageSnapshot => ({
  roadmaps_created: toNumber(row?.roadmaps_created),
  youtube_minutes_used: toNumber(row?.youtube_minutes_used),
  web_research_used: toNumber(row?.web_searches_used),
  chat_messages: toNumber(row?.chat_messages),
  monthly_tokens_used: (() => {
    const actual = toNumber(row?.tokens_used);
    const estimated = toNumber(row?.tokens_estimated);
    return actual > 0 ? actual : estimated;
  })(),
  chat_tokens_used: (() => {
    const actual = toNumber(row?.chat_tokens_used);
    const estimated = toNumber(row?.chat_tokens_estimated);
    return actual > 0 ? actual : estimated;
  })()
});
