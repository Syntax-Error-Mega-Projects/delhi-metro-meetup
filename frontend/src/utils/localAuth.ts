import metroRaw from '../data/metroData.json';
import {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  SavedMemberItem,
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

interface StoredUser extends UserProfile {
  password_hash: string;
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

function validateEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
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

function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    home_station_id: u.home_station_id || '',
    created_at: u.created_at,
  };
}

export async function registerLocal(req: RegisterRequest): Promise<AuthResponse> {
  const name = req.name.trim();
  const email = req.email.trim().toLowerCase();
  if (!name) throw new LocalAuthError('Full name cannot be empty.', 400);
  if (!validateEmail(email)) throw new LocalAuthError('Please enter a valid email address.', 400);
  if (!req.password || req.password.length < 6) {
    throw new LocalAuthError('Password must be at least 6 characters.', 400);
  }
  if (req.home_station_id && !STATIC_STATIONS.some((s) => s.id === req.home_station_id)) {
    throw new LocalAuthError('Selected home station not found.', 404);
  }

  const users = readJson<StoredUser[]>(USERS_KEY, []);
  if (users.some((u) => u.email.toLowerCase() === email)) {
    throw new LocalAuthError('An account with this email already exists.', 409);
  }

  const nextId = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
  const newUser: StoredUser = {
    id: nextId,
    name,
    email,
    phone: (req.phone || '').trim(),
    home_station_id: (req.home_station_id || '').trim(),
    password_hash: await hashPassword(req.password),
    created_at: new Date().toISOString(),
  };
  users.push(newUser);
  writeJson(USERS_KEY, users);

  const token = createSessionToken(newUser.id);
  return { access_token: token, token_type: 'bearer', user: toPublicUser(newUser) };
}

export async function loginLocal(req: LoginRequest): Promise<AuthResponse> {
  const email = req.email.trim().toLowerCase();
  const users = readJson<StoredUser[]>(USERS_KEY, []);
  const user = users.find((u) => u.email.toLowerCase() === email);
  if (!user || !(await verifyPassword(req.password, user.password_hash))) {
    throw new LocalAuthError('Invalid email or password.', 401);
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
    throw new LocalAuthError('Full name cannot be empty.', 400);
  }
  if (req.email !== undefined) {
    const nextEmail = req.email.trim().toLowerCase();
    if (!validateEmail(nextEmail)) {
      throw new LocalAuthError('Please enter a valid email address.', 400);
    }
    if (users.some((u) => u.id !== userId && u.email.toLowerCase() === nextEmail)) {
      throw new LocalAuthError('Another account already uses this email address.', 409);
    }
  }
  if (req.home_station_id && !STATIC_STATIONS.some((s) => s.id === req.home_station_id)) {
    throw new LocalAuthError('Selected home station not found.', 404);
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
    name: req.name !== undefined ? req.name.trim() : current.name,
    email: req.email !== undefined ? req.email.trim().toLowerCase() : current.email,
    phone: req.phone !== undefined ? req.phone.trim() : current.phone,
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
