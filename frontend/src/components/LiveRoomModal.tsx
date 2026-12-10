import React, { useState } from 'react';
import {
  FriendInput,
  LiveMemberStatus,
  MeetupRoomState,
  Station,
  UserProfile,
} from '../types';
import * as api from '../services/api';
import { StationSelect } from './StationSelect';
import { detectNearestStationFromBrowser } from '../utils/nearestStation';
import { buildPlanShareUrl } from '../utils/sharePlan';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  LocateFixed,
  LogOut,
  MessageCircle,
  Radio,
  Route,
  Trash2,
  Users,
  X,
} from 'lucide-react';

interface LiveRoomModalProps {
  stations: Station[];
  room: MeetupRoomState | null;
  currentFriends: FriendInput[];
  destinationId: string;
  startTime: string;
  includeUnderConstruction: boolean;
  currentUser: UserProfile | null;
  onRoomConnected: (room: MeetupRoomState) => void;
  onSyncRoomToPlanner: (room: MeetupRoomState) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

const STATUS_META: Array<{ id: LiveMemberStatus; label: string; pillClass: string }> = [
  { id: 'planning', label: 'Planning', pillClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700' },
  { id: 'heading', label: 'Heading to Metro', pillClass: 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800' },
  { id: 'boarded', label: 'Boarded Train', pillClass: 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800' },
  { id: 'waiting', label: 'At Meetup Point', pillClass: 'bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800' },
  { id: 'arrived', label: 'Arrived', pillClass: 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' },
];

export const LiveRoomModal: React.FC<LiveRoomModalProps> = ({
  stations,
  room,
  currentFriends,
  destinationId,
  startTime,
  includeUnderConstruction,
  currentUser,
  onRoomConnected,
  onSyncRoomToPlanner,
  onLeaveRoom,
  onClose,
}) => {
  const clientId = api.getLiveRoomClientId();
  const myExistingMember = room?.members.find((m) => m.client_id === clientId);

  const [joinCode, setJoinCode] = useState('');
  const [memberName, setMemberName] = useState(
    myExistingMember?.member_name || currentUser?.name || currentFriends[0]?.name || ''
  );
  const [originStationId, setOriginStationId] = useState(
    myExistingMember?.origin_station_id ||
      currentUser?.home_station_id ||
      currentFriends[0]?.origin_station_id ||
      ''
  );
  const [reachBuffer, setReachBuffer] = useState<number>(
    myExistingMember?.reach_buffer_min || 0
  );
  const [myStatus, setMyStatus] = useState<LiveMemberStatus>(
    myExistingMember?.status || 'planning'
  );

  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAutoDetectStation = async () => {
    setLocating(true);
    setError(null);
    try {
      const res = await detectNearestStationFromBrowser(stations);
      setOriginStationId(res.station.id);
    } catch (err: any) {
      setError(err?.message || 'Unable to detect your nearest metro station.');
    } finally {
      setLocating(false);
    }
  };

  const handleCreateRoom = async () => {
    const cleanName = (memberName || currentUser?.name || 'Host').trim();
    setBusy(true);
    setError(null);
    try {
      const created = await api.createLiveRoom({
        host_name: cleanName,
        client_id: clientId,
        origin_station_id: originStationId,
        reach_buffer_min: reachBuffer,
        destination_station_id: destinationId,
        start_time: startTime,
        include_under_construction: includeUnderConstruction,
        initial_friends: currentFriends.length > 0 ? currentFriends : undefined,
      });
      onRoomConnected(created);
    } catch (err: any) {
      setError(err?.message || 'Failed to create Live Meetup Room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = joinCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (cleanCode.length < 4) {
      setError('Please enter a valid 6-character Room Code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fetched = await api.fetchLiveRoom(cleanCode);
      if (memberName.trim() && originStationId) {
        const updated = await api.upsertLiveRoomMember(cleanCode, {
          client_id: clientId,
          member_name: memberName.trim(),
          origin_station_id: originStationId,
          reach_buffer_min: reachBuffer,
          status: myStatus,
        });
        onRoomConnected(updated);
      } else {
        onRoomConnected(fetched);
      }
    } catch (err: any) {
      setError(err?.message || 'Live room not found.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMeInRoom = async (nextStatus?: LiveMemberStatus) => {
    if (!room) return;
    const cleanName = memberName.trim();
    if (!cleanName) {
      setError('Enter your name before updating your station.');
      return;
    }
    if (!originStationId) {
      setError('Select or auto-detect your nearest station.');
      return;
    }
    const statusToSend = nextStatus ?? myStatus;
    if (nextStatus) setMyStatus(nextStatus);
    setBusy(true);
    setError(null);
    try {
      const updated = await api.upsertLiveRoomMember(room.room_code, {
        client_id: clientId,
        member_name: cleanName,
        origin_station_id: originStationId,
        reach_buffer_min: reachBuffer,
        status: statusToSend,
      });
      onRoomConnected(updated);
    } catch (err: any) {
      setError(err?.message || 'Could not update your status in room.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (targetClientId: string) => {
    if (!room) return;
    setBusy(true);
    try {
      const updated = await api.removeLiveRoomMember(room.room_code, targetClientId);
      onRoomConnected(updated);
    } catch (err: any) {
      setError(err?.message || 'Could not remove member.');
    } finally {
      setBusy(false);
    }
  };

  const inviteUrl = room
    ? buildPlanShareUrl(currentFriends, destinationId, startTime, includeUnderConstruction, room.room_code)
    : '';

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(
        `🚇 Join my Live Delhi Metro Meetup Room (${room?.room_code}):\n${inviteUrl}`
      );
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleWhatsAppInvite = () => {
    if (!inviteUrl || !room) return;
    const msg = `🚇 Join our live Delhi Metro Meetup Room (Code: ${room.room_code})!\nPick your station & track live timings here:\n${inviteUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-slate-950 sm:bg-slate-900/60 sm:backdrop-blur-sm flex flex-col sm:items-center sm:justify-center sm:p-4 overflow-hidden">
      <div className="w-full h-full sm:h-auto sm:max-h-[92dvh] sm:max-w-lg bg-white dark:bg-slate-950 sm:rounded-2xl sm:border sm:border-slate-200 dark:sm:border-slate-800 sm:shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
              aria-label="Back to planner"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Radio className="w-4 h-4 text-emerald-500 animate-pulse shrink-0" />
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  {room ? `Live Room • ${room.room_code}` : 'Live Meetup Room'}
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {room
                  ? `${room.members.length} member${room.members.length === 1 ? '' : 's'} synced live`
                  : 'Invite friends to pick stations & track status live'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {room && (
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 text-[11px] font-bold flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Leave</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-4 pb-10 space-y-4">
          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {room ? (
            <>
              {/* Invite Header Card */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 text-white space-y-2.5 shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider font-bold text-violet-200">
                      Share Room Code
                    </span>
                    <div className="text-xl font-mono font-extrabold tracking-[0.2em]">
                      {room.room_code}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSyncRoomToPlanner(room);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <Route className="w-3.5 h-3.5" />
                    <span>Calculate Route</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="py-2 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedInvite ? 'Link Copied' : 'Copy Invite Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsAppInvite}
                    className="py-2 px-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-400/40 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Invite</span>
                  </button>
                </div>
              </div>

              {/* Your Live Station & Status Editor */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  {myExistingMember ? 'Update Your Live Status' : 'Add Yourself to This Room'}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Your name"
                    className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAutoDetectStation}
                      disabled={locating}
                      className="flex-1 py-2 px-2.5 rounded-xl bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-200 border border-violet-200 dark:border-violet-700 text-xs font-bold flex items-center justify-center gap-1"
                    >
                      {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
                      <span>{locating ? 'GPS...' : 'GPS Nearest'}</span>
                    </button>
                    <select
                      value={reachBuffer}
                      onChange={(e) => setReachBuffer(Number(e.target.value))}
                      className="py-2 px-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                      title="Walk / feeder time to reach station"
                    >
                      <option value={0}>+0m walk</option>
                      <option value={5}>+5m walk</option>
                      <option value={10}>+10m walk</option>
                      <option value={15}>+15m walk</option>
                      <option value={20}>+20m walk</option>
                      <option value={30}>+30m walk</option>
                    </select>
                  </div>
                </div>

                <StationSelect
                  stations={stations}
                  value={originStationId}
                  onChange={setOriginStationId}
                  placeholder="Your starting metro station..."
                />

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {STATUS_META.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleUpdateMeInRoom(st.id)}
                      disabled={busy}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-bold transition-all ${
                        myStatus === st.id
                          ? 'ring-2 ring-violet-500 ' + st.pillClass
                          : st.pillClass + ' opacity-80 hover:opacity-100'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleUpdateMeInRoom()}
                  disabled={busy}
                  className="w-full py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{myExistingMember ? 'Save Changes to Room' : 'Join Live Room'}</span>
                </button>
              </div>

              {/* Members Feed */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-violet-500" />
                  Live Group Members ({room.members.length})
                </div>
                {room.members.map((m) => {
                  const stName =
                    stations.find((s) => s.id === m.origin_station_id)?.name ||
                    m.origin_station_id ||
                    'Station not chosen';
                  const stInfo = STATUS_META.find((s) => s.id === m.status) || STATUS_META[0];
                  const isMe = m.client_id === clientId;

                  return (
                    <div
                      key={m.client_id}
                      className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                            {m.member_name}
                            {isMe && ' (You)'}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${stInfo.pillClass}`}>
                            {stInfo.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {stName}
                          {m.reach_buffer_min > 0 ? ` • +${m.reach_buffer_min}m to reach` : ''}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.client_id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        title="Remove from room"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Create Room Card */}
              <div className="p-3.5 rounded-2xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 space-y-2.5">
                <div className="text-xs font-extrabold text-violet-900 dark:text-violet-200">
                  Start a New Live Room
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Create a shared live room code. Friends open your link to add their own station (via GPS) and update their status in real time.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Your display name"
                    className="px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="button"
                    onClick={handleAutoDetectStation}
                    disabled={locating}
                    className="py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-violet-200 dark:border-violet-700 text-violet-700 dark:text-violet-200 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
                    <span>Auto-Detect My Station</span>
                  </button>
                </div>
                <StationSelect
                  stations={stations}
                  value={originStationId}
                  onChange={setOriginStationId}
                  placeholder="Your nearest metro station..."
                />
                <button
                  type="button"
                  onClick={handleCreateRoom}
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <Radio className="w-4 h-4" />
                  <span>
                    {currentFriends.length > 0
                      ? `Create Live Room (${currentFriends.length} current members)`
                      : 'Create Live Room'}
                  </span>
                </button>
              </div>

              <div className="relative flex items-center justify-center">
                <span className="border-t border-slate-200 dark:border-slate-800 w-full" />
                <span className="px-3 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-400">
                  Or Join Existing
                </span>
                <span className="border-t border-slate-200 dark:border-slate-800 w-full" />
              </div>

              <form onSubmit={handleJoinByCode} className="space-y-2.5">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Enter 6-character Room Code (e.g. DM7K4P)"
                  maxLength={12}
                  className="w-full px-3.5 py-2.5 text-sm font-mono font-bold tracking-widest uppercase bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Join Live Room</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
