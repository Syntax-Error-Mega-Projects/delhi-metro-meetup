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

const USERS_KEY = 'metro_auth_users_v1';
const MEMBERS_KEY = 'metro_saved_members_v1';
const HISTORY_KEY = 'metro_search_history_v1';
const SESSIONS_KEY = 'metro_auth_sessions_v1';
const OTP_CHALLENGES_KEY = 'metro_auth_otp_v1';
const OTP_PROOFS_KEY = 'metro_auth_proofs_v1';

interface StoredOtpChallenge {
  id: string;
  purpose: 'register' | 'reset_password';
  email: string;
  phone: string;
  email_code_hash: string;
  phone_code_hash: string;
  attempts: number;
  expires_at: number;
  verified_at: string;
  consumed_at: string;
}

interface StoredOtpProof {
  challenge_id: string;
  purpose: 'register' | 'reset_password';
  email: string;
  phone: string;
  exp: number;
}

interface StoredUser extends Omit<UserProfile, 'id'> {
  id: number;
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

function normalizePhoneLocal(rawPhone: string): string {
  const cleaned = (rawPhone || '').trim().replace(/[\s\-().]+/g, '');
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
  throw new LocalAuthError('Please enter a valid 10-digit mobile number.', 400);
}

function maskEmailLocal(email: string): string {
  const [local = '', domain = ''] = email.trim().split('@');
  if (!domain) return email;
  const prefix = local.length > 2 ? local.slice(0, 2) : local.slice(0, 1);
  return `${prefix}***@${domain}`;
}

function maskPhoneLocal(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return phone;
  return `******${digits.slice(-4)}`;
}

function generateSixDigitOtp(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(arr[0] % 1_000_000).padStart(6, '0');
  }
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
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
    email_verified: u.email_verified ?? false,
    phone_verified: u.phone_verified ?? false,
    created_at: u.created_at,
  };
}

export async function requestAuthOtpLocal(req: OtpRequestPayload): Promise<OtpRequestResponse> {
  const purpose = req.purpose === 'reset_password' ? 'reset_password' : 'register';
  const email = req.email.trim().toLowerCase();
  if (!validateEmail(email)) {
    throw new LocalAuthError('Please enter a valid email address.', 400);
  }
  const phone = normalizePhoneLocal(req.phone);
  const users = readJson<StoredUser[]>(USERS_KEY, []);

  if (purpose === 'register') {
    if (users.some((u) => u.email.toLowerCase() === email)) {
      throw new LocalAuthError('An account with this email already exists.', 409);
    }
    if (users.some((u) => u.phone && u.phone === phone)) {
      throw new LocalAuthError('An account with this mobile number already exists.', 409);
    }
  } else {
    const existing = users.find((u) => u.email.toLowerCase() === email);
    if (!existing) {
      throw new LocalAuthError('No account found with this email address.', 404);
    }
    if (existing.phone) {
      let existingNorm = existing.phone;
      try {
        existingNorm = normalizePhoneLocal(existing.phone);
      } catch {
        // Keep stored raw string fallback
      }
      if (existingNorm !== phone) {
        throw new LocalAuthError('Mobile number does not match this account.', 400);
      }
    }
  }

  const challengeId = `otp.${randomHex(12)}`;
  const emailOtp = generateSixDigitOtp();
  const phoneOtp = generateSixDigitOtp();
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + 600;

  const challenges = readJson<StoredOtpChallenge[]>(OTP_CHALLENGES_KEY, []).filter(
    (c) => c.expires_at > nowSec - 300
  );
  challenges.push({
    id: challengeId,
    purpose,
    email,
    phone,
    email_code_hash: await sha256Hex(`${challengeId}:email:${emailOtp}`),
    phone_code_hash: await sha256Hex(`${challengeId}:phone:${phoneOtp}`),
    attempts: 0,
    expires_at: expiresAt,
    verified_at: '',
    consumed_at: '',
  });
  writeJson(OTP_CHALLENGES_KEY, challenges);

  return {
    challenge_id: challengeId,
    expires_in_seconds: 600,
    delivery_mode: 'preview',
    delivery_note:
      'Static/Offline PWA mode has no live Email or SMS gateway — enter the generated Email OTP and Mobile OTP below to verify.',
    masked_email: maskEmailLocal(email),
    masked_phone: maskPhoneLocal(phone),
    preview_email_otp: emailOtp,
    preview_phone_otp: phoneOtp,
  };
}

export async function verifyAuthOtpLocal(req: OtpVerifyPayload): Promise<OtpVerifyResponse> {
  const challenges = readJson<StoredOtpChallenge[]>(OTP_CHALLENGES_KEY, []);
  const idx = challenges.findIndex((c) => c.id === req.challenge_id);
  if (idx === -1) {
    throw new LocalAuthError('Verification session not found. Please request new OTPs.', 404);
  }
  const ch = challenges[idx];
  if (ch.consumed_at) {
    throw new LocalAuthError('Verification challenge already used. Please request new OTPs.', 400);
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec > ch.expires_at) {
    throw new LocalAuthError('OTP codes expired after 10 minutes. Please resend OTPs.', 400);
  }
  if (ch.attempts >= 5) {
    throw new LocalAuthError('Too many incorrect OTP attempts. Please request new OTP codes.', 429);
  }

  const emailHash = await sha256Hex(`${ch.id}:email:${req.email_otp.trim()}`);
  const phoneHash = await sha256Hex(`${ch.id}:phone:${req.phone_otp.trim()}`);
  const emailOk = emailHash === ch.email_code_hash;
  const phoneOk = phoneHash === ch.phone_code_hash;

  if (!emailOk || !phoneOk) {
    ch.attempts += 1;
    challenges[idx] = ch;
    writeJson(OTP_CHALLENGES_KEY, challenges);
    const remaining = Math.max(0, 5 - ch.attempts);
    const msg =
      !emailOk && !phoneOk
        ? 'Email and Mobile OTPs are incorrect'
        : !emailOk
        ? 'Email OTP is incorrect'
        : 'Mobile OTP is incorrect';
    throw new LocalAuthError(
      `${msg}. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      remaining === 0 ? 429 : 400
    );
  }

  ch.verified_at = new Date().toISOString();
  challenges[idx] = ch;
  writeJson(OTP_CHALLENGES_KEY, challenges);

  const token = `otp_proof.${randomHex(16)}`;
  const proofs = readJson<Record<string, StoredOtpProof>>(OTP_PROOFS_KEY, {});
  proofs[token] = {
    challenge_id: ch.id,
    purpose: ch.purpose,
    email: ch.email,
    phone: ch.phone,
    exp: nowSec + 900,
  };
  writeJson(OTP_PROOFS_KEY, proofs);

  return {
    verification_token: token,
    purpose: ch.purpose,
    email: ch.email,
    phone: ch.phone,
    verified: true,
  };
}

function consumeOtpProofLocal(
  token: string,
  expectedPurpose: 'register' | 'reset_password',
  email: string,
  phone: string
): void {
  const proofs = readJson<Record<string, StoredOtpProof>>(OTP_PROOFS_KEY, {});
  const proof = proofs[token];
  const nowSec = Math.floor(Date.now() / 1000);
  if (!proof || proof.purpose !== expectedPurpose || proof.exp < nowSec) {
    throw new LocalAuthError('Please verify both Email OTP and Mobile OTP before continuing.', 403);
  }
  if (proof.email !== email.trim().toLowerCase() || proof.phone !== phone.trim()) {
    throw new LocalAuthError('Verified OTP does not match entered email or mobile number.', 403);
  }
  const challenges = readJson<StoredOtpChallenge[]>(OTP_CHALLENGES_KEY, []);
  const chIdx = challenges.findIndex((c) => c.id === proof.challenge_id);
  if (chIdx === -1 || !challenges[chIdx].verified_at || challenges[chIdx].consumed_at) {
    throw new LocalAuthError('OTP verification expired or already used.', 403);
  }
  challenges[chIdx].consumed_at = new Date().toISOString();
  writeJson(OTP_CHALLENGES_KEY, challenges);
  delete proofs[token];
  writeJson(OTP_PROOFS_KEY, proofs);
}

export async function registerLocal(req: RegisterRequest): Promise<AuthResponse> {
  const name = req.name.trim();
  const email = req.email.trim().toLowerCase();
  if (!name) throw new LocalAuthError('Full name cannot be empty.', 400);
  if (!validateEmail(email)) throw new LocalAuthError('Please enter a valid email address.', 400);
  const phone = normalizePhoneLocal(req.phone);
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
  if (users.some((u) => u.phone && u.phone === phone)) {
    throw new LocalAuthError('An account with this mobile number already exists.', 409);
  }

  consumeOtpProofLocal(req.verification_token, 'register', email, phone);

  const nextId = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
  const newUser: StoredUser = {
    id: nextId,
    name,
    email,
    phone,
    home_station_id: (req.home_station_id || '').trim(),
    email_verified: true,
    phone_verified: true,
    password_hash: await hashPassword(req.password),
    created_at: new Date().toISOString(),
  };
  users.push(newUser);
  writeJson(USERS_KEY, users);

  const token = createSessionToken(newUser.id);
  return { access_token: token, token_type: 'bearer', user: toPublicUser(newUser) };
}

export async function resetPasswordLocal(req: ResetPasswordRequest): Promise<AuthResponse> {
  const email = req.email.trim().toLowerCase();
  if (!validateEmail(email)) throw new LocalAuthError('Please enter a valid email address.', 400);
  const phone = normalizePhoneLocal(req.phone);
  if (!req.new_password || req.new_password.length < 6) {
    throw new LocalAuthError('New password must be at least 6 characters.', 400);
  }
  const users = readJson<StoredUser[]>(USERS_KEY, []);
  const idx = users.findIndex((u) => u.email.toLowerCase() === email);
  if (idx === -1) throw new LocalAuthError('User account not found.', 404);

  consumeOtpProofLocal(req.verification_token, 'reset_password', email, phone);

  users[idx] = {
    ...users[idx],
    phone,
    email_verified: true,
    phone_verified: true,
    password_hash: await hashPassword(req.new_password),
  };
  writeJson(USERS_KEY, users);

  const token = createSessionToken(users[idx].id);
  return { access_token: token, token_type: 'bearer', user: toPublicUser(users[idx]) };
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
