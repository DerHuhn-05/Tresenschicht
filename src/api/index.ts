import { DemoApi } from './demo';
import { SupabaseApi } from './supabase';
import type { Api } from './types';
import { withCache } from './cache';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Mit Supabase-Zugangsdaten echtes Backend, sonst Demo-Modus im Browser. Davor ein Zwischenspeicher (cache.ts). */
export const api: Api = withCache(url && key ? new SupabaseApi(url, key) : new DemoApi());
export * from './types';
