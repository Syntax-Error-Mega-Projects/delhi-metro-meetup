import { PersonProgressiveItinerary, ProgressivePlan, TrackSegment } from '../types';

export interface FareEstimate {
  standardFareInr: number;
  smartCardFareInr: number;
  offPeakFareInr: number | null;
  isOffPeakWindow: boolean;
  isSundayOrHoliday: boolean;
  distanceKm: number;
  fareNote: string;
}

export interface InterchangeWalkInfo {
  minutesLabel: string;
  note: string;
  isLongWalk: boolean;
}

export interface MetroTimingWarning {
  severity: 'amber' | 'red';
  title: string;
  detail: string;
}

function isTodaySundayOrHoliday(): boolean {
  const now = new Date();
  if (now.getDay() === 0) return true;
  const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  // DMRC National Holidays: Jan 26, Aug 15, Oct 2
  return mmdd === '01-26' || mmdd === '08-15' || mmdd === '10-02';
}

function isOffPeakMinute(clockMin: number): boolean {
  const norm = ((Math.round(clockMin) % 1440) + 1440) % 1440;
  // Mon–Sat off-peak slots: < 08:00 AM, 12:00 PM – 5:00 PM, >= 9:00 PM
  return norm < 480 || (norm >= 720 && norm < 1020) || norm >= 1260;
}

/**
 * Official DMRC Regular Lines distance slabs (updated structure):
 * Mon–Sat: <=2km: ₹11 | 2-5km: ₹21 | 5-12km: ₹32 | 12-21km: ₹43 | 21-32km: ₹54 | >32km: ₹64
 * Sunday / National Holiday: <=2km: ₹11 | 2-5km: ₹11 | 5-12km: ₹21 | 12-21km: ₹32 | 21-32km: ₹43 | >32km: ₹54
 */
function dmrcDistanceFare(distanceKm: number, isSundayOrHoliday: boolean): number {
  if (distanceKm <= 0) return 0;
  if (isSundayOrHoliday) {
    if (distanceKm <= 2) return 11;
    if (distanceKm <= 5) return 11;
    if (distanceKm <= 12) return 21;
    if (distanceKm <= 21) return 32;
    if (distanceKm <= 32) return 43;
    return 54;
  }
  if (distanceKm <= 2) return 11;
  if (distanceKm <= 5) return 21;
  if (distanceKm <= 12) return 32;
  if (distanceKm <= 21) return 43;
  if (distanceKm <= 32) return 54;
  return 64;
}

/**
 * Official NMRC Aqua Line station-count slabs:
 * Mon–Sat: 1 st ₹10 | 2 st ₹15 | 3–6 st ₹20 | 7–9 st ₹30 | 10–16 st ₹40 | 17+ st ₹50
 * Sunday/Holiday: 1–2 st ₹10 | 3–6 st ₹15 | 7–9 st ₹20 | 10–16 st ₹30 | 17+ st ₹40
 */
function aquaStationsFare(stationsCount: number, isSundayOrHoliday: boolean): number {
  if (stationsCount <= 0) return 0;
  if (isSundayOrHoliday) {
    if (stationsCount <= 2) return 10;
    if (stationsCount <= 6) return 15;
    if (stationsCount <= 9) return 20;
    if (stationsCount <= 16) return 30;
    return 40;
  }
  if (stationsCount === 1) return 10;
  if (stationsCount === 2) return 15;
  if (stationsCount <= 6) return 20;
  if (stationsCount <= 9) return 30;
  if (stationsCount <= 16) return 40;
  return 50;
}

function formatInr(amount: number): number {
  return Math.round(amount * 10) / 10;
}

function parseStartMinutes(startTime?: string): number | null {
  if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) return null;
  const [hh, mm] = startTime.split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh * 60 + mm;
}

export function estimateItineraryFare(
  itinerary: PersonProgressiveItinerary,
  edges: TrackSegment[],
  effectiveStartTime?: string
): FareEstimate {
  const pairInfoMap = new Map<string, Array<{ line: string; distanceKm: number }>>();
  for (const e of edges) {
    const dist = e.distance_km && e.distance_km > 0 ? e.distance_km : 1.15;
    const item = { line: e.line, distanceKm: dist };
    const k1 = `${e.source_station_id}__${e.target_station_id}`;
    const k2 = `${e.target_station_id}__${e.source_station_id}`;
    if (!pairInfoMap.has(k1)) pairInfoMap.set(k1, []);
    if (!pairInfoMap.has(k2)) pairInfoMap.set(k2, []);
    pairInfoMap.get(k1)!.push(item);
    pairInfoMap.get(k2)!.push(item);
  }

  let totalKm = 0;
  let dmrcKm = 0;
  let aquaStops = 0;
  let rrtsKm = 0;
  let airportFullSpan = false;
  let airportKm = 0;

  const pts = itinerary.full_path_stations;
  for (let i = 0; i < pts.length - 1; i++) {
    const u = pts[i].id;
    const v = pts[i + 1].id;
    const cands = pairInfoMap.get(`${u}__${v}`) || [];
    // Prefer matching used line in itinerary if multiple parallel tracks exist
    const preferred =
      cands.find((c) => c.line !== 'Walkway' && itinerary.lines_used.includes(c.line)) ||
      cands[0] || {
        line: pts[i].line || 'Metro',
        distanceKm: 1.15,
      };
    const dKm = preferred.distanceKm;
    totalKm += dKm;
    const lnLower = preferred.line.toLowerCase();

    if (lnLower.includes('walkway')) {
      continue;
    } else if (lnLower.includes('aqua')) {
      aquaStops += 1;
    } else if (lnLower.includes('namo')) {
      rrtsKm += dKm;
    } else if (lnLower.includes('airport')) {
      airportKm += dKm;
      if (u === 'YASHOBHOOMI_DWARKA_SEC_25' || v === 'YASHOBHOOMI_DWARKA_SEC_25') {
        airportFullSpan = true;
      }
    } else {
      dmrcKm += dKm;
    }
  }

  const roundedKm = Math.round(totalKm * 10) / 10;
  const sundayOrHoliday = isTodaySundayOrHoliday();

  const startMin = parseStartMinutes(effectiveStartTime);
  const boardClock =
    startMin !== null
      ? startMin + itinerary.recommended_leave_at_min + (itinerary.reach_buffer_min || 0)
      : null;
  const offPeakWindow = !sundayOrHoliday && boardClock !== null && isOffPeakMinute(boardClock);

  let standardFare = 0;
  let smartCardFare = 0;
  let offPeakFare: number | null = null;
  const noteParts: string[] = [];

  if (dmrcKm > 0) {
    const dmrcToken = dmrcDistanceFare(dmrcKm, sundayOrHoliday);
    standardFare += dmrcToken;
    // DMRC official Smart Card 10% rounded discount (e.g. ₹11->10, 21->19, 32->29, 43->39, 54->49, 64->58)
    smartCardFare += Math.round(dmrcToken * 0.9);
    if (offPeakWindow) {
      // Total 20% off token during Mon–Sat off-peak windows
      offPeakFare = (offPeakFare || 0) + formatInr(dmrcToken * 0.8);
    }
    noteParts.push(sundayOrHoliday ? 'DMRC Sunday/Holiday slab' : 'DMRC Mon–Sat slab');
  }

  if (airportKm > 0) {
    const airToken = airportFullSpan && airportKm > 6 ? 75 : 60;
    standardFare += airToken;
    smartCardFare += Math.round(airToken * 0.9);
    if (offPeakWindow) {
      offPeakFare = (offPeakFare || 0) + Math.round(airToken * 0.9);
    }
    noteParts.push('Airport Express slab (₹60–₹75)');
  }

  if (aquaStops > 0) {
    const aquaToken = aquaStationsFare(aquaStops, sundayOrHoliday);
    standardFare += aquaToken;
    smartCardFare += Math.round(aquaToken * 0.9);
    if (offPeakWindow) {
      offPeakFare = (offPeakFare || 0) + Math.round(aquaToken * 0.9);
    }
    noteParts.push(dmrcKm > 0 ? 'Separate NMRC Aqua ticket' : 'NMRC Aqua slab');
  }

  if (rrtsKm > 0) {
    const rrtsToken = Math.max(20, Math.min(210, Math.round((rrtsKm * 2.5) / 10) * 10));
    standardFare += rrtsToken;
    smartCardFare += rrtsToken;
    if (offPeakWindow) {
      offPeakFare = (offPeakFare || 0) + rrtsToken;
    }
    noteParts.push('Namo Bharat RRTS estimate');
  }

  if (standardFare === 0) {
    standardFare = dmrcDistanceFare(Math.max(1, totalKm), sundayOrHoliday);
    smartCardFare = Math.round(standardFare * 0.9);
    if (offPeakWindow) offPeakFare = formatInr(standardFare * 0.8);
  }

  return {
    standardFareInr: standardFare,
    smartCardFareInr: smartCardFare,
    offPeakFareInr: offPeakFare,
    isOffPeakWindow: offPeakWindow,
    isSundayOrHoliday: sundayOrHoliday,
    distanceKm: roundedKm,
    fareNote: noteParts.join(' + ') || 'DMRC Distance Slab',
  };
}

const KNOWN_INTERCHANGE_WALKS: Record<string, InterchangeWalkInfo> = {
  DHAULA_KUAN: {
    minutesLabel: '~8 min skywalk',
    note: 'Travellator skywalk connecting Airport Express & Pink Line',
    isLongWalk: true,
  },
  DURGABAI_DESHMUKH_SOUTH_CAMPUS: {
    minutesLabel: '~8 min skywalk',
    note: 'Travellator skywalk connecting Pink Line & Dhaula Kuan Airport Express',
    isLongWalk: true,
  },
  NOIDA_SEC_51: {
    minutesLabel: '~7 min skywalk',
    note: 'Outdoor pedestrian walkway / free e-rickshaw to Noida Sec 52 (Blue Line)',
    isLongWalk: true,
  },
  NOIDA_SEC_52: {
    minutesLabel: '~7 min skywalk',
    note: 'Walkway bridge to Aqua Line (separate NMRC ticket required)',
    isLongWalk: true,
  },
  HAUZ_KHAS: {
    minutesLabel: '~6 min walk',
    note: 'Deep multi-level tunnel walk between Yellow & Magenta platforms',
    isLongWalk: true,
  },
  KASHMERE_GATE: {
    minutesLabel: '~5–6 min walk',
    note: '3-line hub (Red, Yellow, Violet) — follow colored floor signs',
    isLongWalk: true,
  },
  RAJOURI_GARDEN: {
    minutesLabel: '~5 min walk',
    note: 'Elevated footbridge corridor between Blue & Pink Line',
    isLongWalk: false,
  },
  BOTANICAL_GARDEN: {
    minutesLabel: '~4 min walk',
    note: 'Upper interchange concourse between Blue & Magenta Line',
    isLongWalk: false,
  },
  RAJIV_CHOWK: {
    minutesLabel: '~3–4 min walk',
    note: 'Busy central hub — take escalators between upper Blue & deep Yellow levels',
    isLongWalk: false,
  },
  MANDI_HOUSE: {
    minutesLabel: '~3 min walk',
    note: 'Subway corridor connecting Blue & Violet Line',
    isLongWalk: false,
  },
  CENTRAL_SECRETARIAT: {
    minutesLabel: '~2 min cross-platform',
    note: 'Quick parallel / adjacent transfer between Yellow & Violet Line',
    isLongWalk: false,
  },
  YAMUNA_BANK: {
    minutesLabel: '~1–2 min cross-platform',
    note: 'Step across platform between Noida & Vaishali Blue Line trains',
    isLongWalk: false,
  },
  KIRTI_NAGAR: {
    minutesLabel: '~2–3 min walk',
    note: 'Short footbridge linking Blue Line & Green Line branch',
    isLongWalk: false,
  },
  PUNJABI_BAGH: {
    minutesLabel: '~3 min footbridge',
    note: 'Paid interchange footbridge to Pink Line halt platform',
    isLongWalk: false,
  },
  PUNJABI_BAGH_WEST: {
    minutesLabel: '~3 min footbridge',
    note: 'Paid interchange footbridge to Green Line',
    isLongWalk: false,
  },
};

export function getInterchangeWalkInfo(stationId: string, isWalkwayEdge = false): InterchangeWalkInfo {
  const known = KNOWN_INTERCHANGE_WALKS[stationId];
  if (known) return known;
  if (isWalkwayEdge) {
    return {
      minutesLabel: '~6 min skywalk',
      note: 'Inter-station pedestrian walkway transfer',
      isLongWalk: true,
    };
  }
  return {
    minutesLabel: '~3–4 min transfer',
    note: 'Follow platform interchange signs',
    isLongWalk: false,
  };
}

export function getCoachMeetingTip(eventType: string, memberCount: number): string | null {
  if (eventType === 'ARRIVE' || memberCount < 2) return null;
  return 'Meet near Coach 1 (Front) or Last Coach to easily board the same car together';
}

export function getFirstLastMetroWarnings(
  startTime: string,
  plan: ProgressivePlan
): MetroTimingWarning[] {
  const startMin = parseStartMinutes(startTime);
  if (startMin === null) return [];

  const warnings: MetroTimingWarning[] = [];
  const earliestLeaveMin = Math.min(
    ...plan.person_itineraries.map((it) => it.recommended_leave_at_min + (it.reach_buffer_min || 0))
  );
  const firstBoardClock = ((startMin + earliestLeaveMin) % 1440 + 1440) % 1440;
  const finalArrivalAbs = startMin + plan.total_arrival_clock_min;

  const allLines = plan.person_itineraries
    .flatMap((it) => it.lines_used)
    .map((l) => l.toLowerCase());
  const usesAqua = allLines.some((l) => l.includes('aqua'));
  const usesNamo = allLines.some((l) => l.includes('namo'));
  const usesAirport = allLines.some((l) => l.includes('airport'));

  if (firstBoardClock < 345) {
    warnings.push({
      severity: 'amber',
      title: 'Early Morning Metro Advisory',
      detail: usesAqua || usesNamo
        ? 'Aqua Line / Namo Bharat trains typically start around 06:00 AM (08:00 AM on Sundays for Aqua).'
        : usesAirport
        ? 'Airport Express begins ~04:45 AM, while connecting DMRC lines mostly start 05:30–06:00 AM.'
        : 'Most DMRC lines start between 05:30–06:00 AM from terminal stations (later on Sundays).',
    });
  }

  if (finalArrivalAbs >= 1365) {
    const pastLastTrain = finalArrivalAbs >= 1405 || usesAqua || usesNamo;
    warnings.push({
      severity: finalArrivalAbs >= 1410 ? 'red' : 'amber',
      title: 'Late Night Last-Train Warning',
      detail: pastLastTrain
        ? 'Aqua Line & Namo Bharat last departures are ~22:00–22:45; most DMRC terminal last trains leave 23:00–23:30.'
        : 'You will finish close to 11:00 PM — avoid missing late feeder interchanges.',
    });
  }

  return warnings;
}
