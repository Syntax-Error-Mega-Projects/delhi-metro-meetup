import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Station } from '../types';
import { getLineMetaByCodeOrName } from '../constants/lines';
import { matchLandmarkForStation } from '../data/landmarks';
import { Search, ChevronDown, Check, X, GitCommit } from 'lucide-react';

interface StationSelectProps {
  stations: Station[];
  value: string;
  onChange: (stationId: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  inlineMode?: boolean;
  collapseWhenSelected?: boolean;
  autoFocusSearch?: boolean;
  listMaxHeightClass?: string;
}

const shortLineLabel = (codeOrName: string): string => {
  const meta = getLineMetaByCodeOrName(codeOrName);
  return meta.name.replace(/\s+Line(\s+Branch)?$/i, '').trim();
};

export const StationSelect: React.FC<StationSelectProps> = ({
  stations,
  value,
  onChange,
  placeholder = 'Select metro station...',
  label,
  error,
  inlineMode = false,
  collapseWhenSelected = false,
  autoFocusSearch = false,
  listMaxHeightClass = 'max-h-56',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedStation = useMemo(() => stations.find((s) => s.id === value), [stations, value]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredStations = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return stations.map((station) => ({ station, landmark: null as string | null }));
    const results: Array<{ station: Station; landmark: string | null }> = [];
    for (const station of stations) {
      const nameMatch =
        station.name.toLowerCase().includes(term) ||
        station.line.toLowerCase().includes(term) ||
        station.id.toLowerCase().includes(term);
      const landmark = matchLandmarkForStation(station.id, term);
      if (nameMatch || landmark) {
        results.push({ station, landmark });
      }
    }
    return results;
  }, [stations, searchTerm]);

  const visibleStations = filteredStations.slice(0, 60);

  const handleSelect = (stationId: string) => {
    onChange(stationId);
    setIsOpen(false);
    setSearchTerm('');
  };

  const selectedMeta = selectedStation
    ? getLineMetaByCodeOrName(selectedStation.line_code || selectedStation.line)
    : null;

  if (inlineMode) {
    return (
      <div className="w-full space-y-2" ref={containerRef}>
        {label && (
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
            {label}
          </label>
        )}

        {selectedStation && selectedMeta && (
          <div className="px-3 py-2 bg-indigo-50/70 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: selectedMeta.colorHex }}
              />
              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm leading-snug">
                {selectedStation.name}
              </span>
              <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded border border-indigo-100 dark:border-indigo-800 shrink-0">
                {shortLineLabel(selectedStation.line_code || selectedStation.line)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onChange('');
                setSearchTerm('');
              }}
              className="px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100 dark:hover:bg-slate-700 rounded-lg shrink-0"
              title="Change selected station"
            >
              Change
            </button>
          </div>
        )}

        {(!collapseWhenSelected || !selectedStation) && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden flex flex-col">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 absolute left-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={placeholder || `Search ${stations.length} stations or landmarks...`}
                autoFocus={autoFocusSearch}
                className="w-full pl-8 pr-8 py-1.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className={`overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800 ${listMaxHeightClass}`}>
            {visibleStations.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No stations match "{searchTerm}"
              </div>
            ) : (
              visibleStations.map(({ station, landmark }) => {
                const isSelected = station.id === value;
                const meta = getLineMetaByCodeOrName(station.line_code || station.line);
                return (
                  <button
                    key={station.id}
                    type="button"
                    onClick={() => handleSelect(station.id)}
                    className={`w-full text-left px-3 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-2 hover:bg-indigo-50/70 dark:hover:bg-slate-800 transition-colors ${
                      isSelected ? 'bg-indigo-50 dark:bg-indigo-950/60 font-semibold' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.colorHex }}
                      />
                      <span className="text-slate-800 dark:text-slate-100 leading-snug">{station.name}</span>
                      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded shrink-0">
                        {shortLineLabel(station.line_code || station.line)}
                      </span>
                      {landmark && (
                        <span className="text-[10px] font-semibold bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 px-1.5 py-0.5 rounded shrink-0">
                          Near: {landmark}
                        </span>
                      )}
                      {station.is_under_construction && (
                        <span className="text-[10px] bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-1 rounded shrink-0">
                          Ph-IV/V
                        </span>
                      )}
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
          </div>
        )}

        {error && <p className="text-xs text-red-500 font-medium">{error}</p>}
      </div>
    );
  }

  return (
    <div className="w-full relative" ref={containerRef}>
      {label && (
        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-1">
          {label}
        </label>
      )}

      <div
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-slate-800 border rounded-xl flex items-center justify-between cursor-pointer transition-all duration-150 ${
          error
            ? 'border-red-400 ring-2 ring-red-100'
            : isOpen
            ? 'border-indigo-500 ring-2 ring-indigo-100 dark:ring-indigo-900/40'
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        <div className="flex items-center flex-wrap gap-1.5 min-w-0 mr-2">
          {selectedStation && selectedMeta ? (
            <>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: selectedMeta.colorHex }}
              />
              <span className="font-semibold text-slate-800 dark:text-slate-100 text-xs sm:text-sm leading-tight">
                {selectedStation.name}
              </span>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded shrink-0">
                {shortLineLabel(selectedStation.line_code || selectedStation.line)}
              </span>
              {selectedStation.is_interchange && (
                <GitCommit className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
            </>
          ) : (
            <span className="text-slate-400 text-xs sm:text-sm">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0 text-slate-400">
          {selectedStation && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                setSearchTerm('');
              }}
              className="p-1 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      </div>

      {error && <p className="mt-1 text-xs text-red-500 font-medium">{error}</p>}

      {isOpen && (
        <div className="absolute z-50 mt-1 w-full bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-64 flex flex-col">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 sticky top-0">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 absolute left-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={`Search ${stations.length} stations or landmarks...`}
                autoFocus
                className="w-full pl-8 pr-3 py-1.5 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-indigo-500 text-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800 flex-1">
            {visibleStations.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">No stations match "{searchTerm}"</div>
            ) : (
              <>
                {visibleStations.map(({ station, landmark }) => {
                  const isSelected = station.id === value;
                  const meta = getLineMetaByCodeOrName(station.line_code || station.line);
                  return (
                    <button
                      key={station.id}
                      type="button"
                      onClick={() => handleSelect(station.id)}
                      className={`w-full text-left px-3 py-2 text-xs sm:text-sm flex items-center justify-between hover:bg-indigo-50/70 dark:hover:bg-slate-800 transition-colors ${
                        isSelected ? 'bg-indigo-50 dark:bg-indigo-950/60 font-semibold' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.colorHex }}
                        />
                        <span className="text-slate-800 dark:text-slate-100 leading-snug">{station.name}</span>
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded shrink-0">
                          {shortLineLabel(station.line_code || station.line)}
                        </span>
                        {landmark && (
                          <span className="text-[10px] font-semibold bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 px-1.5 py-0.5 rounded shrink-0">
                            Near: {landmark}
                          </span>
                        )}
                        {station.is_under_construction && (
                          <span className="text-[10px] bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-1 rounded shrink-0">
                            Ph-IV/V
                          </span>
                        )}
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 ml-2" />}
                    </button>
                  );
                })}
                {filteredStations.length > visibleStations.length && (
                  <div className="px-3 py-1.5 text-[11px] text-center text-slate-400 bg-slate-50 dark:bg-slate-800/80">
                    Showing top {visibleStations.length} of {filteredStations.length} — type to refine
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
