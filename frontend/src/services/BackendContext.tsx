import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { api } from './api';
import { HealthStatus } from '../types';

export interface BackendContextValue {
  health: HealthStatus | null;
  isOnline: boolean;
  isLocalEngine: boolean;
  isChecking: boolean;
  isColdStarting: boolean;
  isDemoMode: boolean;
  coldStartAttempt: number;
  lastChecked: Date | null;
  error: string | null;
  baseUrl: string;
  refreshKey: number;
  isConnectModalOpen: boolean;
  setIsConnectModalOpen: (open: boolean) => void;
  checkHealth: (force?: boolean) => Promise<boolean>;
  wakeUpBackend: () => Promise<boolean>;
  retryConnection: () => Promise<boolean>;
  setDemoMode: (enabled: boolean) => void;
  triggerRefresh: () => void;
  setCustomBaseUrl: (url: string) => void;
  resetCustomBaseUrl: () => void;
}

const BackendContext = createContext<BackendContextValue | undefined>(undefined);

export const BackendProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [isColdStarting, setIsColdStarting] = useState<boolean>(false);
  const [isDemoMode, setIsDemoModeState] = useState<boolean>(() =>
    typeof api?.isDemoMode === 'function' ? api.isDemoMode() : false
  );
  const [coldStartAttempt, setColdStartAttempt] = useState<number>(0);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [baseUrl, setBaseUrlState] = useState<string>(() =>
    typeof api?.getBaseUrl === 'function' ? api.getBaseUrl() : 'http://127.0.0.1:8000'
  );
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState<boolean>(false);

  // Guard against concurrent check execution & stale closures
  const inProgressRef = useRef<boolean>(false);
  const coldStartTimerRef = useRef<NodeJS.Timeout | null>(null);
  const backoffTimerRef = useRef<NodeJS.Timeout | null>(null);
  const backoffAttemptRef = useRef<number>(0);
  const isColdStartingRef = useRef<boolean>(isColdStarting);
  const isDemoModeRef = useRef<boolean>(isDemoMode);

  useEffect(() => {
    isColdStartingRef.current = isColdStarting;
  }, [isColdStarting]);

  useEffect(() => {
    isDemoModeRef.current = isDemoMode;
  }, [isDemoMode]);

  const triggerRefresh = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
  }, []);

  /**
   * Health probe:
   * Declares online if status is 'ready' and model_loaded is true.
   */
  const checkHealth = useCallback(async (_force: boolean = false): Promise<boolean> => {
    if (inProgressRef.current) return false;
    inProgressRef.current = true;
    setIsChecking(true);

    try {
      const data = await api.getHealth(10000);
      setHealth(data);
      setLastChecked(new Date());
      setError(null);

      const ready = data.status === 'ready' && data.model_loaded === true;
      if (ready) {
        setIsColdStarting(false);
        setColdStartAttempt(0);
        backoffAttemptRef.current = 0;
        if (backoffTimerRef.current) {
          clearTimeout(backoffTimerRef.current);
          backoffTimerRef.current = null;
        }
      }
      return ready;
    } catch (err: any) {
      setHealth({
        status: 'error',
        model_loaded: false,
        model_version: 'Offline',
        threshold: null,
        device: null,
      });
      setLastChecked(new Date());
      setError(err.message || 'FastAPI backend is offline or unreachable.');

      // Lightweight bounded exponential backoff (2s, 4s, 8s, 16s) when not in demo/manual wake-up
      if (!isDemoModeRef.current && !isColdStartingRef.current && backoffAttemptRef.current < 4) {
        const delayMs = Math.min(2000 * Math.pow(2, backoffAttemptRef.current), 16000);
        backoffAttemptRef.current += 1;
        if (backoffTimerRef.current) clearTimeout(backoffTimerRef.current);
        backoffTimerRef.current = setTimeout(() => {
          if (!isDemoModeRef.current && !isColdStartingRef.current) {
            checkHealth();
          }
        }, delayMs);
      }
      return false;
    } finally {
      setIsChecking(false);
      inProgressRef.current = false;
    }
  }, []);

  const setDemoMode = useCallback((enabled: boolean) => {
    api.setDemoMode(enabled);
    setIsDemoModeState(enabled);
    if (enabled) {
      setError(null);
      setIsColdStarting(false);
    }
    // Probe health & refresh UI
    checkHealth(true).then(() => {
      triggerRefresh();
    });
  }, [checkHealth, triggerRefresh]);

  /**
   * Controlled Cold-Start Wake Up Loop:
   * Probes backend with up to 5 gentle attempts (spaced by 8 seconds, ~40s max).
   */
  const wakeUpBackend = useCallback(async (): Promise<boolean> => {
    if (coldStartTimerRef.current) {
      clearTimeout(coldStartTimerRef.current);
      coldStartTimerRef.current = null;
    }

    setIsColdStarting(true);
    setColdStartAttempt(1);

    const immediateSuccess = await checkHealth(true);
    if (immediateSuccess) {
      setIsColdStarting(false);
      setColdStartAttempt(0);
      triggerRefresh();
      return true;
    }

    const MAX_ATTEMPTS = 5;
    let currentAttempt = 1;

    return new Promise<boolean>((resolve) => {
      const pollNext = () => {
        coldStartTimerRef.current = setTimeout(async () => {
          currentAttempt++;
          setColdStartAttempt(currentAttempt);

          const success = await checkHealth(true);
          if (success) {
            setIsColdStarting(false);
            setColdStartAttempt(0);
            triggerRefresh();
            resolve(true);
            return;
          }

          if (currentAttempt < MAX_ATTEMPTS) {
            pollNext();
          } else {
            setIsColdStarting(false);
            setColdStartAttempt(0);
            resolve(false);
          }
        }, 8000);
      };

      pollNext();
    });
  }, [checkHealth, triggerRefresh]);

  const retryConnection = useCallback(async (): Promise<boolean> => {
    const isReady = await checkHealth(true);
    if (isReady) {
      triggerRefresh();
      return true;
    }
    return wakeUpBackend();
  }, [checkHealth, triggerRefresh, wakeUpBackend]);

  const setCustomBaseUrl = useCallback((url: string) => {
    api.setBaseUrl(url);
    setBaseUrlState(api.getBaseUrl());
    checkHealth(true);
  }, [checkHealth]);

  const resetCustomBaseUrl = useCallback(() => {
    api.resetBaseUrl();
    setBaseUrlState(api.getBaseUrl());
    checkHealth(true);
  }, [checkHealth]);

  useEffect(() => {
    checkHealth();

    const interval = setInterval(() => {
      if (!isColdStartingRef.current && !isDemoModeRef.current) {
        checkHealth();
      }
    }, 30000);

    return () => {
      clearInterval(interval);
      if (coldStartTimerRef.current) {
        clearTimeout(coldStartTimerRef.current);
      }
      if (backoffTimerRef.current) {
        clearTimeout(backoffTimerRef.current);
      }
    };
  }, [checkHealth]);

  const isOnline = Boolean(
    (health?.status === 'ready' && health?.model_loaded === true) || isDemoMode
  );
  const isLocalEngine =
    typeof api?.isLocalhost === 'function'
      ? api.isLocalhost()
      : baseUrl.includes('127.0.0.1') || baseUrl.includes('localhost') || baseUrl.includes('[::1]');

  const value: BackendContextValue = {
    health,
    isOnline,
    isLocalEngine,
    isChecking,
    isColdStarting,
    isDemoMode,
    coldStartAttempt,
    lastChecked,
    error,
    baseUrl,
    refreshKey,
    isConnectModalOpen,
    setIsConnectModalOpen,
    checkHealth,
    wakeUpBackend,
    retryConnection,
    setDemoMode,
    triggerRefresh,
    setCustomBaseUrl,
    resetCustomBaseUrl,
  };

  return <BackendContext.Provider value={value}>{children}</BackendContext.Provider>;
};

export const useBackend = (): BackendContextValue => {
  const context = useContext(BackendContext);
  if (!context) {
    return {
      health: null,
      isOnline: false,
      isLocalEngine: false,
      isChecking: false,
      isColdStarting: false,
      isDemoMode: false,
      coldStartAttempt: 0,
      lastChecked: null,
      error: 'BackendProvider not mounted',
      baseUrl: typeof api?.getBaseUrl === 'function' ? api.getBaseUrl() : 'http://127.0.0.1:8000',
      refreshKey: 0,
      isConnectModalOpen: false,
      setIsConnectModalOpen: () => {},
      checkHealth: async () => false,
      wakeUpBackend: async () => false,
      retryConnection: async () => false,
      setDemoMode: () => {},
      triggerRefresh: () => {},
      setCustomBaseUrl: () => {},
      resetCustomBaseUrl: () => {},
    };
  }
  return context;
};
