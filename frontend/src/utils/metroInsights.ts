import { PersonProgressiveItinerary, ProgressivePlan, TrackSegment } from '../types';

export interface FareEstimate {
  standardFareInr: number;
  smartCardFareInr: number;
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

function dmrcDistanceFare(distanceKm: number): number {
  if (distanceKm <= 2) return 10;
  if (distanceKm <= 5) return 20;
  if (distanceKm <= 12) return 30;
  if (distanceKm <= 21) return 40;
  if (distanceKm <= 32) return 50;
  return 60;
}

function pairDistanceKm(
  a: string,
  b: string,
  edgeDistMap: Map<string, number>
): number {
  const d = edgeDistMap.get(`${a}__${b}`) ?? edgeDistMap.get(`${b}__${a}`);
  return d && d > 0 ? d : 1.15;
}

export function estimateItineraryFare(
  itinerary: PersonProgressiveItinerary,
  edges: TrackSegment[]
): FareEstimate {
  const edgeDistMap = new Map<string, number>();
  for (const e of edges) {
    if (e.distance_km && e.distance_km > 0) {
      edgeDistMap.set(`${e.source_station_id}__${e.target_station_id}`, e.distance_km);
    }
  }

  let totalKm = 0;
  const pts = itinerary.full_path_stations;
  for (let i = 0; i < pts.length - 1; i++) {
    totalKm += pairDistanceKm(pts[i].id, pts[i + 1].id, edgeDistMap);
  }
  const roundedKm = Math.round(totalKm * 10) / 10;

  const lines = itinerary.lines_used.map((l) => l.toLowerCase());
  const usesAirport = lines.some((l) => l.includes('airport'));
  const usesNamo = lines.some((l) => l.includes('namo'));
  const usesAqua = lines.some((l) => l.includes('aqua'));

  let standardFare = dmrcDistanceFare(totalKm);
  let fareNote = 'Standard DMRC slab';

  if (usesNamo) {
    standardFare = Math.max(20, Math.min(100, Math.round((totalKm * 2.1) / 10) * 10));
    fareNote = 'Includes Namo Bharat RRTS segment estimate';
  } else if (usesAirport && totalKm > 2) {
    standardFare = Math.min(60, Math.max(20, dmrcDistanceFare(totalKm) + 10));
    fareNote = 'Includes Airport Express corridor';
  } else if (usesAqua && itinerary.lines_used.length > 1) {
    standardFare = Math.min(90, dmrcDistanceFare(Math.max(2, totalKm - 8)) + 20);
    fareNote = 'Separate DMRC + NMRC Aqua Line tickets';
  }

  const smartCardFare = Math.max(10, Math.round(standardFare * 0.9));
  return {
    standardFareInr: standardFare,
    smartCardFareInr: smartCardFare,
    distanceKm: roundedKm,
    fareNote,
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

function parseStartMinutes(startTime: string): number | null {
  if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) return null;
  const [hh, mm] = startTime.split(':').map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return hh * 60 + mm;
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
  const firstBoardClock = (startMin + earliestLeaveMin) % 1440;
  const finalArrivalAbs = startMin + plan.total_arrival_clock_min;

  const allLines = plan.person_itineraries
    .flatMap((it) => it.lines_used)
    .map((l) => l.toLowerCase());
  const usesAqua = allLines.some((l) => l.includes('aqua'));
  const usesNamo = allLines.some((l) => l.includes('namo'));
  const usesAirport = allLines.some((l) => l.includes('airport'));

  if (firstBoardClock < 345) {
    // Before 05:45 AM
    warnings.push({
      severity: 'amber',
      title: 'Early Morning Metro Advisory',
      detail: usesAqua || usesNamo
        ? 'Aqua Line / Namo Bharat trains typically start around 06:00 AM (08:00 AM on Sundays for Aqua).'
        : usesAirport
        ? 'Airport Express begins ~04:45 AM, while connecting DMRC lines mostly start 05:30–06:00 AM.'
        : 'Most DMRC lines start between 05:30–06:00 AM from terminal stations (slightly later on Sundays).',
    });
  }

  if (finalArrivalAbs >= 1365) {
    // 22:45 or later
    const pastLastTrain = finalArrivalAbs >= 1405 || usesAqua || usesNamo;
    warnings.push({
      severity: finalArrivalAbs >= 1410 ? 'red' : 'amber',
      title: 'Late Night Last-Train Warning',
      detail: pastLastTrain
        ? 'Aqua Line & Namo Bharat last departures are ~22:00–22:45; most DMRC terminal last trains leave 23:00–23:30. Keep buffer for interchanges.'
        : 'You will finish close to 11:00 PM — avoid missing late feeder interchanges.',
    });
  }

  return warnings;
}
