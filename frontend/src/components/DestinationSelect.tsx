import React, { useState } from 'react';
import { FriendInput, Station, TimeSchedulingMode } from '../types';
import { StationSelect } from './StationSelect';
import { DestinationSuggestPanel } from './DestinationSuggestPanel';
import { Clock, Compass, Crosshair, MapPin } from 'lucide-react';

interface DestinationSelectProps {
  stations: Station[];
  value: string;
  onChange: (stationId: string) => void;
  isPickingOnMap: boolean;
  onPickFromMap: () => void;
  onFocusStation: (stationId: string) => void;
  friends?: FriendInput[];
  includeUnderConstruction?: boolean;
  timeMode?: TimeSchedulingMode;
  departTime?: string;
  targetArrivalTime?: string;
  onChangeSchedule?: (mode: TimeSchedulingMode, value: string) => void;
  inlinePicker?: boolean;
  error?: string;
}

const POPULAR_IDS = [
  'NEW_DELHI',
  'RAJIV_CHOWK',
  'HAUZ_KHAS',
  'CYBER_CITY',
  'BOTANICAL_GARDEN',
  'IGI_AIRPORT',
  'ANAND_VIHAR_ISBT',
];

export const DestinationSelect: React.FC<DestinationSelectProps> = ({
  stations,
  value,
  onChange,
  isPickingOnMap,
  onPickFromMap,
  onFocusStation,
  friends = [],
  includeUnderConstruction = false,
  timeMode = 'depart',
  departTime = '',
  targetArrivalTime = '',
  onChangeSchedule,
  inlinePicker = false,
  error,
}) => {
  const [showSuggest, setShowSuggest] = useState(inlinePicker && friends.filter((f) => f.origin_station_id).length >= 2 && !value);
  const popularStations = POPULAR_IDS.map((id) => stations.find((s) => s.id === id)).filter(
    Boolean
  ) as Station[];

  const handleSelect = (stationId: string) => {
    onChange(stationId);
    if (stationId) {
      onFocusStation(stationId);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
          <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          Destination
        </div>

        <div className="flex items-center gap-1.5">
          {friends.filter((f) => Boolean(f.origin_station_id)).length >= 2 && (
            <button
              type="button"
              onClick={() => setShowSuggest((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all ${
                showSuggest
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 hover:bg-violet-100'
              }`}
            >
              <Compass className="w-3 h-3" />
              Suggest Hub
            </button>
          )}
          <button
            type="button"
            onClick={onPickFromMap}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all ${
              isPickingOnMap
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            {isPickingOnMap ? 'Tap map...' : 'Pick on Map'}
          </button>
        </div>
      </div>

      {showSuggest && (
        <DestinationSuggestPanel
          friends={friends}
          stations={stations}
          selectedDestinationId={value}
          includeUnderConstruction={includeUnderConstruction}
          onSelectDestination={(id) => {
            handleSelect(id);
            setShowSuggest(false);
          }}
        />
      )}

      {popularStations.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {popularStations.map((station) => {
            const isSelected = station.id === value;
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => handleSelect(station.id)}
                className={`text-[11px] px-2.5 py-1 rounded-full font-semibold whitespace-nowrap shrink-0 transition-all ${
                  isSelected
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {station.name}
              </button>
            );
          })}
        </div>
      )}

      <StationSelect
        stations={stations}
        value={value}
        onChange={handleSelect}
        placeholder="Search station or landmark (e.g. CyberHub, North Campus)..."
        inlineMode={inlinePicker}
        autoFocusSearch={inlinePicker && !showSuggest}
        listMaxHeightClass="max-h-[45dvh]"
        error={error}
      />

      {onChangeSchedule && (
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-indigo-500" />
              Meetup Timing
            </span>
            <div className="inline-flex rounded-lg bg-slate-200/80 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => onChangeSchedule('depart', departTime)}
                className={`px-2 py-1 rounded-md transition-colors ${
                  timeMode === 'depart'
                    ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Leave at
              </button>
              <button
                type="button"
                onClick={() => onChangeSchedule('arrive', targetArrivalTime)}
                className={`px-2 py-1 rounded-md transition-colors ${
                  timeMode === 'arrive'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Reach by
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="time"
              value={timeMode === 'arrive' ? targetArrivalTime : departTime}
              onChange={(e) => onChangeSchedule(timeMode, e.target.value)}
              className="px-2.5 py-1.5 text-xs font-extrabold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
              {timeMode === 'arrive'
                ? 'Target reach time at Destination — leave times adjust automatically.'
                : 'Reference departure time from earliest member.'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
