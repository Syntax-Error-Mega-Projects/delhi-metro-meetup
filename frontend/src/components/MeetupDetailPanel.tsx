import React, { useState } from 'react';
import { MeetupBreakdownResponse, FriendLegBreakdown } from '../types';
import { LineBadge } from './LineBadge';
import { getFriendColor } from '../constants/lines';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  GitCommit,
  MapPin,
  Navigation,
  User,
} from 'lucide-react';

interface MeetupDetailPanelProps {
  breakdown: MeetupBreakdownResponse | null;
  isLoading?: boolean;
  focusedFriendIndex: number | null;
  onFocusFriend: (index: number | null) => void;
  onFocusStation: (stationId: string) => void;
  onClose?: () => void;
}

export const MeetupDetailPanel: React.FC<MeetupDetailPanelProps> = ({
  breakdown,
  isLoading,
  focusedFriendIndex,
  onFocusFriend,
  onFocusStation,
  onClose,
}) => {
  const [expandedFriend, setExpandedFriend] = useState<string | null>(null);

  const toggleFriend = (name: string) => {
    setExpandedFriend((prev) => (prev === name ? null : name));
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-indigo-200 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-200 transition-colors shrink-0"
              title="Clear route breakdown"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-white leading-snug flex items-start gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
              <span>Hub: {breakdown?.meetup_station.name || 'Loading...'}</span>
            </h3>
            {breakdown && (
              <p className="text-[11px] text-slate-300 leading-snug">
                Destination:{' '}
                <span className="font-semibold text-emerald-400">
                  {breakdown.destination_station.name}
                </span>
              </p>
            )}
          </div>
        </div>

        {focusedFriendIndex !== null && (
          <button
            type="button"
            onClick={() => onFocusFriend(null)}
            className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold rounded-lg shrink-0"
          >
            Show All Routes
          </button>
        )}
      </div>

      <div className="p-4 space-y-4 bg-slate-50/70">
        {isLoading ? (
          <div className="py-12 text-center space-y-3">
            <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-slate-600">
              Computing Leg 1 & Leg 2 shortest paths on graph...
            </p>
          </div>
        ) : !breakdown ? (
          <div className="py-8 text-center text-slate-500 text-xs">No breakdown data available.</div>
        ) : (
          <>
            {/* Group Summary */}
            <div className="bg-white border border-slate-200 rounded-xl p-3 grid grid-cols-2 gap-3 text-xs shadow-sm">
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase">Total Leg 1 Time</div>
                <div className="font-extrabold text-indigo-600 text-sm">
                  {breakdown.group_summary.total_group_travel_time_min.toFixed(1)} mins
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase">Wait Spread</div>
                <div className="font-extrabold text-amber-600 text-sm">
                  {breakdown.group_summary.wait_time_spread_min.toFixed(1)} mins max
                </div>
              </div>
              <div className="col-span-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  1st: <strong className="text-emerald-700">{breakdown.group_summary.first_to_arrive_friend}</strong>
                </span>
                <span>
                  Last: <strong className="text-amber-700">{breakdown.group_summary.last_to_arrive_friend}</strong>
                </span>
              </div>
            </div>

            {/* Individual Friends Breakdown */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 uppercase tracking-wider">
                <span className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-indigo-600" />
                  Routes Drawn on Map ({breakdown.friends_breakdown.length})
                </span>
                <span className="text-[10px] font-medium normal-case text-slate-500">
                  Click eye to isolate on map
                </span>
              </div>

              {breakdown.friends_breakdown.map((friend: FriendLegBreakdown, idx: number) => {
                const isExpanded = expandedFriend === friend.friend_name;
                const isFirstArriving = friend.arrival_offset_min === 0;
                const color = getFriendColor(idx);
                const isFocused = focusedFriendIndex === idx;

                return (
                  <div
                    key={idx}
                    className={`bg-white border rounded-xl overflow-hidden shadow-sm transition-all ${
                      isFocused ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-200'
                    }`}
                  >
                    {/* Header */}
                    <div
                      onClick={() => toggleFriend(friend.friend_name)}
                      className="p-3 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-100/70"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-7 h-7 rounded-full text-white font-bold flex items-center justify-center text-xs shrink-0 shadow-sm"
                          style={{ backgroundColor: color }}
                        >
                          {friend.friend_name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5 flex-wrap">
                            <span>{friend.friend_name}</span>
                            {isFirstArriving ? (
                              <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full font-bold">
                                1st to arrive
                              </span>
                            ) : (
                              <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full font-semibold">
                                +{friend.arrival_offset_min.toFixed(1)}m
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-snug flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{friend.origin_station_name}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right mr-1">
                          <div className="text-xs font-extrabold text-indigo-600">
                            {friend.total_travel_time_min.toFixed(1)}m
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {friend.leg1.travel_time_min.toFixed(1)} + {friend.leg2.travel_time_min.toFixed(1)}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onFocusFriend(isFocused ? null : idx);
                          }}
                          title={isFocused ? 'Show all routes' : 'Highlight only this route on map'}
                          className={`p-1.5 rounded-lg transition-colors ${
                            isFocused
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-500 hover:bg-indigo-100 hover:text-indigo-700'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button type="button" className="p-1 text-slate-400">
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Leg Summary */}
                    <div className="p-3 space-y-2.5 text-xs">
                      {/* Leg 1 */}
                      <div className="bg-indigo-50/40 border border-indigo-100 rounded-lg p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-indigo-900">
                            Leg 1 ({friend.leg1.travel_time_min.toFixed(1)}m • {friend.leg1.num_stations} stops)
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {friend.leg1.lines_used.map((l, i) => (
                              <LineBadge key={i} line={l} size="sm" />
                            ))}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-700 flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onFocusStation(friend.leg1.from_station_id)}
                            className="font-semibold hover:underline"
                          >
                            {friend.leg1.from_station_name}
                          </button>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <button
                            type="button"
                            onClick={() => onFocusStation(friend.leg1.to_station_id)}
                            className="font-bold text-indigo-900 hover:underline"
                          >
                            {friend.leg1.to_station_name}
                          </button>
                        </div>
                        {friend.leg1.interchanges.length > 0 && (
                          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/70 px-2 py-1 rounded flex items-center gap-1">
                            <GitCommit className="w-3 h-3 text-amber-600 shrink-0" />
                            Transfer: {friend.leg1.interchanges.join(', ')}
                          </div>
                        )}
                        {isExpanded && (
                          <div className="pt-2 border-t border-indigo-100 flex flex-wrap items-center gap-1">
                            {friend.leg1.path_stations.map((st, sIdx) => (
                              <React.Fragment key={`${st.id}-${sIdx}`}>
                                <button
                                  type="button"
                                  onClick={() => onFocusStation(st.id)}
                                  className="text-[11px] bg-white hover:bg-indigo-50 px-1.5 py-0.5 rounded border border-slate-200 text-slate-700"
                                >
                                  {st.name}
                                </button>
                                {sIdx < friend.leg1.path_stations.length - 1 && (
                                  <span className="text-slate-300">→</span>
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Wait Badge */}
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50/80 border border-amber-200/70 px-2.5 py-1 rounded-lg">
                        <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        {friend.arrival_offset_min > 0
                          ? `Waits ${friend.arrival_offset_min.toFixed(1)} mins at ${friend.leg1.to_station_name}`
                          : `First to arrive at ${friend.leg1.to_station_name}!`}
                      </div>

                      {/* Leg 2 */}
                      <div className="bg-emerald-50/40 border border-emerald-100 rounded-lg p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-emerald-900">
                            Leg 2 ({friend.leg2.travel_time_min.toFixed(1)}m • {friend.leg2.num_stations} stops)
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {friend.leg2.lines_used.map((l, i) => (
                              <LineBadge key={i} line={l} size="sm" />
                            ))}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-700 flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onFocusStation(friend.leg2.from_station_id)}
                            className="font-bold text-indigo-900 hover:underline"
                          >
                            {friend.leg2.from_station_name}
                          </button>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <button
                            type="button"
                            onClick={() => onFocusStation(friend.leg2.to_station_id)}
                            className="font-bold text-emerald-900 hover:underline"
                          >
                            {friend.leg2.to_station_name}
                          </button>
                        </div>
                        {friend.leg2.interchanges.length > 0 && (
                          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/70 px-2 py-1 rounded flex items-center gap-1">
                            <GitCommit className="w-3 h-3 text-amber-600 shrink-0" />
                            Transfer: {friend.leg2.interchanges.join(', ')}
                          </div>
                        )}
                        {isExpanded && (
                          <div className="pt-2 border-t border-emerald-100 flex flex-wrap items-center gap-1">
                            {friend.leg2.path_stations.map((st, sIdx) => (
                              <React.Fragment key={`${st.id}-${sIdx}`}>
                                <button
                                  type="button"
                                  onClick={() => onFocusStation(st.id)}
                                  className="text-[11px] bg-white hover:bg-emerald-50 px-1.5 py-0.5 rounded border border-slate-200 text-slate-700"
                                >
                                  {st.name}
                                </button>
                                {sIdx < friend.leg2.path_stations.length - 1 && (
                                  <span className="text-slate-300">→</span>
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
