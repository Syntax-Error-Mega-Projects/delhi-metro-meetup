import React from 'react';
import { FriendInput, Station } from '../types';
import { StationSelect } from './StationSelect';
import { getFriendColor } from '../constants/lines';
import { Crosshair, LocateFixed, Plus, Trash2 } from 'lucide-react';

interface FriendInputListProps {
  friends: FriendInput[];
  stations: Station[];
  onChange: (friends: FriendInput[]) => void;
  pickingFriendIndex: number | null;
  onPickFromMap: (index: number) => void;
  onFocusStation: (stationId: string) => void;
  errors?: Record<number, { name?: string; origin?: string }>;
}

export const FriendInputList: React.FC<FriendInputListProps> = ({
  friends,
  stations,
  onChange,
  pickingFriendIndex,
  onPickFromMap,
  onFocusStation,
  errors = {},
}) => {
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

  const handleAddFriend = () => {
    const newFriendNumber = friends.length + 1;
    onChange([
      ...friends,
      { name: `Member ${newFriendNumber}`, origin_station_id: '' },
    ]);
    onPickFromMap(friends.length);
  };

  const handleRemoveFriend = (index: number) => {
    const updated = friends.filter((_, i) => i !== index);
    onChange(updated);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
          Members ({friends.length})
        </span>
        <span className="text-[11px] text-slate-400">Tap station on map to add/set</span>
      </div>

      <div className="space-y-2">
        {friends.length === 0 && (
          <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-500">
            No members added yet. Tap any station on the map or click <strong>Add Member</strong> below.
          </div>
        )}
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

      <button
        type="button"
        onClick={handleAddFriend}
        className="w-full py-2 px-3 border border-dashed border-indigo-300 rounded-xl text-indigo-600 font-bold text-xs bg-indigo-50/40 hover:bg-indigo-50 transition-all flex items-center justify-center gap-1.5"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Member
      </button>
    </div>
  );
};
