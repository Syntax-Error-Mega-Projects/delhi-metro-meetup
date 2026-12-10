import metroRaw from '../data/metroData.json';
import {
  AuthResponse,
  CreateRoomRequest,
  LiveMemberStatus,
  LoginRequest,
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

const USERS_KEY = 'metro_auth_users_v1';
const MEMBERS_KEY = 'metro_saved_members_v1';
const HISTORY_KEY = 'metro_search_history_v1';
const SESSIONS_KEY = 'metro_auth_sessions_v1';

interface StoredUser {
  id: number;
  name: string;
  username: string;
  home_station_id: string;
  password_hash: string;
  created_at: string;
}

interface StoredMember {
  id: number;
  user_id: number;
  member_name: string;
  member_name_key: string;
  station_id: string;
  last_used_at: string;
}

interface StoredHistory {
  id: number;
  user_id: number;
  friends: SearchHistoryFriend[];
  destination_station_id: string;
  destination_station_name: string;
  plan_title: string;
  total_detour_min: number;
  created_at: string;
}

const STATIC_STATIONS: Station[] = metroRaw.stations as Station[];

export class LocalAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function randomHex(len = 16): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h1 = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16);
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomHex(12);
  const hash = await sha256Hex(`${salt}:${password}`);
  return `sha256$${salt}$${hash}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const [, salt, expected] = parts;
  const candidate = await sha256Hex(`${salt}:${password}`);
  return candidate === expected;
}

function stationNameLookup(stationId: string): string {
  return STATIC_STATIONS.find((s) => s.id === stationId)?.name || stationId;
}

function normalizeUsernameLocal(raw: string): { display: string; key: string } {
  const display = (raw || '').trim().replace(/\s+/g, ' ');
  if (display.length < 2 || display.length > 32) {
    throw new LocalAuthError('Username must be 2 to 32 characters.', 400);
  }
  if (!/^[a-zA-Z0-9._\- ]+$/.test(display)) {
    throw new LocalAuthError(
      'Username can use letters, numbers, spaces, dots, underscores, or hyphens.',
      400
    );
  }
  return { display, key: display.toLowerCase() };
}

function storedUsernameKey(u: StoredUser & { email?: string }): string {
  return (u.username || u.name || u.email?.split('@')[0] || '').trim().toLowerCase();
}

function resolveUserIdFromToken(token: string | null): number {
  if (!token) {
    throw new LocalAuthError('Authentication required. Please log in.', 401);
  }
  const sessions = readJson<Record<string, number>>(SESSIONS_KEY, {});
  const userId = sessions[token];
  if (!userId) {
    throw new LocalAuthError('Invalid or expired session. Please log in again.', 401);
  }
  return userId;
}

function createSessionToken(userId: number): string {
  const token = `local.${userId}.${randomHex(16)}`;
  const sessions = readJson<Record<string, number>>(SESSIONS_KEY, {});
  sessions[token] = userId;
  writeJson(SESSIONS_KEY, sessions);
  return token;
}

function toPublicUser(u: StoredUser & { email?: string }): UserProfile {
  return {
    id: u.id,
    name: u.name || u.username,
    username: u.username || u.name,
    home_station_id: u.home_station_id || '',
    created_at: u.created_at,
  };
}

export async function registerLocal(req: RegisterRequest): Promise<AuthResponse> {
  const { display, key } = normalizeUsernameLocal(req.username);
  if (!req.password || req.password.length < 6) {
    throw new LocalAuthError('Password must be at least 6 characters.', 400);
  }
  const homeId = (req.home_station_id || '').trim();
  if (homeId && !STATIC_STATIONS.some((s) => s.id === homeId)) {
    throw new LocalAuthError('Selected nearest metro station not found.', 404);
  }

  const users = readJson<StoredUser[]>(USERS_KEY, []);
  if (users.some((u) => storedUsernameKey(u) === key)) {
    throw new LocalAuthError('This username is already taken.', 409);
  }

  const nextId = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
  const newUser: StoredUser = {
    id: nextId,
    name: display,
    username: key,
    home_station_id: homeId,
    password_hash: await hashPassword(req.password),
    created_at: new Date().toISOString(),
  };
  users.push(newUser);
  writeJson(USERS_KEY, users);

  const token = createSessionToken(newUser.id);
  return { access_token: token, token_type: 'bearer', user: toPublicUser(newUser) };
}

export async function loginLocal(req: LoginRequest): Promise<AuthResponse> {
  const key = (req.username || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const users = readJson<StoredUser[]>(USERS_KEY, []);
  const user = users.find((u) => storedUsernameKey(u) === key);
  if (!user || !(await verifyPassword(req.password, user.password_hash))) {
    throw new LocalAuthError('Invalid username or password.', 401);
  }
  const token = createSessionToken(user.id);
  return { access_token: token, token_type: 'bearer', user: toPublicUser(user) };
}

export function getMeLocal(token: string | null): UserProfile {
  const userId = resolveUserIdFromToken(token);
  const users = readJson<StoredUser[]>(USERS_KEY, []);
  const user = users.find((u) => u.id === userId);
  if (!user) throw new LocalAuthError('User not found.', 404);
  return toPublicUser(user);
}

export async function updateMeLocal(
  token: string | null,
  req: UpdateProfileRequest
): Promise<UserProfile> {
  const userId = resolveUserIdFromToken(token);
  const users = readJson<StoredUser[]>(USERS_KEY, []);
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) throw new LocalAuthError('User not found.', 404);

  const current = users[idx];
  if (req.name !== undefined && !req.name.trim()) {
    throw new LocalAuthError('Display name cannot be empty.', 400);
  }

  let nextUsername = current.username || storedUsernameKey(current);
  let nextName = req.name !== undefined ? req.name.trim() : current.name;

  if (req.username !== undefined) {
    const parsed = normalizeUsernameLocal(req.username);
    if (users.some((u) => u.id !== userId && storedUsernameKey(u) === parsed.key)) {
      throw new LocalAuthError('This username is already taken.', 409);
    }
    nextUsername = parsed.key;
    if (req.name === undefined) {
      nextName = parsed.display;
    }
  }

  if (req.home_station_id && !STATIC_STATIONS.some((s) => s.id === req.home_station_id)) {
    throw new LocalAuthError('Selected nearest metro station not found.', 404);
  }
  let nextPwHash = current.password_hash;
  if (req.new_password) {
    if (req.new_password.length < 6) {
      throw new LocalAuthError('Password must be at least 6 characters.', 400);
    }
    if (!req.current_password || !(await verifyPassword(req.current_password, current.password_hash))) {
      throw new LocalAuthError('Current password is incorrect.', 400);
    }
    nextPwHash = await hashPassword(req.new_password);
  }

  users[idx] = {
    ...current,
    name: nextName,
    username: nextUsername,
    home_station_id:
      req.home_station_id !== undefined ? req.home_station_id.trim() : current.home_station_id,
    password_hash: nextPwHash,
  };
  writeJson(USERS_KEY, users);
  return toPublicUser(users[idx]);
}

function upsertMemberSync(userId: number, memberName: string, stationId: string): void {
  const cleanName = memberName.trim();
  if (!cleanName || !stationId) return;
  const key = cleanName.toLowerCase();
  const nowIso = new Date().toISOString();
  const list = readJson<StoredMember[]>(MEMBERS_KEY, []);
  const existingIdx = list.findIndex((m) => m.user_id === userId && m.member_name_key === key);
  if (existingIdx !== -1) {
    list[existingIdx] = {
      ...list[existingIdx],
      member_name: cleanName,
      station_id: stationId,
      last_used_at: nowIso,
    };
  } else {
    const nextId = list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    list.push({
      id: nextId,
      user_id: userId,
      member_name: cleanName,
      member_name_key: key,
      station_id: stationId,
      last_used_at: nowIso,
    });
  }
  writeJson(MEMBERS_KEY, list);
}

export function getUserMembersLocal(token: string | null): SavedMemberItem[] {
  const userId = resolveUserIdFromToken(token);
  const list = readJson<StoredMember[]>(MEMBERS_KEY, []);
  return list
    .filter((m) => m.user_id === userId)
    .sort((a, b) => b.last_used_at.localeCompare(a.last_used_at))
    .slice(0, 30)
    .map((m) => ({
      id: m.id,
      member_name: m.member_name,
      station_id: m.station_id,
      station_name: stationNameLookup(m.station_id),
      last_used_at: m.last_used_at,
    }));
}

export function saveUserMemberLocal(
  token: string | null,
  memberName: string,
  stationId: string
): SavedMemberItem[] {
  const userId = resolveUserIdFromToken(token);
  upsertMemberSync(userId, memberName, stationId);
  return getUserMembersLocal(token);
}

export function deleteUserMemberLocal(token: string | null, memberId: number): void {
  const userId = resolveUserIdFromToken(token);
  const list = readJson<StoredMember[]>(MEMBERS_KEY, []);
  writeJson(
    MEMBERS_KEY,
    list.filter((m) => !(m.user_id === userId && m.id === memberId))
  );
}

export function getUserHistoryLocal(token: string | null): SearchHistoryItem[] {
  const userId = resolveUserIdFromToken(token);
  const list = readJson<StoredHistory[]>(HISTORY_KEY, []);
  return list
    .filter((h) => h.user_id === userId)
    .sort((a, b) => b.id - a.id)
    .slice(0, 40);
}

export function saveUserHistoryLocal(
  token: string | null,
  req: SearchHistoryCreate
): SearchHistoryCreateResponse {
  const userId = resolveUserIdFromToken(token);
  const nowIso = new Date().toISOString();
  const friendsEnriched: SearchHistoryFriend[] = req.friends.map((f) => {
    upsertMemberSync(userId, f.name, f.origin_station_id);
    return {
      name: f.name.trim(),
      origin_station_id: f.origin_station_id,
      origin_station_name: f.origin_station_name || stationNameLookup(f.origin_station_id),
    };
  });

  const destName = req.destination_station_name || stationNameLookup(req.destination_station_id);
  const allHistory = readJson<StoredHistory[]>(HISTORY_KEY, []);
  const userHistory = allHistory.filter((h) => h.user_id === userId).sort((a, b) => b.id - a.id);
  const latest = userHistory[0];

  let savedItem: StoredHistory;
  const serializedFriends = JSON.stringify(friendsEnriched);
  if (
    latest &&
    JSON.stringify(latest.friends) === serializedFriends &&
    latest.destination_station_id === req.destination_station_id
  ) {
    savedItem = {
      ...latest,
      plan_title: req.plan_title || latest.plan_title,
      total_detour_min: req.total_detour_min ?? latest.total_detour_min,
      created_at: nowIso,
    };
    const idx = allHistory.findIndex((h) => h.id === latest.id);
    if (idx !== -1) allHistory[idx] = savedItem;
  } else {
    const nextId = allHistory.reduce((m, h) => Math.max(m, h.id), 0) + 1;
    savedItem = {
      id: nextId,
      user_id: userId,
      friends: friendsEnriched,
      destination_station_id: req.destination_station_id,
      destination_station_name: destName,
      plan_title: req.plan_title || '',
      total_detour_min: req.total_detour_min || 0,
      created_at: nowIso,
    };
    allHistory.push(savedItem);
  }
  writeJson(HISTORY_KEY, allHistory);

  return {
    history_item: savedItem,
    saved_members: getUserMembersLocal(token),
  };
}

export function deleteUserHistoryItemLocal(token: string | null, itemId: number): void {
  const userId = resolveUserIdFromToken(token);
  const all = readJson<StoredHistory[]>(HISTORY_KEY, []);
  writeJson(
    HISTORY_KEY,
    all.filter((h) => !(h.user_id === userId && h.id === itemId))
  );
}

export function clearUserHistoryLocal(token: string | null): void {
  const userId = resolveUserIdFromToken(token);
  const all = readJson<StoredHistory[]>(HISTORY_KEY, []);
  writeJson(
    HISTORY_KEY,
    all.filter((h) => h.user_id !== userId)
  );
}

const ROOMS_KEY = 'metro_live_rooms_v1';

function broadcastRoomChange(code: string): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('metro_live_rooms_channel');
      ch.postMessage({ roomCode: code });
      ch.close();
    }
  } catch {
    // Ignore unsupported BroadcastChannel contexts
  }
}

function genLocalRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function getMeetupRoomLocal(roomCode: string): MeetupRoomState {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const map = readJson<Record<string, MeetupRoomState>>(ROOMS_KEY, {});
  const room = map[code];
  if (!room) throw new LocalAuthError('Live room not found.', 404);
  return room;
}

export function createMeetupRoomLocal(req: CreateRoomRequest): MeetupRoomState {
  const map = readJson<Record<string, MeetupRoomState>>(ROOMS_KEY, {});
  let code = genLocalRoomCode();
  while (map[code]) code = genLocalRoomCode();
  const nowIso = new Date().toISOString();
  const cleanHost = (req.host_name || 'Host').trim() || 'Host';
  const locIso = req.latitude != null && req.longitude != null ? nowIso : null;
  const members =
    req.initial_friends && req.initial_friends.length > 0
      ? req.initial_friends.map((f, idx) => ({
          id: idx + 1,
          room_code: code,
          client_id: idx === 0 ? req.client_id : `seed_${idx}_${randomHex(3)}`,
          member_name: (f.name || `Member ${idx + 1}`).trim(),
          origin_station_id: (f.origin_station_id || '').trim(),
          reach_buffer_min: Math.max(0, Math.min(120, Math.round(Number(f.reach_buffer_min || 0)))),
          status: 'planning' as LiveMemberStatus,
          ...(idx === 0 && locIso
            ? {
                latitude: req.latitude,
                longitude: req.longitude,
                nearest_station_id: req.nearest_station_id || '',
                nearest_station_distance_km: req.nearest_station_distance_km ?? null,
                location_updated_at: locIso,
              }
            : {}),
          updated_at: nowIso,
        }))
      : [
          {
            id: 1,
            room_code: code,
            client_id: req.client_id,
            member_name: cleanHost,
            origin_station_id: (req.origin_station_id || '').trim(),
            reach_buffer_min: Math.max(0, Math.min(120, Math.round(Number(req.reach_buffer_min || 0)))),
            status: 'planning' as LiveMemberStatus,
            ...(locIso
              ? {
                  latitude: req.latitude,
                  longitude: req.longitude,
                  nearest_station_id: req.nearest_station_id || '',
                  nearest_station_distance_km: req.nearest_station_distance_km ?? null,
                  location_updated_at: locIso,
                }
              : {}),
            updated_at: nowIso,
          },
        ];

  const state: MeetupRoomState = {
    room_code: code,
    host_name: cleanHost,
    destination_station_id: (req.destination_station_id || '').trim(),
    start_time: (req.start_time || '').trim(),
    time_mode: req.time_mode === 'arrive' ? 'arrive' : 'depart',
    target_arrival_time: (req.target_arrival_time || '').trim(),
    include_under_construction: Boolean(req.include_under_construction),
    created_at: nowIso,
    updated_at: nowIso,
    members,
  };
  map[code] = state;
  writeJson(ROOMS_KEY, map);
  broadcastRoomChange(code);
  return state;
}

export function updateMeetupRoomLocal(
  roomCode: string,
  patch: {
    destination_station_id?: string;
    start_time?: string;
    time_mode?: TimeSchedulingMode;
    target_arrival_time?: string;
    include_under_construction?: boolean;
  }
): MeetupRoomState {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const map = readJson<Record<string, MeetupRoomState>>(ROOMS_KEY, {});
  const room = map[code];
  if (!room) throw new LocalAuthError('Live room not found.', 404);
  map[code] = {
    ...room,
    destination_station_id: patch.destination_station_id !== undefined ? patch.destination_station_id.trim() : room.destination_station_id,
    start_time: patch.start_time !== undefined ? patch.start_time.trim() : room.start_time,
    time_mode: patch.time_mode !== undefined ? patch.time_mode : room.time_mode,
    target_arrival_time: patch.target_arrival_time !== undefined ? patch.target_arrival_time.trim() : room.target_arrival_time,
    include_under_construction: patch.include_under_construction !== undefined ? Boolean(patch.include_under_construction) : room.include_under_construction,
    updated_at: new Date().toISOString(),
  };
  writeJson(ROOMS_KEY, map);
  broadcastRoomChange(code);
  return map[code];
}

export function upsertMeetupRoomMemberLocal(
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
): MeetupRoomState {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const map = readJson<Record<string, MeetupRoomState>>(ROOMS_KEY, {});
  const room = map[code];
  if (!room) throw new LocalAuthError('Live room not found.', 404);
  const nowIso = new Date().toISOString();
  const locIso = member.location_updated_at || (member.latitude != null ? nowIso : undefined);
  const idx = room.members.findIndex((m) => m.client_id === member.client_id);
  const nextList = [...room.members];
  if (idx !== -1) {
    nextList[idx] = {
      ...nextList[idx],
      member_name: member.member_name.trim() || 'Member',
      origin_station_id: (member.origin_station_id || '').trim(),
      reach_buffer_min: Math.max(0, Math.min(120, Math.round(Number(member.reach_buffer_min || 0)))),
      status: member.status || nextList[idx].status,
      latitude: member.latitude !== undefined && member.latitude !== null ? member.latitude : nextList[idx].latitude,
      longitude: member.longitude !== undefined && member.longitude !== null ? member.longitude : nextList[idx].longitude,
      nearest_station_id: member.nearest_station_id || nextList[idx].nearest_station_id,
      nearest_station_distance_km:
        member.nearest_station_distance_km !== undefined && member.nearest_station_distance_km !== null
          ? member.nearest_station_distance_km
          : nextList[idx].nearest_station_distance_km,
      location_updated_at: locIso || nextList[idx].location_updated_at,
      updated_at: nowIso,
    };
  } else {
    nextList.push({
      id: nextList.reduce((m, x) => Math.max(m, x.id || 0), 0) + 1,
      room_code: code,
      client_id: member.client_id,
      member_name: member.member_name.trim() || 'Member',
      origin_station_id: (member.origin_station_id || '').trim(),
      reach_buffer_min: Math.max(0, Math.min(120, Math.round(Number(member.reach_buffer_min || 0)))),
      status: member.status || 'planning',
      latitude: member.latitude ?? null,
      longitude: member.longitude ?? null,
      nearest_station_id: member.nearest_station_id || '',
      nearest_station_distance_km: member.nearest_station_distance_km ?? null,
      location_updated_at: locIso || null,
      updated_at: nowIso,
    });
  }
  map[code] = { ...room, members: nextList, updated_at: nowIso };
  writeJson(ROOMS_KEY, map);
  broadcastRoomChange(code);
  return map[code];
}

export function removeMeetupRoomMemberLocal(roomCode: string, clientId: string): MeetupRoomState {
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const map = readJson<Record<string, MeetupRoomState>>(ROOMS_KEY, {});
  const room = map[code];
  if (!room) throw new LocalAuthError('Live room not found.', 404);
  map[code] = {
    ...room,
    members: room.members.filter((m) => m.client_id !== clientId),
    updated_at: new Date().toISOString(),
  };
  writeJson(ROOMS_KEY, map);
  broadcastRoomChange(code);
  return map[code];
}
