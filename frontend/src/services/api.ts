import {
  Station,
  TrackSegment,
  Preset,
  AnalyzeRequest,
  MeetupOption,
  BreakdownRequest,
  MeetupBreakdownResponse,
  ProgressivePlanRequest,
  ProgressivePlan,
  RegisterRequest,
  LoginRequest,
  AuthResponse,
  UserProfile,
  UpdateProfileRequest,
  SavedMemberItem,
  SearchHistoryItem,
  SearchHistoryCreate,
  SearchHistoryCreateResponse,
  SuggestDestinationsRequest,
  SuggestedDestinationOption,
  CreateRoomRequest,
  LiveMemberStatus,
  MeetupRoomState,
  TimeSchedulingMode,
} from '../types';
import {
  analyzeMeetupLocal,
  fetchMeetupBreakdownLocal,
  getStaticEdges,
  getStaticStations,
  planProgressiveMeetupLocal,
  suggestDestinationsLocal,
} from '../utils/localRouting';
import {
  clearUserHistorySupabase,
  createMeetupRoomSupabase,
  deleteUserHistoryItemSupabase,
  deleteUserMemberSupabase,
  getMeSupabase,
  getMeetupRoomSupabase,
  getUserHistorySupabase,
  getUserMembersSupabase,
  hasActiveSupabaseSession,
  isSupabaseConfigured,
  loginSupabase,
  logoutSupabase,
  registerSupabase,
  removeMeetupRoomMemberSupabase,
  saveUserHistorySupabase,
  saveUserMemberSupabase,
  subscribeMeetupRoomSupabase,
  SupabaseApiError,
  updateMeSupabase,
  updateMeetupRoomSupabase,
  upsertMeetupRoomMemberSupabase,
} from '../utils/supabaseClient';

import {
  clearUserHistoryLocal,
  createMeetupRoomLocal,
  deleteUserHistoryItemLocal,
  deleteUserMemberLocal,
  getMeLocal,
  getMeetupRoomLocal,
  getUserHistoryLocal,
  getUserMembersLocal,
  LocalAuthError,
  loginLocal,
  registerLocal,
  removeMeetupRoomMemberLocal,
  saveUserHistoryLocal,
  saveUserMemberLocal,
  updateMeLocal,
  updateMeetupRoomLocal,
  upsertMeetupRoomMemberLocal,
} from '../utils/localAuth';

const API_BASE = '/api';
const AUTH_TOKEN_KEY = 'metro_auth_token_v1';

export function getStoredAuthToken(): string | null {
  try {
    return sessionStorage.getItem(AUTH_TOKEN_KEY) || localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null, rememberMe = true): void {
  try {
    if (token) {
      if (rememberMe) {
        localStorage.setItem(AUTH_TOKEN_KEY, token);
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
      } else {
        sessionStorage.setItem(AUTH_TOKEN_KEY, token);
        localStorage.removeItem(AUTH_TOKEN_KEY);
      }
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      sessionStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

const isStaticHosted = (): boolean => {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host !== 'localhost' && host !== '127.0.0.1';
};

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(message: string, status: number, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errorMsg = `HTTP Error ${res.status}: ${res.statusText}`;
    let errorData = null;
    try {
      errorData = await res.json();
      if (errorData.detail) {
        if (typeof errorData.detail === 'string') {
          errorMsg = errorData.detail;
        } else if (Array.isArray(errorData.detail)) {
          errorMsg = errorData.detail.map((e: any) => `${e.loc?.join(' -> ')}: ${e.msg}`).join(', ');
        }
      }
    } catch {
      // Ignore JSON parse error
    }
    throw new ApiError(errorMsg, res.status, errorData);
  }
  return res.json();
}

async function runLocalCall<T>(localCall: () => T | Promise<T>): Promise<T> {
  try {
    return await localCall();
  } catch (err) {
    if (err instanceof LocalAuthError) {
      throw new ApiError(err.message, err.status);
    }
    throw err;
  }
}

async function runSupabaseCall<T>(supaCall: () => Promise<T>): Promise<T> {
  try {
    return await supaCall();
  } catch (err) {
    if (err instanceof SupabaseApiError) {
      throw new ApiError(err.message, err.status);
    }
    throw err;
  }
}

async function withFallback<T>(remoteCall: () => Promise<T>, localCall: () => T | Promise<T>): Promise<T> {
  if (isStaticHosted()) {
    return runLocalCall(localCall);
  }
  try {
    return await remoteCall();
  } catch (err) {
    // Preserve explicit 4xx validation/auth errors from running FastAPI backend; fall back on 5xx/404-static/network errors
    if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 404) {
      throw err;
    }
    return runLocalCall(localCall);
  }
}

export async function fetchHealth(): Promise<{ status: string; database: string; station_count: number }> {
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/health`);
      return handleResponse(res);
    },
    () => ({ status: 'ok', database: 'static', station_count: getStaticStations().length })
  );
}

export async function fetchStations(): Promise<Station[]> {
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/stations`);
      return handleResponse(res);
    },
    () => getStaticStations()
  );
}

export async function fetchEdges(): Promise<TrackSegment[]> {
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/edges`);
      return handleResponse(res);
    },
    () => getStaticEdges()
  );
}

export async function fetchPresets(): Promise<Preset[]> {
  if (isStaticHosted()) return [];
  try {
    const res = await fetch(`${API_BASE}/presets`);
    return await handleResponse(res);
  } catch {
    return [];
  }
}

export async function analyzeMeetup(payload: AnalyzeRequest): Promise<MeetupOption[]> {
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/meetup/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse(res);
    },
    () => analyzeMeetupLocal(payload)
  );
}

export async function fetchMeetupBreakdown(payload: BreakdownRequest): Promise<MeetupBreakdownResponse> {
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/meetup/breakdown`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse(res);
    },
    () => fetchMeetupBreakdownLocal(payload)
  );
}

export async function planProgressiveMeetup(payload: ProgressivePlanRequest): Promise<ProgressivePlan[]> {
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/meetup/progressive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse(res);
    },
    () => planProgressiveMeetupLocal(payload)
  );
}

export async function suggestDestinations(
  payload: SuggestDestinationsRequest
): Promise<SuggestedDestinationOption[]> {
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/meetup/suggest-destinations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse(res);
    },
    () => suggestDestinationsLocal(payload)
  );
}

function authHeaders(): Record<string, string> {
  const token = getStoredAuthToken();
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export async function hasStoredSession(): Promise<boolean> {
  if (isSupabaseConfigured()) {
    return hasActiveSupabaseSession();
  }
  return Boolean(getStoredAuthToken());
}

export async function registerUser(
  payload: RegisterRequest,
  rememberMe = true
): Promise<AuthResponse> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => registerSupabase(payload, rememberMe));
  }
  const data = await withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse<AuthResponse>(res);
    },
    () => registerLocal(payload)
  );
  setStoredAuthToken(data.access_token, rememberMe);
  return data;
}

export async function loginUser(
  payload: LoginRequest,
  rememberMe = true
): Promise<AuthResponse> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => loginSupabase(payload, rememberMe));
  }
  const data = await withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse<AuthResponse>(res);
    },
    () => loginLocal(payload)
  );
  setStoredAuthToken(data.access_token, rememberMe);
  return data;
}

export function logoutUser(): void {
  if (isSupabaseConfigured()) {
    logoutSupabase();
  }
  setStoredAuthToken(null);
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => getMeSupabase());
  }
  const token = getStoredAuthToken();
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/auth/me`, {
        headers: authHeaders(),
      });
      return handleResponse<UserProfile>(res);
    },
    () => getMeLocal(token)
  );
}

export async function updateCurrentUser(payload: UpdateProfileRequest): Promise<UserProfile> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => updateMeSupabase(payload));
  }
  const token = getStoredAuthToken();
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/auth/me`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      return handleResponse<UserProfile>(res);
    },
    () => updateMeLocal(token, payload)
  );
}

export async function fetchSearchHistory(): Promise<SearchHistoryItem[]> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => getUserHistorySupabase());
  }
  const token = getStoredAuthToken();
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/user/history`, {
        headers: authHeaders(),
      });
      return handleResponse<SearchHistoryItem[]>(res);
    },
    () => getUserHistoryLocal(token)
  );
}

export async function recordSearchHistory(
  payload: SearchHistoryCreate
): Promise<SearchHistoryCreateResponse> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => saveUserHistorySupabase(payload));
  }
  const token = getStoredAuthToken();
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/user/history`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      return handleResponse<SearchHistoryCreateResponse>(res);
    },
    () => saveUserHistoryLocal(token, payload)
  );
}

export async function deleteSearchHistoryItem(itemId: number): Promise<void> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => deleteUserHistoryItemSupabase(itemId));
  }
  const token = getStoredAuthToken();
  await withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/user/history/${itemId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      return handleResponse(res);
    },
    () => deleteUserHistoryItemLocal(token, itemId)
  );
}

export async function clearAllSearchHistory(): Promise<void> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => clearUserHistorySupabase());
  }
  const token = getStoredAuthToken();
  await withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/user/history`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      return handleResponse(res);
    },
    () => clearUserHistoryLocal(token)
  );
}

export async function fetchSavedMembers(): Promise<SavedMemberItem[]> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => getUserMembersSupabase());
  }
  const token = getStoredAuthToken();
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/user/members`, {
        headers: authHeaders(),
      });
      return handleResponse<SavedMemberItem[]>(res);
    },
    () => getUserMembersLocal(token)
  );
}

export async function upsertSavedMember(
  memberName: string,
  stationId: string
): Promise<SavedMemberItem[]> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => saveUserMemberSupabase(memberName, stationId));
  }
  const token = getStoredAuthToken();
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/user/members`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ member_name: memberName, station_id: stationId }),
      });
      return handleResponse<SavedMemberItem[]>(res);
    },
    () => saveUserMemberLocal(token, memberName, stationId)
  );
}

export async function deleteSavedMember(memberId: number): Promise<void> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => deleteUserMemberSupabase(memberId));
  }
  const token = getStoredAuthToken();
  await withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/user/members/${memberId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      return handleResponse(res);
    },
    () => deleteUserMemberLocal(token, memberId)
  );
}

const LIVE_CLIENT_ID_KEY = 'metro_live_client_id_v1';

export function getLiveRoomClientId(): string {
  try {
    let cid = localStorage.getItem(LIVE_CLIENT_ID_KEY);
    if (!cid) {
      cid = `c_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem(LIVE_CLIENT_ID_KEY, cid);
    }
    return cid;
  } catch {
    return `c_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export async function createLiveRoom(req: CreateRoomRequest): Promise<MeetupRoomState> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => createMeetupRoomSupabase(req));
  }
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
      return handleResponse<MeetupRoomState>(res);
    },
    () => createMeetupRoomLocal(req)
  );
}

export async function fetchLiveRoom(roomCode: string): Promise<MeetupRoomState> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => getMeetupRoomSupabase(roomCode));
  }
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(roomCode)}`);
      return handleResponse<MeetupRoomState>(res);
    },
    () => getMeetupRoomLocal(roomCode)
  );
}

export async function updateLiveRoomSettings(
  roomCode: string,
  patch: {
    destination_station_id?: string;
    start_time?: string;
    time_mode?: TimeSchedulingMode;
    target_arrival_time?: string;
    include_under_construction?: boolean;
  }
): Promise<MeetupRoomState> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => updateMeetupRoomSupabase(roomCode, patch));
  }
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(roomCode)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      return handleResponse<MeetupRoomState>(res);
    },
    () => updateMeetupRoomLocal(roomCode, patch)
  );
}

export async function upsertLiveRoomMember(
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
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => upsertMeetupRoomMemberSupabase(roomCode, member));
  }
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/rooms/${encodeURIComponent(roomCode)}/member`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(member),
      });
      return handleResponse<MeetupRoomState>(res);
    },
    () => upsertMeetupRoomMemberLocal(roomCode, member)
  );
}

export async function removeLiveRoomMember(roomCode: string, clientId: string): Promise<MeetupRoomState> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => removeMeetupRoomMemberSupabase(roomCode, clientId));
  }
  return withFallback(
    async () => {
      const res = await fetch(
        `${API_BASE}/rooms/${encodeURIComponent(roomCode)}/member/${encodeURIComponent(clientId)}`,
        { method: 'DELETE' }
      );
      return handleResponse<MeetupRoomState>(res);
    },
    () => removeMeetupRoomMemberLocal(roomCode, clientId)
  );
}

export function subscribeLiveRoom(roomCode: string, onUpdate: (room: MeetupRoomState) => void): () => void {
  if (isSupabaseConfigured()) {
    return subscribeMeetupRoomSupabase(roomCode, onUpdate);
  }
  const code = roomCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel('metro_live_rooms_channel');
      ch.onmessage = (e) => {
        if (e?.data?.roomCode === code) {
          fetchLiveRoom(code).then(onUpdate).catch(() => {});
        }
      };
    }
  } catch {
    // Ignore
  }
  const pollId = window.setInterval(() => {
    fetchLiveRoom(code).then(onUpdate).catch(() => {});
  }, 5000);
  return () => {
    window.clearInterval(pollId);
    if (ch) ch.close();
  };
}
