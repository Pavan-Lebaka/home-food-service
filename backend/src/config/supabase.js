import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';
import { ApiError } from '../utils/ApiError.js';

const client = env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      db: { retry: false },
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(5000) }) }
    })
  : null;

export function database() {
  if (!client) throw new ApiError(503, 'The kitchen database is unavailable. Please try again later.');
  return client;
}

export async function readResult(query) {
  const { data, error } = await query;
  if (error) throw new ApiError(503, 'The kitchen database could not complete this request. Please retry.');
  return data;
}

export async function checkSupabaseHealth() {
  try {
    await Promise.all([
      readResult(database().from('orders').select('id,request_hash,archived').limit(1)),
      readResult(database().from('products').select('id,variant_prices').limit(1))
    ]);
    return { connected: true, tableReady: true };
  } catch {
    return { connected: false, tableReady: false };
  }
}
