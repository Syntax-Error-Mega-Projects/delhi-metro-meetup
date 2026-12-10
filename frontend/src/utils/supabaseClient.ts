import { createClient } from '@supabase/supabase-js';
import metroRaw from '../data/metroData.json';
import {
  AuthResponse,
  CreateRoomRequest,
  LiveMemberStatus,
  LoginRequest,
  MeetupRoomMember,
  MeetupRoomState,
  RegisterRequest,
  SavedMemberItem,
  TimeSchedulingMode,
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

function mapProfileRow(row: any): UserProfile {
  return {
    id: String(row.id),
    name: row.name || row.username || '',
    username: row.username || row.name || '',
    email: row.email || '',
    phone: row.phone || '',
    home_station_id: row.home_station_id || '',
    created_at: row.created_at || '',
  };
}

async function ensureProfileRow(
  user: { id: string; email?: string; user_metadata?: any; created_at?: string },
  overrides?: { name?: string; username?: string; home_station_id?: string }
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

  const rawName = String(
    overrides?.name ||
      user.user_metadata?.name ||
      user.user_metadata?.username ||
      user.email?.split('@')[0] ||
      'User'
  ).trim();
  const rawUsername = String(
    overrides?.username || user.user_metadata?.username || rawName
  )
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  const fallbackEmail = String(user.email || '').trim().toLowerCase();
  const fallbackHome = String(
    overrides?.home_station_id ?? user.user_metadata?.home_station_id ?? ''
  ).trim();

  const { data: inserted, error: insErr } = await supabase
    .from('profiles')
    .insert({
      id: user.id,
      name: rawName,
      username: rawUsername,
      email: fallbackEmail,
      phone: '',
      home_station_id: fallbackHome,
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

async function callAuthUsernameFunction(
  body: Record<string, unknown>
): Promise<{ access_token: string; refresh_token: string; token_type: string; user: any }> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/auth-username`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.detail === 'string'
        ? data.detail
        : typeof data?.error === 'string'
          ? data.error
          : `Authentication failed (${res.status})`;
    throw new SupabaseApiError(msg, res.status);
  }
  return data;
}

export async function registerSupabase(
  payload: RegisterRequest,
  rememberMe = true
): Promise<AuthResponse> {
  setAuthRememberPreference(rememberMe);
  const data = await callAuthUsernameFunction({
    action: 'register',
    username: payload.username,
    password: payload.password,
    home_station_id: payload.home_station_id || '',
  });
  if (!data.access_token || !data.refresh_token) {
    throw new SupabaseApiError('Authentication session could not be created.', 502);
  }
  const { error: sessionErr } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });
  if (sessionErr) {
    throw new SupabaseApiError(sessionErr.message || 'Failed to store login session.', 500);
  }
  return {
    access_token: data.access_token,
    token_type: 'bearer',
    user: mapProfileRow(data.user),
  };
}

export async function loginSupabase(
  payload: LoginRequest,
  rememberMe = true
): Promise<AuthResponse> {
  setAuthRememberPreference(rememberMe);
  const data = await callAuthUsernameFunction({
    action: 'login',
    username: payload.username,
    password: payload.password,
  });
  if (!data.access_token || !data.refresh_token) {
    throw new SupabaseApiError('Invalid username or password.', 401);
  }
  const { error: sessionErr } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });
  if (sessionErr) {
    throw new SupabaseApiError(sessionErr.message || 'Failed to store login session.', 500);
  }
  return {
    access_token: data.access_token,
    token_type: 'bearer',
    user: mapProfileRow(data.user),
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
    throw new SupabaseApiError('Display name cannot be empty.', 400);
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
  if (req.username !== undefined) {
    const cleanDisplay = req.username.trim().replace(/\s+/g, ' ');
    if (cleanDisplay.length < 2 || cleanDisplay.length > 32) {
      throw new SupabaseApiError('Username must be 2 to 32 characters.', 400);
    }
    if (!/^[a-zA-Z0-9._\- ]+$/.test(cleanDisplay)) {
      throw new SupabaseApiError(
        'Username can use letters, numbers, spaces, dots, underscores, or hyphens.',
        400
      );
    }
    updates.username = cleanDisplay.toLowerCase();
    if (req.name === undefined) {
      updates.name = cleanDisplay;
    }
  }
  if (req.name !== undefined) updates.name = req.name.trim();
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
        throw new SupabaseApiError('This username is already taken.', 409);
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

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function mapRoomMember(row: any): MeetupRoomMember {
  return {
    id: Number(row.id || 0),
    room_code: String(row.room_code || ''),
    client_id: String(row.client_id || ''),
    member_name: String(row.member_name || 'Member'),
    origin_station_id: String(row.origin_station_id || ''),
    reach_buffer_min: Number(row.reach_buffer_min || 0),
    status: (row.status || 'planning') as LiveMemberStatus,
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    nearest_station_id: String(row.nearest_station_id || ''),
    nearest_station_distance_km:
      row.nearest_station_distance_km != null ? Number(row.nearest_station_distance_km) : null,
    location_updated_at: row.location_updated_at || null,
    updated_at: String(row.updated_at || ''),
  };
}

export async function getMeetupRoomSupabase(roomCode: string): Promise<MeetupRoomState> {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const { data: room, error: roomErr } = await supabase
    .from('meetup_rooms')
    .select('*')
    .eq('room_code', code)
    .maybeSingle();

  if (roomErr) throw new SupabaseApiError(roomErr.message, 400);
  if (!room) throw new SupabaseApiError('Live room not found or expired.', 404);

  const { data: members, error: memErr } = await supabase
    .from('meetup_room_members')
    .select('*')
    .eq('room_code', code)
    .order('id', { ascending: true });

  if (memErr) throw new SupabaseApiError(memErr.message, 400);

  return {
    room_code: room.room_code,
    host_name: room.host_name || 'Host',
    destination_station_id: room.destination_station_id || '',
    start_time: room.start_time || '',
    time_mode: (room.time_mode === 'arrive' ? 'arrive' : 'depart') as TimeSchedulingMode,
    target_arrival_time: room.target_arrival_time || '',
    include_under_construction: Boolean(room.include_under_construction),
    created_at: room.created_at || '',
    updated_at: room.updated_at || '',
    members: (members || []).map(mapRoomMember),
  };
}

export async function createMeetupRoomSupabase(req: CreateRoomRequest): Promise<MeetupRoomState> {
  let code = generateRoomCode();
  const cleanHost = (req.host_name || 'Host').trim() || 'Host';

  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: existing } = await supabase
      .from('meetup_rooms')
      .select('room_code')
      .eq('room_code', code)
      .maybeSingle();
    if (!existing) break;
    code = generateRoomCode();
  }

  const { error: insErr } = await supabase.from('meetup_rooms').insert({
    room_code: code,
    host_name: cleanHost,
    destination_station_id: (req.destination_station_id || '').trim(),
    start_time: (req.start_time || '').trim(),
    time_mode: req.time_mode === 'arrive' ? 'arrive' : 'depart',
    target_arrival_time: (req.target_arrival_time || '').trim(),
    include_under_construction: Boolean(req.include_under_construction),
  });
  if (insErr) throw new SupabaseApiError(insErr.message, 400);

  const locTs = req.latitude != null && req.longitude != null ? new Date().toISOString() : null;
  const seedList =
    req.initial_friends && req.initial_friends.length > 0
      ? req.initial_friends.map((f, idx) => ({
          room_code: code,
          client_id: idx === 0 ? req.client_id : `seed_${idx}_${Math.random().toString(36).slice(2, 7)}`,
          member_name: (f.name || `Member ${idx + 1}`).trim(),
          origin_station_id: (f.origin_station_id || '').trim(),
          reach_buffer_min: Math.max(0, Math.min(120, Math.round(Number(f.reach_buffer_min || 0)))),
          status: 'planning',
          ...(idx === 0 && locTs
            ? {
                latitude: req.latitude,
                longitude: req.longitude,
                nearest_station_id: req.nearest_station_id || '',
                nearest_station_distance_km: req.nearest_station_distance_km ?? null,
                location_updated_at: locTs,
              }
            : {}),
        }))
      : [
          {
            room_code: code,
            client_id: req.client_id,
            member_name: cleanHost,
            origin_station_id: (req.origin_station_id || '').trim(),
            reach_buffer_min: Math.max(0, Math.min(120, Math.round(Number(req.reach_buffer_min || 0)))),
            status: 'planning',
            ...(locTs
              ? {
                  latitude: req.latitude,
                  longitude: req.longitude,
                  nearest_station_id: req.nearest_station_id || '',
                  nearest_station_distance_km: req.nearest_station_distance_km ?? null,
                  location_updated_at: locTs,
                }
              : {}),
          },
        ];

  const { error: memErr } = await supabase
    .from('meetup_room_members')
    .upsert(seedList, { onConflict: 'room_code,client_id' });
  if (memErr) throw new SupabaseApiError(memErr.message, 400);

  return getMeetupRoomSupabase(code);
}

export async function updateMeetupRoomSupabase(
  roomCode: string,
  patch: {
    destination_station_id?: string;
    start_time?: string;
    time_mode?: TimeSchedulingMode;
    target_arrival_time?: string;
    include_under_construction?: boolean;
  }
): Promise<MeetupRoomState> {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.destination_station_id !== undefined) updates.destination_station_id = patch.destination_station_id.trim();
  if (patch.start_time !== undefined) updates.start_time = patch.start_time.trim();
  if (patch.time_mode !== undefined) updates.time_mode = patch.time_mode === 'arrive' ? 'arrive' : 'depart';
  if (patch.target_arrival_time !== undefined) updates.target_arrival_time = patch.target_arrival_time.trim();
  if (patch.include_under_construction !== undefined) updates.include_under_construction = Boolean(patch.include_under_construction);

  const { error } = await supabase
    .from('meetup_rooms')
    .update(updates)
    .eq('room_code', code);
  if (error) throw new SupabaseApiError(error.message, 400);

  return getMeetupRoomSupabase(code);
}

export async function upsertMeetupRoomMemberSupabase(
  roomCode: string,
  member: {
    client_id: string;
    member_name: string;
    origin_station_id: string;
    reach_buffer_min?: number;
    status?: LiveMemberStatus;
    latitude?: number | null;
    longitude?: number | null;
    nearest_station_id?: string;
    nearest_station_distance_km?: number | null;
    location_updated_at?: string | null;
  }
): Promise<MeetupRoomState> {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const nowIso = new Date().toISOString();
  const rowPayload: Record<string, unknown> = {
    room_code: code,
    client_id: member.client_id,
    member_name: member.member_name.trim() || 'Member',
    origin_station_id: (member.origin_station_id || '').trim(),
    reach_buffer_min: Math.max(0, Math.min(120, Math.round(Number(member.reach_buffer_min || 0)))),
    status: member.status || 'planning',
    updated_at: nowIso,
  };
  if (member.latitude !== undefined && member.latitude !== null) rowPayload.latitude = member.latitude;
  if (member.longitude !== undefined && member.longitude !== null) rowPayload.longitude = member.longitude;
  if (member.nearest_station_id !== undefined && member.nearest_station_id !== '') {
    rowPayload.nearest_station_id = member.nearest_station_id;
  }
  if (member.nearest_station_distance_km !== undefined && member.nearest_station_distance_km !== null) {
    rowPayload.nearest_station_distance_km = member.nearest_station_distance_km;
  }
  if (member.location_updated_at) {
    rowPayload.location_updated_at = member.location_updated_at;
  } else if (member.latitude != null && member.longitude != null) {
    rowPayload.location_updated_at = nowIso;
  }

  const { error } = await supabase
    .from('meetup_room_members')
    .upsert(rowPayload, { onConflict: 'room_code,client_id' });
  if (error) throw new SupabaseApiError(error.message, 400);
  await supabase.from('meetup_rooms').update({ updated_at: nowIso }).eq('room_code', code);
  return getMeetupRoomSupabase(code);
}

export async function removeMeetupRoomMemberSupabase(
  roomCode: string,
  clientId: string
): Promise<MeetupRoomState> {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const { error } = await supabase
    .from('meetup_room_members')
    .delete()
    .eq('room_code', code)
    .eq('client_id', clientId);
  if (error) throw new SupabaseApiError(error.message, 400);
  return getMeetupRoomSupabase(code);
}

export function subscribeMeetupRoomSupabase(
  roomCode: string,
  onUpdate: (room: MeetupRoomState) => void
): () => void {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  let active = true;
  const refresh = () => {
    if (!active) return;
    getMeetupRoomSupabase(code)
      .then((state) => {
        if (active) onUpdate(state);
      })
      .catch(() => {
        // Ignore transient background fetch failure
      });
  };

  const channel = supabase
    .channel(`meetup-room-${code}-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'meetup_rooms', filter: `room_code=eq.${code}` },
      refresh
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'meetup_room_members', filter: `room_code=eq.${code}` },
      refresh
    )
    .subscribe();

  const pollId = window.setInterval(refresh, 12000);

  return () => {
    active = false;
    window.clearInterval(pollId);
    void supabase.removeChannel(channel);
  };
}
