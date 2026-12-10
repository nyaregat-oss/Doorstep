export type SupabasePublicConfig = { url: string; key: string };

export function hasSupabasePublicConfig(): boolean {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
    && (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
      || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()),
  );
  if (!configured) return false;
  try { return getSupabasePublicConfig() !== null; }
  catch { return false; }
}

/** Read only the public project URL and anon/publishable key. Never use a service role key here. */
export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)?.trim();
  if (!rawUrl || !key) return null;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must be the Supabase project URL, such as https://your-project.supabase.co.');
  }

  const localHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !localHttp) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must use HTTPS (HTTP is allowed only for local Supabase).');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL must be the project root only. Do not append /rest/v1, /auth/v1, a path, or credentials.');
  }

  return { url: parsed.origin, key };
}
