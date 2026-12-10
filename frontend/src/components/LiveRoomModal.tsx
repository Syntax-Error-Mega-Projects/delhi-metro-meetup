import React, { useEffect, useState } from 'react';
import {
  FriendInput,
  LiveMemberStatus,
  MeetupRoomState,
  Station,
  TimeSchedulingMode,
  UserProfile,
} from '../types';
import * as api from '../services/api';
import { StationSelect } from './StationSelect';
import { findNearestStation } from '../utils/nearestStation';
import { MemberLiveTelemetry, estimateApproachMinutes } from '../utils/liveLocationEngine';
import { buildPlanShareUrl, copyTextToClipboard } from '../utils/sharePlan';
import { getFriendColor } from '../constants/lines';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Loader2,
  LocateFixed,
  LogOut,
  Map as MapIcon,
  MessageCircle,
  Navigation,
  Radio,
  Route,
  TrainFront,
  Trash2,
  Users,
  X,
} from 'lucide-react';

interface LiveRoomModalProps {
  stations: Station[];
  room: MeetupRoomState | null;
  liveTelemetries: MemberLiveTelemetry[];
  gpsTrackingEnabled: boolean;
  onToggleGpsTracking: (enabled: boolean) => void;
  currentFriends: FriendInput[];
  destinationId: string;
  startTime: string;
  timeMode: TimeSchedulingMode;
  targetArrivalTime: string;
  includeUnderConstruction: boolean;
  currentUser: UserProfile | null;
  onRoomConnected: (room: MeetupRoomState) => void;
  onSyncRoomToPlanner: (room: MeetupRoomState) => void;
  onViewLiveMap: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const LiveRoomModal: React.FC<LiveRoomModalProps> = ({
  stations,
  room,
  liveTelemetries,
  gpsTrackingEnabled,
  onToggleGpsTracking,
  currentFriends,
  destinationId,
  startTime,
  timeMode,
  targetArrivalTime,
  includeUnderConstruction,
  currentUser,
  onRoomConnected,
  onSyncRoomToPlanner,
  onViewLiveMap,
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
  const [myCoords, setMyCoords] = useState<{
    lat: number;
    lng: number;
    nearestId: string;
    nearestName: string;
    distanceKm: number;
  } | null>(null);

  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const probeBrowserLocationOnce = (): Promise<{
    lat: number;
    lng: number;
    nearestId: string;
    nearestName: string;
    distanceKm: number;
    approachMin: number;
  } | null> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const nearest = findNearestStation(stations, lat, lng);
          if (!nearest) {
            resolve(null);
            return;
          }
          const dKm = Math.round(nearest.distanceKm * 10) / 10;
          const approachMin = estimateApproachMinutes(nearest.distanceKm);
          resolve({
            lat,
            lng,
            nearestId: nearest.station.id,
            nearestName: nearest.station.name,
            distanceKm: dKm,
            approachMin,
          });
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
      );
    });
  };

  // Automatically grab current GPS silently on open so Add / Create / Join captures live location without nagging
  useEffect(() => {
    let active = true;
    setLocating(true);
    probeBrowserLocationOnce().then((res) => {
      if (!active) return;
      setLocating(false);
      if (res) {
        setMyCoords({
          lat: res.lat,
          lng: res.lng,
          nearestId: res.nearestId,
          nearestName: res.nearestName,
          distanceKm: res.distanceKm,
        });
        if (!originStationId) {
          setOriginStationId(res.nearestId);
          setReachBuffer(res.approachMin);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefreshMyGps = async () => {
    setLocating(true);
    setError(null);
    const res = await probeBrowserLocationOnce();
    setLocating(false);
    if (!res) {
      setError('Location unavailable — enable GPS permissions on your device or pick station manually.');
      return;
    }
    setMyCoords({
      lat: res.lat,
      lng: res.lng,
      nearestId: res.nearestId,
      nearestName: res.nearestName,
      distanceKm: res.distanceKm,
    });
    setOriginStationId(res.nearestId);
    setReachBuffer(res.approachMin);
    if (room) {
      const autoStatus: LiveMemberStatus = res.distanceKm <= 0.45 ? 'boarded' : 'heading';
      const cleanName = (memberName || myExistingMember?.member_name || 'Member').trim();
      try {
        const updated = await api.upsertLiveRoomMember(room.room_code, {
          client_id: clientId,
          member_name: cleanName,
          origin_station_id: originStationId || res.nearestId,
          reach_buffer_min: res.approachMin,
          status: autoStatus,
          latitude: res.lat,
          longitude: res.lng,
          nearest_station_id: res.nearestId,
          nearest_station_distance_km: res.distanceKm,
          location_updated_at: new Date().toISOString(),
        });
        onRoomConnected(updated);
      } catch (err: any) {
        setError(err?.message || 'Could not update live GPS location.');
      }
    }
  };

  const handleCreateRoom = async () => {
    const cleanName = (memberName || currentUser?.name || 'Host').trim();
    setBusy(true);
    setError(null);
    try {
      const gps = myCoords || (await probeBrowserLocationOnce());
      const resolvedStation = originStationId || gps?.nearestId || currentUser?.home_station_id || '';
      const resolvedBuf =
        reachBuffer > 0
          ? reachBuffer
          : gps
          ? estimateApproachMinutes(gps.distanceKm)
          : 0;
      const created = await api.createLiveRoom({
        host_name: cleanName,
        client_id: clientId,
        origin_station_id: resolvedStation,
        reach_buffer_min: resolvedBuf,
        destination_station_id: destinationId,
        start_time: startTime,
        time_mode: timeMode,
        target_arrival_time: targetArrivalTime,
        include_under_construction: includeUnderConstruction,
        latitude: gps?.lat ?? null,
        longitude: gps?.lng ?? null,
        nearest_station_id: gps?.nearestId || resolvedStation,
        nearest_station_distance_km: gps?.distanceKm ?? null,
        initial_friends: currentFriends.length > 0 ? currentFriends : undefined,
      });
      onToggleGpsTracking(true);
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
      const gps = myCoords || (await probeBrowserLocationOnce());
      const cleanName = (memberName || currentUser?.name || '').trim();
      const chosenStation = originStationId || gps?.nearestId || currentUser?.home_station_id || '';
      if (cleanName && (chosenStation || gps)) {
        const autoBuf =
          reachBuffer > 0
            ? reachBuffer
            : gps
            ? estimateApproachMinutes(gps.distanceKm)
            : 0;
        const autoStatus: LiveMemberStatus =
          gps && gps.distanceKm <= 0.45 ? 'boarded' : 'heading';
        const updated = await api.upsertLiveRoomMember(cleanCode, {
          client_id: clientId,
          member_name: cleanName,
          origin_station_id: chosenStation,
          reach_buffer_min: autoBuf,
          status: autoStatus,
          latitude: gps?.lat ?? null,
          longitude: gps?.lng ?? null,
          nearest_station_id: gps?.nearestId || chosenStation,
          nearest_station_distance_km: gps?.distanceKm ?? null,
          location_updated_at: gps ? new Date().toISOString() : null,
        });
        onToggleGpsTracking(true);
        onRoomConnected(updated);
      } else {
        onToggleGpsTracking(true);
        onRoomConnected(fetched);
      }
    } catch (err: any) {
      setError(err?.message || 'Live room not found.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMyDetailsInRoom = async () => {
    if (!room) return;
    const cleanName = memberName.trim();
    if (!cleanName) {
      setError('Enter your name to appear in the live room.');
      return;
    }
    const gps = myCoords || (await probeBrowserLocationOnce());
    const chosenStation = originStationId || gps?.nearestId || '';
    if (!chosenStation) {
      setError('Waiting for GPS lock — please enable location or pick a station.');
      return;
    }
    const autoBuf =
      reachBuffer > 0 ? reachBuffer : gps ? estimateApproachMinutes(gps.distanceKm) : 0;
    const autoStatus: LiveMemberStatus =
      gps && gps.distanceKm <= 0.45 ? 'boarded' : 'heading';

    setBusy(true);
    setError(null);
    try {
      const updated = await api.upsertLiveRoomMember(room.room_code, {
        client_id: clientId,
        member_name: cleanName,
        origin_station_id: chosenStation,
        reach_buffer_min: autoBuf,
        status: autoStatus,
        latitude: gps?.lat ?? myExistingMember?.latitude ?? null,
        longitude: gps?.lng ?? myExistingMember?.longitude ?? null,
        nearest_station_id: gps?.nearestId || myExistingMember?.nearest_station_id || chosenStation,
        nearest_station_distance_km:
          gps?.distanceKm ?? myExistingMember?.nearest_station_distance_km ?? null,
        location_updated_at: gps ? new Date().toISOString() : myExistingMember?.location_updated_at ?? null,
      });
      onToggleGpsTracking(true);
      onRoomConnected(updated);
    } catch (err: any) {
      setError(err?.message || 'Could not update your live room card.');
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
    ? buildPlanShareUrl(
        currentFriends,
        destinationId,
        startTime,
        includeUnderConstruction,
        room.room_code,
        timeMode,
        targetArrivalTime
      )
    : '';

  const handleCopyInvite = async () => {
    if (!inviteUrl || !room) return;
    const ok = await copyTextToClipboard(
      `🚇 Join my Live Delhi Metro Meetup Room (${room.room_code})\n\n${inviteUrl}`
    );
    if (ok) {
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    }
  };

  const handleCopyCode = async () => {
    if (!room?.room_code) return;
    const ok = await copyTextToClipboard(room.room_code);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleWhatsAppInvite = () => {
    if (!inviteUrl || !room) return;
    const msg = `🚇 Join our live Delhi Metro Meetup Room (Code: ${room.room_code})!\nLive station & ETA updates will sync directly on your map:\n\n${inviteUrl}`;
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
                  {room ? `Live Room • ${room.room_code}` : 'Live GPS Meetup Room'}
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {room
                  ? `${room.members.length} member${room.members.length === 1 ? '' : 's'} • Auto-calculating distance & ETA`
                  : 'Automatically shares live GPS distance, current metro station & time left'}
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
              {/* Invite + Live Map Action Card */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-700 text-white space-y-2.5 shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider font-bold text-violet-200">
                      Room Code
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xl font-mono font-extrabold tracking-[0.2em]">
                        {room.room_code}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-bold inline-flex items-center gap-1"
                        title="Copy Room Code"
                      >
                        {copiedCode ? (
                          <Check className="w-3 h-3 text-emerald-300" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onViewLiveMap();
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      <span>Live Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSyncRoomToPlanner(room);
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-extrabold inline-flex items-center gap-1 shadow-sm"
                    >
                      <Route className="w-3.5 h-3.5" />
                      <span>Plan</span>
                    </button>
                  </div>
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

              {/* Automatic GPS Telemetry Feed */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-violet-500" />
                    Live Locations &amp; Auto-Calculated ETA ({room.members.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleGpsTracking(!gpsTrackingEnabled)}
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border inline-flex items-center gap-1 transition-colors ${
                      gpsTrackingEnabled
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Navigation className="w-2.5 h-2.5" />
                    <span>{gpsTrackingEnabled ? 'Live GPS ON' : 'Live GPS OFF'}</span>
                  </button>
                </div>

                {room.members.map((m, mIdx) => {
                  const tel = liveTelemetries.find((t) => t.clientId === m.client_id);
                  const isMe = m.client_id === clientId;
                  const dotColor = getFriendColor(mIdx);

                  const badgeTone =
                    tel?.mode === 'arrived'
                      ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : tel?.mode === 'travelling'
                      ? 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                      : tel?.mode === 'approaching'
                      ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';

                  const modeLabel =
                    tel?.mode === 'arrived'
                      ? 'Arrived'
                      : tel?.mode === 'travelling'
                      ? 'Travelling on Metro'
                      : tel?.mode === 'approaching'
                      ? 'Heading to Station'
                      : 'Planned Station';

                  return (
                    <div
                      key={m.client_id}
                      className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                            {m.member_name}
                            {isMe && ' (You)'}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${badgeTone}`}>
                            {tel?.mode === 'travelling' && <TrainFront className="w-2.5 h-2.5" />}
                            {modeLabel}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 leading-snug">
                          {tel?.headline || 'Waiting for location'}
                        </div>
                      </div>

                      {tel?.totalMinutesLeft != null && (
                        <div className="text-right shrink-0 px-1.5">
                          <div className="text-xs font-extrabold text-indigo-700 dark:text-indigo-400 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{tel.totalMinutesLeft}m</span>
                          </div>
                          <div className="text-[9.5px] text-slate-400">left</div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.client_id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                        title="Remove from room"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Your Identity / Quick GPS Update */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    {myExistingMember ? 'Your Info in This Room' : 'Join This Room Live'}
                  </span>
                  <button
                    type="button"
                    onClick={handleRefreshMyGps}
                    disabled={locating}
                    className="px-2 py-1 rounded-lg bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-200 border border-violet-200 dark:border-violet-700 text-[11px] font-bold flex items-center gap-1"
                  >
                    {locating ? <Loader2 className="w-3 h-3 animate-spin" /> : <LocateFixed className="w-3 h-3" />}
                    <span>{locating ? 'Locating...' : 'Sync GPS Now'}</span>
                  </button>
                </div>

                {myCoords && (
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1.5 rounded-xl">
                    GPS locked: <strong>{myCoords.distanceKm.toFixed(1)} km</strong> from{' '}
                    <strong>{myCoords.nearestName}</strong>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Your name"
                    className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveMyDetailsInRoom}
                    disabled={busy}
                    className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs font-bold shrink-0"
                  >
                    {busy ? 'Saving...' : myExistingMember ? 'Update' : 'Join'}
                  </button>
                </div>

                <StationSelect
                  stations={stations}
                  value={originStationId}
                  onChange={setOriginStationId}
                  placeholder="Nearest/starting station (auto-detected via GPS)..."
                />
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Create Room Card */}
              <div className="p-3.5 rounded-2xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 space-y-2.5">
                <div className="text-xs font-extrabold text-violet-900 dark:text-violet-200">
                  Start a Live GPS Meetup Room
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Automatically captures your live location when added, tracks distance &amp; current metro station on everyone&apos;s map, and calculates real-time minutes left without manual updates.
                </p>

                {myCoords && (
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5">
                    <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Auto GPS: <strong>{myCoords.distanceKm.toFixed(1)} km from {myCoords.nearestName}</strong>
                    </span>
                  </div>
                )}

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
                    onClick={handleRefreshMyGps}
                    disabled={locating}
                    className="py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-violet-200 dark:border-violet-700 text-violet-700 dark:text-violet-200 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
                    <span>{locating ? 'Detecting GPS...' : 'Refresh GPS Location'}</span>
                  </button>
                </div>

                <StationSelect
                  stations={stations}
                  value={originStationId}
                  onChange={setOriginStationId}
                  placeholder="Starting metro station (auto-detected if empty)..."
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
                      ? `Start Live Room (${currentFriends.length} current members)`
                      : 'Start Live Room'}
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
                  <span>Join &amp; Share Live GPS</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
