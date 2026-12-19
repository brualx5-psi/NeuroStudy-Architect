import { getSupabaseAdmin } from './supabase.js';

export async function recordFirstPayment(userId: string) {
  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;
    const { error } = await supabase.rpc('record_funnel_payment', { p_user_id: userId });
    if (error) console.error('[funnel] payment event unavailable', error.code);
  } catch (error) {
    console.error('[funnel] payment event failed', error);
  }
}
