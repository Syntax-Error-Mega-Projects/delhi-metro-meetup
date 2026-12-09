import React from 'react';
import { MeetupOption } from '../types';
import { LineBadge } from './LineBadge';
import { Clock, Users, ShieldAlert, GitCommit, Trophy, ChevronRight } from 'lucide-react';

interface MeetupCardProps {
  option: MeetupOption;
  rank: number;
  onSelect: (option: MeetupOption) => void;
  isSelected?: boolean;
}

export const MeetupCard: React.FC<MeetupCardProps> = ({
  option,
  rank,
  onSelect,
  isSelected,
}) => {
  const isTopChoice = rank === 1;

  return (
    <div
      onClick={() => onSelect(option)}
      className={`relative bg-white rounded-2xl border transition-all cursor-pointer overflow-hidden shadow-sm hover:shadow-md ${
        isSelected
          ? 'border-indigo-600 ring-2 ring-indigo-500/20 bg-indigo-50/20'
          : isTopChoice
          ? 'border-emerald-300 hover:border-emerald-400 bg-gradient-to-b from-emerald-50/30 to-white'
          : 'border-slate-200 hover:border-indigo-300'
      }`}
    >
      {/* Top Banner for Rank */}
      <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isTopChoice ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
              <Trophy className="w-3.5 h-3.5 text-emerald-600" />
              #1 Optimal Meetup Hub
            </span>
          ) : (
            <span className="text-xs font-semibold text-slate-500 bg-slate-200/70 px-2.5 py-0.5 rounded-full">
              Rank #{rank}
            </span>
          )}

          {option.is_hub_fallback && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              Hub Fallback
            </span>
          )}
        </div>

        <span className="text-[11px] font-mono text-slate-400" title="Optimization score (lower is better)">
          Score: {option.score.toFixed(1)}
        </span>
      </div>

      <div className="p-4 space-y-4">
        {/* Station Name & Line Badges */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              {option.meetup_station_name}
              {option.is_interchange && (
                <span className="inline-flex items-center gap-0.5 text-[11px] bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded font-medium">
                  <GitCommit className="w-3 h-3 text-amber-600" />
                  Interchange
                </span>
              )}
            </h3>

            {/* Line Badges */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {option.lines && option.lines.map((line, idx) => (
                <LineBadge key={idx} line={line} size="sm" />
              ))}
            </div>
          </div>
        </div>

        {/* Key Metrics Grid */}
        <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50/80 rounded-xl border border-slate-100">
          <div className="space-y-0.5">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 uppercase tracking-wider">
              <Users className="w-3.5 h-3.5 text-indigo-500" />
              Total Group Time
            </div>
            <div className="text-base font-bold text-slate-800">
              {option.total_group_travel_time_min.toFixed(1)}{' '}
              <span className="text-xs font-normal text-slate-500">min</span>
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1 uppercase tracking-wider">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              Wait Time Spread
            </div>
            <div className="text-base font-bold text-slate-800">
              {option.wait_time_spread_min.toFixed(1)}{' '}
              <span className="text-xs font-normal text-slate-500">min max</span>
            </div>
          </div>
        </div>

        {/* Travel Time Range breakdown bar */}
        <div className="text-xs text-slate-600 flex items-center justify-between border-t border-slate-100 pt-3">
          <span>
            Fastest: <strong className="text-slate-800">{option.min_travel_time_min.toFixed(1)}m</strong>
          </span>
          <span>
            Slowest: <strong className="text-slate-800">{option.max_travel_time_min.toFixed(1)}m</strong>
          </span>
        </div>

        {/* View Details Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(option);
          }}
          className={`w-full py-2.5 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all ${
            isSelected
              ? 'bg-indigo-700 text-white shadow-sm ring-2 ring-indigo-200'
              : isTopChoice
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
              : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
          }`}
        >
          {isSelected ? 'Routes Shown on Map' : 'Show Routes on Map'}
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
