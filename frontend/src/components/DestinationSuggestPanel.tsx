import React, { useEffect, useState } from 'react';
import {
  FriendInput,
  HubVibe,
  Station,
  SuggestedDestinationOption,
} from '../types';
import * as api from '../services/api';
import { getLineMetaByCodeOrName } from '../constants/lines';
import {
  Coffee,
  Compass,
  Landmark,
  Loader2,
  MapPin,
  ShoppingBag,
  Sparkles,
  Trees,
  Wallet,
} from 'lucide-react';

interface DestinationSuggestPanelProps {
  friends: FriendInput[];
  stations: Station[];
  selectedDestinationId: string;
  includeUnderConstruction: boolean;
  onSelectDestination: (stationId: string) => void;
}

const VIBE_OPTIONS: Array<{ id: HubVibe; label: string; icon: React.ReactNode }> = [
  { id: 'all', label: 'All Spots', icon: <Sparkles className="w-3 h-3" /> },
  { id: 'cafes', label: 'Cafes', icon: <Coffee className="w-3 h-3" /> },
  { id: 'shopping', label: 'Malls & Shopping', icon: <ShoppingBag className="w-3 h-3" /> },
  { id: 'heritage', label: 'Heritage', icon: <Landmark className="w-3 h-3" /> },
  { id: 'nature', label: 'Parks', icon: <Trees className="w-3 h-3" /> },
  { id: 'budget', label: 'Budget Bites', icon: <Wallet className="w-3 h-3" /> },
];

export const DestinationSuggestPanel: React.FC<DestinationSuggestPanelProps> = ({
  friends,
  selectedDestinationId,
  includeUnderConstruction,
  onSelectDestination,
}) => {
  const [vibe, setVibe] = useState<HubVibe>('all');
  const [suggestions, setSuggestions] = useState<SuggestedDestinationOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validFriends = friends.filter((f) => Boolean(f.origin_station_id));

  useEffect(() => {
    if (validFriends.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .suggestDestinations({
        friends: validFriends,
        vibe,
        max_results: 6,
        include_under_construction: includeUnderConstruction ? true : null,
      })
      .then((res) => {
        if (!cancelled) setSuggestions(res);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err?.message || 'Could not rank central meetup destinations.');
          setSuggestions([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [JSON.stringify(validFriends), vibe, includeUnderConstruction]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="p-3 rounded-2xl bg-violet-50/60 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/80 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-violet-900 dark:text-violet-200">
          <Compass className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span>Undecided? Suggested Fairest Spots</span>
        </div>
        {loading && <Loader2 className="w-3.5 h-3.5 text-violet-600 animate-spin shrink-0" />}
      </div>

      {/* Vibe Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
        {VIBE_OPTIONS.map((v) => {
          const active = vibe === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => setVibe(v.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-violet-300'
              }`}
            >
              {v.icon}
              <span>{v.label}</span>
            </button>
          );
        })}
      </div>

      {validFriends.length < 2 ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Add at least <strong>2 members</strong> with starting stations to rank the fairest hangout hubs automatically.
        </p>
      ) : error ? (
        <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">{error}</p>
      ) : (
        <div className="space-y-1.5">
          {suggestions.map((opt, idx) => {
            const meta = getLineMetaByCodeOrName(opt.line_code || opt.line);
            const isSelected = opt.station_id === selectedDestinationId;
            return (
              <button
                key={opt.station_id}
                type="button"
                onClick={() => onSelectDestination(opt.station_id)}
                className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                  isSelected
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 ring-1 ring-emerald-300 dark:ring-emerald-800'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-violet-400'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/70 text-violet-700 dark:text-violet-300">
                      #{idx + 1}
                    </span>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.colorHex }}
                    />
                    <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                      {opt.station_name}
                    </span>
                    {opt.wait_time_spread_min <= 8 && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300">
                        Balanced
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {opt.hangout_note}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                    <span>
                      Max ride: <strong className="text-slate-800 dark:text-slate-200">{Math.round(opt.max_travel_time_min)}m</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Spread: <strong className="text-slate-800 dark:text-slate-200">{Math.round(opt.wait_time_spread_min)}m</strong>
                    </span>
                    <span>•</span>
                    <span className="truncate">
                      Riders: {opt.per_friend_minutes.map((m, i) => `${validFriends[i]?.name?.split(' ')[0] || `M${i + 1}`} ${Math.round(m)}m`).join(', ')}
                    </span>
                  </div>
                </div>

                <span
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold shrink-0 inline-flex items-center gap-1 ${
                    isSelected
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  {isSelected ? 'Selected' : 'Pick'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
