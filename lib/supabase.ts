import "server-only";
import { createClient } from "@supabase/supabase-js";

export type Summary = {
  id: number;
  url: string;
  title: string | null;
  summary: string;
  model: string | null;
  created_at: string;
};

// Server-only client. The key lives in a non-public env var and RLS on the
// `summaries` table only allows SELECT and INSERT for it.
export function supabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY are not set");
  return createClient(url, key, { auth: { persistSession: false } });
}
