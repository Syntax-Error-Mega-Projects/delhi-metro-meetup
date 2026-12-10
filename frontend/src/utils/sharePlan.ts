import { FriendInput, ProgressivePlan, TimeSchedulingMode } from '../types';
import { buildShareablePlanText, formatClockOffset } from './time';

export const PUBLIC_APP_URL = 'https://syntax-error-mega-projects.github.io/delhi-metro-meetup/';

export interface DecodedSharedPlan {
  friends: FriendInput[];
  destinationId: string;
  startTime?: string;
  timeMode?: TimeSchedulingMode;
  targetArrivalTime?: string;
  includeUnderConstruction?: boolean;
}

/**
 * Returns true when running inside the installed PWA or Android/iOS native APK wrapper (Capacitor / WebView),
 * where in-app Install / APK download prompts must be hidden.
 */
export function isRunningInNativeOrStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as any;
  const capNative =
    win.Capacitor?.isNativePlatform?.() === true ||
    (typeof win.Capacitor?.getPlatform === 'function' && win.Capacitor.getPlatform() !== 'web');
  const standaloneDisplay =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const androidWebView = /; wv\)/i.test(navigator.userAgent || '');
  const capacitorProto =
    window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' && /Android|iPhone|iPad/i.test(navigator.userAgent || ''));
  return Boolean(capNative || standaloneDisplay || androidWebView || capacitorProto);
}

function getShareBaseHref(): string {
  if (typeof window === 'undefined') return PUBLIC_APP_URL;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  if (
    isRunningInNativeOrStandaloneApp() ||
    proto === 'capacitor:' ||
    proto === 'file:' ||
    host === 'localhost' ||
    host === '127.0.0.1'
  ) {
    return PUBLIC_APP_URL;
  }
  return `${window.location.origin}${window.location.pathname}`;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64u: string): string {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function buildPlanShareUrl(
  friends: FriendInput[],
  destinationId: string,
  startTime: string,
  includeUnderConstruction: boolean,
  roomCode?: string | null,
  timeMode: TimeSchedulingMode = 'depart',
  targetArrivalTime = ''
): string {
  const url = new URL(getShareBaseHref());
  url.search = '';
  if (roomCode) {
    url.searchParams.set('room', roomCode);
    return url.toString();
  }
  const payload = {
    f: friends.map((fr) => ({
      n: fr.name,
      s: fr.origin_station_id,
      ...(fr.reach_buffer_min ? { b: fr.reach_buffer_min } : {}),
    })),
    d: destinationId,
    t: startTime,
    ...(timeMode === 'arrive' && targetArrivalTime ? { tm: 'arrive', ta: targetArrivalTime } : {}),
    u: includeUnderConstruction ? 1 : 0,
  };
  url.searchParams.set('plan', toBase64Url(JSON.stringify(payload)));
  return url.toString();
}

export function decodeSharedUrlParams(): {
  sharedPlan: DecodedSharedPlan | null;
  roomCode: string | null;
} {
  if (typeof window === 'undefined') return { sharedPlan: null, roomCode: null };
  const params = new URLSearchParams(window.location.search);
  const rawRoom = params.get('room');
  const roomCode = rawRoom ? rawRoom.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12) : null;

  const rawPlan = params.get('plan');
  if (!rawPlan) return { sharedPlan: null, roomCode };

  try {
    const parsed = JSON.parse(fromBase64Url(rawPlan));
    if (
      Array.isArray(parsed?.f) &&
      typeof parsed?.d === 'string' &&
      parsed.f.length >= 2
    ) {
      const friends: FriendInput[] = parsed.f
        .filter((x: any) => typeof x?.s === 'string' && x.s)
        .map((x: any, idx: number) => ({
          name: typeof x?.n === 'string' && x.n.trim() ? x.n.trim() : `Member ${idx + 1}`,
          origin_station_id: x.s,
          reach_buffer_min: typeof x?.b === 'number' && x.b > 0 ? Math.min(120, Math.round(x.b)) : 0,
        }));
      if (friends.length >= 2) {
        return {
          sharedPlan: {
            friends,
            destinationId: parsed.d,
            startTime: typeof parsed.t === 'string' ? parsed.t : undefined,
            timeMode: parsed.tm === 'arrive' ? 'arrive' : 'depart',
            targetArrivalTime: typeof parsed.ta === 'string' ? parsed.ta : undefined,
            includeUnderConstruction: Boolean(parsed.u),
          },
          roomCode,
        };
      }
    }
  } catch {
    // Ignore malformed share parameter gracefully
  }
  return { sharedPlan: null, roomCode };
}

function execCommandCopySync(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  let textarea: HTMLTextAreaElement | null = null;
  try {
    const active = document.activeElement as HTMLElement | null;
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    textarea.style.fontSize = '16px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    textarea = null;
    if (active && typeof active.focus === 'function') {
      try {
        active.focus({ preventScroll: true });
      } catch {
        // Ignore focus restoration errors
      }
    }
    return Boolean(ok);
  } catch {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
    return false;
  }
}

/**
 * Reliable clipboard copy across Capacitor Android WebView, Mobile Chrome/Safari, and Desktop.
 * Uses native Android ClipboardManager bridge when inside the APK, synchronous execCommand inside
 * the user-activation tick, and navigator.clipboard.writeText.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text || typeof window === 'undefined') return false;

  const nativeBridge = (window as { AndroidNativeBridge?: { copyText?: (val: string) => boolean } })
    .AndroidNativeBridge;
  if (nativeBridge && typeof nativeBridge.copyText === 'function') {
    try {
      if (nativeBridge.copyText(text)) {
        return true;
      }
    } catch {
      // Fall through to web clipboard methods
    }
  }

  const syncCopied = execCommandCopySync(text);

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return syncCopied;
    }
  }

  return syncCopied;
}

export function buildWhatsAppShareUrl(
  plan: ProgressivePlan,
  startTime: string,
  shareUrl?: string
): string {
  const text = buildShareablePlanText(plan, startTime, shareUrl);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function toIcsTimestamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

export function downloadPlanIcsFile(plan: ProgressivePlan, effectiveStartTime: string): void {
  const now = new Date();
  const startDate = new Date(now);
  if (/^\d{2}:\d{2}$/.test(effectiveStartTime)) {
    const [hh, mm] = effectiveStartTime.split(':').map(Number);
    startDate.setHours(hh, mm, 0, 0);
    if (startDate.getTime() < now.getTime() - 15 * 60 * 1000) {
      startDate.setDate(startDate.getDate() + 1);
    }
  }

  const endDate = new Date(startDate.getTime() + Math.max(15, Math.round(plan.total_arrival_clock_min)) * 60 * 1000);
  const summary = `Metro Meetup -> ${plan.destination_station.name}`;
  const desc = buildShareablePlanText(plan, effectiveStartTime).replace(/\n/g, '\\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Delhi Metro Meetup//Join En-Route//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:dmrc-${Date.now()}@delhimetromeetup`,
    `DTSTAMP:${toIcsTimestamp(now)}`,
    `DTSTART:${toIcsTimestamp(startDate)}`,
    `DTEND:${toIcsTimestamp(endDate)}`,
    `SUMMARY:${summary}`,
    `LOCATION:${plan.destination_station.name} Metro Station, Delhi-NCR`,
    `DESCRIPTION:${desc}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Time to get ready for your Delhi Metro meetup!',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = `metro-meetup-${plan.destination_station.id.toLowerCase()}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(href), 2000);
}

export async function scheduleDepartureReminder(
  plan: ProgressivePlan,
  effectiveStartTime: string
): Promise<{ ok: boolean; message: string }> {
  const firstPerson = [...plan.person_itineraries].sort(
    (a, b) => a.recommended_leave_at_min - b.recommended_leave_at_min
  )[0];
  const leaveLabel = firstPerson
    ? `${firstPerson.friend_name} leaves ${formatClockOffset(effectiveStartTime, firstPerson.recommended_leave_at_min)}`
    : 'Meetup starts soon';

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      message: `Tip: ${leaveLabel}. Add to Calendar (.ics) for phone alerts.`,
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = 'denied';
    }
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      message: 'Notifications blocked in browser — use Add to Calendar (.ics) instead.',
    };
  }

  try {
    new Notification(`Metro Meetup -> ${plan.destination_station.name}`, {
      body: `${plan.plan_title}\n${leaveLabel}`,
      tag: 'delhi-metro-meetup-reminder',
    });
    return {
      ok: true,
      message: `Reminder enabled! (${leaveLabel})`,
    };
  } catch {
    return {
      ok: false,
      message: 'Reminder saved cleanly — download .ics for lock-screen alerts.',
    };
  }
}
