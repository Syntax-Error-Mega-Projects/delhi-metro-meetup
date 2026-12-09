import React, { useState } from 'react';
import { ProgressivePlan } from '../types';
import { LineBadge } from './LineBadge';
import { getFriendColor } from '../constants/lines';
import { buildShareablePlanText, formatClockOffset } from '../utils/time';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  GitCommit,
  Map as MapIcon,
  MapPin,
  Route,
  Sparkles,
} from 'lucide-react';

interface ProgressivePlanPanelProps {
  plans: ProgressivePlan[];
  selectedPlanIndex: number;
  onSelectPlan: (index: number) => void;
  focusedFriendIndex: number | null;
  onFocusFriend: (index: number | null) => void;
  onFocusStation: (stationId: string) => void;
  onViewMap?: () => void;
  startTime: string;
  isLoading?: boolean;
}

export const ProgressivePlanPanel: React.FC<ProgressivePlanPanelProps> = ({
  plans,
  selectedPlanIndex,
  onSelectPlan,
  focusedFriendIndex,
  onFocusFriend,
  onFocusStation,
  onViewMap,
  startTime,
  isLoading,
}) => {
  const [expandedFriend, setExpandedFriend] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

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

  if (plans.length === 0) return null;
  const activePlan = plans[Math.min(selectedPlanIndex, plans.length - 1)];

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(buildShareablePlanText(activePlan, startTime));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <div className="space-y-3">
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
            <div className="text-[10px] text-slate-300 mt-0.5 flex items-center gap-2">
              <span className="text-emerald-300 font-semibold">
                Arrive {formatClockOffset(startTime, activePlan.total_arrival_clock_min)}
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
              title="Copy plan to share with friends"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Share'}</span>
            </button>
          </div>
        </div>

        {/* Step-by-Step Timeline */}
        <div className="p-2.5 space-y-1.5 bg-slate-50/50 dark:bg-slate-950/60">
          {activePlan.merge_events.map((ev) => (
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
              </div>
              <span className="text-[10.5px] sm:text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/80 px-1.5 sm:px-2 py-0.5 rounded-lg shrink-0 inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="w-3 h-3" />
                {formatClockOffset(startTime, ev.at_clock_min)}
              </span>
            </div>
          ))}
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
                      Leave {formatClockOffset(startTime, it.recommended_leave_at_min)}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {Math.round(it.total_ride_time_min)}m ride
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
                <div className="px-3 py-2 bg-slate-50/70 dark:bg-slate-950/60 space-y-2 border-t border-slate-100 dark:border-slate-800">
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

                  <div className="flex flex-wrap items-center gap-1">
                    {it.full_path_stations.map((st, sIdx) => (
                      <React.Fragment key={`${st.id}-${sIdx}`}>
                        <button
                          type="button"
                          onClick={() => onFocusStation(st.id)}
                          className={`text-[11px] px-1.5 py-0.5 rounded border transition-colors ${
                            st.id === it.join_station_id
                              ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                              : 'bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {st.name}
                        </button>
                        {sIdx < it.full_path_stations.length - 1 && (
                          <span className="text-slate-300 dark:text-slate-600 text-xs">→</span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
