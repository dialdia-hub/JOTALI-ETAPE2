import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Variables d’environnement manquantes : vérifiez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans Settings > Secrets.',
  );
}

export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey);

export const JOTALI_SUPPORT_WHATSAPP = '221000000000';

export function normaliserNumero(brut: string): string {
  let n = brut.replace(/[^0-9+]/g, '');
  if (n.startsWith('+221')) n = n.slice(4);
  else if (n.startsWith('221')) n = n.slice(3);
  n = n.replace(/^0+/, '');
  return '221' + n;
}

export function estNumeroValide(brut: string): boolean {
  const n = normaliserNumero(brut);
  return /^221(7[067]|76|77|78)[0-9]{7}$/.test(n) || /^221[0-9]{9}$/.test(n);
}

export function emailDepuisNumero(numero: string): string {
  return `${normaliserNumero(numero)}@jotali.local`;
}
