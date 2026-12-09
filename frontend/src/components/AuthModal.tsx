import React, { useState } from 'react';
import { AuthResponse, Station } from '../types';
import * as api from '../services/api';
import { StationSelect } from './StationSelect';
import {
  AlertCircle,
  Compass,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Moon,
  Phone,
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
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [homeStationId, setHomeStationId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError(null);
    setShowForgotInfo(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!email.trim()) {
        setError('Please enter your email address.');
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
    } else {
      if (!email.trim() || !password) {
        setError('Please enter both email and password.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await api.loginUser({ email: email.trim(), password }, rememberMe)
          : await api.registerUser(
              {
                name: name.trim(),
                email: email.trim(),
                password,
                phone: phone.trim(),
                home_station_id: homeStationId,
              },
              rememberMe
            );
      onSuccess(res);
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] w-full bg-gradient-to-br from-[#0F8B96] via-[#0B737E] to-[#084D56] dark:from-[#0C4A52] dark:via-[#082F36] dark:to-slate-950 flex flex-col sm:items-center sm:justify-center overflow-hidden">
      {/* Decorative Background Metro Rings */}
      <svg
        className="pointer-events-none absolute -top-20 -left-24 w-72 h-72 opacity-15 text-white"
        viewBox="0 0 200 200"
        fill="none"
      >
        <circle cx="100" cy="100" r="78" stroke="currentColor" strokeWidth="14" strokeDasharray="16 10" />
        <circle cx="100" cy="100" r="46" stroke="currentColor" strokeWidth="10" />
      </svg>

      {/* Main Mobile-First Container (Full Screen on Phone, Centered Card on Desktop) */}
      <div className="relative w-full h-full sm:h-auto sm:max-h-[92dvh] sm:max-w-[430px] sm:rounded-[32px] sm:overflow-hidden sm:shadow-2xl flex flex-col">
        {/* Teal Hero Top Header */}
        <div className="relative shrink-0 px-6 pt-5 pb-9 sm:pt-7 sm:pb-10 text-white overflow-hidden">
          {/* Top-Right Utility Pills (Install / Dark Mode / Close if opened as modal) */}
          <div className="relative z-10 flex items-center justify-between mb-4">
            <div className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-sm border border-white/20 px-2.5 py-1 rounded-full text-[11px] font-bold">
              <span>🚇</span>
              <span>Delhi-NCR Metro</span>
            </div>

            <div className="flex items-center gap-1.5">
              {canInstall && onInstallClick && (
                <button
                  type="button"
                  onClick={onInstallClick}
                  className="px-2.5 py-1 bg-white text-teal-800 rounded-full text-[11px] font-extrabold flex items-center gap-1 shadow-sm"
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
            {mode === 'login' ? (
              <h1 className="text-[22px] sm:text-2xl font-extrabold leading-[1.2] tracking-tight">
                Log In to plan{' '}
                <span className="text-teal-200">smart meetups</span>{' '}
                together.
              </h1>
            ) : (
              <h1 className="text-[22px] sm:text-2xl font-extrabold leading-[1.2] tracking-tight">
                Create Your Account{' '}
                <span className="text-teal-200">&amp; Plan Metro</span>{' '}
                Meetups
              </h1>
            )}
            <p className="text-[11.5px] text-teal-100/90 font-medium leading-snug pt-0.5">
              355 stations • En-route join routes • Saved trips
            </p>
          </div>

          {/* Decorative Tilted Phone Preview Peeking on Right (matches reference aesthetic) */}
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
                <span className="w-2 h-2 rounded-full bg-sky-500" />
                <div className="h-1.5 w-11 bg-slate-200 rounded" />
              </div>
              <div className="h-10 rounded-lg bg-teal-50 border border-teal-100 flex items-center justify-center">
                <Compass className="w-4 h-4 text-teal-600" />
              </div>
              <div className="h-2.5 w-full rounded bg-emerald-500/80" />
            </div>
          </div>
        </div>

        {/* Rounded-Top Bottom Sheet Card */}
        <div className="relative z-10 flex-1 min-h-0 -mt-5 bg-white dark:bg-slate-950 rounded-t-[30px] shadow-[0_-12px_40px_rgba(15,23,42,0.22)] flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto overscroll-contain px-6 pt-6 pb-8">
            <div className="text-center space-y-1 mb-5">
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {mode === 'login' ? 'Login' : 'Sign up'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'login' ? "Don't Have An Account? " : 'Already Have An Account? '}
                <button
                  type="button"
                  onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  className="font-bold text-teal-600 dark:text-teal-400 hover:underline"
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

            {showForgotInfo && (
              <div className="mb-4 p-3 rounded-2xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200 text-xs space-y-1">
                <div className="font-bold">Need a new password?</div>
                <p className="text-[11px] opacity-90">
                  Register with another email to start fresh anytime, or update your password from Profile once signed in.
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === 'register' && (
                <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-teal-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                  <User className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    autoFocus
                    className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-teal-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email address"
                  autoComplete="email"
                  autoFocus={mode === 'login'}
                  className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              {mode === 'register' && (
                <>
                  <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-teal-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                    <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Mobile number (optional)"
                      autoComplete="tel"
                      className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <StationSelect
                      stations={stations}
                      value={homeStationId}
                      onChange={setHomeStationId}
                      placeholder="Home Metro Station (optional)..."
                    />
                  </div>
                </>
              )}

              <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-teal-500 rounded-2xl px-3.5 py-2.5 transition-colors">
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
                <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-teal-500 rounded-2xl px-3.5 py-2.5 transition-colors">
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
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              )}

              {/* Remember Me + Forgot Password Row */}
              <div className="flex items-center justify-between pt-0.5 px-1 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Remember me</span>
                </label>

                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => setShowForgotInfo((v) => !v)}
                    className="font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>

              {/* Primary Pill CTA Button */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-full bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-teal-600/25 transition-all mt-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'login' ? 'Login' : 'Sign Up'}</span>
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
