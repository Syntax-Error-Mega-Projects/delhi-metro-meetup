import React, { useState } from 'react';
import { SearchHistoryItem, Station, UserProfile } from '../types';
import * as api from '../services/api';
import { StationSelect } from './StationSelect';
import { detectNearestStationFromBrowser } from '../utils/nearestStation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  History,
  KeyRound,
  Loader2,
  LocateFixed,
  LogOut,
  MapPin,
  RotateCcw,
  Trash2,
  User,
  X,
} from 'lucide-react';

interface ProfileModalProps {
  user: UserProfile;
  stations: Station[];
  searchHistory: SearchHistoryItem[];
  onUpdateUser: (updated: UserProfile) => void;
  onLoadHistoryItem: (item: SearchHistoryItem) => void;
  onDeleteHistoryItem: (id: number) => void;
  onClearHistory: () => void;
  onLogout: () => void;
  onClose: () => void;
}

function formatHistoryDate(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  user,
  stations,
  searchHistory,
  onUpdateUser,
  onLoadHistoryItem,
  onDeleteHistoryItem,
  onClearHistory,
  onLogout,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'details' | 'history'>('details');

  // Personal details form state
  const [username, setUsername] = useState(user.username || user.name);
  const [name, setName] = useState(user.name || user.username || '');
  const [homeStationId, setHomeStationId] = useState(user.home_station_id || '');
  const [locating, setLocating] = useState(false);
  const [detectedDistanceKm, setDetectedDistanceKm] = useState<number | null>(null);
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const homeStationName = stations.find((s) => s.id === user.home_station_id)?.name;
  const selectedStationName = stations.find((s) => s.id === homeStationId)?.name;

  const handleAutoDetectStation = async () => {
    if (locating || saving) return;
    setError(null);
    setSaveMessage(null);
    setLocating(true);
    try {
      const result = await detectNearestStationFromBrowser(stations);
      setHomeStationId(result.station.id);
      setDetectedDistanceKm(result.distanceKm);
    } catch (err: any) {
      setDetectedDistanceKm(null);
      setError(
        err?.message || 'Unable to detect your location. Please select your nearest station manually.'
      );
    } finally {
      setLocating(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveMessage(null);

    const cleanUsername = username.trim().replace(/\s+/g, ' ');
    if (cleanUsername.length < 2 || cleanUsername.length > 32) {
      setError('Username must be 2 to 32 characters.');
      return;
    }
    if (!/^[a-zA-Z0-9._\- ]+$/.test(cleanUsername)) {
      setError('Username can use letters, numbers, spaces, dots, underscores, or hyphens.');
      return;
    }
    if (!name.trim()) {
      setError('Display name cannot be empty.');
      return;
    }
    if (showPasswordChange && newPassword && newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      const updated = await api.updateCurrentUser({
        username: cleanUsername,
        name: name.trim(),
        home_station_id: homeStationId,
        current_password: showPasswordChange && newPassword ? currentPassword : undefined,
        new_password: showPasswordChange && newPassword ? newPassword : undefined,
      });
      onUpdateUser(updated);
      setUsername(updated.username || updated.name);
      setName(updated.name || updated.username || '');
      setCurrentPassword('');
      setNewPassword('');
      setShowPasswordChange(false);
      setDetectedDistanceKm(null);
      setSaveMessage('Profile details updated.');
    } catch (err: any) {
      setError(err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-slate-950 sm:bg-slate-900/60 sm:backdrop-blur-sm flex flex-col sm:items-center sm:justify-center sm:p-4 overflow-hidden">
      <div className="w-full h-full sm:h-auto sm:max-h-[90dvh] sm:max-w-xl bg-white dark:bg-slate-950 sm:rounded-2xl sm:border sm:border-slate-200 dark:sm:border-slate-800 sm:shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
              aria-label="Back to map"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                {user.name || user.username}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                @{user.username || user.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onLogout}
              className="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 text-[11px] font-bold flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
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

        {/* Profile Sub-Tabs */}
        <div className="px-4 pt-3 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'details'
                  ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Personal Details</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === 'history'
                  ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Previous Searches ({searchHistory.length})</span>
            </button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 pb-10">
          {activeTab === 'details' ? (
            <form onSubmit={handleSaveProfile} className="space-y-3">
              {/* Summary Badges */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Nearest Station:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {homeStationName || 'Not set'}
                    </strong>
                  </span>
                </div>
                {user.created_at && (
                  <span className="text-[11px] text-slate-400">
                    Joined {formatHistoryDate(user.created_at)}
                  </span>
                )}
              </div>

              {error && (
                <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {saveMessage && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{saveMessage}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Nearest Metro Station
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoDetectStation}
                    disabled={locating || saving}
                    className="px-2 py-0.5 rounded-lg bg-violet-100 dark:bg-violet-900/60 hover:bg-violet-200 dark:hover:bg-violet-800/70 text-violet-700 dark:text-violet-200 border border-violet-200 dark:border-violet-700 text-[10.5px] font-bold inline-flex items-center gap-1 disabled:opacity-60 transition-colors"
                  >
                    {locating ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <LocateFixed className="w-3 h-3" />
                    )}
                    <span>{locating ? 'Locating...' : 'Auto-Detect'}</span>
                  </button>
                </div>
                <StationSelect
                  stations={stations}
                  value={homeStationId}
                  onChange={(val) => {
                    setHomeStationId(val);
                    setDetectedDistanceKm(null);
                  }}
                  placeholder="Select nearest metro station..."
                />
                {detectedDistanceKm !== null && selectedStationName && (
                  <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Detected nearest: <strong>{selectedStationName}</strong> ({detectedDistanceKm.toFixed(1)} km away)
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowPasswordChange((v) => !v)}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {showPasswordChange ? 'Cancel password change' : 'Change password'}
                </button>
              </div>

              {showPasswordChange && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Current Password
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      New Password (min 6 chars)
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save Personal Details</span>
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              {searchHistory.length > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Saved Group Trips
                  </span>
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:underline"
                  >
                    Clear All
                  </button>
                </div>
              )}

              {searchHistory.length === 0 ? (
                <div className="p-6 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 space-y-2">
                  <History className="w-7 h-7 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    No previous searches yet.
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Any group meetup route you calculate while logged in will appear here for quick 1-tap reload.
                  </p>
                </div>
              ) : (
                searchHistory.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 leading-snug">
                          {item.plan_title || `${item.friends.length} members → ${item.destination_station_name}`}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <Flag className="w-3 h-3" />
                            {item.destination_station_name}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatHistoryDate(item.created_at)}
                          </span>
                          {item.total_detour_min === 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              0m detour
                            </span>
                          ) : (
                            <span>+{item.total_detour_min.toFixed(0)}m detour</span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onDeleteHistoryItem(item.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                        title="Delete search history"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {item.friends.map((f, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          <strong>{f.name}</strong>{' '}
                          <span className="text-slate-400">
                            ({f.origin_station_name || f.origin_station_id})
                          </span>
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => onLoadHistoryItem(item)}
                      className="w-full py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Load Route on Map
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
