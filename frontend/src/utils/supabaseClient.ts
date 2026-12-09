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

async function callAuthOtpFunction<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/auth-otp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new SupabaseApiError(
      data?.detail || data?.error || data?.message || `Authentication request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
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

async function ensureProfileRow(user: { id: string; email?: string; user_metadata?: any; created_at?: string }): Promise<UserProfile> {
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

  const fallbackName = String(user.user_metadata?.name || user.email?.split('@')[0] || 'User');
  const fallbackEmail = String(user.email || '').trim().toLowerCase();
  const { data: inserted, error: insErr } = await supabase
    .from('profiles')
    .insert({
      id: user.id,
      name: fallbackName,
      email: fallbackEmail,
      phone: '',
      home_station_id: String(user.user_metadata?.home_station_id || ''),
      email_verified: true,
      phone_verified: false,
    })
    .select('*')
    .single();
  if (insErr) {
    throw new SupabaseApiError(insErr.message, 400);
  }
  return mapProfileRow(inserted);
}

export async function requestAuthOtpSupabase(payload: OtpRequestPayload): Promise<OtpRequestResponse> {
  return callAuthOtpFunction<OtpRequestResponse>({
    action: 'request_otp',
    purpose: payload.purpose,
    email: payload.email,
    phone: payload.phone,
  });
}

export async function verifyAuthOtpSupabase(payload: OtpVerifyPayload): Promise<OtpVerifyResponse> {
  return callAuthOtpFunction<OtpVerifyResponse>({
    action: 'verify_otp',
    challenge_id: payload.challenge_id,
    email_otp: payload.email_otp,
    phone_otp: payload.phone_otp,
  });
}

export async function registerSupabase(
  payload: RegisterRequest,
  rememberMe = true
): Promise<AuthResponse> {
  await callAuthOtpFunction<{ ok: boolean }>({
    action: 'complete_register',
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    password: payload.password,
    home_station_id: payload.home_station_id || '',
    verification_token: payload.verification_token,
  });

  setAuthRememberPreference(rememberMe);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  });
  if (error || !data.session || !data.user) {
    throw new SupabaseApiError(error?.message || 'Account created, please log in.', 400);
  }
  const profile = await ensureProfileRow(data.user);
  return {
    access_token: data.session.access_token,
    token_type: 'bearer',
    user: profile,
  };
}

export async function resetPasswordSupabase(
  payload: ResetPasswordRequest,
  rememberMe = true
): Promise<AuthResponse> {
  await callAuthOtpFunction<{ ok: boolean }>({
    action: 'complete_reset',
    email: payload.email,
    phone: payload.phone,
    new_password: payload.new_password,
    verification_token: payload.verification_token,
  });

  setAuthRememberPreference(rememberMe);
  const { data, error } = await supabase.auth.signInWithPassword({
    email: payload.email.trim().toLowerCase(),
    password: payload.new_password,
  });
  if (error || !data.session || !data.user) {
    throw new SupabaseApiError(error?.message || 'Password reset succeeded, please log in.', 400);
  }
  const profile = await ensureProfileRow(data.user);
  return {
    access_token: data.session.access_token,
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
