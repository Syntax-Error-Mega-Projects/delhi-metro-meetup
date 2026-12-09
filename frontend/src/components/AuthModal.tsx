import React, { useEffect, useState } from 'react';
import { AuthResponse, OtpRequestResponse, Station } from '../types';
import * as api from '../services/api';
import { StationSelect } from './StationSelect';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  Phone,
  ShieldCheck,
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
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [step, setStep] = useState<'details' | 'otp'>('details');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [homeStationId, setHomeStationId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Dual Email + Mobile OTP Challenge State
  const [otpChallenge, setOtpChallenge] = useState<OtpRequestResponse | null>(null);
  const [emailOtp, setEmailOtp] = useState('');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const switchMode = (next: 'login' | 'register' | 'forgot') => {
    setMode(next);
    setStep('details');
    setOtpChallenge(null);
    setEmailOtp('');
    setPhoneOtp('');
    setResendCooldown(0);
    setError(null);
  };

  const requestDualOtp = async (purpose: 'register' | 'reset_password') => {
    const res = await api.requestAuthOtp({
      purpose,
      email: email.trim(),
      phone: phone.trim(),
    });
    setOtpChallenge(res);
    setEmailOtp('');
    setPhoneOtp('');
    setStep('otp');
    setResendCooldown(30);
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await requestDualOtp(mode === 'forgot' ? 'reset_password' : 'register');
    } catch (err: any) {
      setError(err?.message || 'Could not resend OTPs. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'login') {
      if (!email.trim() || !password) {
        setError('Please enter both email and password.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await api.loginUser({ email: email.trim(), password }, rememberMe);
        onSuccess(res);
      } catch (err: any) {
        setError(err?.message || 'Authentication failed. Please try again.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      if (step === 'details') {
        if (!name.trim()) {
          setError('Please enter your full name.');
          return;
        }
        if (!email.trim()) {
          setError('Please enter your email address.');
          return;
        }
        const phoneDigits = phone.replace(/\D/g, '');
        if (phoneDigits.length < 10 || phoneDigits.length > 15) {
          setError('Please enter a valid 10-digit mobile number for OTP verification.');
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

        setSubmitting(true);
        try {
          await requestDualOtp('register');
        } catch (err: any) {
          setError(err?.message || 'Could not initiate Email & Mobile OTP verification.');
        } finally {
          setSubmitting(false);
        }
        return;
      }

      // Register Step 2: Verify both Email OTP & Mobile OTP before creating account
      if (!otpChallenge) {
        setError('OTP session expired. Please request new codes.');
        setStep('details');
        return;
      }
      if (!/^\d{6}$/.test(emailOtp.trim()) || !/^\d{6}$/.test(phoneOtp.trim())) {
        setError('Please enter valid 6-digit OTPs for both Email and Mobile Number.');
        return;
      }

      setSubmitting(true);
      try {
        const verifyRes = await api.verifyAuthOtp({
          challenge_id: otpChallenge.challenge_id,
          email_otp: emailOtp.trim(),
          phone_otp: phoneOtp.trim(),
        });
        const authRes = await api.registerUser(
          {
            name: name.trim(),
            email: verifyRes.email,
            phone: verifyRes.phone,
            password,
            home_station_id: homeStationId,
            verification_token: verifyRes.verification_token,
          },
          rememberMe
        );
        onSuccess(authRes);
      } catch (err: any) {
        setError(err?.message || 'OTP verification failed. Please check both codes.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Forgot Password Mode
    if (step === 'details') {
      if (!email.trim()) {
        setError('Please enter your registered email address.');
        return;
      }
      const phoneDigits = phone.replace(/\D/g, '');
      if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        setError('Please enter your registered 10-digit mobile number.');
        return;
      }
      setSubmitting(true);
      try {
        await requestDualOtp('reset_password');
      } catch (err: any) {
        setError(err?.message || 'Could not send recovery OTPs.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!otpChallenge) {
      setError('OTP session expired. Please request new codes.');
      setStep('details');
      return;
    }
    if (!/^\d{6}$/.test(emailOtp.trim()) || !/^\d{6}$/.test(phoneOtp.trim())) {
      setError('Please enter both 6-digit Email OTP and Mobile OTP.');
      return;
    }
    if (password.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const verifyRes = await api.verifyAuthOtp({
        challenge_id: otpChallenge.challenge_id,
        email_otp: emailOtp.trim(),
        phone_otp: phoneOtp.trim(),
      });
      const authRes = await api.resetPasswordWithOtp(
        {
          email: verifyRes.email,
          phone: verifyRes.phone,
          new_password: password,
          verification_token: verifyRes.verification_token,
        },
        rememberMe
      );
      onSuccess(authRes);
    } catch (err: any) {
      setError(err?.message || 'Could not reset password. Please check both OTPs.');
    } finally {
      setSubmitting(false);
    }
  };

  const heroHeading = () => {
    if (mode === 'forgot') {
      return (
        <h1 className="text-[22px] sm:text-2xl font-extrabold leading-[1.2] tracking-tight">
          Verify &amp; Reset{' '}
          <span className="text-violet-200">Your Account</span>{' '}
          Securely.
        </h1>
      );
    }
    if (mode === 'register') {
      return (
        <h1 className="text-[22px] sm:text-2xl font-extrabold leading-[1.2] tracking-tight">
          Create Your Account{' '}
          <span className="text-violet-200">&amp; Plan Metro</span>{' '}
          Meetups
        </h1>
      );
    }
    return (
      <h1 className="text-[22px] sm:text-2xl font-extrabold leading-[1.2] tracking-tight">
        Log In to plan{' '}
        <span className="text-violet-200">smart meetups</span>{' '}
        together.
      </h1>
    );
  };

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
            <div className="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-sm border border-white/20 px-2.5 py-1 rounded-full text-[11px] font-bold">
              <span>🚇</span>
              <span>Delhi-NCR Metro</span>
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
            {heroHeading()}
            <p className="text-[11.5px] text-violet-100/90 font-medium leading-snug pt-0.5">
              355 stations • En-route join routes • OTP protected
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
          <div className="flex-1 overflow-y-auto overscroll-contain px-6 pt-6 pb-8">
            <div className="text-center space-y-1 mb-5">
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
                {mode === 'login'
                  ? 'Login'
                  : mode === 'forgot'
                  ? step === 'otp'
                    ? 'Verify OTP'
                    : 'Reset Password'
                  : step === 'otp'
                  ? 'Verify Email & Mobile'
                  : 'Sign up'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'login'
                  ? "Don't Have An Account? "
                  : mode === 'forgot'
                  ? 'Remembered your password? '
                  : 'Already Have An Account? '}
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
              {/* STEP 1 FORMS (Login / Register Details / Forgot Details) */}
              {step === 'details' && (
                <>
                  {mode === 'register' && (
                    <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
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

                  <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                    <Mail className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email address"
                      autoComplete="email"
                      autoFocus={mode !== 'register'}
                      className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>

                  {(mode === 'register' || mode === 'forgot') && (
                    <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Enter 10-digit mobile number"
                        autoComplete="tel"
                        className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  )}

                  {mode === 'register' && (
                    <div>
                      <StationSelect
                        stations={stations}
                        value={homeStationId}
                        onChange={setHomeStationId}
                        placeholder="Home Metro Station (optional)..."
                      />
                    </div>
                  )}

                  {mode !== 'forgot' && (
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
                  )}

                  {mode === 'register' && (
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
                  )}

                  {mode !== 'forgot' && (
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

                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                        >
                          Forgot Password?
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* STEP 2 OTP VERIFICATION SCREEN (Register & Forgot Password) */}
              {step === 'otp' && otpChallenge && (
                <div className="space-y-3">
                  {/* Target Contact Summary + Edit Button */}
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100 truncate">
                        <ShieldCheck className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                        <span className="truncate">{otpChallenge.masked_email}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-5 truncate">
                        Mobile: {otpChallenge.masked_phone}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('details');
                        setError(null);
                      }}
                      className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </div>

                  {/* Honest Gateway / Delivery Info Banner */}
                  <div className="p-3 rounded-2xl bg-violet-50 dark:bg-violet-950/50 border border-violet-200 dark:border-violet-800 text-violet-900 dark:text-violet-200 text-xs space-y-2">
                    <div className="flex items-start gap-1.5 leading-snug">
                      <CheckCircle2 className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
                      <span>{otpChallenge.delivery_note}</span>
                    </div>
                    {(otpChallenge.preview_email_otp || otpChallenge.preview_phone_otp) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {otpChallenge.preview_email_otp && (
                          <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-700 text-[11px] font-mono font-bold text-violet-700 dark:text-violet-300">
                            Email OTP: {otpChallenge.preview_email_otp}
                          </span>
                        )}
                        {otpChallenge.preview_phone_otp && (
                          <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-700 text-[11px] font-mono font-bold text-violet-700 dark:text-violet-300">
                            Mobile OTP: {otpChallenge.preview_phone_otp}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 6-Digit Email OTP Input */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 px-1">
                      Email OTP (6 digits)
                    </label>
                    <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                      <Mail className="w-4 h-4 text-violet-500 shrink-0" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={emailOtp}
                        onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Enter 6-digit Email OTP"
                        autoFocus
                        className="w-full bg-transparent text-sm font-mono font-bold tracking-[0.25em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:font-sans placeholder:font-medium placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* 6-Digit Mobile OTP Input */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 px-1">
                      Mobile Number OTP (6 digits)
                    </label>
                    <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                      <Phone className="w-4 h-4 text-violet-500 shrink-0" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={phoneOtp}
                        onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Enter 6-digit Mobile OTP"
                        className="w-full bg-transparent text-sm font-mono font-bold tracking-[0.25em] text-slate-900 dark:text-slate-100 placeholder:tracking-normal placeholder:font-sans placeholder:font-medium placeholder:text-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  {mode === 'forgot' && (
                    <>
                      <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                        <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="New password (min 6 chars)"
                          autoComplete="new-password"
                          className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <div className="flex items-center gap-2.5 bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 focus-within:border-violet-500 rounded-2xl px-3.5 py-2.5 transition-colors">
                        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Confirm new password"
                          autoComplete="new-password"
                          className="w-full bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </>
                  )}

                  <div className="flex items-center justify-between px-1 text-xs">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      OTPs valid for 10 min
                    </span>
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={resendCooldown > 0 || submitting}
                      className="font-bold text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                    >
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTPs'}
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Pill CTA Button */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-violet-600/25 transition-all mt-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {mode === 'login'
                    ? 'Login'
                    : mode === 'register'
                    ? step === 'details'
                      ? 'Send Email & Mobile OTP'
                      : 'Verify & Create Account'
                    : step === 'details'
                    ? 'Send Recovery OTPs'
                    : 'Verify OTPs & Reset Password'}
                </span>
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
