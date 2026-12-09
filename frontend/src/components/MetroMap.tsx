import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import {
  FriendInput,
  MapClickMode,
  MeetupBreakdownResponse,
  MeetupOption,
  ProgressivePlan,
  Station,
  TrackSegment,
} from '../types';
import { getFriendColor, getLineMetaByCodeOrName, LINE_CONFIG } from '../constants/lines';
import { LineBadge } from './LineBadge';
import {
  Compass,
  Crosshair,
  Eye,
  Flag,
  Layers,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  UserPlus,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface MetroMapProps {
  stations: Station[];
  edges: TrackSegment[];
  friends: FriendInput[];
  destinationId: string;
  options: MeetupOption[];
  selectedOption: MeetupOption | null;
  breakdown: MeetupBreakdownResponse | null;
  activeProgressivePlan: ProgressivePlan | null;
  focusedFriendIndex: number | null;
  clickMode: MapClickMode;
  includeUnderConstruction: boolean;
  focusTarget: { id: string; seq: number } | null;
  fitTrigger: number;
  onChangeClickMode: (mode: MapClickMode) => void;
  onAddMemberAtStation: (station: Station) => void;
  onAssignFriendOrigin: (friendIndex: number, station: Station) => void;
  onSetDestination: (station: Station) => void;
  onSelectMeetupOption: (option: MeetupOption) => void;
  onInspectMeetupAtStation: (station: Station) => void;
  onToggleUnderConstruction: () => void;
}

const MAP_W = 2660;
const MAP_H = 2120;

// Curated outer/core landmarks visible even when zoomed all the way out to full NCR
const OVERVIEW_LANDMARKS = new Set([
  'KASHMERE_GATE',
  'RAJIV_CHOWK',
  'NEW_DELHI',
  'HAUZ_KHAS',
  'RAJOURI_GARDEN',
  'INDERLOK',
  'BOTANICAL_GARDEN',
  'ANAND_VIHAR_ISBT',
  'DWARKA',
  'SIKANDERPUR',
  'MILLENNIUM_CITY_CENTRE',
  'NOIDA_ELECTRONIC_CITY',
  'PARI_CHOWK',
  'MEERUT_SOUTH',
  'MODIPURAM',
  'SHAHEED_STHAL',
  'BRIGADIER_HOSHIAR_SINGH',
  'RAJA_NAHAR_SINGH',
  'SAMAYPUR_BADLI',
  'RITHALA',
  'DHANSA_BUS_STAND',
]);

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function getLabelOffset(
  pos?: string,
  radius = 8
): { dx: number; dy: number; anchor: 'start' | 'middle' | 'end' } {
  const pad = radius + 4;
  switch (pos) {
    case 'S':
      return { dx: 0, dy: pad + 7, anchor: 'middle' };
    case 'E':
      return { dx: pad, dy: 3, anchor: 'start' };
    case 'W':
      return { dx: -pad, dy: 3, anchor: 'end' };
    case 'NE':
      return { dx: pad * 0.8, dy: -pad * 0.7, anchor: 'start' };
    case 'NW':
      return { dx: -pad * 0.8, dy: -pad * 0.7, anchor: 'end' };
    case 'SE':
      return { dx: pad * 0.8, dy: pad * 0.9 + 5, anchor: 'start' };
    case 'SW':
      return { dx: -pad * 0.8, dy: pad * 0.9 + 5, anchor: 'end' };
    case 'N':
    default:
      return { dx: 0, dy: -pad, anchor: 'middle' };
  }
}

function buildOffsetPolyline(
  pts: Array<{ x: number; y: number }>,
  shift: number
): Array<{ x: number; y: number }> {
  if (pts.length <= 1 || shift === 0) return pts;
  return pts.map((p, i) => {
    let nx = 0;
    let ny = 0;
    let count = 0;
    if (i > 0) {
      const dx = p.x - pts[i - 1].x;
      const dy = p.y - pts[i - 1].y;
      const len = Math.hypot(dx, dy) || 1;
      nx += -dy / len;
      ny += dx / len;
      count++;
    }
    if (i < pts.length - 1) {
      const dx = pts[i + 1].x - p.x;
      const dy = pts[i + 1].y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      nx += -dy / len;
      ny += dx / len;
      count++;
    }
    if (count === 0) return p;
    nx /= count;
    ny /= count;
    const nLen = Math.hypot(nx, ny) || 1;
    return { x: p.x + (nx / nLen) * shift, y: p.y + (ny / nLen) * shift };
  });
}

function computeFlowArrows(
  pts: Array<{ x: number; y: number }>,
  maxArrows = 4
): Array<{ x: number; y: number; angleDeg: number }> {
  if (pts.length < 2) return [];
  const segs: Array<{ x: number; y: number; angleDeg: number }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.hypot(dx, dy) < 12) continue;
    segs.push({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    });
  }
  if (segs.length <= maxArrows) return segs;
  const picked: Array<{ x: number; y: number; angleDeg: number }> = [];
  for (let k = 0; k < maxArrows; k++) {
    const idx = Math.min(segs.length - 1, Math.floor(((k + 0.5) * segs.length) / maxArrows));
    picked.push(segs[idx]);
  }
  return picked;
}

const LEGEND_LINES = [
  'RED',
  'YELLOW',
  'BLUE',
  'GREEN',
  'VIOLET',
  'PINK',
  'MAGENTA',
  'GREY',
  'ORANGE',
  'GOLDEN',
  'CYAN',
  'AQUA',
  'NAMO_BHARAT',
  'MEERUT_METRO',
];

export const MetroMap: React.FC<MetroMapProps> = ({
  stations,
  edges,
  friends,
  destinationId,
  options,
  selectedOption,
  breakdown,
  activeProgressivePlan,
  focusedFriendIndex,
  clickMode,
  includeUnderConstruction,
  focusTarget,
  fitTrigger,
  onChangeClickMode,
  onAddMemberAtStation,
  onAssignFriendOrigin,
  onSetDestination,
  onSelectMeetupOption,
  onInspectMeetupAtStation,
  onToggleUnderConstruction,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewBox, setViewBox] = useState<ViewBox>({ x: 0, y: 0, w: MAP_W, h: MAP_H });
  const viewBoxRef = useRef<ViewBox>({ x: 0, y: 0, w: MAP_W, h: MAP_H });
  const [hoveredStation, setHoveredStation] = useState<Station | null>(null);
  const [inspectedStation, setInspectedStation] = useState<Station | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [highlightedLine, setHighlightedLine] = useState<string | null>(null);
  const [showAllLabels, setShowAllLabels] = useState<'auto' | 'all'>('auto');
  const [assignFriendTarget, setAssignFriendTarget] = useState<number>(0);

  const pointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    moved: boolean;
    startX: number;
    startY: number;
    startVb: ViewBox;
    pinchStartDist: number;
    pinchWorldMidX: number;
    pinchWorldMidY: number;
  }>({
    mode: 'none',
    moved: false,
    startX: 0,
    startY: 0,
    startVb: { x: 0, y: 0, w: MAP_W, h: MAP_H },
    pinchStartDist: 1,
    pinchWorldMidX: MAP_W / 2,
    pinchWorldMidY: MAP_H / 2,
  });

  const applyViewBox = useCallback((next: ViewBox) => {
    const el = containerRef.current;
    const aspect = el && el.clientHeight > 0 ? el.clientWidth / el.clientHeight : next.w / Math.max(next.h, 1);
    const minW = 200;
    const maxW = Math.max(MAP_W * 1.28, MAP_H * 1.28 * aspect);
    const w = Math.min(maxW, Math.max(minW, next.w));
    const h = w / Math.max(aspect, 0.1);
    const cx = Math.min(MAP_W + 140, Math.max(-140, next.x + next.w / 2));
    const cy = Math.min(MAP_H + 140, Math.max(-140, next.y + next.h / 2));
    const clamped: ViewBox = { x: cx - w / 2, y: cy - h / 2, w, h };
    viewBoxRef.current = clamped;
    setViewBox(clamped);
  }, []);

  const stationById = useMemo(() => {
    const map = new Map<string, Station>();
    for (const s of stations) {
      map.set(s.id, s);
    }
    return map;
  }, [stations]);

  const terminalIds = useMemo(() => {
    const deg = new Map<string, number>();
    for (const e of edges) {
      deg.set(e.source_station_id, (deg.get(e.source_station_id) || 0) + 1);
      deg.set(e.target_station_id, (deg.get(e.target_station_id) || 0) + 1);
    }
    const set = new Set<string>();
    for (const [id, count] of deg.entries()) {
      if (count <= 1) set.add(id);
    }
    return set;
  }, [edges]);

  const fitBounds = useCallback((minX: number, minY: number, maxX: number, maxY: number, padding = 160) => {
    const el = containerRef.current;
    const rectW = el?.clientWidth || 900;
    const rectH = el?.clientHeight || 650;
    const aspect = rectW / Math.max(rectH, 1);

    const bw = Math.max(maxX - minX + padding * 2, 420);
    const bh = Math.max(maxY - minY + padding * 2, 340);

    let vw = bw;
    let vh = bw / aspect;
    if (vh < bh) {
      vh = bh;
      vw = bh * aspect;
    }
    vw = Math.min(vw, MAP_W * 1.15);
    vh = Math.min(vh, MAP_H * 1.15);

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    applyViewBox({
      x: cx - vw / 2,
      y: cy - vh / 2,
      w: vw,
      h: vh,
    });
  }, [applyViewBox]);

  const resetFullView = useCallback(() => {
    fitBounds(40, 40, MAP_W - 40, MAP_H - 40, 40);
  }, [fitBounds]);

  useEffect(() => {
    resetFullView();
  }, [resetFullView]);

  // Keep SVG viewBox aspect ratio locked to container size (critical on mobile bottom sheet open/close)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || entry.contentRect.width <= 0 || entry.contentRect.height <= 0) return;
      const cur = viewBoxRef.current;
      const newAspect = entry.contentRect.width / entry.contentRect.height;
      const curAspect = cur.w / Math.max(cur.h, 1);
      if (Math.abs(newAspect - curAspect) < 0.005) return;
      const cx = cur.x + cur.w / 2;
      const cy = cur.y + cur.h / 2;
      const nextH = cur.w / newAspect;
      applyViewBox({ x: cx - cur.w / 2, y: cy - nextH / 2, w: cur.w, h: nextH });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [applyViewBox]);

  const fitActiveSelection = useCallback(() => {
    const pts: Array<{ x: number; y: number }> = [];
    for (const f of friends) {
      const s = stationById.get(f.origin_station_id);
      if (s?.map_x != null && s?.map_y != null) pts.push({ x: s.map_x, y: s.map_y });
    }
    const dest = stationById.get(destinationId);
    if (dest?.map_x != null && dest?.map_y != null) pts.push({ x: dest.map_x, y: dest.map_y });
    for (const opt of options) {
      const s = stationById.get(opt.meetup_station_id);
      if (s?.map_x != null && s?.map_y != null) pts.push({ x: s.map_x, y: s.map_y });
    }
    if (activeProgressivePlan) {
      for (const leg of activeProgressivePlan.route_legs) {
        for (const ps of leg.path_stations) {
          if (ps.map_x != null && ps.map_y != null) pts.push({ x: ps.map_x, y: ps.map_y });
        }
      }
    } else if (breakdown) {
      for (const fb of breakdown.friends_breakdown) {
        for (const ps of [...fb.leg1.path_stations, ...fb.leg2.path_stations]) {
          if (ps.map_x != null && ps.map_y != null) pts.push({ x: ps.map_x, y: ps.map_y });
        }
      }
    }
    if (pts.length === 0) {
      resetFullView();
      return;
    }
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    fitBounds(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 170);
  }, [friends, destinationId, options, breakdown, activeProgressivePlan, stationById, fitBounds, resetFullView]);

  useEffect(() => {
    if (fitTrigger > 0) {
      fitActiveSelection();
    }
  }, [fitTrigger]); // eslint-disable-line react-hooks/exhaustive-deps

  const panToStation = useCallback(
    (st: Station, minZoomWidth = 860) => {
      if (st.map_x == null || st.map_y == null) return;
      const el = containerRef.current;
      const aspect = (el?.clientWidth || 900) / Math.max(el?.clientHeight || 650, 1);
      const targetW = Math.min(viewBoxRef.current.w, minZoomWidth);
      const targetH = targetW / aspect;
      applyViewBox({
        x: st.map_x - targetW / 2,
        y: st.map_y - targetH / 2,
        w: targetW,
        h: targetH,
      });
    },
    [applyViewBox]
  );

  useEffect(() => {
    if (!focusTarget?.id) return;
    const st = stationById.get(focusTarget.id);
    if (st) {
      panToStation(st, 980);
    }
  }, [focusTarget]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderedEdges = useMemo(() => {
    const pairCount = new Map<string, number>();
    const pairIndex = new Map<TrackSegment, number>();

    for (const e of edges) {
      const a = e.source_station_id < e.target_station_id ? e.source_station_id : e.target_station_id;
      const b = e.source_station_id < e.target_station_id ? e.target_station_id : e.source_station_id;
      const key = `${a}__${b}`;
      const idx = pairCount.get(key) || 0;
      pairIndex.set(e, idx);
      pairCount.set(key, idx + 1);
    }

    return edges
      .map((e) => {
        const s1 = stationById.get(e.source_station_id);
        const s2 = stationById.get(e.target_station_id);
        if (!s1 || !s2 || s1.map_x == null || s1.map_y == null || s2.map_x == null || s2.map_y == null) {
          return null;
        }
        const a = e.source_station_id < e.target_station_id ? e.source_station_id : e.target_station_id;
        const b = e.source_station_id < e.target_station_id ? e.target_station_id : e.source_station_id;
        const total = pairCount.get(`${a}__${b}`) || 1;
        const idx = pairIndex.get(e) || 0;

        const dx = s2.map_x - s1.map_x;
        const dy = s2.map_y - s1.map_y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const offset = total > 1 ? (idx - (total - 1) / 2) * 5.2 : 0;

        const meta = getLineMetaByCodeOrName(e.line);
        return {
          edge: e,
          x1: s1.map_x + nx * offset,
          y1: s1.map_y + ny * offset,
          x2: s2.map_x + nx * offset,
          y2: s2.map_y + ny * offset,
          colorHex: e.line === 'Walkway' ? '#334155' : meta.colorHex,
          lineCode: meta.code,
          isWalkway: e.line === 'Walkway',
        };
      })
      .filter(Boolean) as Array<{
      edge: TrackSegment;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      colorHex: string;
      lineCode: string;
      isWalkway: boolean;
    }>;
  }, [edges, stationById]);

  const activeRouteData = useMemo(() => {
    const activeStationIds = new Set<string>();
    const stationColors = new Map<string, string[]>();
    const transferStationNames = new Set<string>();
    const leg2StationIds = new Set<string>();
    const mergeStepByStationId = new Map<string, { stepNumber: number; label: string; eventType: string }>();

    const leg1Paths: Array<{
      friendIndex: number;
      key: string;
      color: string;
      pointsStr: string;
      arrows: Array<{ x: number; y: number; angleDeg: number }>;
      callout: { x: number; y: number; label: string } | null;
      strokeWidth: number;
    }> = [];

    if (activeProgressivePlan) {
      activeStationIds.add(activeProgressivePlan.destination_station.id);

      activeProgressivePlan.merge_events.forEach((ev) => {
        activeStationIds.add(ev.station.id);
        mergeStepByStationId.set(ev.station.id, {
          stepNumber: ev.step_number,
          label: ev.description,
          eventType: ev.event_type,
        });
      });

      if (focusedFriendIndex !== null) {
        const it = activeProgressivePlan.person_itineraries.find(
          (p) => p.friend_index === focusedFriendIndex
        );
        if (it) {
          const color = getFriendColor(it.friend_index);
          it.interchanges.forEach((ic) => transferStationNames.add(ic.toLowerCase()));
          const rawPts: Array<{ x: number; y: number }> = [];
          it.full_path_stations.forEach((st) => {
            activeStationIds.add(st.id);
            stationColors.set(st.id, [color]);
            const full = stationById.get(st.id) || st;
            if (full.map_x != null && full.map_y != null) rawPts.push({ x: full.map_x, y: full.map_y });
          });
          if (rawPts.length >= 2) {
            const pMid = rawPts[Math.floor(rawPts.length / 2)];
            leg1Paths.push({
              friendIndex: it.friend_index,
              key: `focus-${it.friend_index}`,
              color,
              pointsStr: rawPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
              arrows: computeFlowArrows(rawPts, 5),
              callout: pMid
                ? { x: pMid.x, y: pMid.y - 18, label: `${it.friend_name} • ${it.total_ride_time_min.toFixed(0)}m` }
                : null,
              strokeWidth: 6.5,
            });
          }
        }
      } else {
        activeProgressivePlan.person_itineraries.forEach((it) => {
          it.interchanges.forEach((ic) => transferStationNames.add(ic.toLowerCase()));
        });

        activeProgressivePlan.route_legs.forEach((leg, legIdx) => {
          const rawPts: Array<{ x: number; y: number }> = [];
          leg.path_stations.forEach((st) => {
            activeStationIds.add(st.id);
            const cols = stationColors.get(st.id) || [];
            leg.member_indices.forEach((mi) => {
              const c = getFriendColor(mi);
              if (!cols.includes(c)) cols.push(c);
            });
            stationColors.set(st.id, cols);
            if (leg.member_indices.length === activeProgressivePlan.person_itineraries.length) {
              leg2StationIds.add(st.id);
            }
            const full = stationById.get(st.id) || st;
            if (full.map_x != null && full.map_y != null) rawPts.push({ x: full.map_x, y: full.map_y });
          });

          if (rawPts.length < 2) return;

          const mCount = leg.member_indices.length;
          leg.member_indices.forEach((mi, posInLeg) => {
            const shift = mCount > 1 ? (posInLeg - (mCount - 1) / 2) * 4.4 : 0;
            const shiftedPts = buildOffsetPolyline(rawPts, shift);
            const isFirstInLeg = posInLeg === 0;
            const midIdx = Math.floor(shiftedPts.length / 2);
            const pMid = shiftedPts[midIdx];
            const callLabel =
              mCount === 1
                ? `${leg.member_names[0]} • ${leg.travel_time_min.toFixed(0)}m`
                : `${leg.member_names.join('+')} • ${leg.travel_time_min.toFixed(0)}m`;

            leg1Paths.push({
              friendIndex: mi,
              key: `prog-${legIdx}-${mi}`,
              color: getFriendColor(mi),
              pointsStr: shiftedPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
              arrows: isFirstInLeg ? computeFlowArrows(shiftedPts, 3) : [],
              callout:
                isFirstInLeg && pMid && leg.travel_time_min >= 4
                  ? {
                      x: pMid.x,
                      y: pMid.y - 18 - (legIdx % 2) * 16,
                      label: callLabel,
                    }
                  : null,
              strokeWidth: mCount > 1 ? 4.4 : 5.5,
            });
          });
        });
      }

      return {
        activeStationIds,
        stationColors,
        leg2StationIds,
        transferStationNames,
        mergeStepByStationId,
        leg1Paths,
        leg2PointsStr: '',
        leg2Arrows: [] as Array<{ x: number; y: number; angleDeg: number }>,
        leg2Callout: null as { x: number; y: number; label: string } | null,
      };
    }

    if (!breakdown) return null;

    activeStationIds.add(breakdown.meetup_station.id);
    activeStationIds.add(breakdown.destination_station.id);

    const totalFriends = breakdown.friends_breakdown.length;

    breakdown.friends_breakdown.forEach((fb, idx) => {
      if (focusedFriendIndex !== null && focusedFriendIndex !== idx) return;
      const color = getFriendColor(idx);
      const rawPts: Array<{ x: number; y: number }> = [];

      fb.leg1.interchanges.forEach((ic) => transferStationNames.add(ic.toLowerCase()));

      fb.leg1.path_stations.forEach((st) => {
        activeStationIds.add(st.id);
        const cols = stationColors.get(st.id) || [];
        if (!cols.includes(color)) cols.push(color);
        stationColors.set(st.id, cols);

        const full = stationById.get(st.id) || st;
        if (full.map_x != null && full.map_y != null) {
          rawPts.push({ x: full.map_x, y: full.map_y });
        }
      });

      const shift = totalFriends > 1 ? (idx - (totalFriends - 1) / 2) * 4.2 : 0;
      const shiftedPts = buildOffsetPolyline(rawPts, shift);

      if (shiftedPts.length >= 2) {
        const midIdx = Math.floor(shiftedPts.length / 2);
        const pMid = shiftedPts[midIdx];
        leg1Paths.push({
          friendIndex: idx,
          key: `leg1-${idx}`,
          color,
          pointsStr: shiftedPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
          arrows: computeFlowArrows(shiftedPts, 4),
          callout: pMid
            ? {
                x: pMid.x,
                y: pMid.y - 18 - (idx % 2) * 15,
                label: `${fb.friend_name} • ${fb.leg1.travel_time_min.toFixed(0)}m`,
              }
            : null,
          strokeWidth: 5.5,
        });
      }
    });

    const leg2RawPts: Array<{ x: number; y: number }> = [];
    const sampleLeg2 = breakdown.friends_breakdown[0]?.leg2;
    if (sampleLeg2) {
      sampleLeg2.interchanges.forEach((ic) => transferStationNames.add(ic.toLowerCase()));
      sampleLeg2.path_stations.forEach((st) => {
        activeStationIds.add(st.id);
        leg2StationIds.add(st.id);
        const full = stationById.get(st.id) || st;
        if (full.map_x != null && full.map_y != null) {
          leg2RawPts.push({ x: full.map_x, y: full.map_y });
        }
      });
    }

    const leg2Mid = leg2RawPts.length >= 2 ? leg2RawPts[Math.floor(leg2RawPts.length / 2)] : null;
    const leg2Callout =
      leg2Mid && sampleLeg2 && sampleLeg2.travel_time_min > 0
        ? {
            x: leg2Mid.x,
            y: leg2Mid.y + 18,
            label: `Together • ${sampleLeg2.travel_time_min.toFixed(0)}m`,
          }
        : null;

    return {
      activeStationIds,
      stationColors,
      leg2StationIds,
      transferStationNames,
      mergeStepByStationId,
      leg1Paths,
      leg2PointsStr: leg2RawPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      leg2Arrows: computeFlowArrows(leg2RawPts, 3),
      leg2Callout,
    };
  }, [activeProgressivePlan, breakdown, focusedFriendIndex, stationById]);

  const friendsByStation = useMemo(() => {
    const map = new Map<string, Array<{ friend: FriendInput; index: number; color: string }>>();
    friends.forEach((f, index) => {
      if (!f.origin_station_id) return;
      const list = map.get(f.origin_station_id) || [];
      list.push({ friend: f, index, color: getFriendColor(index) });
      map.set(f.origin_station_id, list);
    });
    return map;
  }, [friends]);

  const optionByStationId = useMemo(() => {
    const map = new Map<string, { option: MeetupOption; rank: number }>();
    options.forEach((opt, i) => {
      map.set(opt.meetup_station_id, { option: opt, rank: i + 1 });
    });
    return map;
  }, [options]);

  const zoomScale = MAP_W / viewBox.w;

  const zoomBy = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const el = containerRef.current;
      const rect = el?.getBoundingClientRect();
      const relX = clientX != null && rect ? (clientX - rect.left) / Math.max(rect.width, 1) : 0.5;
      const relY = clientY != null && rect ? (clientY - rect.top) / Math.max(rect.height, 1) : 0.5;
      const prev = viewBoxRef.current;
      const nextW = prev.w * factor;
      const actualFactor = nextW / prev.w;
      const nextH = prev.h * actualFactor;
      const focusX = prev.x + prev.w * relX;
      const focusY = prev.y + prev.h * relY;
      applyViewBox({
        x: focusX - nextW * relX,
        y: focusY - nextH * relY,
        w: nextW,
        h: nextH,
      });
    },
    [applyViewBox]
  );

  // Non-passive wheel & mobile pinch/Safari gesture guards
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 0.85 : 1.18;
      zoomBy(factor, e.clientX, e.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 || gestureRef.current.moved) {
        e.preventDefault();
      }
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('gesturestart', onGesture, { passive: false });
    el.addEventListener('gesturechange', onGesture, { passive: false });

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('gesturestart', onGesture);
      el.removeEventListener('gesturechange', onGesture);
    };
  }, [zoomBy]);

  const initPinchGesture = useCallback((el: HTMLDivElement) => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return;
    const p1 = pts[0];
    const p2 = pts[1];
    const rect = el.getBoundingClientRect();
    const dist = Math.max(Math.hypot(p2.x - p1.x, p2.y - p1.y), 12);
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const relX = (midX - rect.left) / Math.max(rect.width, 1);
    const relY = (midY - rect.top) / Math.max(rect.height, 1);
    const curVb = viewBoxRef.current;

    gestureRef.current = {
      mode: 'pinch',
      moved: true,
      startX: midX,
      startY: midY,
      startVb: curVb,
      pinchStartDist: dist,
      pinchWorldMidX: curVb.x + curVb.w * relX,
      pinchWorldMidY: curVb.y + curVb.h * relY,
    };
  }, []);

  // Track active pointer moves & lifts on window so two-finger pinch never stalls at viewport edges
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ptrCount = pointersRef.current.size;

      if (ptrCount >= 2) {
        const pts = Array.from(pointersRef.current.values());
        const p1 = pts[0];
        const p2 = pts[1];
        if (gestureRef.current.mode !== 'pinch') {
          initPinchGesture(el);
          return;
        }
        const dist = Math.max(Math.hypot(p2.x - p1.x, p2.y - p1.y), 12);
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const g = gestureRef.current;
        const scaleRatio = g.pinchStartDist / dist;
        const nextW = g.startVb.w * scaleRatio;
        const nextH = g.startVb.h * (nextW / g.startVb.w);
        const relX = (midX - rect.left) / Math.max(rect.width, 1);
        const relY = (midY - rect.top) / Math.max(rect.height, 1);
        applyViewBox({
          x: g.pinchWorldMidX - nextW * relX,
          y: g.pinchWorldMidY - nextH * relY,
          w: nextW,
          h: nextH,
        });
        return;
      }

      if (ptrCount === 1 && gestureRef.current.mode === 'pan') {
        const g = gestureRef.current;
        const dx = e.clientX - g.startX;
        const dy = e.clientY - g.startY;
        const threshold = e.pointerType === 'touch' ? 9 : 4;
        if (Math.hypot(dx, dy) > threshold) {
          g.moved = true;
        }
        if (!g.moved) return;

        applyViewBox({
          ...g.startVb,
          x: g.startVb.x - dx * (g.startVb.w / Math.max(rect.width, 1)),
          y: g.startVb.y - dy * (g.startVb.h / Math.max(rect.height, 1)),
        });
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.delete(e.pointerId);

      if (pointersRef.current.size >= 2) {
        const el = containerRef.current;
        if (el) initPinchGesture(el);
        return;
      }

      if (pointersRef.current.size === 1) {
        // Transition smoothly from pinch back to 1-finger pan without click misfire
        const [rem] = Array.from(pointersRef.current.values());
        gestureRef.current = {
          ...gestureRef.current,
          mode: 'pan',
          moved: true,
          startX: rem.x,
          startY: rem.y,
          startVb: viewBoxRef.current,
        };
        return;
      }

      const wasMoved = gestureRef.current.moved;
      gestureRef.current.mode = 'none';
      if (wasMoved) {
        window.setTimeout(() => {
          if (pointersRef.current.size === 0) {
            gestureRef.current.moved = false;
          }
        }, 60);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };
  }, [applyViewBox, initPinchGesture]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pointersRef.current.size === 0) {
      gestureRef.current.moved = false;
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

    const el = containerRef.current;
    if (!el) return;

    if (pointersRef.current.size >= 2) {
      initPinchGesture(el);
    } else {
      gestureRef.current = {
        ...gestureRef.current,
        mode: 'pan',
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        startVb: viewBoxRef.current,
      };
    }
  };

  const handleStationActivate = (station: Station) => {
    if (gestureRef.current.moved) return;

    if (clickMode.type === 'add_member') {
      onAddMemberAtStation(station);
    } else if (clickMode.type === 'pick_origin') {
      onAssignFriendOrigin(clickMode.friendIndex, station);
    } else if (clickMode.type === 'set_destination') {
      onSetDestination(station);
    } else {
      setInspectedStation(station);
    }
  };

  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    return stations
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.line.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [stations, searchTerm]);

  const fontSize = Math.max(7.0, Math.min(10.5, 11.4 / Math.pow(zoomScale, 0.25)));

  return (
    <div className="relative w-full h-full bg-[#F8FAFC] overflow-hidden flex flex-col select-none">
      {/* Compact Map Bar: Mode Pills + Search */}
      <div className="bg-white/95 backdrop-blur border-b border-slate-200 px-2.5 sm:px-3 py-1.5 z-20 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              onChangeClickMode({ type: 'add_member' });
              setInspectedStation(null);
            }}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all whitespace-nowrap ${
              clickMode.type === 'add_member'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ Member</span>
          </button>

          <button
            type="button"
            disabled={friends.length === 0}
            onClick={() => {
              onChangeClickMode({ type: 'pick_origin', friendIndex: 0 });
              setInspectedStation(null);
            }}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all whitespace-nowrap disabled:opacity-40 disabled:pointer-events-none ${
              clickMode.type === 'pick_origin'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Move</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeClickMode({ type: 'set_destination' });
              setInspectedStation(null);
            }}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all whitespace-nowrap ${
              clickMode.type === 'set_destination'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Dest</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeClickMode({ type: 'inspect' })}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all whitespace-nowrap ${
              clickMode.type === 'inspect'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Info</span>
          </button>
        </div>

        {/* Station Search */}
        <div className="relative flex-1 min-w-[140px] max-w-xs">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 absolute left-2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Find station..."
              className="w-full pl-7 pr-6 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-indigo-500 text-slate-800"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSearchOpen(false);
                }}
                className="absolute right-1.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchOpen && searchResults.length > 0 && (
            <div className="fixed sm:absolute right-3 left-3 sm:left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl max-h-60 overflow-y-auto z-50 divide-y divide-slate-100">
              {searchResults.map((st) => {
                const m = getLineMetaByCodeOrName(st.line_code);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      panToStation(st, 680);
                      setHoveredStation(st);
                      setInspectedStation(st);
                      setSearchOpen(false);
                      setSearchTerm('');
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-indigo-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: m.colorHex }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{st.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{st.line}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sub-strip when picking friend or toggling Ph-IV/V */}
      {clickMode.type === 'pick_origin' && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar z-10">
          <span className="text-[11px] font-bold text-amber-900 shrink-0">Tap station for:</span>
          {friends.map((f, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onChangeClickMode({ type: 'pick_origin', friendIndex: idx })}
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold flex items-center gap-1 shrink-0 ${
                clickMode.friendIndex === idx
                  ? 'bg-amber-600 text-white'
                  : 'bg-white text-slate-700 border border-amber-200'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: getFriendColor(idx) }} />
              {f.name || `M${idx + 1}`}
            </button>
          ))}
        </div>
      )}

      {/* SVG Canvas Viewport */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        className="relative flex-1 w-full overflow-hidden cursor-grab active:cursor-grabbing bg-[#F7FAFC] touch-none"
        style={{ touchAction: 'none' }}
      >
        <svg
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          className="w-full h-full block touch-none"
          style={{ touchAction: 'none' }}
        >
          <defs>
            <filter id="route-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect x="0" y="0" width={MAP_W} height={MAP_H} fill="#F9FBFD" />
          <text x="80" y="95" fontSize="34" fontWeight="900" fill="#CBD5E1" letterSpacing="2">
            METRO NETWORK IN DELHI-NCR
          </text>
          <text x="80" y="126" fontSize="15" fontWeight="700" fill="#94A3B8">
            SOLID: OPERATIONAL • DASHED: PH-IV / PH-V(A) • TAP ANY STATION
          </text>

          {/* Yamuna River */}
          <path
            d="M 1515 -30 C 1495 360, 1465 560, 1495 790 C 1525 980, 1555 1110, 1575 1290 C 1605 1470, 1710 1650, 1875 2150"
            fill="none"
            stroke="#CBEAFB"
            strokeWidth="44"
            strokeLinecap="round"
            opacity={activeRouteData ? 0.35 : 0.85}
          />
          <text
            x="1552"
            y="945"
            fontSize="13"
            fontWeight="700"
            fill="#60A5FA"
            transform="rotate(78 1552 945)"
            letterSpacing="4"
          >
            YAMUNA RIVER
          </text>

          {/* Base Metro Track Segments */}
          <g opacity={activeRouteData ? 0.16 : 1}>
            {renderedEdges.map(({ edge, x1, y1, x2, y2, colorHex, lineCode, isWalkway }, idx) => {
              const isDimmedByLegend = highlightedLine !== null && highlightedLine !== lineCode;
              const isDimmedUC = Boolean(edge.is_under_construction) && !includeUnderConstruction;
              if (isWalkway) {
                return (
                  <g key={`wk-${idx}`} opacity={isDimmedByLegend ? 0.25 : 0.95}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#1E293B"
                      strokeWidth={10}
                      strokeLinecap="round"
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#FFFFFF"
                      strokeWidth={4}
                      strokeDasharray="4 4"
                      strokeLinecap="round"
                    />
                  </g>
                );
              }
              return (
                <line
                  key={`seg-${idx}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={colorHex}
                  strokeWidth={highlightedLine === lineCode ? 7 : 5}
                  strokeLinecap="round"
                  strokeDasharray={edge.is_under_construction ? '9 6' : undefined}
                  opacity={isDimmedByLegend ? 0.14 : isDimmedUC ? 0.42 : 0.92}
                />
              );
            })}
          </g>

          {/* Active Route Breakdown Polylines */}
          {activeRouteData && (
            <g>
              {activeRouteData.leg2PointsStr && (
                <>
                  <polyline
                    points={activeRouteData.leg2PointsStr}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth={14}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.25}
                    filter="url(#route-glow)"
                  />
                  <polyline
                    points={activeRouteData.leg2PointsStr}
                    fill="none"
                    stroke="#047857"
                    strokeWidth={7.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={activeRouteData.leg2PointsStr}
                    fill="none"
                    stroke="#A7F3D0"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="10 8"
                    className="route-flow-anim"
                  />
                  {activeRouteData.leg2Arrows.map((ar, idx) => (
                    <g key={`l2-arr-${idx}`} transform={`translate(${ar.x}, ${ar.y}) rotate(${ar.angleDeg})`}>
                      <polygon
                        points="-6,-5 7,0 -6,5 -3,0"
                        fill="#FFFFFF"
                        stroke="#065F46"
                        strokeWidth={1.5}
                      />
                    </g>
                  ))}
                </>
              )}

              {activeRouteData.leg1Paths.map((lp) => (
                <g key={lp.key}>
                  <polyline
                    points={lp.pointsStr}
                    fill="none"
                    stroke={lp.color}
                    strokeWidth={lp.strokeWidth + 5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.22}
                  />
                  <polyline
                    points={lp.pointsStr}
                    fill="none"
                    stroke={lp.color}
                    strokeWidth={lp.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={lp.pointsStr}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="8 10"
                    opacity={0.88}
                    className="route-flow-anim"
                  />
                  {lp.arrows.map((ar, aIdx) => (
                    <g key={`arr-${lp.key}-${aIdx}`} transform={`translate(${ar.x}, ${ar.y}) rotate(${ar.angleDeg})`}>
                      <polygon
                        points="-5.5,-4.5 6.5,0 -5.5,4.5 -2.5,0"
                        fill="#FFFFFF"
                        stroke={lp.color}
                        strokeWidth={1.6}
                      />
                    </g>
                  ))}
                </g>
              ))}
            </g>
          )}

          {/* Stations Layer */}
          <g>
            {stations.map((st) => {
              if (st.map_x == null || st.map_y == null) return null;
              const meta = getLineMetaByCodeOrName(st.line_code);
              const friendPins = friendsByStation.get(st.id);
              const isDest = destinationId === st.id;
              const meetupRankInfo = optionByStationId.get(st.id);
              const isSelectedMeetup =
                selectedOption?.meetup_station_id === st.id ||
                breakdown?.meetup_station.id === st.id;
              const isHovered = hoveredStation?.id === st.id;
              const isInspected = inspectedStation?.id === st.id;
              const isActiveInRoute = activeRouteData?.activeStationIds.has(st.id) ?? false;
              const routeStopColors = activeRouteData?.stationColors.get(st.id);
              const isLeg2Stop = activeRouteData?.leg2StationIds.has(st.id) ?? false;
              const isTransferStop =
                activeRouteData?.transferStationNames.has(st.name.toLowerCase()) ?? false;
              const mergeStep = activeRouteData?.mergeStepByStationId.get(st.id);

              const isLandmark = OVERVIEW_LANDMARKS.has(st.id);
              const isImportant =
                Boolean(friendPins) ||
                isDest ||
                Boolean(meetupRankInfo) ||
                isSelectedMeetup ||
                Boolean(mergeStep) ||
                isHovered ||
                isInspected ||
                isActiveInRoute;

              // Tiered labeling: keep overview uncluttered, progressively reveal detail on zoom
              const showLabel =
                showAllLabels === 'all' ||
                isImportant ||
                (zoomScale < 1.35 && isLandmark) ||
                (zoomScale >= 1.35 && zoomScale < 2.15 && (st.is_interchange || terminalIds.has(st.id))) ||
                zoomScale >= 2.15;

              const baseOpacity = activeRouteData
                ? isActiveInRoute || friendPins || isDest || meetupRankInfo
                  ? 1
                  : 0.22
                : highlightedLine
                ? st.line_code === highlightedLine || st.line.toUpperCase().includes(highlightedLine)
                  ? 1
                  : 0.22
                : 1;

              const radius = st.is_interchange ? 7.2 : isActiveInRoute ? 5.6 : 4.5;
              const labelPos = getLabelOffset(st.label_pos, radius);

              return (
                <g
                  key={st.id}
                  transform={`translate(${st.map_x}, ${st.map_y})`}
                  opacity={baseOpacity}
                  className="cursor-pointer group"
                  onMouseEnter={() => setHoveredStation(st)}
                  onMouseLeave={() => setHoveredStation((prev) => (prev?.id === st.id ? null : prev))}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleStationActivate(st);
                  }}
                >
                  {/* Generous mobile tap hit target */}
                  <circle r={17} fill="transparent" />

                  {(isHovered || isInspected) && (
                    <circle
                      r={radius + 6}
                      fill={clickMode.type === 'set_destination' ? '#10B981' : '#6366F1'}
                      opacity={0.22}
                    />
                  )}

                  {isActiveInRoute && !isTransferStop && (
                    <circle
                      r={radius + 3.5}
                      fill="none"
                      stroke={
                        isLeg2Stop
                          ? '#059669'
                          : routeStopColors && routeStopColors.length > 0
                          ? routeStopColors[0]
                          : '#4F46E5'
                      }
                      strokeWidth={2.5}
                      opacity={0.9}
                    />
                  )}

                  {isTransferStop && (
                    <circle
                      r={radius + 5}
                      fill="#FEF3C7"
                      stroke="#D97706"
                      strokeWidth={2.8}
                    />
                  )}

                  {st.is_interchange ? (
                    <>
                      <circle r={radius} fill="#FFFFFF" stroke="#0F172A" strokeWidth={2.5} />
                      <circle r={radius - 3.2} fill={meta.colorHex} />
                    </>
                  ) : st.is_under_construction ? (
                    <circle r={radius} fill="#FFFFFF" stroke={meta.colorHex} strokeWidth={2.2} />
                  ) : (
                    <circle r={radius} fill={meta.colorHex} stroke="#FFFFFF" strokeWidth={1.6} />
                  )}

                  {showLabel && (
                    <text
                      x={labelPos.dx}
                      y={labelPos.dy}
                      textAnchor={labelPos.anchor}
                      fontSize={st.is_interchange || isImportant ? fontSize + 1.0 : fontSize}
                      fontWeight={
                        st.is_interchange || isDest || friendPins || isSelectedMeetup || isActiveInRoute
                          ? 800
                          : 600
                      }
                      fill={
                        isHovered || isInspected
                          ? '#312E81'
                          : isTransferStop
                          ? '#B45309'
                          : '#0F172A'
                      }
                      stroke="#FFFFFF"
                      strokeWidth={3.5}
                      paintOrder="stroke"
                      style={{ pointerEvents: 'none' }}
                    >
                      {st.name}
                    </text>
                  )}

                  {isDest && (
                    <g transform="translate(0, -14)">
                      <circle r={11} fill="#059669" stroke="#FFFFFF" strokeWidth={2.5} />
                      <text y={3.5} textAnchor="middle" fontSize="10" fontWeight="900" fill="#FFFFFF">
                        ★
                      </text>
                    </g>
                  )}

                  {friendPins &&
                    friendPins.map((fp, stackIdx) => (
                      <g
                        key={`fp-${fp.index}`}
                        transform={`translate(${stackIdx * 16 - ((friendPins.length - 1) * 16) / 2}, ${
                          isDest ? -34 : -17
                        })`}
                      >
                        <circle r={10.5} fill={fp.color} stroke="#FFFFFF" strokeWidth={2.2} />
                        <text y={3.5} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#FFFFFF">
                          {(fp.friend.name || `F${fp.index + 1}`).charAt(0).toUpperCase()}
                        </text>
                      </g>
                    ))}

                  {mergeStep && !isDest && (
                    <g transform="translate(-14, 13)" style={{ pointerEvents: 'none' }}>
                      <circle r={9.5} fill="#0F172A" stroke="#FFFFFF" strokeWidth={2} />
                      <text y={3} textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#FFFFFF">
                        {mergeStep.stepNumber}
                      </text>
                    </g>
                  )}

                  {!activeProgressivePlan && meetupRankInfo && (
                    <g
                      transform={`translate(15, ${friendPins || isDest ? -24 : -14})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectMeetupOption(meetupRankInfo.option);
                      }}
                      className="cursor-pointer"
                    >
                      <rect
                        x={-13}
                        y={-10}
                        width={26}
                        height={18}
                        rx={9}
                        fill={
                          isSelectedMeetup
                            ? '#4F46E5'
                            : meetupRankInfo.rank === 1
                            ? '#059669'
                            : '#1E293B'
                        }
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      />
                      <text y={2.5} textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#FFFFFF">
                        #{meetupRankInfo.rank}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* Route Callout Pills */}
          {activeRouteData && (
            <g style={{ pointerEvents: 'none' }}>
              {activeRouteData.leg1Paths.map((lp) => {
                if (!lp.callout) return null;
                const w = Math.max(62, lp.callout.label.length * 5.9 + 14);
                return (
                  <g key={`call-${lp.key}`} transform={`translate(${lp.callout.x}, ${lp.callout.y})`}>
                    <rect
                      x={-w / 2}
                      y={-9}
                      width={w}
                      height={17}
                      rx={8.5}
                      fill={lp.color}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                    <text y={2.5} textAnchor="middle" fontSize="9" fontWeight="800" fill="#FFFFFF">
                      {lp.callout.label}
                    </text>
                  </g>
                );
              })}

              {activeRouteData.leg2Callout && (
                <g transform={`translate(${activeRouteData.leg2Callout.x}, ${activeRouteData.leg2Callout.y})`}>
                  <rect
                    x={-54}
                    y={-9}
                    width={108}
                    height={18}
                    rx={9}
                    fill="#047857"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                  <text y={3} textAnchor="middle" fontSize="9" fontWeight="900" fill="#FFFFFF">
                    {activeRouteData.leg2Callout.label}
                  </text>
                </g>
              )}
            </g>
          )}
        </svg>

        {/* Bottom-Left Compact Map Controls */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-2.5 flex flex-col gap-1.5 z-20"
        >
          <div className="bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-md p-1 flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => zoomBy(0.75)}
              title="Zoom In"
              className="p-1.5 sm:p-2 hover:bg-slate-100 rounded-lg text-slate-700"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1.33)}
              title="Zoom Out"
              className="p-1.5 sm:p-2 hover:bg-slate-100 rounded-lg text-slate-700"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={fitActiveSelection}
              title="Fit Group & Routes"
              className="p-1.5 sm:p-2 hover:bg-indigo-50 rounded-lg text-indigo-600"
            >
              <Compass className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetFullView}
              title="Full Delhi-NCR Map"
              className="p-1.5 sm:p-2 hover:bg-slate-100 rounded-lg text-slate-700"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAllLabels((prev) => (prev === 'auto' ? 'all' : 'auto'))}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold shadow border transition-all ${
              showAllLabels === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white/95 text-slate-700 border-slate-200'
            }`}
          >
            {showAllLabels === 'all' ? 'Labels: All' : 'Labels: Auto'}
          </button>
        </div>

        {/* Top-Right Legend & Future Corridors Pill */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-20"
        >
          <button
            type="button"
            onClick={onToggleUnderConstruction}
            className={`px-2 py-1.5 rounded-xl text-[11px] font-bold shadow border transition-all ${
              includeUnderConstruction
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white/95 text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
            title="Include Phase IV/V under-construction corridors in routing"
          >
            Ph-IV/V {includeUnderConstruction ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold shadow border flex items-center gap-1 transition-all ${
              showLegend
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Lines</span>
          </button>
        </div>

        {/* Collapsible Lines Legend Popover */}
        {showLegend && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="absolute top-12 right-2.5 w-60 bg-white/95 backdrop-blur border border-slate-200 rounded-2xl shadow-xl p-3 z-30 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wider">
                Lines Key
              </span>
              {highlightedLine && (
                <button
                  type="button"
                  onClick={() => setHighlightedLine(null)}
                  className="text-[11px] font-bold text-indigo-600 hover:underline"
                >
                  Show All
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {LEGEND_LINES.map((code) => {
                const meta = LINE_CONFIG[code];
                const isActive = highlightedLine === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setHighlightedLine(isActive ? null : code)}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-semibold text-left transition-all border ${
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="w-2.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.colorHex }}
                    />
                    <span className="truncate">{meta.name}</span>
                  </button>
                );
              })}
            </div>
            <div className="pt-1.5 border-t border-slate-100 text-[10px] text-slate-500 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="w-4 h-0.5 bg-slate-700 inline-block" /> Operational
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 border-t-2 border-dashed border-slate-700 inline-block" /> Under Construction
              </div>
            </div>
          </div>
        )}

        {/* Hovered Station Tooltip */}
        {hoveredStation && !inspectedStation && (
          <div className="hidden sm:block absolute top-2.5 left-2.5 max-w-xs bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-lg px-3 py-2 z-20 pointer-events-none">
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs text-slate-900">{hoveredStation.name}</span>
              {hoveredStation.is_interchange && (
                <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold">
                  Hub
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">{hoveredStation.line}</div>
          </div>
        )}

        {/* Inspected Station Quick-Action Card */}
        {inspectedStation && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className="absolute bottom-3 right-2.5 left-14 sm:left-auto sm:w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 z-30 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-extrabold text-sm text-slate-900 truncate flex items-center gap-1.5">
                  {inspectedStation.name}
                  {inspectedStation.is_under_construction && (
                    <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-semibold">
                      Ph-IV/V
                    </span>
                  )}
                </h4>
                <div className="flex flex-wrap gap-1 mt-1">
                  {inspectedStation.line.split('/').map((ln, i) => (
                    <LineBadge key={i} line={ln.trim()} size="sm" />
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedStation(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onAddMemberAtStation(inspectedStation);
                  setInspectedStation(null);
                }}
                className="px-2.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Member
              </button>

              <button
                type="button"
                onClick={() => {
                  onSetDestination(inspectedStation);
                  setInspectedStation(null);
                }}
                className="px-2.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1"
              >
                <Flag className="w-3.5 h-3.5" />
                Set Dest.
              </button>
            </div>

            {friends.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  value={Math.min(assignFriendTarget, Math.max(friends.length - 1, 0))}
                  onChange={(e) => setAssignFriendTarget(Number(e.target.value))}
                  className="flex-1 text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-slate-50 text-slate-700 font-medium"
                >
                  {friends.map((f, idx) => (
                    <option key={idx} value={idx}>
                      Move {f.name || `M${idx + 1}`}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const targetIdx = Math.min(assignFriendTarget, Math.max(friends.length - 1, 0));
                    onAssignFriendOrigin(targetIdx, inspectedStation);
                    setInspectedStation(null);
                  }}
                  className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold"
                >
                  Move
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={!destinationId || friends.filter((f) => f.origin_station_id).length < 2}
              onClick={() => {
                onInspectMeetupAtStation(inspectedStation);
                setInspectedStation(null);
              }}
              className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Navigation className="w-3.5 h-3.5" />
              Test Meetup Hub Here
            </button>
          </div>
        )}

        {/* Member Color Key Strip when no inspected popover */}
        {!inspectedStation && (friends.length > 0 || destinationId) && (
          <div className="hidden sm:flex absolute bottom-3 right-3 items-center gap-2 bg-white/90 backdrop-blur border border-slate-200 rounded-xl px-2.5 py-1 shadow-sm text-[11px] pointer-events-none z-10">
            {friends.slice(0, 5).map((f, idx) => (
              <span key={idx} className="inline-flex items-center gap-1 font-semibold text-slate-700">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: getFriendColor(idx) }} />
                {f.name || `M${idx + 1}`}
              </span>
            ))}
            {friends.length > 5 && <span className="text-slate-400">+{friends.length - 5}</span>}
            {destinationId && (
              <>
                {friends.length > 0 && <span className="text-slate-300">|</span>}
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                  <Sparkles className="w-3 h-3" /> Dest
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
