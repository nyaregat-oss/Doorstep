'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isValidEmail, normalizeEmail } from '@/lib/auth-validation';
import { categories } from '@/lib/catalog';

type FormState = { error?: string; message?: string };
function siteUrl(): string | null {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!configured && process.env.NODE_ENV !== 'production') return 'http://localhost:3000';
  if (!configured) return null;
  try {
    const parsed = new URL(configured);
    const localHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if ((!localHttp && parsed.protocol !== 'https:') || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch { return null; }
}

function logAuthFailure(flow: string, error: unknown) {
  const candidate = error && typeof error === 'object'
    ? error as { code?: unknown; status?: unknown; name?: unknown; message?: unknown }
    : {};
  const code = typeof candidate.code === 'string' && /^[a-z0-9_-]{1,80}$/i.test(candidate.code) ? candidate.code : undefined;
  const status = typeof candidate.status === 'number' && Number.isInteger(candidate.status) ? candidate.status : undefined;
  const name = typeof candidate.name === 'string' && /^[a-z0-9 _-]{1,80}$/i.test(candidate.name) ? candidate.name : undefined;
  const message = typeof candidate.message === 'string'
    ? candidate.message
      .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[redacted email]')
      .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted URL]')
      .replace(/\bBearer\s+[^\s]+/gi, 'Bearer [redacted]')
      .replace(/\b(?:sb_(?:publishable|secret)_[a-z0-9_-]+|eyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+)\b/gi, '[redacted key]')
      .replace(/\+?\d[\d\s().-]{6,}\d/g, '[redacted number]')
      .replace(/[\r\n\t]+/g, ' ')
      .slice(0, 240)
    : undefined;
  console.error(`[doorstep-auth] ${flow} failed`, { code, status, name, message });
}

function registrationError(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (['email_exists', 'user_already_exists'].includes(code)) return 'An account may already use this email. Try signing in or request a password reset.';
  if (code === 'weak_password') return 'Choose a stronger password and try again.';
  if (['invalid_email', 'email_address_invalid'].includes(code)) return 'Check the email address and try again.';
  if (['signup_disabled', 'email_provider_disabled'].includes(code)) return 'New account registration is disabled for the connected authentication project. Contact Doorstep support.';
  if (['over_email_send_rate_limit', 'over_request_rate_limit'].includes(code)) return 'Too many account or verification attempts were made. Wait a few minutes and try again.';
  if (code === 'unexpected_failure') return 'The authentication service could not finish account setup. Please try again shortly; if it continues, contact Doorstep support.';
  return 'We could not create the account right now. Check your details and try again.';
}

export async function registerAction(_state: FormState, formData: FormData): Promise<FormState> {
  const fullName = String(formData.get('full_name') || '').trim();
  const email = normalizeEmail(formData.get('email'));
  const password = String(formData.get('password') || '');
  const role = formData.get('role') === 'provider' ? 'provider' : 'customer';
  const phone = String(formData.get('phone') || '').trim();
  const businessName = String(formData.get('business_name') || '').trim();
  const category = String(formData.get('category') || '').trim();
  const location = String(formData.get('location') || '').trim();
  if (fullName.length < 2 || fullName.length > 120 || !isValidEmail(email) || password.length < 8 || password.length > 128) return { error: 'Enter your name, a valid email, and a password between 8 and 128 characters.' };
  if (phone.length > 32 || (phone && (!/^\+?[0-9 ()-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15))) return { error: 'Enter a valid phone number, or leave the field blank.' };
  if (role === 'provider' && (businessName.length < 2 || businessName.length > 120 || location.length < 2 || location.length > 160 || !categories.some(([name]) => name === category))) return { error: 'Enter your business name, choose a service category, and add your town or area.' };

  const baseUrl = siteUrl();
  if (!baseUrl) return { error: 'Set NEXT_PUBLIC_SITE_URL to this deployment’s HTTPS domain and add its /auth/callback URL to the Supabase Auth redirect allowlist.' };
  let supabase;
  try { supabase = await createClient(); } catch (error) {
    logAuthFailure('register configuration', error);
    return { error: 'Doorstep authentication is not configured. Check the Supabase project URL and public anon or publishable key.' };
  }
  try {
    const { error } = await supabase.auth.signUp({
      email, password,
      options: {
        emailRedirectTo: `${baseUrl}/auth/callback?next=${encodeURIComponent(role === 'provider' ? '/dashboard/provider' : '/dashboard/customer')}`,
        data: { full_name: fullName, phone, role, business_name: businessName, category, location },
      },
    });
    if (error) {
      logAuthFailure('register', error);
      return { error: registrationError(error) };
    }
  } catch (error) {
    logAuthFailure('register transport', error);
    return { error: 'We could not reach the authentication service. Check your connection and try again.' };
  }
  return redirect('/login?checkEmail=1');
}

export async function loginAction(_state: FormState, formData: FormData): Promise<FormState> {
  const email = normalizeEmail(formData.get('email'));
  const password = String(formData.get('password') || '');
  if (!isValidEmail(email) || !password || password.length > 128) return { error: 'Email or password is incorrect, or the email has not been verified.' };
  let supabase;
  try { supabase = await createClient(); } catch (error) {
    logAuthFailure('login configuration', error);
    return { error: 'Doorstep authentication is not configured. Check the Supabase project URL and public anon or publishable key.' };
  }
  let data;
  let error;
  try { ({ data, error } = await supabase.auth.signInWithPassword({ email, password })); }
  catch (requestError) {
    logAuthFailure('login transport', requestError);
    return { error: 'We could not reach the authentication service. Check your connection and try again.' };
  }
  if (error) logAuthFailure('login', error);
  if (error || !data.user) return { error: 'Email or password is incorrect, or the email has not been verified.' };
  const { data: profile, error: profileError } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
  if (profileError || !profile || !['customer', 'provider'].includes(profile.role)) {
    if (profileError) logAuthFailure('login profile lookup', profileError);
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) logAuthFailure('login cleanup', signOutError);
    return { error: 'Your account profile is not ready yet. Please try again later or contact Doorstep support.' };
  }
  return redirect(profile?.role === 'provider' ? '/dashboard/provider' : '/dashboard/customer');
}

export async function requestPasswordResetAction(_state: FormState, formData: FormData): Promise<FormState> {
  const email = normalizeEmail(formData.get('email'));
  if (!isValidEmail(email)) return { message: 'If an account matches that email, password reset instructions will arrive shortly.' };
  try {
    const baseUrl = siteUrl();
    if (!baseUrl) throw new Error('NEXT_PUBLIC_SITE_URL is missing or invalid');
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${baseUrl}/auth/callback?next=${encodeURIComponent('/reset-password?mode=update')}`,
    });
    if (error) logAuthFailure('password reset request', error);
  } catch (error) {
    logAuthFailure('password reset request', error);
  }
  return { message: 'If an account matches that email, password reset instructions will arrive shortly.' };
}

export async function updatePasswordAction(_state: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get('password') || '');
  if (password.length < 8 || password.length > 128) return { error: 'Choose a password between 8 and 128 characters.' };
  let supabase;
  try { supabase = await createClient(); } catch (error) {
    logAuthFailure('password update configuration', error);
    return { error: 'The password reset session is unavailable. Request a new reset email.' };
  }
  let error;
  try { ({ error } = await supabase.auth.updateUser({ password })); }
  catch (requestError) {
    logAuthFailure('password update transport', requestError);
    return { error: 'We could not reach the authentication service. Request a new reset email and try again.' };
  }
  if (error) logAuthFailure('password update', error);
  if (error) return { error: 'We could not update the password. Request a new reset email and try again.' };
  return { message: 'Your password has been updated. You can now sign in.' };
}

export async function logoutAction() {
  let failed = false;
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();
    failed = Boolean(error);
  } catch (error) {
    failed = true;
    logAuthFailure('sign out', error);
  }
  if (failed) console.error('[doorstep-auth] sign out returned an error');
  if (failed) redirect('/login?signout=0');
  redirect('/');
}
