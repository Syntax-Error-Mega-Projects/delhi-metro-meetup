import React from 'react';
import { Download, Globe, Moon, Sun } from 'lucide-react';

export const LATEST_APK_URL =
  'https://github.com/Syntax-Error-Mega-Projects/delhi-metro-meetup/releases/latest/download/delhi-metro-meetup-debug.apk';

interface WebLandingPageProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogin: () => void;
  onSignUp: () => void;
  onUseWeb: () => void;
}

export const WebLandingPage: React.FC<WebLandingPageProps> = ({
  darkMode,
  onToggleDarkMode,
  onLogin,
  onSignUp,
  onUseWeb,
}) => {
  return (
    <div className="fixed inset-0 h-[100dvh] w-full bg-gradient-to-b from-violet-50 via-white to-slate-50 dark:from-[#2E1065]/60 dark:via-slate-950 dark:to-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Subtle Decorative Metro Rings matching Auth Theme */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -right-24 w-80 h-80 opacity-10 dark:opacity-15 text-[#6D28D9]"
        viewBox="0 0 200 200"
        fill="none"
      >
        <circle cx="100" cy="100" r="82" stroke="currentColor" strokeWidth="14" strokeDasharray="16 10" />
        <circle cx="100" cy="100" r="48" stroke="currentColor" strokeWidth="10" />
      </svg>
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-24 -left-24 w-72 h-72 opacity-10 dark:opacity-15 text-indigo-600"
        viewBox="0 0 200 200"
        fill="none"
      >
        <circle cx="100" cy="100" r="76" stroke="currentColor" strokeWidth="12" strokeDasharray="14 10" />
        <circle cx="100" cy="100" r="42" stroke="currentColor" strokeWidth="8" />
      </svg>

      {/* Top Navigation Bar (Clean brand + Log in + Download pill) */}
      <header className="relative z-10 h-14 px-4 sm:px-6 flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/80 backdrop-blur shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="./icons/icon-192.png"
            alt="Delhi-NCR Metro Meetup logo"
            className="w-8 h-8 rounded-xl shadow-sm shrink-0"
          />
          <span className="text-[15px] sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            Metro Meetup
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700 transition-colors"
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onLogin}
            className="px-2 py-1.5 text-xs sm:text-sm font-extrabold text-[#6D28D9] dark:text-violet-300 hover:underline whitespace-nowrap"
          >
            Log in
          </button>

          <a
            href={LATEST_APK_URL}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#6D28D9] via-[#5B21B6] to-[#4F46E5] hover:brightness-110 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm shadow-violet-600/25 transition-all whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </a>
        </div>
      </header>

      {/* Centered Hero Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-8">
        <div className="w-full max-w-sm text-center space-y-6">
          {/* Old Metro Shield Logo */}
          <div className="flex flex-col items-center gap-3">
            <img
              src="./icons/icon-512.png"
              alt="Delhi-NCR Metro Meetup"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-[26px] shadow-2xl shadow-violet-700/25 ring-4 ring-violet-500/15 dark:ring-violet-400/20"
            />
            <span className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Delhi-NCR Metro Meetup
            </span>
          </div>

          {/* Tagline with Signature Purple-Pink Gradient Accent */}
          <div className="space-y-2">
            <h1 className="text-[25px] sm:text-[28px] font-extrabold leading-[1.2] tracking-tight text-slate-900 dark:text-slate-100">
              Plan{' '}
              <span className="bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#EC4899] dark:from-violet-400 dark:via-fuchsia-400 dark:to-pink-400 bg-clip-text text-transparent">
                zero-U-turn meetups
              </span>{' '}
              with your close friends.
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 font-medium">
              360 stations • Join en-route • Real-time GPS &amp; DMRC fares
            </p>
          </div>

          {/* Primary Download APK CTA + Login/Signup + Use Web */}
          <div className="space-y-3.5 pt-1">
            <a
              href={LATEST_APK_URL}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#6D28D9] via-[#5B21B6] to-[#4F46E5] hover:brightness-110 active:scale-[0.99] text-white text-sm sm:text-[15px] font-extrabold inline-flex items-center justify-center gap-2 shadow-lg shadow-violet-700/30 transition-all"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download Metro Meetup APK</span>
            </a>

            <div className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 pt-0.5">
              <button
                type="button"
                onClick={onLogin}
                className="text-[#6D28D9] dark:text-violet-400 font-extrabold hover:underline"
              >
                Log In
              </button>
              <span className="mx-1.5">or</span>
              <button
                type="button"
                onClick={onSignUp}
                className="text-[#6D28D9] dark:text-violet-400 font-extrabold hover:underline"
              >
                Sign Up
              </button>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={onUseWeb}
                className="w-full py-3 px-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 hover:border-[#6D28D9] dark:hover:border-violet-500 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all"
              >
                <Globe className="w-4 h-4 text-[#6D28D9] dark:text-violet-400 shrink-0" />
                <span>
                  Don&apos;t want to register?{' '}
                  <span className="text-[#6D28D9] dark:text-violet-400 font-extrabold underline decoration-violet-400/50 underline-offset-2">
                    Use Web
                  </span>
                </span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
