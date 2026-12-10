import { afterEach, describe, expect, it } from 'vitest';
import { getSupabasePublicConfig, hasSupabasePublicConfig } from './config';

const original = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  publishable: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

afterEach(() => {
  if (original.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = original.url;
  if (original.anon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = original.anon;
  if (original.publishable === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = original.publishable;
});

describe('Supabase public configuration', () => {
  it('accepts the project root and a publishable key', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co/';
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_example';
    expect(getSupabasePublicConfig()).toEqual({ url: 'https://project.supabase.co', key: 'sb_publishable_example' });
  });

  it('rejects REST or Auth endpoint suffixes instead of building malformed requests', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co/rest/v1';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-key';
    expect(() => getSupabasePublicConfig()).toThrow(/project root only/);
  });

  it('rejects insecure non-local HTTP URLs and URLs containing credentials', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-key';
    expect(() => getSupabasePublicConfig()).toThrow(/HTTPS/);
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://user:password@project.supabase.co';
    expect(() => getSupabasePublicConfig()).toThrow(/project root only/);
  });

  it('returns null when the public settings are absent', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    expect(hasSupabasePublicConfig()).toBe(false);
    expect(getSupabasePublicConfig()).toBeNull();
  });
});
