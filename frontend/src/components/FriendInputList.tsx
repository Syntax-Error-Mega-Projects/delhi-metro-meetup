import React, { useEffect, useRef, useState } from 'react';
import { FriendInput, Station } from '../types';
import { StationSelect } from './StationSelect';
import { getFriendColor } from '../constants/lines';
import { Check, Crosshair, LocateFixed, Plus, Trash2, UserPlus, X } from 'lucide-react';

export interface MemberDraft {
  open: boolean;
  name: string;
  stationId: string;
  seq: number;
}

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
  errors = {},
}) => {
  const [composerOpen, setComposerOpen] = useState<boolean>(friends.length === 0);
  const [draftName, setDraftName] = useState<string>('');
  const [draftStationId, setDraftStationId] = useState<string>('');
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

  const handleOpenComposer = () => {
    setComposerOpen(true);
    setDraftName('');
    setDraftStationId('');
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
    const updated = [...friends, { name: trimmedName, origin_station_id: draftStationId }];
    onChange(updated);
    setDraftName('');
    setDraftStationId('');
    setDraftError(null);
    setComposerOpen(false);
    if (onDraftCancel) onDraftCancel();
  };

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
        <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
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
          className="p-3 rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-indigo-900 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-indigo-600" />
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
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                title="Cancel"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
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
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 font-semibold focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-slate-600">
                Starting Station
              </label>
              {onPickNewMemberStationOnMap && (
                <button
                  type="button"
                  onClick={() => onPickNewMemberStationOnMap(draftName)}
                  className="px-2 py-0.5 rounded-lg bg-white border border-indigo-200 hover:border-indigo-400 text-[11px] font-bold text-indigo-700 flex items-center gap-1"
                >
                  <Crosshair className="w-3 h-3" />
                  Pick on Map
                </button>
              )}
            </div>

            <StationSelect
              stations={stations}
              value={draftStationId}
              onChange={(id) => {
                setDraftStationId(id);
                if (draftError) setDraftError(null);
              }}
              placeholder="Search starting station..."
              inlineMode={inlineStationPicker}
              collapseWhenSelected={inlineStationPicker}
              listMaxHeightClass="max-h-40"
            />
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
              className={`p-2 bg-slate-50/70 border rounded-xl transition-all space-y-1.5 ${
                isPicking
                  ? 'border-amber-400 ring-2 ring-amber-100 bg-amber-50/30'
                  : 'border-slate-200'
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
                  className={`flex-1 min-w-0 px-2 py-1 text-xs sm:text-sm bg-white border rounded-lg text-slate-800 font-semibold focus:outline-none focus:border-indigo-500 ${
                    friendError?.name ? 'border-red-400' : 'border-slate-200'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => onPickFromMap(index)}
                  title="Tap starting station on map"
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all shrink-0 ${
                    isPicking
                      ? 'bg-amber-500 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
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
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-white shrink-0"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleRemoveFriend(index)}
                  title="Remove member"
                  className="p-1.5 rounded-lg shrink-0 text-slate-400 hover:text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <StationSelect
                stations={stations}
                value={friend.origin_station_id}
                onChange={(stationId) => handleStationChange(index, stationId)}
                placeholder="Choose or tap starting station..."
                error={friendError?.origin}
              />
            </div>
          );
        })}
      </div>

      {!composerOpen && (
        <button
          type="button"
          onClick={handleOpenComposer}
          className="w-full py-2.5 px-3 border border-dashed border-indigo-300 rounded-xl text-indigo-600 font-bold text-xs sm:text-sm bg-indigo-50/40 hover:bg-indigo-50 transition-all flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Add Another Member
        </button>
      )}
    </div>
  );
};
