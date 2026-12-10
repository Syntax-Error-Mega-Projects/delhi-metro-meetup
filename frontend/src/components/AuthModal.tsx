import React, { useEffect, useState } from 'react';
import { AuthResponse, Station } from '../types';
import * as api from '../services/api';
import { StationSelect } from './StationSelect';
import { detectNearestStationFromBrowser } from '../utils/nearestStation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LocateFixed,
  Lock,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';

interface AuthModalProps {
  initialMode?: 'login' | 'register';
  stations: Station[];
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  canInstall?: boolean;
  onInstallClick?: () => void;
  onSuccess: (res: AuthResponse) => void;
  onContinueGuest?: () => void;
  onBack?: () => void;
  onClose?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  initialMode = 'login',
  stations,
  darkMode = false,
  onToggleDarkMode,
  canInstall = false,
  onInstallClick,
  onSuccess,
  onContinueGuest,
  onBack,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [homeStationId, setHomeStationId] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [locating, setLocating] = useState(false);
  const [detectedDistanceKm, setDetectedDistanceKm] = useState<number | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
    setLocationError(null);
  };

  useEffect(() => {
    const onAuthBack = (ev: Event) => {
      if (mode !== initialMode) {
        ev.preventDefault();
        switchMode(initialMode);
      } else if (onBack) {
        ev.preventDefault();
        onBack();
      }
    };
    window.addEventListener('dmm:auth-back', onAuthBack);
    return () => window.removeEventListener('dmm:auth-back', onAuthBack);
  }, [mode, initialMode, onBack]);

  const handleAutoDetectStation = async () => {
    if (locating || submitting) return;
    setLocationError(null);
    setError(null);
    setLocating(true);
    try {
      const result = await detectNearestStationFromBrowser(stations);
      setHomeStationId(result.station.id);
      setDetectedDistanceKm(result.distanceKm);
    } catch (err: any) {
      setDetectedDistanceKm(null);
      setLocationError(
        err?.message || 'Unable to detect your location. Please select your nearest station manually.'
      );
    } finally {
      setLocating(false);
    }
  };

  const handleStationChange = (stationId: string) => {
    setHomeStationId(stationId);
    setDetectedDistanceKm(null);
    setLocationError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().replace(/\s+/g, ' ');
    if (cleanUsername.length < 2 || cleanUsername.length > 32) {
      setError('Username must be 2 to 32 characters.');
      return;
    }
    if (!/^[a-zA-Z0-9._\- ]+$/.test(cleanUsername)) {
      setError('Username can use letters, numbers, spaces, dots, underscores, or hyphens.');
      return;
    }

    if (mode === 'login') {
      if (!password) {
        setError('Please enter your password.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await api.loginUser({ username: cleanUsername, password }, rememberMe);
        onSuccess(res);
      } catch (err: any) {
        setError(err?.message || 'Invalid username or password.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!homeStationId) {
      setError('Please select or auto-detect your nearest metro station.');
      return;
    }

    setSubmitting(true);
    try {
      const authRes = await api.registerUser(
        {
          username: cleanUsername,
          password,
          home_station_id: homeStationId,
        },
        rememberMe
      );
      onSuccess(authRes);
    } catch (err: any) {
      setError(err?.message || 'Could not create account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedStationName = stations.find((s) => s.id === homeStationId)?.name;

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] w-full bg-gradient-to-br from-[#6D28D9] via-[#5B21B6] to-[#3B0764] dark:from-[#4C1D95] dark:via-[#2E1065] dark:to-slate-950 flex flex-col sm:items-center sm:justify-center overflow-hidden">
      {/* Decorative Background Metro Rings */}
      <svg
        className="pointer-events-none absolute -top-20 -left-24 w-72 h-72 opacity-15 text-white"
        viewBox="0 0 200 200"
        fill="none"
      >
        <circle cx="100" cy="100" r="78" stroke="currentColor" strokeWidth="14" strokeDasharray="16 10" />
        <circle cx="100" cy="100" r="46" stroke="currentColor" strokeWidth="10" />
      </svg>

      {/* Main Mobile-First Container */}
      <div className="relative w-full h-full sm:h-auto sm:max-h-[92dvh] sm:max-w-[430px] sm:rounded-[32px] sm:overflow-hidden sm:shadow-2xl flex flex-col">
        {/* Purple Hero Top Header */}
        <div className="relative shrink-0 px-6 pt-5 pb-9 sm:pt-7 sm:pb-10 text-white overflow-hidden">
          <div className="relative z-10 flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="p-1.5 bg-white/15 hover:bg-white/25 border border-white/20 rounded-full text-white transition-colors"
                  aria-label="Back"
                  title="Back"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              )}
              <div className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-sm border border-white/20 px-2.5 py-1 rounded-full text-[11px] font-bold">
                <img src="./icons/icon-192.png" alt="Metro Meetup" className="w-4 h-4 rounded-sm shrink-0" />
                <span>Delhi-NCR Metro</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {canInstall && onInstallClick && (
                <button
                  type="button"
                  onClick={onInstallClick}
                  className="px-2.5 py-1 bg-white text-violet-800 rounded-full text-[11px] font-extrabold flex items-center gap-1 shadow-sm"
                >
                  <Download className="w-3 h-3" />
                  <span>Install</span>
                </button>
              )}
              {onToggleDarkMode && (
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="p-1.5 bg-white/15 hover:bg-white/25 border border-white/20 rounded-full text-white transition-colors"
                  aria-label="Toggle dark mode"
                  title={darkMode ? 'Light mode' : 'Dark mode'}
                >
                  {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 bg-white/15 hover:bg-white/25 border border-white/20 rounded-full text-white transition-colors"
                  aria-label="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Hero Copy on Left */}
          <div className="relative z-10 max-w-[72%] space-y-1">
            {mode === 'register' ? (
              <h1 className="text-[22px] sm:text-2xl font-extrabold leading-[1.2] tracking-tight">
                Create Your Account{' '}
                <span className="text-violet-200">&amp; Plan Metro</span>{' '}
                Meetups
              </h1>
            ) : (
              <h1 className="text-[22px] sm:text-2xl font-extrabold leading-[1.2] tracking-tight">
                Log In to plan{' '}
                <span className="text-violet-200">smart meetups</span>{' '}
                together.
              </h1>
            )}
            <p className="text-[11.5px] text-violet-100/90 font-medium leading-snug pt-0.5">
              355 stations • En-route join routes • Instant access
            </p>
          </div>

          {/* Decorative Tilted Phone Preview Peeking on Right */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-5 top-14 w-32 h-40 rounded-2xl bg-slate-900 border-[4px] border-slate-800 shadow-2xl p-2 rotate-[-8deg] opacity-90"
          >
            <div className="w-10 h-1.5 bg-slate-700 rounded-full mx-auto mb-2" />
            <div className="bg-white rounded-xl h-full p-2 space-y-1.5">
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-red-500" />
                <div className="h-1.5 w-14 bg-slate-200 rounded" />
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-violet-500" />
                <div className="h-1.5 w-11 bg-slate-200 rounded" />
              </div>
              <div className="h-10 rounded-lg bg-violet-50 border border-violet-100 flex items-center justify-center">
                <Compass className="w-4 h-4 text-violet-600" />
              </div>
              <div className="h-2.5 w-full rounded bg-indigo-600/85" />
            </div>
          </div>
        </div>

        {/* Rounded-Top Bottom Sheet Card */}
        <div className="relative z-10 flex-1 min-h-0 -mt-5 bg-white dark:bg-slate-950 rounded-t-[30px] shadow-[0_-12px_40px_rgba(15,23,42,0.22)] flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto overscroll-contain px-6 pt-6 pb-10">
            <div className="text-center space-y-1 mb-5">
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {mode === 'login' ? 'Login' : 'Sign up'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'login' ? "Don't Have An Account? " : 'Already Have An Account? '}
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  className="font-bold text-violet-600 dark:text-violet-400 hover:underline"
                >
                  {mode === 'login' ? 'Sign up' : 'Login'}
                </button>
              </p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {/* 1. Username */}
              <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                <User className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={mode === 'register' ? 'Choose a unique username' : 'Enter your username'}
                  autoComplete="username"
                  autoFocus
                  className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              {/* 2. Password */}
              <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Password (min 6 chars)' : 'Enter password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {mode === 'register' && (
                <>
                  <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                    <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      autoComplete="new-password"
                      className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {/* 3. Nearest Metro Station + GPS Auto-Detect */}
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Nearest Metro Station
                      </span>
                      <button
                        type="button"
                        onClick={handleAutoDetectStation}
                        disabled={locating || submitting}
                        className="px-2.5 py-1 rounded-xl bg-violet-100 dark:bg-violet-900/60 hover:bg-violet-200 dark:hover:bg-violet-800/70 text-violet-700 dark:text-violet-200 border border-violet-200 dark:border-violet-700 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-60 transition-colors"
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
                      onChange={handleStationChange}
                      placeholder="Select or search nearest station..."
                    />

                    {detectedDistanceKm !== null && selectedStationName && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 px-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Detected nearest: <strong>{selectedStationName}</strong> ({detectedDistanceKm.toFixed(1)} km away)
                        </span>
                      </div>
                    )}

                    {locationError && (
                      <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300 px-0.5">
                        {locationError}
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="flex items-center justify-between pt-0.5 px-1 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  <span>Remember me</span>
                </label>
              </div>

              {/* Primary Pill CTA Button */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-violet-600/25 transition-all mt-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'login' ? 'Login' : 'Create Account'}</span>
              </button>
            </form>

            {/* Bottom Divider + Quick Alternative Action */}
            <div className="mt-5 space-y-3">
              <div className="relative flex items-center justify-center">
                <span className="border-t border-slate-200 dark:border-slate-800 w-full" />
                <span className="px-3 bg-white dark:bg-slate-950 text-[11px] font-semibold text-slate-400 shrink-0">
                  Or
                </span>
                <span className="border-t border-slate-200 dark:border-slate-800 w-full" />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  className="py-2.5 px-3 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold text-center transition-colors"
                >
                  {mode === 'login' ? 'Create Account' : 'Back to Login'}
                </button>
                {onContinueGuest && (
                  <button
                    type="button"
                    onClick={onContinueGuest}
                    className="py-2.5 px-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold text-center transition-colors"
                  >
                    Explore Map
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
