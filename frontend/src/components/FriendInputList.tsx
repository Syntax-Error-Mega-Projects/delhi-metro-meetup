import React, { useEffect, useRef, useState } from 'react';
import { FriendInput, SavedMemberItem, Station, UserProfile } from '../types';
import { StationSelect } from './StationSelect';
import { getFriendColor } from '../constants/lines';
import { detectNearestStationFromBrowser } from '../utils/nearestStation';
import {
  Check,
  Clock,
  Crosshair,
  History,
  Loader2,
  LocateFixed,
  LogIn,
  Minus,
  Plus,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';

export interface MemberDraft {
  open: boolean;
  name: string;
  stationId: string;
  seq: number;
}

const clampMinutes = (val: number) => Math.max(0, Math.min(120, Math.round(val)));

const MinutesBufferInput: React.FC<{
  value: number;
  onChange: (minutes: number) => void;
  compact?: boolean;
}> = ({ value, onChange, compact = false }) => {
  const handleTextChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      onChange(0);
      return;
    }
    onChange(clampMinutes(parseInt(digits, 10)));
  };

  return (
    <div
      className={`inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden shrink-0 ${
        compact ? 'h-[38px]' : 'h-8'
      }`}
      title="Time buffer (minutes) to reach starting metro station"
    >
      <button
        type="button"
        onClick={() => onChange(clampMinutes(value - 1))}
        disabled={value <= 0}
        className="px-2 h-full text-slate-500 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center transition-colors"
        aria-label="Decrease buffer by 1 minute"
      >
        <Minus className="w-3 h-3" />
      </button>
      <div className="flex items-center border-x border-slate-100 dark:border-slate-700 px-1">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={String(value)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => handleTextChange(e.target.value)}
          className="w-8 text-center text-[11px] font-extrabold bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none"
          aria-label="Reach time buffer in minutes"
        />
        <span className="text-[10px] font-bold text-slate-400 pr-0.5 select-none">m</span>
      </div>
      <button
        type="button"
        onClick={() => onChange(clampMinutes(value + 1))}
        disabled={value >= 120}
        className="px-2 h-full text-slate-500 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center transition-colors"
        aria-label="Increase buffer by 1 minute"
      >
        <Plus className="w-3 h-3" />
      </button>
    </div>
  );
};

interface FriendInputListProps {
  friends: FriendInput[];
  stations: Station[];
  onChange: (friends: FriendInput[]) => void;
  pickingFriendIndex: number | null;
  onPickFromMap: (index: number) => void;
  onFocusStation: (stationId: string) => void;
  draftTrigger?: MemberDraft | null;
  onPickNewMemberStationOnMap?: (draftName: string) => void;
  onDraftCancel?: () => void;
  inlineStationPicker?: boolean;
  destinationId?: string;
  currentUser?: UserProfile | null;
  savedMembers?: SavedMemberItem[];
  onDeleteSavedMember?: (memberId: number) => void;
  onMemberSaved?: (memberName: string, stationId: string) => void;
  onOpenAuth?: () => void;
  errors?: Record<number, { name?: string; origin?: string }>;
}

export const FriendInputList: React.FC<FriendInputListProps> = ({
  friends,
  stations,
  onChange,
  pickingFriendIndex,
  onPickFromMap,
  onFocusStation,
  draftTrigger,
  onPickNewMemberStationOnMap,
  onDraftCancel,
  inlineStationPicker = false,
  destinationId = '',
  currentUser = null,
  savedMembers = [],
  onDeleteSavedMember,
  onMemberSaved,
  onOpenAuth,
  errors = {},
}) => {
  const [composerOpen, setComposerOpen] = useState<boolean>(friends.length === 0);
  const [draftName, setDraftName] = useState<string>('');
  const [draftStationId, setDraftStationId] = useState<string>('');
  const [draftBufferMin, setDraftBufferMin] = useState<number>(0);
  const [locatingDraft, setLocatingDraft] = useState<boolean>(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (draftTrigger?.open) {
      setComposerOpen(true);
      setDraftName(draftTrigger.name);
      setDraftStationId(draftTrigger.stationId);
      setDraftError(null);
      window.setTimeout(() => {
        topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        nameInputRef.current?.focus();
      }, 60);
    }
  }, [draftTrigger]);

  const handleNameChange = (index: number, name: string) => {
    const updated = [...friends];
    updated[index] = { ...updated[index], name };
    onChange(updated);
  };

  const handleStationChange = (index: number, stationId: string) => {
    const updated = [...friends];
    updated[index] = { ...updated[index], origin_station_id: stationId };
    onChange(updated);
    if (stationId) {
      onFocusStation(stationId);
    }
  };

  const handleBufferChange = (index: number, reachBufferMin: number) => {
    const updated = [...friends];
    updated[index] = { ...updated[index], reach_buffer_min: reachBufferMin };
    onChange(updated);
  };

  const handleAutoDetectDraftStation = async () => {
    if (locatingDraft) return;
    setDraftError(null);
    setLocatingDraft(true);
    try {
      const res = await detectNearestStationFromBrowser(stations);
      setDraftStationId(res.station.id);
    } catch (err: any) {
      setDraftError(err?.message || 'Unable to detect GPS location. Select station manually.');
    } finally {
      setLocatingDraft(false);
    }
  };

  const handleOpenComposer = () => {
    setComposerOpen(true);
    setDraftName('');
    setDraftStationId('');
    setDraftBufferMin(0);
    setDraftError(null);
    window.setTimeout(() => {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      nameInputRef.current?.focus();
    }, 60);
  };

  const handleSaveDraft = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = draftName.trim();
    if (!trimmedName) {
      setDraftError('Please enter the member name.');
      return;
    }
    if (!draftStationId) {
      setDraftError('Please select a starting station (or tap on map).');
      return;
    }
    if (destinationId && draftStationId === destinationId) {
      setDraftError('Starting station cannot be the same as the Destination.');
      return;
    }
    const updated = [
      ...friends,
      {
        name: trimmedName,
        origin_station_id: draftStationId,
        reach_buffer_min: draftBufferMin,
      },
    ];
    onChange(updated);
    if (onMemberSaved) {
      onMemberSaved(trimmedName, draftStationId);
    }
    setDraftName('');
    setDraftStationId('');
    setDraftBufferMin(0);
    setDraftError(null);
    setComposerOpen(false);
    if (onDraftCancel) onDraftCancel();
  };

  const handleQuickAddMember = (memberName: string, stationId: string) => {
    if (!stationId || (destinationId && stationId === destinationId)) {
      setDraftError(
        `${memberName}'s station matches the Destination. Pick a different starting station or change Destination.`
      );
      return;
    }
    const alreadyPresent = friends.some(
      (f) => f.name.trim().toLowerCase() === memberName.trim().toLowerCase() && f.origin_station_id === stationId
    );
    if (alreadyPresent) return;

    const updated = [...friends, { name: memberName.trim(), origin_station_id: stationId }];
    onChange(updated);
    if (onMemberSaved) {
      onMemberSaved(memberName.trim(), stationId);
    }
    setComposerOpen(false);
    setDraftError(null);
  };

  const homeStationName = currentUser?.home_station_id
    ? stations.find((s) => s.id === currentUser.home_station_id)?.name || ''
    : '';
  const isSelfAlreadyAdded = Boolean(
    currentUser?.home_station_id &&
      friends.some(
        (f) =>
          f.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase() &&
          f.origin_station_id === currentUser.home_station_id
      )
  );

  const handleRemoveFriend = (index: number) => {
    const updated = friends.filter((_, i) => i !== index);
    onChange(updated);
    if (updated.length === 0) {
      setComposerOpen(true);
    }
  };

  return (
    <div ref={topRef} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
          Members ({friends.length})
        </span>
        {!composerOpen && (
          <button
            type="button"
            onClick={handleOpenComposer}
            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Member
          </button>
        )}
      </div>

      {/* Add Member Composer: Always asks for Name + Station upfront */}
      {composerOpen && (
        <form
          onSubmit={handleSaveDraft}
          className="p-3 rounded-2xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/30 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              New Member Details
            </span>
            {friends.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setComposerOpen(false);
                  setDraftError(null);
                  if (onDraftCancel) onDraftCancel();
                }}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                title="Cancel"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Member Name
            </label>
            <input
              ref={nameInputRef}
              type="text"
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                if (draftError) setDraftError(null);
              }}
              placeholder={`Enter name (e.g. Member ${friends.length + 1})`}
              autoFocus
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 font-semibold focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Starting Station
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAutoDetectDraftStation}
                  disabled={locatingDraft}
                  className="px-2 py-0.5 rounded-lg bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-700 hover:border-violet-400 text-[11px] font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1"
                  title="Auto-detect nearest metro station via GPS"
                >
                  {locatingDraft ? <Loader2 className="w-3 h-3 animate-spin" /> : <LocateFixed className="w-3 h-3" />}
                  <span>{locatingDraft ? 'Locating' : 'GPS'}</span>
                </button>
                {onPickNewMemberStationOnMap && (
                  <button
                    type="button"
                    onClick={() => onPickNewMemberStationOnMap(draftName)}
                    className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 hover:border-indigo-400 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1"
                  >
                    <Crosshair className="w-3 h-3" />
                    Pick on Map
                  </button>
                )}
              </div>
            </div>

            <StationSelect
              stations={stations}
              value={draftStationId}
              onChange={(id) => {
                setDraftStationId(id);
                if (draftError) setDraftError(null);
              }}
              placeholder="Search station or landmark..."
              inlineMode={inlineStationPicker}
              collapseWhenSelected={inlineStationPicker}
              listMaxHeightClass="max-h-40"
            />

            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-400" />
                  Time to reach station
                </span>
                <MinutesBufferInput
                  value={draftBufferMin}
                  onChange={setDraftBufferMin}
                />
              </div>
              <div className="flex items-center justify-end gap-1 flex-wrap">
                {[0, 5, 10, 15, 20].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDraftBufferMin(preset)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                      draftBufferMin === preset
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                    }`}
                  >
                    {preset === 0 ? 'At gate' : `+${preset}m`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {draftError && (
            <p className="text-xs font-semibold text-red-600">{draftError}</p>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition-colors"
          >
            <Check className="w-4 h-4" />
            Save Member
          </button>
        </form>
      )}

      {/* Existing Members List */}
      <div className="space-y-2">
        {friends.map((friend, index) => {
          const friendError = errors[index];
          const color = getFriendColor(index);
          const isPicking = pickingFriendIndex === index;

          return (
            <div
              key={index}
              className={`p-2 bg-slate-50/70 dark:bg-slate-900 border rounded-xl transition-all space-y-1.5 ${
                isPicking
                  ? 'border-amber-400 ring-2 ring-amber-100 dark:ring-amber-900/40 bg-amber-50/30 dark:bg-amber-950/30'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="w-6 h-6 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0"
                  style={{ backgroundColor: color }}
                >
                  {(friend.name || `M${index + 1}`).charAt(0).toUpperCase()}
                </span>

                <input
                  type="text"
                  value={friend.name}
                  onChange={(e) => handleNameChange(index, e.target.value)}
                  placeholder={`Member ${index + 1}`}
                  className={`flex-1 min-w-0 px-2 py-1 text-xs sm:text-sm bg-white dark:bg-slate-800 border rounded-lg text-slate-800 dark:text-slate-100 font-semibold focus:outline-none focus:border-indigo-500 ${
                    friendError?.name ? 'border-red-400' : 'border-slate-200 dark:border-slate-700'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => onPickFromMap(index)}
                  title="Tap starting station on map"
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all shrink-0 ${
                    isPicking
                      ? 'bg-amber-500 text-white'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-200 hover:border-indigo-300 hover:text-indigo-700 dark:hover:text-indigo-400'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>{isPicking ? 'Tap map' : 'Map'}</span>
                </button>

                {friend.origin_station_id && (
                  <button
                    type="button"
                    onClick={() => onFocusStation(friend.origin_station_id)}
                    title="Center map on this station"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-white dark:hover:bg-slate-800 shrink-0"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleRemoveFriend(index)}
                  title="Remove member"
                  className="p-1.5 rounded-lg shrink-0 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <StationSelect
                    stations={stations}
                    value={friend.origin_station_id}
                    onChange={(stationId) => handleStationChange(index, stationId)}
                    placeholder="Choose or tap starting station..."
                    error={friendError?.origin}
                  />
                </div>
                <MinutesBufferInput
                  value={friend.reach_buffer_min || 0}
                  onChange={(mins) => handleBufferChange(index, mins)}
                  compact
                />
              </div>
            </div>
          );
        })}
      </div>

      {!composerOpen && (
        <button
          type="button"
          onClick={handleOpenComposer}
          className="w-full py-2.5 px-3 border border-dashed border-indigo-300 dark:border-indigo-700 rounded-xl text-indigo-600 dark:text-indigo-400 font-bold text-xs sm:text-sm bg-indigo-50/40 dark:bg-indigo-950/30 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-all flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Add Another Member
        </button>
      )}

      {/* Previous Members Section */}
      {currentUser ? (
        (savedMembers.length > 0 || (currentUser.home_station_id && homeStationName)) && (
          <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1">
                <History className="w-3.5 h-3.5 text-indigo-500" />
                Previous Members
              </span>
              <span className="text-[10px] text-slate-400">Tap to add</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {currentUser.home_station_id && homeStationName && !isSelfAlreadyAdded && (
                <button
                  type="button"
                  onClick={() => handleQuickAddMember(currentUser.name, currentUser.home_station_id)}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 hover:border-emerald-400 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 transition-all"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{currentUser.name}</span>
                  <span className="text-[10px] font-medium opacity-80">({homeStationName})</span>
                </button>
              )}

              {savedMembers.map((m) => {
                const isAdded = friends.some(
                  (f) =>
                    f.name.trim().toLowerCase() === m.member_name.trim().toLowerCase() &&
                    f.origin_station_id === m.station_id
                );
                const isDestConflict = Boolean(destinationId && m.station_id === destinationId);

                return (
                  <div
                    key={m.id}
                    className={`inline-flex items-center rounded-xl border text-xs transition-all overflow-hidden ${
                      isAdded
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isAdded || isDestConflict}
                      onClick={() => handleQuickAddMember(m.member_name, m.station_id)}
                      className="px-2.5 py-1.5 flex items-center gap-1.5 text-left disabled:opacity-70"
                      title={
                        isDestConflict
                          ? 'Station matches current Destination'
                          : isAdded
                          ? 'Already in current group'
                          : `Add ${m.member_name} from ${m.station_name}`
                      }
                    >
                      {isAdded ? (
                        <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      )}
                      <span className="font-bold">{m.member_name}</span>
                      <span className="text-[10.5px] text-slate-400 dark:text-slate-400">
                        • {m.station_name}
                      </span>
                    </button>

                    {onDeleteSavedMember && (
                      <button
                        type="button"
                        onClick={() => onDeleteSavedMember(m.id)}
                        className="pr-2 pl-1 py-1.5 text-slate-300 dark:text-slate-600 hover:text-red-500 dark:hover:text-red-400"
                        title={`Remove ${m.member_name} from previous members`}
                        aria-label={`Remove ${m.member_name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : (
        onOpenAuth && (
          <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Sign in to save &amp; reuse <strong>Previous Members</strong>
              </span>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
              >
                <LogIn className="w-3 h-3" />
                Login
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
};
