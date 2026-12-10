import { ProgressivePlan, TimeSchedulingMode } from '../types';

export function parseTimeMinutes(timeStr: string): number | null {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
  const [hh, mm] = timeStr.split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh * 60 + mm;
}

export function formatMinutesAsHHMM(totalMins: number): string {
  const norm = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const mins = parseTimeMinutes(hhmm);
  if (mins === null) return hhmm;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

/**
 * Resolves effective departure "HH:MM" base clock.
 * In "arrive" ("Reach by") mode, back-calculates from targetArrivalTime - rounded trip duration.
 */
export function computeEffectiveStartTime(
  timeMode: TimeSchedulingMode,
  departTime: string,
  targetArrivalTime: string,
  totalArrivalClockMin?: number
): string {
  if (timeMode === 'arrive' && totalArrivalClockMin !== undefined) {
    const targetMin = parseTimeMinutes(targetArrivalTime);
    if (targetMin !== null) {
      return formatMinutesAsHHMM(targetMin - Math.round(totalArrivalClockMin));
    }
  }
  return departTime;
}

/**
 * Formats an offset in minutes relative to a "HH:MM" 24-hour start time string.
 * If startTimeStr is empty or invalid, falls back to "+Xm".
 */
export function formatClockOffset(startTimeStr: string, offsetMin: number): string {
  const rounded = Math.round(offsetMin);
  if (!startTimeStr || !/^\d{2}:\d{2}$/.test(startTimeStr)) {
    return rounded <= 0 ? '0m' : `+${rounded}m`;
  }
  const [hh, mm] = startTimeStr.split(':').map(Number);
  const totalMins = hh * 60 + mm + rounded;
  const norm = ((totalMins % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const m = norm % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function getDefaultStartTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function getDefaultTargetArrivalTime(offsetMinutes = 90): string {
  const now = new Date();
  const total = now.getHours() * 60 + now.getMinutes() + offsetMinutes;
  return formatMinutesAsHHMM(total);
}

export function buildShareablePlanText(
  plan: ProgressivePlan,
  startTimeStr: string,
  shareUrl?: string
): string {
  const lines: string[] = [
    `🚇 Delhi Metro Meetup → ${plan.destination_station.name}`,
    `Plan: ${plan.plan_title}`,
    `Arrive together: ${formatClockOffset(startTimeStr, plan.total_arrival_clock_min)}`,
    '',
    '📍 Join Timeline:',
    ...plan.merge_events.map(
      (ev) => `  ${ev.step_number}. ${ev.description} (${formatClockOffset(startTimeStr, ev.at_clock_min)})`
    ),
    '',
    '👤 Member Timings:',
    ...plan.person_itineraries.map((it) => {
      const buf = it.reach_buffer_min || 0;
      const leaveStr = formatClockOffset(startTimeStr, it.recommended_leave_at_min);
      const boardStr = buf > 0
        ? ` (Board ${formatClockOffset(startTimeStr, it.recommended_leave_at_min + buf)})`
        : '';
      return `  • ${it.friend_name}: Leave ${leaveStr}${boardStr} from ${it.origin_station_name} → joins at ${it.join_station_name} (${Math.round(it.total_ride_time_min)}m ride${it.detour_min === 0 ? ', no U-turn' : ''})`;
    }),
  ];
  if (shareUrl) {
    lines.push('', 'Open live route plan:', shareUrl);
  }
  return lines.join('\n');
}
