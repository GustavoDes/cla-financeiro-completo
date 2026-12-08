import { createClient } from '@supabase/supabase-js'
// lido antes de o cliente limpar o endereço
export const recuperando = location.hash.includes('type=recovery')
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
