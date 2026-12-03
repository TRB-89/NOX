import React, { useState, useEffect } from 'react';
import { Menu, Terminal, RefreshCw, Server, Play, ZapOff } from 'lucide-react';
import { useBackend } from '../../services/BackendContext';
import { ConnectBackendModal } from '../common/ConnectBackendModal';

interface HeaderProps {
  title: string;
  subtitle?: string;
  onOpenMobileNav: () => void;
}

export const Header: React.FC<HeaderProps> = ({ title, subtitle, onOpenMobileNav }) => {
  const [timeStr, setTimeStr] = useState<string>('');
  const {
    health,
    isOnline,
    isLocalEngine,
    isChecking,
    isColdStarting,
    isDemoMode,
    setDemoMode,
    coldStartAttempt,
    baseUrl,
    isConnectModalOpen,
    setIsConnectModalOpen,
    checkHealth,
    wakeUpBackend,
  } = useBackend();

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(
        now.toLocaleDateString('en-GB', {
          timeZone: 'UTC',
          year: 'numeric',
          month: 'short',
          day: '2-digit',
        }) +
          ' ' +
          now.toLocaleTimeString('en-GB', {
            timeZone: 'UTC',
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }) +
          ' UTC'
      );
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-30 w-full bg-background/90 backdrop-blur-md border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button
            onClick={onOpenMobileNav}
            className="lg:hidden p-2 border border-border text-muted hover:text-chrome hover:border-chrome"
            aria-label="Open mobile navigation"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg font-bold tracking-tight text-chrome uppercase">
                {title}
              </h2>
              <span className="hidden sm:inline-block px-1.5 py-0.5 text-[9px] font-mono border border-border text-muted uppercase">
                NØX-OPS
              </span>
              {isDemoMode && (
                <span className="px-2 py-0.5 text-[9px] font-mono border border-amber-500/60 bg-amber-500/10 text-amber-400 uppercase font-bold tracking-wider">
                  DEMO MODE
                </span>
              )}
            </div>
            {subtitle && (
              <p className="font-mono text-xs text-muted mt-0.5 hidden md:block">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          {/* Explicit Demo Mode Toggle Button */}
          <button
            onClick={() => setDemoMode(!isDemoMode)}
            className={`flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-xs transition-colors cursor-pointer ${
              isDemoMode
                ? 'border-amber-500 text-amber-400 bg-amber-500/10 hover:bg-amber-500/20'
                : 'border-border text-muted hover:text-chrome hover:border-chrome bg-surface'
            }`}
            title={isDemoMode ? 'Exit Demo Mode and reconnect to live backend' : 'Run offline synthetic benchmark demo'}
          >
            {isDemoMode ? <ZapOff className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-accent" />}
            <span className="text-[11px] font-semibold uppercase hidden md:inline">
              {isDemoMode ? 'EXIT DEMO' : 'DEMO MODE'}
            </span>
          </button>

          {/* Backend Connection Indicator & Trigger */}
          <button
            onClick={() => (isOnline && !isDemoMode ? checkHealth(true) : setIsConnectModalOpen(true))}
            disabled={isChecking || isColdStarting}
            className="flex items-center gap-2 border border-border px-2.5 py-1.5 bg-surface font-mono text-xs hover:border-chrome transition-colors cursor-pointer disabled:opacity-50"
            title={
              isDemoMode
                ? 'Synthetic benchmark fixture mode active'
                : isOnline
                ? 'Backend connected and operational (click to re-verify)'
                : isColdStarting
                ? `Waking up backend (attempt ${coldStartAttempt}/5)...`
                : 'Backend offline. Click to configure or test connection.'
            }
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isDemoMode
                  ? 'bg-amber-400'
                  : isChecking || isColdStarting
                  ? 'bg-accent animate-ping'
                  : isOnline
                  ? 'bg-success animate-pulse'
                  : 'bg-critical'
              }`}
            />
            <span className="text-[11px] text-chrome font-semibold uppercase hidden sm:inline">
              {isDemoMode
                ? 'DEMO MODE'
                : isColdStarting
                ? `WAKING UP (${coldStartAttempt}/5)`
                : isChecking
                ? 'PROBING...'
                : isOnline
                ? isLocalEngine
                  ? 'LOCAL ENGINE CONNECTED'
                  : 'REMOTE ENGINE CONNECTED'
                : 'ENGINE OFFLINE'}
            </span>
          </button>

          {/* Real-time System Clock */}
          <div className="flex items-center gap-2 font-mono text-xs text-chrome border border-border px-3 py-1.5 bg-surface">
            <Terminal className="w-3.5 h-3.5 text-accent" />
            <span className="tracking-widest">{timeStr}</span>
          </div>
        </div>
      </header>

      {/* Explicit DEMO MODE Active Banner */}
      {isDemoMode && (
        <div className="bg-amber-500/10 border-b border-amber-500/30 px-6 py-2.5 font-mono text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-400 font-medium">
            <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
            <span>
              [DEMO MODE ACTIVE] Telemetry and inference are driven by synthetic UNSW-NB15 benchmark test fixtures. Live backend requests are paused.
            </span>
          </div>
          <button
            onClick={() => setDemoMode(false)}
            className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-bold uppercase tracking-wider transition-colors shrink-0 cursor-pointer"
          >
            RETURN TO LIVE BACKEND
          </button>
        </div>
      )}

      {/* Backend Offline / Render Cold Start Telemetry Banner (Never shown in Demo Mode) */}
      {!isDemoMode && health && !isOnline && (
        <div className="bg-critical/10 border-b border-critical/30 px-6 py-2.5 font-mono text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-critical font-medium">
            <span className="w-2 h-2 rounded-full bg-critical animate-ping shrink-0" />
            <span className="text-xs">
              {isColdStarting ? (
                <>
                  [WAKING UP BACKEND] Neural engine is spinning up on Render Free Tier (attempt {coldStartAttempt}/5, ~60s boot time). Telemetry will auto-sync upon ready...
                </>
              ) : (
                <>
                  [BACKEND OFFLINE] Neural inference server unreachable. Target: <code className="text-chrome font-bold underline">{baseUrl}</code>
                </>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsConnectModalOpen(true)}
              className="px-2.5 py-1 bg-accent hover:bg-accent-hover text-white text-[11px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Server className="w-3 h-3" />
              <span>CONNECT BACKEND</span>
            </button>
            <button
              onClick={() => setDemoMode(true)}
              className="px-2.5 py-1 border border-amber-500 text-amber-400 hover:bg-amber-500/10 text-[11px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              title="Preview UI features with offline UNSW-NB15 benchmark data"
            >
              <Play className="w-3 h-3" />
              <span>TEST IN DEMO MODE</span>
            </button>
            <button
              onClick={() => wakeUpBackend()}
              disabled={isChecking || isColdStarting}
              className="text-chrome hover:text-white uppercase font-bold tracking-wider text-[11px] underline flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isChecking || isColdStarting ? 'animate-spin' : ''}`} />
              <span>
                {isColdStarting
                  ? `SPINNING UP (${coldStartAttempt}/5)...`
                  : isChecking
                  ? 'PROBING...'
                  : 'WAKE UP'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Backend Configuration & Vercel Connect Modal */}
      <ConnectBackendModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
      />
    </>
  );
};
