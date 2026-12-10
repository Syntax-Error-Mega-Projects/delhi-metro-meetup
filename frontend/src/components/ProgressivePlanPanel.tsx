import React, { useMemo, useState } from 'react';
import { FriendInput, ProgressivePlan, Station, TimeSchedulingMode, TrackSegment } from '../types';
import { LineBadge } from './LineBadge';
import { getFriendColor } from '../constants/lines';
import { buildShareablePlanText, formatClockOffset, formatTime12h } from '../utils/time';
import {
  estimateItineraryFare,
  getCoachMeetingTip,
  getFirstLastMetroWarnings,
  getInterchangeWalkInfo,
} from '../utils/metroInsights';
import {
  buildPlanShareUrl,
  buildWhatsAppShareUrl,
  downloadPlanIcsFile,
  scheduleDepartureReminder,
} from '../utils/sharePlan';
import {
  AlertTriangle,
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  Footprints,
  GitCommit,
  IndianRupee,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Radio,
  Route,
  Sparkles,
  TrainFront,
} from 'lucide-react';

interface ProgressivePlanPanelProps {
  plans: ProgressivePlan[];
  selectedPlanIndex: number;
  onSelectPlan: (index: number) => void;
  focusedFriendIndex: number | null;
  onFocusFriend: (index: number | null) => void;
  onFocusStation: (stationId: string) => void;
  onViewMap?: () => void;
  edges?: TrackSegment[];
  friends?: FriendInput[];
  includeUnderConstruction?: boolean;
  activeRoomCode?: string | null;
  onOpenLiveRoom?: () => void;
  startTime: string;
  timeMode?: TimeSchedulingMode;
  targetArrivalTime?: string;
  isLoading?: boolean;
}

interface MilestoneSegment {
  fromStation: Station;
  toStation: Station;
  fromRole: string;
  lineLabel: string;
  isJoinPoint: boolean;
  isWalkway: boolean;
  travelTimeMin: number;
  betweenStations: Station[];
}

function resolveBestHopEdges(
  path: Station[],
  edges: TrackSegment[]
): Array<{ line: string; time: number }> {
  if (path.length < 2) return [];

  const pairMap = new Map<string, Array<{ line: string; time: number }>>();
  for (const e of edges) {
    const k1 = `${e.source_station_id}__${e.target_station_id}`;
    const k2 = `${e.target_station_id}__${e.source_station_id}`;
    const entry = { line: e.line, time: e.travel_time_min };
    if (!pairMap.has(k1)) pairMap.set(k1, []);
    if (!pairMap.has(k2)) pairMap.set(k2, []);
    pairMap.get(k1)!.push(entry);
    pairMap.get(k2)!.push(entry);
  }

  type DPState = {
    cost: number;
    line: string;
    chosen: Array<{ line: string; time: number }>;
  };

  let states: DPState[] = [{ cost: 0, line: '', chosen: [] }];

  for (let i = 0; i < path.length - 1; i++) {
    const u = path[i].id;
    const v = path[i + 1].id;
    const candidates = pairMap.get(`${u}__${v}`);
    const hops =
      candidates && candidates.length > 0
        ? candidates
        : [{ line: path[i].line.split('/')[0]?.trim() || 'Metro', time: 2.2 }];

    const bestByLine = new Map<string, DPState>();
    for (const prev of states) {
      for (const h of hops) {
        const penalty =
          !prev.line || h.line === 'Walkway' || prev.line === h.line ? 0 : 5.0;
        const nextCost = prev.cost + h.time + penalty;
        const existing = bestByLine.get(h.line);
        if (!existing || nextCost < existing.cost) {
          bestByLine.set(h.line, {
            cost: nextCost,
            line: h.line,
            chosen: [...prev.chosen, h],
          });
        }
      }
    }
    states = Array.from(bestByLine.values());
  }

  let best = states[0];
  for (const s of states) {
    if (s.cost < best.cost) best = s;
  }
  return best?.chosen || [];
}

function buildMilestoneSegments(
  path: Station[],
  joinStationId: string,
  mergeStationIds: Set<string>,
  edges: TrackSegment[],
  fallbackTotalMin: number
): MilestoneSegment[] {
  if (path.length < 2) return [];
  const hopEdges = resolveBestHopEdges(path, edges);
  const totalMeasured = hopEdges.reduce((acc, h) => acc + h.time, 0);
  const scale = totalMeasured > 0 && fallbackTotalMin > 0 ? 1 : 1;

  const milestoneIndices: number[] = [0];
  for (let i = 1; i < path.length - 1; i++) {
    const lineChanged = hopEdges[i] && hopEdges[i - 1] && hopEdges[i].line !== hopEdges[i - 1].line;
    const isMerge = path[i].id === joinStationId || mergeStationIds.has(path[i].id);
    if (lineChanged || isMerge) {
      milestoneIndices.push(i);
    }
  }
  milestoneIndices.push(path.length - 1);

  const segments: MilestoneSegment[] = [];
  for (let k = 0; k < milestoneIndices.length - 1; k++) {
    const startIdx = milestoneIndices[k];
    const endIdx = milestoneIndices[k + 1];
    let sumMin = 0;
    for (let h = startIdx; h < endIdx; h++) {
      sumMin += (hopEdges[h]?.time ?? 2.2) * scale;
    }

    const firstHopLine = hopEdges[startIdx]?.line || path[startIdx].line;
    const isWalk = firstHopLine === 'Walkway';
    const isJoin =
      startIdx > 0 && (path[startIdx].id === joinStationId || mergeStationIds.has(path[startIdx].id));
    const lineSwitchedHere =
      startIdx > 0 && hopEdges[startIdx] && hopEdges[startIdx - 1] && hopEdges[startIdx].line !== hopEdges[startIdx - 1].line;

    let fromRole = '';
    if (startIdx === 0) {
      fromRole = `Start • ${firstHopLine}`;
    } else if (isWalk) {
      fromRole = 'Walkway transfer';
    } else if (isJoin && lineSwitchedHere) {
      fromRole = `Join & change to ${firstHopLine}`;
    } else if (isJoin) {
      fromRole = 'Group join point';
    } else if (lineSwitchedHere) {
      fromRole = `Switch to ${firstHopLine}`;
    } else {
      fromRole = firstHopLine;
    }

    segments.push({
      fromStation: path[startIdx],
      toStation: path[endIdx],
      fromRole,
      lineLabel: firstHopLine,
      isJoinPoint: isJoin,
      isWalkway: isWalk,
      travelTimeMin: sumMin,
      betweenStations: path.slice(startIdx + 1, endIdx),
    });
  }

  return segments;
}

export const ProgressivePlanPanel: React.FC<ProgressivePlanPanelProps> = ({
  plans,
  selectedPlanIndex,
  onSelectPlan,
  focusedFriendIndex,
  onFocusFriend,
  onFocusStation,
  onViewMap,
  edges = [],
  friends = [],
  includeUnderConstruction = false,
  activeRoomCode = null,
  onOpenLiveRoom,
  startTime,
  timeMode = 'depart',
  targetArrivalTime = '',
  isLoading,
}) => {
  const [expandedFriend, setExpandedFriend] = useState<number | null>(null);
  const [expandedSegments, setExpandedSegments] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);

  const activePlan =
    plans.length > 0 ? plans[Math.min(selectedPlanIndex, plans.length - 1)] : null;

  const timingWarnings = useMemo(
    () => (activePlan ? getFirstLastMetroWarnings(startTime, activePlan) : []),
    [startTime, activePlan]
  );

  const shareUrl = useMemo(() => {
    if (!activePlan || typeof window === 'undefined') return undefined;
    const shareFriends =
      friends.length >= 2
        ? friends
        : activePlan.person_itineraries.map((it) => ({
            name: it.friend_name,
            origin_station_id: it.origin_station_id,
            reach_buffer_min: it.reach_buffer_min || 0,
          }));
    return buildPlanShareUrl(
      shareFriends,
      activePlan.destination_station.id,
      startTime,
      includeUnderConstruction,
      activeRoomCode,
      timeMode,
      targetArrivalTime
    );
  }, [activePlan, friends, startTime, includeUnderConstruction, activeRoomCode, timeMode, targetArrivalTime]);

  const mergeStationsByMember = useMemo(() => {
    const map = new Map<number, Set<string>>();
    if (!activePlan) return map;
    for (const ev of activePlan.merge_events) {
      for (const mIdx of ev.combined_member_indices) {
        if (!map.has(mIdx)) map.set(mIdx, new Set());
        map.get(mIdx)!.add(ev.station.id);
      }
    }
    return map;
  }, [activePlan]);

  const toggleSegmentBetween = (friendIndex: number, segIdx: number) => {
    const key = `${friendIndex}__${segIdx}`;
    setExpandedSegments((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-2.5">
        <div className="w-7 h-7 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Finding best zero-U-turn join plan...
        </p>
      </div>
    );
  }

  if (!activePlan) return null;

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(buildShareablePlanText(activePlan, startTime, shareUrl));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleWhatsAppShare = () => {
    const waUrl = buildWhatsAppShareUrl(activePlan, startTime, shareUrl);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleEnableReminder = async () => {
    const res = await scheduleDepartureReminder(activePlan, startTime);
    setReminderNotice(res.message);
    window.setTimeout(() => setReminderNotice(null), 5000);
  };

  return (
    <div className="space-y-3">
      {/* First/Last Metro Advisories */}
      {timingWarnings.map((w, idx) => (
        <div
          key={idx}
          className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
            w.severity === 'red'
              ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200'
              : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <div className="font-extrabold leading-tight">{w.title}</div>
            <div className="text-[11px] opacity-90 mt-0.5 leading-snug">{w.detail}</div>
          </div>
        </div>
      ))}

      {reminderNotice && (
        <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 text-[11px] font-semibold">
          {reminderNotice}
        </div>
      )}
      {/* Compact Horizontal Scrollable Plan Pills */}
      {plans.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {plans.map((plan, idx) => {
            const isSelected = idx === selectedPlanIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectPlan(idx)}
                className={`px-3 py-1.5 rounded-xl border text-left shrink-0 transition-all min-w-[205px] max-w-[265px] whitespace-normal ${
                  isSelected
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-2.5 h-2.5" />
                    Option #{plan.plan_rank}
                  </span>
                  <span className={isSelected ? 'text-emerald-100' : 'text-emerald-700 dark:text-emerald-400'}>
                    {plan.total_detour_min === 0 ? '0m detour' : `+${plan.total_detour_min.toFixed(0)}m`}
                  </span>
                </div>
                <div className="text-[11px] font-bold leading-tight mt-0.5">{plan.plan_title}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Plan Header + Timeline */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-3.5 py-2.5 bg-slate-900 dark:bg-slate-800 text-white flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[12px] sm:text-xs font-extrabold leading-snug flex items-start gap-1.5">
              <Route className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>{activePlan.plan_title}</span>
            </div>
            <div className="text-[10px] text-slate-300 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-emerald-300 font-semibold">
                {timeMode === 'arrive' && targetArrivalTime
                  ? `Reach by ${formatTime12h(targetArrivalTime)} • Start ${formatClockOffset(startTime, 0)}`
                  : `Arrive ${formatClockOffset(startTime, activePlan.total_arrival_clock_min)}`}
              </span>
              <span>•</span>
              <span>
                {activePlan.total_detour_min === 0
                  ? 'Zero U-turns'
                  : `+${activePlan.total_detour_min.toFixed(1)}m detour`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onViewMap && (
              <button
                type="button"
                onClick={onViewMap}
                className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors"
                title="See highlighted route on map"
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Map</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyShare}
              className="px-2.5 py-1.5 bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors"
              title="Copy plan + shareable link"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>

        {/* Quick Coordination Bar: WhatsApp, Calendar .ics, Reminder, Live Room */}
        <div className="px-2.5 py-2 bg-slate-100/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={handleWhatsAppShare}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
          >
            <MessageCircle className="w-3 h-3" />
            <span>WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => downloadPlanIcsFile(activePlan, startTime)}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            title="Download .ics calendar invite with leave reminder"
          >
            <CalendarPlus className="w-3 h-3 text-indigo-500" />
            <span>Calendar .ics</span>
          </button>
          <button
            type="button"
            onClick={handleEnableReminder}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            title="Send leave notification reminder"
          >
            <Bell className="w-3 h-3 text-amber-500" />
            <span>Remind</span>
          </button>
          {onOpenLiveRoom && (
            <button
              type="button"
              onClick={onOpenLiveRoom}
              className="px-2.5 py-1 rounded-lg bg-violet-100 dark:bg-violet-950/70 border border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ml-auto"
            >
              <Radio className="w-3 h-3" />
              <span>{activeRoomCode ? `Room ${activeRoomCode}` : 'Live Room'}</span>
            </button>
          )}
        </div>

        {/* Step-by-Step Timeline */}
        <div className="p-2.5 space-y-1.5 bg-slate-50/50 dark:bg-slate-950/60">
          {activePlan.merge_events.map((ev) => {
            const coachTip = getCoachMeetingTip(ev.event_type, ev.combined_members.length);
            return (
            <div
              key={ev.step_number}
              onClick={() => onFocusStation(ev.station.id)}
              className="flex items-start gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 hover:border-indigo-300 cursor-pointer transition-all"
            >
              <span
                className={`w-5 h-5 rounded-full text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5 ${
                  ev.event_type === 'ARRIVE'
                    ? 'bg-emerald-600'
                    : ev.event_type === 'JOIN'
                    ? 'bg-indigo-600'
                    : 'bg-slate-800 dark:bg-slate-700'
                }`}
              >
                {ev.step_number}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-[11.5px] sm:text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {ev.description}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  <span>Together: {ev.combined_members.join(', ')}</span>
                  {ev.wait_spread_min > 0 && (
                    <span className="text-amber-700 dark:text-amber-400 font-semibold">
                      Wait {ev.wait_spread_min.toFixed(0)}m
                    </span>
                  )}
                </div>
                {coachTip && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200/80 dark:border-violet-800 px-1.5 py-0.5 rounded-md">
                    <TrainFront className="w-2.5 h-2.5 shrink-0" />
                    <span>{coachTip}</span>
                  </div>
                )}
              </div>
              <span className="text-[10.5px] sm:text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/80 px-1.5 sm:px-2 py-0.5 rounded-lg shrink-0 inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="w-3 h-3" />
                {formatClockOffset(startTime, ev.at_clock_min)}
              </span>
            </div>
            );
          })}
        </div>
      </div>

      {/* Per-Person Itineraries */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
            Every Person&apos;s Journey
          </span>
          {focusedFriendIndex !== null && (
            <button
              type="button"
              onClick={() => onFocusFriend(null)}
              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Show All on Map
            </button>
          )}
        </div>

        {activePlan.person_itineraries.map((it) => {
          const color = getFriendColor(it.friend_index);
          const isFocused = focusedFriendIndex === it.friend_index;
          const isExpanded = expandedFriend === it.friend_index;
          const fare = estimateItineraryFare(it, edges, startTime);
          const bufMin = it.reach_buffer_min || 0;

          return (
            <div
              key={it.friend_index}
              className={`bg-white dark:bg-slate-900 border rounded-xl overflow-hidden transition-all ${
                isFocused
                  ? 'border-indigo-500 ring-2 ring-indigo-100 dark:ring-indigo-900/50'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div
                onClick={() => setExpandedFriend(isExpanded ? null : it.friend_index)}
                className="p-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-6 h-6 rounded-full text-white font-bold text-[11px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: color }}
                  >
                    {it.friend_name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                      <span>{it.friend_name}</span>
                      {it.detour_min === 0 ? (
                        <span className="text-[10px] bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 px-1.5 py-0.5 rounded-full font-bold inline-flex items-center gap-0.5">
                          <CheckCircle2 className="w-2.5 h-2.5" /> Direct
                        </span>
                      ) : (
                        <span className="text-[10px] bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded-full font-semibold">
                          +{it.detour_min.toFixed(0)}m
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug flex flex-wrap items-center gap-x-1 mt-0.5">
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span>{it.origin_station_name}</span>
                      <span>→ joins at</span>
                      <strong className="text-slate-700 dark:text-slate-200">{it.join_station_name}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-extrabold text-indigo-700 dark:text-indigo-400">
                      {bufMin > 0 ? 'Leave home ' : 'Leave '}
                      {formatClockOffset(startTime, it.recommended_leave_at_min)}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-end gap-1">
                      {bufMin > 0 && (
                        <span>Board {formatClockOffset(startTime, it.recommended_leave_at_min + bufMin)} •</span>
                      )}
                      <span>{Math.round(it.total_ride_time_min)}m</span>
                      <span>•</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        ₹{fare.offPeakFareInr ?? fare.smartCardFareInr} Card
                      </span>
                      <span className="text-slate-400">
                        (₹{fare.standardFareInr})
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFocusFriend(isFocused ? null : it.friend_index);
                    }}
                    title={isFocused ? 'Show all routes' : 'Highlight only this route on map'}
                    className={`p-1.5 rounded-lg transition-colors ${
                      isFocused
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>

                  <span className="text-slate-400">
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </div>
              </div>

              {isExpanded && (
                <div className="px-3 py-2.5 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5 border-t border-slate-100 dark:border-slate-800">
                  {/* DMRC Official Fare & Smart Card / Off-Peak Breakdown + Buffer Details */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 flex-wrap">
                        <IndianRupee className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>
                          Token <strong>₹{fare.standardFareInr}</strong>
                          <span className="mx-1 text-slate-400">•</span>
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            Smart Card ₹{fare.smartCardFareInr}
                          </strong>{' '}
                          <span className="text-slate-500 dark:text-slate-400">(10% off)</span>
                          {fare.offPeakFareInr !== null && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                              Off-Peak ₹{fare.offPeakFareInr} (20% off)
                            </span>
                          )}
                        </span>
                      </div>
                      {bufMin > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 font-semibold text-[10px]">
                          +{bufMin}m reach buffer
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">
                      {fare.distanceKm} km route • {fare.fareNote}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {it.lines_used.map((ln, lIdx) => (
                      <LineBadge key={lIdx} line={ln} size="sm" />
                    ))}
                    {it.interchanges.length > 0 && (
                      <span className="text-[10px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded inline-flex items-center gap-1 ml-auto">
                        <GitCommit className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        {it.interchanges.join(', ')}
                      </span>
                    )}
                  </div>

                  {/* Intersection-only timeline with light-font time in between + small arrow to reveal intermediate stops */}
                  {(() => {
                    const segs = buildMilestoneSegments(
                      it.full_path_stations,
                      it.join_station_id,
                      mergeStationsByMember.get(it.friend_index) || new Set<string>(),
                      edges,
                      it.total_ride_time_min
                    );
                    if (segs.length === 0) return null;
                    const finalStation = segs[segs.length - 1].toStation;

                    return (
                      <div className="pt-1 space-y-0.5">
                        {segs.map((seg, sIdx) => {
                          const segKey = `${it.friend_index}__${sIdx}`;
                          const showBetween = Boolean(expandedSegments[segKey]);
                          const hasBetween = seg.betweenStations.length > 0;
                          const isStart = sIdx === 0;

                          return (
                            <div key={`${seg.fromStation.id}-${sIdx}`}>
                              {/* Start or Intersection Node Row */}
                              <div className="flex items-center justify-between gap-2 py-0.5">
                                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full shrink-0 border-2 border-white dark:border-slate-900 shadow-sm ${
                                      seg.isJoinPoint
                                        ? 'bg-indigo-600'
                                        : isStart
                                        ? 'bg-slate-700 dark:bg-slate-300'
                                        : 'bg-amber-500'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => onFocusStation(seg.fromStation.id)}
                                    className={`text-xs font-bold leading-snug text-left hover:underline ${
                                      seg.isJoinPoint
                                        ? 'text-indigo-700 dark:text-indigo-300'
                                        : 'text-slate-800 dark:text-slate-100'
                                    }`}
                                  >
                                    {seg.fromStation.name}
                                  </button>
                                  <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                                    {seg.fromRole}
                                  </span>
                                  {sIdx > 0 && seg.fromStation.is_interchange && (
                                    (() => {
                                      const walk = getInterchangeWalkInfo(seg.fromStation.id, seg.isWalkway);
                                      return (
                                        <span
                                          title={walk.note}
                                          className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 ${
                                            walk.isLongWalk
                                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                          }`}
                                        >
                                          <Footprints className="w-2.5 h-2.5" />
                                          {walk.minutesLabel}
                                        </span>
                                      );
                                    })()
                                  )}
                                </div>

                                {hasBetween && (
                                  <button
                                    type="button"
                                    onClick={() => toggleSegmentBetween(it.friend_index, sIdx)}
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-0.5 shrink-0 transition-colors ${
                                      showBetween
                                        ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                                        : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                                    }`}
                                    title={
                                      showBetween
                                        ? 'Hide stations in between'
                                        : `Show ${seg.betweenStations.length} stations between ${seg.fromStation.name} and ${seg.toStation.name}`
                                    }
                                    aria-label="Toggle stations in between"
                                  >
                                    {showBetween ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>

                              {/* Vertical Connector with Light-Font Duration in Between + Expandable Stations */}
                              <div className="ml-[4.5px] pl-3.5 border-l-2 border-dashed border-slate-200 dark:border-slate-700 py-1.5 space-y-1.5">
                                <div className="text-[11px] font-normal text-slate-400 dark:text-slate-500 leading-tight">
                                  {Math.round(seg.travelTimeMin)} min
                                  {seg.isWalkway
                                    ? ' walk'
                                    : hasBetween
                                    ? ` • ${seg.betweenStations.length + 1} stops`
                                    : ' • next stop'}
                                </div>

                                {hasBetween && showBetween && (
                                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                    {seg.betweenStations.map((st, bIdx) => (
                                      <React.Fragment key={`${st.id}-${bIdx}`}>
                                        <button
                                          type="button"
                                          onClick={() => onFocusStation(st.id)}
                                          className="text-[10.5px] px-1.5 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 transition-colors"
                                        >
                                          {st.name}
                                        </button>
                                        {bIdx < seg.betweenStations.length - 1 && (
                                          <span className="text-slate-300 dark:text-slate-600 text-[10px]">
                                            →
                                          </span>
                                        )}
                                      </React.Fragment>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {/* Final Destination Stop */}
                        <div className="flex items-center gap-2 py-0.5">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-emerald-600 border-2 border-white dark:border-slate-900 shadow-sm" />
                          <button
                            type="button"
                            onClick={() => onFocusStation(finalStation.id)}
                            className="text-xs font-bold text-emerald-700 dark:text-emerald-400 leading-snug text-left hover:underline"
                          >
                            {finalStation.name}
                          </button>
                          <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                            Destination
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
