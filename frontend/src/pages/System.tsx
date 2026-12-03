import React, { useEffect, useState, useRef, useCallback } from 'react';
import { api } from '../services/api';
import { HealthStatus, SystemTelemetry } from '../types';
import { LoadingState } from '../components/common/LoadingState';
import { ErrorState } from '../components/common/ErrorState';
import {
  Server,
  Cpu,
  Database,
  Layers,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Terminal,
  Activity,
  Code2,
} from 'lucide-react';

import { useBackend } from '../services/BackendContext';

export const System: React.FC = () => {
  const { baseUrl, setCustomBaseUrl, resetCustomBaseUrl, refreshKey, isOnline, isDemoMode } = useBackend();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [telemetryStale, setTelemetryStale] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [pingTimeMs, setPingTimeMs] = useState<number | null>(null);
  const [customUrlInput, setCustomUrlInput] = useState<string>(baseUrl);
  const [configSuccessMsg, setConfigSuccessMsg] = useState<string | null>(null);
  const pollingRef = useRef<boolean>(false);

  const formatUptime = (seconds: number | null | undefined) => {
    if (seconds == null) return 'N/A';
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    return `${m}m ${s}s`;
  };

  const fetchTelemetryOnly = useCallback(async () => {
    if (pollingRef.current || typeof api.getSystemTelemetry !== 'function' || isDemoMode) return;
    pollingRef.current = true;
    try {
      const t = await api.getSystemTelemetry();
      setTelemetry(t);
      setTelemetryStale(false);
    } catch {
      setTelemetryStale(true);
    } finally {
      pollingRef.current = false;
    }
  }, [isDemoMode]);

  const fetchHealth = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    const start = performance.now();
    try {
      const [data, tel] = await Promise.all([
        api.getHealth(),
        typeof api.getSystemTelemetry === 'function' && !isDemoMode
          ? api.getSystemTelemetry().catch(() => null)
          : Promise.resolve(null),
      ]);
      const end = performance.now();
      setHealth(data);
      if (tel) {
        setTelemetry(tel);
        setTelemetryStale(false);
      } else if (!isDemoMode) {
        setTelemetryStale(true);
      }
      setPingTimeMs(Math.round(end - start));
    } catch (err: any) {
      setError(err.message || 'FastAPI system health query failed.');
      setHealth(null);
      setTelemetryStale(true);
      setPingTimeMs(null);
    } finally {
      setIsLoading(false);
    }
  }, [isDemoMode]);

  useEffect(() => {
    fetchHealth();
    const resolved = typeof api?.getBaseUrl === 'function' ? api.getBaseUrl() : 'http://127.0.0.1:8000';
    setCustomUrlInput(resolved);

    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchTelemetryOnly();
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [refreshKey, fetchHealth, fetchTelemetryOnly]);

  const handleApplyCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrlInput.trim()) return;
    setCustomBaseUrl(customUrlInput.trim());
    setConfigSuccessMsg(`Active backend updated to: ${customUrlInput.trim()}`);
    setTimeout(() => setConfigSuccessMsg(null), 4000);
    fetchHealth();
  };

  const handleResetUrl = () => {
    resetCustomBaseUrl();
    const resolved = typeof api?.getBaseUrl === 'function' ? api.getBaseUrl() : 'http://127.0.0.1:8000';
    setCustomUrlInput(resolved);
    setConfigSuccessMsg(`Backend URL reset to default: ${resolved}`);
    setTimeout(() => setConfigSuccessMsg(null), 4000);
    fetchHealth();
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Page Header */}
      <div className="border-b border-border pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="font-mono text-xs uppercase tracking-widest text-accent font-semibold">
              05 // SYSTEM DIAGNOSTICS
            </span>
            <span className="text-muted font-mono text-xs">•</span>
            <span className="font-mono text-xs text-muted">ENVIRONMENT & RUNTIME</span>
          </div>
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-chrome">
            SYSTEM INFORMATION
          </h1>
          <p className="font-sans text-sm text-muted mt-2 max-w-2xl">
            Live health verification, runtime environment telemetry, and neural network parameter diagnostics.
          </p>
        </div>

        <button
          onClick={fetchHealth}
          disabled={isLoading}
          className="px-4 py-2 border border-border text-chrome hover:border-chrome text-xs font-mono uppercase tracking-wider flex items-center gap-2 self-start md:self-auto transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>QUERY ENDPOINT</span>
        </button>
      </div>

      {/* Dynamic Health Status Banner */}
      <div className="border-industrial bg-surface p-6">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            {isLoading ? (
              <div className="w-3 h-3 rounded-full bg-muted animate-pulse" />
            ) : health?.status === 'ready' ? (
              <div className="w-3 h-3 rounded-full bg-success animate-pulse" />
            ) : (
              <div className="w-3 h-3 rounded-full bg-critical" />
            )}
            <div>
              <span className="font-mono text-[10px] uppercase text-muted tracking-widest block">
                API HEALTH TELEMETRY
              </span>
              <h3 className="font-display text-lg font-bold uppercase text-chrome">
                {isLoading
                  ? 'PROBING BACKEND...'
                  : health?.status === 'ready'
                  ? 'FASTAPI BACKEND OPERATIONAL'
                  : 'BACKEND OFFLINE / UNINITIALIZED'}
              </h3>
            </div>
          </div>

          {pingTimeMs !== null && (
            <div className="hidden sm:flex items-center gap-2 font-mono text-xs text-muted border border-border px-3 py-1">
              <Activity className="w-3.5 h-3.5 text-success" />
              <span>LATENCY: {pingTimeMs} MS</span>
            </div>
          )}
        </div>

        {error ? (
          <div className="mt-4 p-4 border border-critical/50 bg-critical/10 text-critical font-mono text-xs flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 font-mono text-xs">
            <div className="p-3 bg-surface-elevated border border-border">
              <span className="text-[10px] text-muted uppercase block">MODEL LOADED</span>
              <span className={`text-sm font-bold ${health?.model_loaded ? 'text-success' : 'text-critical'}`}>
                {health?.model_loaded ? 'ONLINE (IN MEMORY)' : 'NOT LOADED'}
              </span>
            </div>

            <div className="p-3 bg-surface-elevated border border-border">
              <span className="text-[10px] text-muted uppercase block">MODEL VERSION</span>
              <span className="text-sm font-bold text-chrome">
                {health?.model_version || 'N/A'}
              </span>
            </div>

            <div className="p-3 bg-surface-elevated border border-border">
              <span className="text-[10px] text-muted uppercase block">DECISION THRESHOLD</span>
              <span className="text-sm font-bold text-chrome">
                {health?.threshold != null ? health.threshold : 'N/A'}
              </span>
            </div>

            <div className="p-3 bg-surface-elevated border border-border">
              <span className="text-[10px] text-muted uppercase block">COMPUTE DEVICE</span>
              <span className="text-sm font-bold text-chrome uppercase">
                {health?.device || 'N/A'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Live Host & Runtime Telemetry */}
      <div className="border-industrial bg-surface p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Activity className={`w-4 h-4 ${telemetryStale || !isOnline ? 'text-amber-400' : 'text-accent'}`} />
            <h3 className="font-display text-sm font-bold uppercase tracking-tight text-chrome">
              LIVE HOST TELEMETRY (5S POLL)
            </h3>
            {(telemetryStale || !isOnline) && telemetry && (
              <span className="px-2 py-0.5 text-[10px] font-mono border border-amber-500/60 bg-amber-500/10 text-amber-400 uppercase font-bold">
                STALE — DISCONNECTED
              </span>
            )}
          </div>
          <span className="font-mono text-[10px] uppercase border border-border px-2 py-0.5 text-muted">
            {telemetry
              ? telemetry.host_scope === 'remote_server'
                ? `REMOTE SERVER (${telemetry.environment.hostname})`
                : `LOCAL HOST (${telemetry.environment.hostname})`
              : 'SENSOR STANDBY'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono text-xs">
          <div className="p-3 bg-surface-elevated border border-border">
            <span className="text-[10px] text-muted uppercase block">CPU UTILIZATION</span>
            <span className="text-sm font-bold text-chrome">
              {telemetry?.cpu_percent != null ? `${telemetry.cpu_percent}%` : 'N/A'}
            </span>
            <span className="text-[10px] text-muted block mt-0.5">
              {telemetry?.cpu_count != null ? `${telemetry.cpu_count} logical cores` : 'Cores unknown'}
            </span>
          </div>

          <div className="p-3 bg-surface-elevated border border-border">
            <span className="text-[10px] text-muted uppercase block">RAM UTILIZATION</span>
            <span className="text-sm font-bold text-chrome">
              {telemetry?.ram_percent != null ? `${telemetry.ram_percent}%` : 'N/A'}
            </span>
            <span className="text-[10px] text-muted block mt-0.5">
              {telemetry?.ram_used_mb != null && telemetry?.ram_total_mb != null
                ? `${Math.round(telemetry.ram_used_mb)} / ${Math.round(telemetry.ram_total_mb)} MB`
                : 'Memory sensor N/A'}
            </span>
          </div>

          <div className="p-3 bg-surface-elevated border border-border">
            <span className="text-[10px] text-muted uppercase block">DISK UTILIZATION</span>
            <span className="text-sm font-bold text-chrome">
              {telemetry?.disk_percent != null ? `${telemetry.disk_percent}%` : 'N/A'}
            </span>
            <span className="text-[10px] text-muted block mt-0.5">
              {telemetry?.disk_used_gb != null && telemetry?.disk_total_gb != null
                ? `${telemetry.disk_used_gb} / ${telemetry.disk_total_gb} GB`
                : 'Disk sensor N/A'}
            </span>
          </div>

          <div className="p-3 bg-surface-elevated border border-border">
            <span className="text-[10px] text-muted uppercase block">UPTIME (OS / API)</span>
            <span className="text-sm font-bold text-chrome">
              {formatUptime(telemetry?.system_uptime_seconds)}
            </span>
            <span className="text-[10px] text-muted block mt-0.5">
              API: {formatUptime(telemetry?.process_uptime_seconds)}
            </span>
          </div>
        </div>

        {telemetry && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-[11px] text-muted pt-1">
            <div>
              OS: <span className="text-chrome">{telemetry.environment.os} {telemetry.environment.os_release} ({telemetry.environment.architecture})</span>
            </div>
            <div>
              RUNTIME: <span className="text-chrome">Python {telemetry.environment.python_version}</span>
            </div>
            <div>
              GPU: <span className="text-chrome">{telemetry.gpu.available ? `${telemetry.gpu.name} (${telemetry.gpu.device_count})` : 'None (CPU Mode)'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Active Backend Hosting & Telemetry Routing */}
      <div className="border-industrial bg-surface p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-chrome" />
            <h3 className="font-display text-sm font-bold uppercase tracking-tight text-chrome">
              BACKEND CONNECTIVITY & ENDPOINT CONFIGURATION
            </h3>
          </div>
          <span className="font-mono text-[10px] uppercase border border-border px-2 py-0.5 text-muted">
            NETWORK LAYER
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
          <div className="p-3 bg-surface-elevated border border-border space-y-2">
            <span className="text-[10px] text-muted uppercase block">RESOLVED TARGET BACKEND URL</span>
            <span className="text-chrome font-bold block break-all">
              {baseUrl || '(Same-origin /api — configure VITE_API_BASE_URL or override below)'}
            </span>
            <span className="text-[10px] text-muted block">
              Probing: <code>{baseUrl}/health</code> and <code>{baseUrl}/api/health</code>
            </span>
          </div>

          <div className="p-3 bg-surface-elevated border border-border space-y-2">
            <span className="text-[10px] text-muted uppercase block">BUILD-TIME VITE_API_BASE_URL</span>
            <span className="text-chrome font-bold block">
              {(import.meta.env.VITE_API_BASE_URL as string) || '(Not defined — using same-origin /api)'}
            </span>
            <span className="text-[10px] text-muted block">
              Client Mode: {import.meta.env.DEV ? 'Local Development' : 'Production Build'}
            </span>
          </div>
        </div>

        {configSuccessMsg && (
          <div className="p-2.5 bg-success/10 border border-success/40 text-success font-mono text-xs">
            {configSuccessMsg}
          </div>
        )}

        {/* Dynamic Backend URL Override Tool */}
        <form onSubmit={handleApplyCustomUrl} className="pt-2 flex flex-col sm:flex-row gap-2">
          <div className="flex-1 flex items-center border border-border bg-background px-3 py-2">
            <Terminal className="w-3.5 h-3.5 text-muted mr-2 shrink-0" />
            <input
              type="text"
              value={customUrlInput}
              onChange={(e) => setCustomUrlInput(e.target.value)}
              placeholder="https://your-backend-api.example.com"
              className="w-full bg-transparent text-chrome font-mono text-xs focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-accent hover:bg-accent-hover text-white font-mono text-xs uppercase font-semibold transition-colors shrink-0"
          >
            UPDATE BACKEND URL
          </button>
          <button
            type="button"
            onClick={handleResetUrl}
            className="px-4 py-2 border border-border text-chrome hover:border-chrome font-mono text-xs uppercase transition-colors shrink-0"
          >
            RESET
          </button>
        </form>
      </div>

      {/* Static Technical Architecture Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Core System Components */}
        <div className="border-industrial bg-surface p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-border">
            <Server className="w-4 h-4 text-chrome" />
            <h3 className="font-display text-sm font-bold uppercase tracking-tight text-chrome">
              APPLICATION & ARCHITECTURE
            </h3>
          </div>

          <div className="space-y-3 font-mono text-xs">
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">APPLICATION</span>
              <span className="text-chrome font-semibold">NØX — Neural Network Intrusion Detection</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">MODEL TYPE</span>
              <span className="text-chrome font-semibold">PyTorch Multilayer Perceptron (MLP)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">DETECTION MODE</span>
              <span className="text-chrome font-semibold">Offline dataset-based flow classification</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">BENCHMARK DATASET</span>
              <span className="text-chrome font-semibold">UNSW-NB15 (Raw network flows)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">BACKEND RUNTIME</span>
              <span className="text-chrome font-semibold">FastAPI (Python 3.13 / Uvicorn)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">EVENT STORAGE</span>
              <span className="text-chrome font-semibold">SQLite (Ephemeral on Render Free Tier)</span>
            </div>
            <div className="p-2.5 bg-background border border-border text-[11px] text-muted leading-relaxed">
              <span className="text-[#d97736] font-bold block uppercase">// PERSISTENCE ADVISORY</span>
              Render free tier uses an ephemeral filesystem. SQLite audit records persist during active sessions and reset upon redeployment or cold shutdown.
            </div>
          </div>
        </div>

        {/* Neural Network Hyperparameters & Structure */}
        <div className="border-industrial bg-surface p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-border">
            <Cpu className="w-4 h-4 text-accent" />
            <h3 className="font-display text-sm font-bold uppercase tracking-tight text-chrome">
              NEURAL NETWORK TOPOLOGY
            </h3>
          </div>

          <div className="space-y-3 font-mono text-xs">
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">INPUT DIMENSIONS</span>
              <span className="text-chrome font-semibold">192 encoded features (43 raw flows)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">LAYER ARCHITECTURE</span>
              <span className="text-chrome font-semibold">Linear(192→128) → Linear(128→64) → Linear(64→1)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">REGULARIZATION</span>
              <span className="text-chrome font-semibold">Dropout(0.3 / 0.2), ReLU, Early Stopping</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">TOTAL PARAMETERS</span>
              <span className="text-chrome font-semibold">33,025 trainable weights</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">LOSS FUNCTION</span>
              <span className="text-chrome font-semibold">Binary Cross Entropy with Logits (BCE)</span>
            </div>
            <div className="flex justify-between py-1 border-b border-border/50">
              <span className="text-muted">OPTIMIZER</span>
              <span className="text-chrome font-semibold">Adam (lr=0.001, batch_size=256)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Limitations of Benchmark-Based Intrusion Detection */}
      <section className="border-industrial bg-surface p-6">
        <div className="flex items-center gap-2 pb-3 border-b border-border mb-4">
          <AlertTriangle className="w-4 h-4 text-[#d97736]" />
          <h3 className="font-display text-sm font-bold uppercase tracking-tight text-chrome">
            BENCHMARK-BASED INTRUSION DETECTION LIMITATIONS
          </h3>
        </div>

        <div className="space-y-3 font-sans text-xs text-muted/90 leading-relaxed">
          <p>
            NØX is currently deployed as an academic mini-project designed for offline evaluation of simulated and recorded network traffic flows.
            Prospective users and evaluators should consider the inherent boundaries of benchmark ML in network security:
          </p>
          <ul className="list-disc list-inside space-y-1.5 pl-2 text-muted">
            <li>
              <strong>Dataset Distribution Shift:</strong> Real-world network protocols evolve continuously. Models trained on the UNSW-NB15 benchmark reflect network distributions specific to synthetic testbed environments.
            </li>
            <li>
              <strong>Offline Batch vs. Live Sniffing:</strong> NØX evaluates pre-aggregated network flow features (durations, packet counts, inter-arrival times). It does not perform inline kernel packet filtering or automated interface blocking.
            </li>
            <li>
              <strong>Adversarial Evasion:</strong> Malicious actors can fragment packets, alter flow intervals, or craft traffic specifically designed to fool neural feature spaces.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
};
