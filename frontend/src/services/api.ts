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
} from '../types';
import {
  analyzeMeetupLocal,
  fetchMeetupBreakdownLocal,
  getStaticEdges,
  getStaticStations,
  planProgressiveMeetupLocal,
} from '../utils/localRouting';

const API_BASE = '/api';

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

async function withFallback<T>(remoteCall: () => Promise<T>, localCall: () => T): Promise<T> {
  if (isStaticHosted()) {
    return localCall();
  }
  try {
    return await remoteCall();
  } catch (err) {
    // Preserve explicit 4xx validation errors from running FastAPI backend; fall back on 5xx/404-static/network errors
    if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 404) {
      throw err;
    }
    return localCall();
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
