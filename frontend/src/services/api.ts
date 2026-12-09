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
  ResetPasswordRequest,
  OtpRequestPayload,
  OtpRequestResponse,
  OtpVerifyPayload,
  OtpVerifyResponse,
  AuthResponse,
  UserProfile,
  UpdateProfileRequest,
  SavedMemberItem,
  SearchHistoryItem,
  SearchHistoryCreate,
  SearchHistoryCreateResponse,
} from '../types';
import {
  analyzeMeetupLocal,
  fetchMeetupBreakdownLocal,
  getStaticEdges,
  getStaticStations,
  planProgressiveMeetupLocal,
} from '../utils/localRouting';
import {
  clearUserHistorySupabase,
  deleteUserHistoryItemSupabase,
  deleteUserMemberSupabase,
  getMeSupabase,
  getUserHistorySupabase,
  getUserMembersSupabase,
  hasActiveSupabaseSession,
  isSupabaseConfigured,
  loginSupabase,
  logoutSupabase,
  registerSupabase,
  requestAuthOtpSupabase,
  resetPasswordSupabase,
  saveUserHistorySupabase,
  saveUserMemberSupabase,
  SupabaseApiError,
  updateMeSupabase,
  verifyAuthOtpSupabase,
} from '../utils/supabaseClient';

import {
  clearUserHistoryLocal,
  deleteUserHistoryItemLocal,
  deleteUserMemberLocal,
  getMeLocal,
  getUserHistoryLocal,
  getUserMembersLocal,
  LocalAuthError,
  loginLocal,
  registerLocal,
  requestAuthOtpLocal,
  resetPasswordLocal,
  saveUserHistoryLocal,
  saveUserMemberLocal,
  updateMeLocal,
  verifyAuthOtpLocal,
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

export async function requestAuthOtp(payload: OtpRequestPayload): Promise<OtpRequestResponse> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => requestAuthOtpSupabase(payload));
  }
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/auth/otp/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse<OtpRequestResponse>(res);
    },
    () => requestAuthOtpLocal(payload)
  );
}

export async function verifyAuthOtp(payload: OtpVerifyPayload): Promise<OtpVerifyResponse> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => verifyAuthOtpSupabase(payload));
  }
  return withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse<OtpVerifyResponse>(res);
    },
    () => verifyAuthOtpLocal(payload)
  );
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

export async function resetPasswordWithOtp(
  payload: ResetPasswordRequest,
  rememberMe = true
): Promise<AuthResponse> {
  if (isSupabaseConfigured()) {
    return runSupabaseCall(() => resetPasswordSupabase(payload, rememberMe));
  }
  const data = await withFallback(
    async () => {
      const res = await fetch(`${API_BASE}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return handleResponse<AuthResponse>(res);
    },
    () => resetPasswordLocal(payload)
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
