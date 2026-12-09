import { createClient } from '@supabase/supabase-js';
import metroRaw from '../data/metroData.json';
import {
  AuthResponse,
  LoginRequest,
  OtpRequestPayload,
  OtpRequestResponse,
  OtpVerifyPayload,
  OtpVerifyResponse,
  RegisterRequest,
  ResetPasswordRequest,
  SavedMemberItem,
  SearchHistoryCreate,
  SearchHistoryCreateResponse,
  SearchHistoryFriend,
  SearchHistoryItem,
  Station,
  UpdateProfileRequest,
  UserProfile,
} from '../types';

export const SUPABASE_URL = (
  import.meta.env.VITE_SUPABASE_URL || 'https://oxrdhcvgztiryjyyapgx.supabase.co'
).trim();

export const SUPABASE_PUBLISHABLE_KEY = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_gfTzPaBjpPR1_JI41g9NlA_HIAoHRzw'
).trim();

export const isSupabaseConfigured = (): boolean =>
  Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

const REMEMBER_ME_PREF_KEY = 'metro_auth_remember_v1';
const STATIC_STATIONS: Station[] = metroRaw.stations as Station[];

export class SupabaseApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'SupabaseApiError';
    this.status = status;
  }
}

export function setAuthRememberPreference(rememberMe: boolean): void {
  try {
    localStorage.setItem(REMEMBER_ME_PREF_KEY, rememberMe ? '1' : '0');
  } catch {
    // Ignore restricted storage contexts
  }
}

function getAuthRememberPreference(): boolean {
  try {
    return localStorage.getItem(REMEMBER_ME_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

const dynamicAuthStorage = {
  getItem(key: string): string | null {
    try {
      return sessionStorage.getItem(key) || localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      if (getAuthRememberPreference()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage quota errors
    }
  },
  removeItem(key: string): void {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      // Ignore
    }
  },
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: dynamicAuthStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

function stationNameLookup(stationId: string): string {
  return STATIC_STATIONS.find((s) => s.id === stationId)?.name || stationId;
}

function maskEmailLocal(email: string): string {
  const [local = '', domain = ''] = email.trim().split('@');
  if (!domain) return email;
  const prefix = local.length > 2 ? local.slice(0, 2) : local.slice(0, 1);
  return `${prefix}***@${domain}`;
}

function normalizeOptionalPhoneClient(rawPhone?: string): string {
  const trimmed = (rawPhone || '').trim();
  if (!trimmed) return '';
  const cleaned = trimmed.replace(/[\s\-().]+/g, '');
  const hasPlus = cleaned.startsWith('+');
  let digits = cleaned.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return hasPlus || digits.length > 10 ? `+${digits}` : digits;
  }
  throw new SupabaseApiError('Please enter a valid 10-digit mobile number or leave it blank.', 400);
}

function formatSupabaseAuthError(err: any, fallback: string): SupabaseApiError {
  const rawMsg = String(err?.message || fallback);
  const lower = rawMsg.toLowerCase();
  if (lower.includes('already registered') || lower.includes('already exists')) {
    return new SupabaseApiError('An account with this email already exists.', 409);
  }
  if (lower.includes('rate limit') || err?.status === 429) {
    return new SupabaseApiError('Too many email requests. Please wait a minute and try again.', 429);
  }
  if (lower.includes('error sending') || lower.includes('not authorized')) {
    return new SupabaseApiError(
      'Could not send OTP email. Check Gmail Custom SMTP settings in Supabase Auth.',
      502
    );
  }
  if (lower.includes('token') && (lower.includes('invalid') || lower.includes('expired'))) {
    return new SupabaseApiError(
      'Invalid or expired 6-digit Email OTP. Check your inbox or click Resend OTP.',
      400
    );
  }
  return new SupabaseApiError(rawMsg, err?.status || 400);
}

function mapProfileRow(row: any): UserProfile {
  return {
    id: String(row.id),
    name: row.name || '',
    email: row.email || '',
    phone: row.phone || '',
    home_station_id: row.home_station_id || '',
    email_verified: Boolean(row.email_verified),
    phone_verified: Boolean(row.phone_verified),
    created_at: row.created_at || '',
  };
}

async function ensureProfileRow(
  user: { id: string; email?: string; user_metadata?: any; created_at?: string },
  overrides?: { name?: string; phone?: string; home_station_id?: string }
): Promise<UserProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    throw new SupabaseApiError(error.message, 400);
  }
  if (data) {
    return mapProfileRow(data);
  }

  const fallbackName = String(
    overrides?.name || user.user_metadata?.name || user.email?.split('@')[0] || 'User'
  ).trim();
  const fallbackEmail = String(user.email || '').trim().toLowerCase();
  const fallbackPhone = String(overrides?.phone ?? user.user_metadata?.phone ?? '').trim();
  const fallbackHome = String(
    overrides?.home_station_id ?? user.user_metadata?.home_station_id ?? ''
  ).trim();

  const { data: inserted, error: insErr } = await supabase
    .from('profiles')
    .insert({
      id: user.id,
      name: fallbackName,
      email: fallbackEmail,
      phone: fallbackPhone,
      home_station_id: fallbackHome,
      email_verified: true,
      phone_verified: false,
    })
    .select('*')
    .single();

  if (insErr) {
    // If optional phone collides with another user's phone, save profile cleanly without losing the verified account
    if (insErr.code === '23505' && fallbackPhone) {
      const { data: retryRow, error: retryErr } = await supabase
        .from('profiles')
        .insert({
          id: user.id,
          name: fallbackName,
          email: fallbackEmail,
          phone: '',
          home_station_id: fallbackHome,
          email_verified: true,
          phone_verified: false,
        })
        .select('*')
        .single();
      if (!retryErr && retryRow) {
        return mapProfileRow(retryRow);
      }
    }
    throw new SupabaseApiError(insErr.message, 400);
  }
  return mapProfileRow(inserted);
}

export async function requestAuthOtpSupabase(payload: OtpRequestPayload): Promise<OtpRequestResponse> {
  const normEmail = (payload.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normEmail)) {
    throw new SupabaseApiError('Please enter a valid email address.', 400);
  }
  const normPhone = normalizeOptionalPhoneClient(payload.phone);

  if (payload.purpose === 'reset_password') {
    const { error } = await supabase.auth.resetPasswordForEmail(normEmail);
    if (error) {
      throw formatSupabaseAuthError(error, 'Could not send password recovery Email OTP.');
    }
    const maskedEmail = maskEmailLocal(normEmail);
    return {
      challenge_id: normEmail,
      expires_in_seconds: 600,
      delivery_mode: 'live',
      delivery_note: `6-digit recovery OTP sent to ${maskedEmail}. Check your email inbox (or spam folder).`,
      masked_email: maskedEmail,
    };
  }

  if (payload.isResend) {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: normEmail,
    });
    if (error) {
      throw formatSupabaseAuthError(error, 'Could not resend signup OTP.');
    }
  } else {
    if (!payload.password || payload.password.length < 6) {
      throw new SupabaseApiError('Password must be at least 6 characters.', 400);
    }
    const { data, error } = await supabase.auth.signUp({
      email: normEmail,
      password: payload.password,
      options: {
        data: {
          name: (payload.name || '').trim(),
          phone: normPhone,
          home_station_id: (payload.home_station_id || '').trim(),
        },
      },
    });
    if (error) {
      throw formatSupabaseAuthError(error, 'Could not send Email OTP.');
    }
    if (data.user && (!data.user.identities || data.user.identities.length === 0)) {
      throw new SupabaseApiError('An account with this email already exists.', 409);
    }
  }

  const maskedEmail = maskEmailLocal(normEmail);
  return {
    challenge_id: normEmail,
    expires_in_seconds: 600,
    delivery_mode: 'live',
    delivery_note: `6-digit verification OTP sent to ${maskedEmail}. Check your email inbox (or spam folder).`,
    masked_email: maskedEmail,
  };
}

export async function verifyAuthOtpSupabase(payload: OtpVerifyPayload): Promise<OtpVerifyResponse> {
  const normEmail = (payload.challenge_id || '').trim().toLowerCase();
  const token = (payload.email_otp || '').trim();
  const otpType = payload.purpose === 'reset_password' ? 'recovery' : 'signup';

  setAuthRememberPreference(payload.rememberMe ?? true);
  const { data, error } = await supabase.auth.verifyOtp({
    email: normEmail,
    token,
    type: otpType,
  });

  if (error || !data.session || !data.user) {
    throw formatSupabaseAuthError(error, 'Invalid or expired 6-digit Email OTP.');
  }

  return {
    verification_token: data.session.access_token,
    purpose: payload.purpose || 'register',
    email: data.user.email || normEmail,
    verified: true,
  };
}

export async function registerSupabase(
  payload: RegisterRequest,
  rememberMe = true
): Promise<AuthResponse> {
  setAuthRememberPreference(rememberMe);
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error || !session || !session.user) {
    throw new SupabaseApiError('Please verify your Email OTP first.', 403);
  }
  const normPhone = normalizeOptionalPhoneClient(payload.phone);
  const profile = await ensureProfileRow(session.user, {
    name: payload.name,
    phone: normPhone,
    home_station_id: payload.home_station_id,
  });
  return {
    access_token: session.access_token,
    token_type: 'bearer',
    user: profile,
  };
}

export async function resetPasswordSupabase(
  payload: ResetPasswordRequest,
  rememberMe = true
): Promise<AuthResponse> {
  setAuthRememberPreference(rememberMe);
  const { data, error } = await supabase.auth.updateUser({
    password: payload.new_password,
  });
  if (error || !data.user) {
    throw formatSupabaseAuthError(error, 'Failed to update password.');
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const profile = await ensureProfileRow(data.user);
  return {
    access_token: session?.access_token || '',
    token_type: 'bearer',
    user: profile,
  };
}

export async function loginSupabase(
  payload: LoginRequest,
  rememberMe = true
): Promise<AuthResponse> {
  setAuthRememberPreference(rememberMe);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  });
  if (error || !data.session || !data.user) {
    throw new SupabaseApiError('Invalid email or password.', 401);
  }
  const profile = await ensureProfileRow(data.user);
  return {
    access_token: data.session.access_token,
    token_type: 'bearer',
    user: profile,
  };
}

export function logoutSupabase(): void {
  void supabase.auth.signOut();
  dynamicAuthStorage.removeItem(REMEMBER_ME_PREF_KEY);
}

export async function hasActiveSupabaseSession(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return Boolean(data?.session?.access_token);
}

async function requireAuthenticatedUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new SupabaseApiError('Authentication required. Please log in.', 401);
  }
  return user.id;
}

export async function getMeSupabase(): Promise<UserProfile> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new SupabaseApiError('Authentication required. Please log in.', 401);
  }
  return ensureProfileRow(user);
}

export async function updateMeSupabase(req: UpdateProfileRequest): Promise<UserProfile> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new SupabaseApiError('Authentication required. Please log in.', 401);
  }

  if (req.name !== undefined && !req.name.trim()) {
    throw new SupabaseApiError('Full name cannot be empty.', 400);
  }

  if (req.new_password) {
    if (req.new_password.length < 6) {
      throw new SupabaseApiError('Password must be at least 6 characters.', 400);
    }
    if (!req.current_password || !user.email) {
      throw new SupabaseApiError('Current password is incorrect.', 400);
    }
    const { error: checkErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: req.current_password,
    });
    if (checkErr) {
      throw new SupabaseApiError('Current password is incorrect.', 400);
    }
    const { error: pwErr } = await supabase.auth.updateUser({ password: req.new_password });
    if (pwErr) {
      throw new SupabaseApiError(pwErr.message || 'Failed to update password.', 400);
    }
  }

  const updates: Record<string, unknown> = {};
  if (req.name !== undefined) updates.name = req.name.trim();
  if (req.email !== undefined) {
    const nextEmail = req.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nextEmail)) {
      throw new SupabaseApiError('Please enter a valid email address.', 400);
    }
    updates.email = nextEmail;
  }
  if (req.phone !== undefined) updates.phone = req.phone.trim();
  if (req.home_station_id !== undefined) updates.home_station_id = req.home_station_id.trim();

  if (Object.keys(updates).length > 0) {
    const { data: updated, error: updErr } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select('*')
      .single();
    if (updErr) {
      if (updErr.code === '23505') {
        throw new SupabaseApiError('Another account already uses this email or mobile number.', 409);
      }
      throw new SupabaseApiError(updErr.message, 400);
    }
    return mapProfileRow(updated);
  }

  return ensureProfileRow(user);
}

export async function getUserMembersSupabase(): Promise<SavedMemberItem[]> {
  const userId = await requireAuthenticatedUserId();
  const { data, error } = await supabase
    .from('saved_members')
    .select('id, member_name, station_id, last_used_at')
    .eq('user_id', userId)
    .order('last_used_at', { ascending: false })
    .limit(30);

  if (error) {
    throw new SupabaseApiError(error.message, 400);
  }
  return (data || []).map((row) => ({
    id: Number(row.id),
    member_name: row.member_name,
    station_id: row.station_id,
    station_name: stationNameLookup(row.station_id),
    last_used_at: row.last_used_at,
  }));
}

export async function saveUserMemberSupabase(
  memberName: string,
  stationId: string
): Promise<SavedMemberItem[]> {
  const userId = await requireAuthenticatedUserId();
  const cleanName = memberName.trim();
  if (cleanName && stationId) {
    const { error } = await supabase.from('saved_members').upsert(
      {
        user_id: userId,
        member_name: cleanName,
        member_name_key: cleanName.toLowerCase(),
        station_id: stationId,
        last_used_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,member_name_key' }
    );
    if (error) {
      throw new SupabaseApiError(error.message, 400);
    }
  }
  return getUserMembersSupabase();
}

export async function deleteUserMemberSupabase(memberId: number): Promise<void> {
  const userId = await requireAuthenticatedUserId();
  const { error } = await supabase
    .from('saved_members')
    .delete()
    .eq('id', memberId)
    .eq('user_id', userId);
  if (error) {
    throw new SupabaseApiError(error.message, 400);
  }
}

export async function getUserHistorySupabase(): Promise<SearchHistoryItem[]> {
  const userId = await requireAuthenticatedUserId();
  const { data, error } = await supabase
    .from('search_history')
    .select('id, friends, destination_station_id, destination_station_name, plan_title, total_detour_min, created_at')
    .eq('user_id', userId)
    .order('id', { ascending: false })
    .limit(40);

  if (error) {
    throw new SupabaseApiError(error.message, 400);
  }
  return (data || []).map((row) => ({
    id: Number(row.id),
    friends: Array.isArray(row.friends) ? (row.friends as SearchHistoryFriend[]) : [],
    destination_station_id: row.destination_station_id,
    destination_station_name: row.destination_station_name,
    plan_title: row.plan_title || '',
    total_detour_min: Number(row.total_detour_min || 0),
    created_at: row.created_at,
  }));
}

export async function saveUserHistorySupabase(
  req: SearchHistoryCreate
): Promise<SearchHistoryCreateResponse> {
  const userId = await requireAuthenticatedUserId();
  const nowIso = new Date().toISOString();
  const friendsEnriched: SearchHistoryFriend[] = req.friends.map((f) => ({
    name: f.name.trim(),
    origin_station_id: f.origin_station_id,
    origin_station_name: f.origin_station_name || stationNameLookup(f.origin_station_id),
  }));

  if (friendsEnriched.length > 0) {
    const memberRows = friendsEnriched
      .filter((f) => f.name && f.origin_station_id)
      .map((f) => ({
        user_id: userId,
        member_name: f.name,
        member_name_key: f.name.toLowerCase(),
        station_id: f.origin_station_id,
        last_used_at: nowIso,
      }));
    if (memberRows.length > 0) {
      await supabase
        .from('saved_members')
        .upsert(memberRows, { onConflict: 'user_id,member_name_key' });
    }
  }

  const destName = req.destination_station_name || stationNameLookup(req.destination_station_id);
  const { data: latest } = await supabase
    .from('search_history')
    .select('id, friends, destination_station_id')
    .eq('user_id', userId)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();

  let savedRow: any;
  if (
    latest &&
    JSON.stringify(latest.friends) === JSON.stringify(friendsEnriched) &&
    latest.destination_station_id === req.destination_station_id
  ) {
    const { data, error } = await supabase
      .from('search_history')
      .update({
        plan_title: req.plan_title || '',
        total_detour_min: req.total_detour_min ?? 0,
        created_at: nowIso,
      })
      .eq('id', latest.id)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) throw new SupabaseApiError(error.message, 400);
    savedRow = data;
  } else {
    const { data, error } = await supabase
      .from('search_history')
      .insert({
        user_id: userId,
        friends: friendsEnriched,
        destination_station_id: req.destination_station_id,
        destination_station_name: destName,
        plan_title: req.plan_title || '',
        total_detour_min: req.total_detour_min ?? 0,
      })
      .select('*')
      .single();
    if (error) throw new SupabaseApiError(error.message, 400);
    savedRow = data;
  }

  const savedMembers = await getUserMembersSupabase();
  return {
    history_item: {
      id: Number(savedRow.id),
      friends: friendsEnriched,
      destination_station_id: savedRow.destination_station_id,
      destination_station_name: savedRow.destination_station_name,
      plan_title: savedRow.plan_title || '',
      total_detour_min: Number(savedRow.total_detour_min || 0),
      created_at: savedRow.created_at,
    },
    saved_members: savedMembers,
  };
}

export async function deleteUserHistoryItemSupabase(itemId: number): Promise<void> {
  const userId = await requireAuthenticatedUserId();
  const { error } = await supabase
    .from('search_history')
    .delete()
    .eq('id', itemId)
    .eq('user_id', userId);
  if (error) {
    throw new SupabaseApiError(error.message, 400);
  }
}

export async function clearUserHistorySupabase(): Promise<void> {
  const userId = await requireAuthenticatedUserId();
  const { error } = await supabase.from('search_history').delete().eq('user_id', userId);
  if (error) {
    throw new SupabaseApiError(error.message, 400);
  }
}
