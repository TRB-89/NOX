import {
  HealthStatus,
  ResurrectionHealthStatus,
  TelemetryStats,
  DetectionResult,
  CSVUploadResponse,
  DetectionEvent,
  FlowRecord,
  SystemTelemetry,
} from '../types';

/**
 * Standard UNSW-NB15 Benchmark Demo Fixtures.
 * ONLY served when DEMO mode is explicitly selected by the user.
 * Never silently substituted during unexpected backend outages.
 */
export const DEMO_FIXTURES = {
  health: {
    status: 'ready' as const,
    model_loaded: true,
    model_version: 'NØX-MLP-v1 [DEMO BENCHMARK]',
    threshold: 0.5,
    device: 'cpu (synthetic)',
    is_demo: true,
  },
  stats: {
    total_records_analyzed: 1248,
    predicted_normal_count: 784,
    predicted_malicious_count: 464,
    attack_percentage: 37.18,
    severity_distribution: {
      Normal: 784,
      Low: 96,
      Medium: 218,
      High: 150,
    },
    most_recent_detection_timestamp: new Date().toISOString(),
  },
  history: [
    {
      id: 101,
      timestamp: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
      prediction: 'Potential Attack',
      class_id: 1,
      attack_score: 0.9412,
      threshold: 0.5,
      severity: 'High' as const,
      model_version: 'NØX-MLP-v1',
      source_type: 'demo',
    },
    {
      id: 102,
      timestamp: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
      prediction: 'Normal Traffic',
      class_id: 0,
      attack_score: 0.0421,
      threshold: 0.5,
      severity: 'Normal' as const,
      model_version: 'NØX-MLP-v1',
      source_type: 'demo',
    },
    {
      id: 103,
      timestamp: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
      prediction: 'Potential Attack',
      class_id: 1,
      attack_score: 0.7285,
      threshold: 0.5,
      severity: 'Medium' as const,
      model_version: 'NØX-MLP-v1',
      source_type: 'demo',
    },
    {
      id: 104,
      timestamp: new Date(Date.now() - 1000 * 60 * 22).toISOString(),
      prediction: 'Potential Attack',
      class_id: 1,
      attack_score: 0.582,
      threshold: 0.5,
      severity: 'Low' as const,
      model_version: 'NØX-MLP-v1',
      source_type: 'demo',
    },
    {
      id: 105,
      timestamp: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
      prediction: 'Normal Traffic',
      class_id: 0,
      attack_score: 0.119,
      threshold: 0.5,
      severity: 'Normal' as const,
      model_version: 'NØX-MLP-v1',
      source_type: 'demo',
    },
  ] as DetectionEvent[],
  sampleResult: {
    prediction: 'Potential Attack',
    class_id: 1,
    attack_score: 0.9142,
    threshold: 0.5,
    severity: 'High' as const,
    model: 'NØX-MLP-v1 [DEMO]',
    timestamp: new Date().toISOString(),
  } as DetectionResult,
  csvUpload: {
    status: 'success',
    total_records_analyzed: 100,
    normal_traffic_count: 55,
    potential_attack_count: 45,
    attack_percentage: 45.0,
    severity_distribution: {
      Normal: 55,
      Low: 10,
      Medium: 15,
      High: 20,
    },
    preview_limit: 5,
    preview_predictions: [
      {
        prediction: 'Potential Attack',
        class_id: 1,
        attack_score: 0.9234,
        threshold: 0.5,
        severity: 'High' as const,
        model: 'NØX-MLP-v1',
        timestamp: new Date().toISOString(),
      },
      {
        prediction: 'Normal Traffic',
        class_id: 0,
        attack_score: 0.0812,
        threshold: 0.5,
        severity: 'Normal' as const,
        model: 'NØX-MLP-v1',
        timestamp: new Date().toISOString(),
      },
    ],
  } as CSVUploadResponse,
};

/**
 * Resolves the NØX backend API Base URL based on environment variables and client location.
 */
export function resolveApiBaseUrl(): string {
  // 1. Check runtime localStorage override (allows dynamic re-targeting via UI modal)
  if (typeof window !== 'undefined') {
    try {
      const override = localStorage.getItem('nox_api_base_url');
      if (override && override.trim()) {
        return sanitizeUrl(override.trim());
      }
    } catch {
      // LocalStorage access restricted in sandboxed iframe
    }
  }

  // 2. Read Vite environment variable (never contains secrets)
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  const isDev = import.meta.env.DEV;
  const isLocalClient =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]');
  const isCloudHost = typeof window !== 'undefined' && !isLocalClient;

  if (envUrl) {
    const cleaned = sanitizeUrl(envUrl);
    const isEnvLocal =
      cleaned.includes('localhost') ||
      cleaned.includes('127.0.0.1') ||
      cleaned.includes('[::1]');

    // Guard: If deployed on a public cloud (e.g. *.vercel.app), localhost is unreachable
    if (isCloudHost && isEnvLocal) {
      console.warn(
        `[NØX Configuration Warning] VITE_API_BASE_URL points to local address "${cleaned}", which cannot be reached from cloud deployment. Falling back to same-origin relative /api.`
      );
      return '';
    }
    return cleaned;
  }

  // 3. Fallbacks when VITE_API_BASE_URL is not set:
  if (isCloudHost) {
    return '';
  }

  // Local development / local production preview default to port 8000
  return 'http://127.0.0.1:8000';
}

/**
 * Resolves Resurrection AI Orchestration API URL.
 */
export function resolveResurrectionApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const override = localStorage.getItem('resurrection_api_base_url');
      if (override && override.trim()) {
        return sanitizeUrl(override.trim());
      }
    } catch {
      // Ignored
    }
  }
  const envUrl = (import.meta.env.VITE_RESURRECTION_API_URL as string | undefined)?.trim();
  if (envUrl) return sanitizeUrl(envUrl);
  return 'http://127.0.0.1:8001';
}

function sanitizeUrl(url: string): string {
  let cleaned = url.replace(/['"]+/g, '').trim().replace(/\/+$/, '');
  if (cleaned.endsWith('/api')) {
    cleaned = cleaned.slice(0, -4);
  }
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    cleaned.startsWith('http://') &&
    !cleaned.includes('localhost') &&
    !cleaned.includes('127.0.0.1')
  ) {
    cleaned = cleaned.replace(/^http:\/\//, 'https://');
  }
  return cleaned;
}

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

export class ApiService {
  private baseUrl: string;
  private resurrectionBaseUrl: string;
  private demoMode: boolean = false;

  constructor(baseUrl?: string, resurrectionBaseUrl?: string) {
    this.baseUrl = baseUrl ? sanitizeUrl(baseUrl) : resolveApiBaseUrl();
    this.resurrectionBaseUrl = resurrectionBaseUrl
      ? sanitizeUrl(resurrectionBaseUrl)
      : resolveResurrectionApiBaseUrl();

    if (typeof window !== 'undefined') {
      try {
        this.demoMode = localStorage.getItem('nox_demo_mode') === 'true';
      } catch {
        this.demoMode = false;
      }
    }
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  getResurrectionBaseUrl(): string {
    return this.resurrectionBaseUrl;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = sanitizeUrl(url);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('nox_api_base_url', this.baseUrl);
      } catch {
        // Ignored
      }
    }
  }

  resetBaseUrl(): void {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('nox_api_base_url');
      } catch {
        // Ignored
      }
    }
    this.baseUrl = resolveApiBaseUrl();
  }

  isLocalhost(): boolean {
    if (!this.baseUrl) {
      return (
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' ||
          window.location.hostname === '127.0.0.1' ||
          window.location.hostname === '[::1]')
      );
    }
    return (
      this.baseUrl.includes('127.0.0.1') ||
      this.baseUrl.includes('localhost') ||
      this.baseUrl.includes('[::1]')
    );
  }

  isDemoMode(): boolean {
    return this.demoMode;
  }

  setDemoMode(enabled: boolean): void {
    this.demoMode = enabled;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('nox_demo_mode', enabled ? 'true' : 'false');
      } catch {
        // Ignored
      }
    }
  }

  private async request<T>(endpoint: string, options?: RequestOptions, targetBaseUrl?: string): Promise<T> {
    const root = targetBaseUrl || this.baseUrl;
    const url = `${root}${endpoint}`;
    const timeoutMs = options?.timeoutMs ?? (endpoint.includes('/upload') ? 60000 : 20000);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const fetchOptions: RequestInit = {
        ...options,
        signal: options?.signal || controller.signal,
      };

      const response = await fetch(url, fetchOptions);
      clearTimeout(timeoutId);

      if (!response.ok) {
        let errorMessage = `Server responded with HTTP ${response.status} (${response.statusText})`;
        try {
          const errorData = await response.json();
          if (Array.isArray(errorData.detail)) {
            // Format FastAPI 422 validation error array cleanly
            errorMessage = errorData.detail
              .map((d: any) => `${d.loc ? d.loc.join('.') + ': ' : ''}${d.msg || JSON.stringify(d)}`)
              .join('; ');
          } else if (typeof errorData.detail === 'string') {
            errorMessage = errorData.detail;
          } else if (errorData.message) {
            errorMessage = errorData.message;
          } else if (errorData.error) {
            errorMessage = `${errorData.error}: ${errorData.message || ''}`;
          }
        } catch {
          // Response body was not JSON
        }
        throw new Error(errorMessage);
      }

      const contentType = response.headers?.get?.('content-type') || '';
      if (contentType && !contentType.includes('application/json')) {
        throw new Error(
          `Unexpected non-JSON response (${contentType}) from ${url}. Static deployment requires VITE_API_BASE_URL to point to a live NØX FastAPI backend.`
        );
      }

      return (await response.json()) as T;
    } catch (err: any) {
      clearTimeout(timeoutId);
      throw this.categorizeError(err, url, timeoutMs);
    }
  }

  private categorizeError(err: any, url: string, timeoutMs: number): Error {
    if (err.name === 'AbortError') {
      return new Error(
        `Connection timed out (${timeoutMs / 1000}s) waiting for ${url}. If using a free cloud tier, the service container may be spinning up (~60-90s). Please retry or enable Demo Mode.`
      );
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return new Error('Your browser is offline. Please check your network connection.');
    }

    const isClientHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
    if (isClientHttps && url.startsWith('http://') && !url.includes('localhost') && !url.includes('127.0.0.1')) {
      return new Error(
        `Mixed Content Blocked: HTTPS frontend cannot query insecure HTTP backend at "${url}". Configure VITE_API_BASE_URL with https://.`
      );
    }

    if (
      typeof window !== 'undefined' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1' &&
      (url.includes('localhost') || url.includes('127.0.0.1'))
    ) {
      return new Error(
        `Localhost Inaccessible: Cloud deployment cannot reach client localhost (${url}). Set VITE_API_BASE_URL to your public backend URL in Vercel settings.`
      );
    }

    const msg = (err.message || '').toLowerCase();
    if (
      err.name === 'TypeError' ||
      msg.includes('failed to fetch') ||
      msg.includes('network') ||
      msg.includes('load failed')
    ) {
      return new Error(
        `Backend service at ${url} is unreachable. Check that the server is running on the expected port and CORS origins are configured.`
      );
    }

    return err instanceof Error ? err : new Error(String(err));
  }

  /**
   * Health and model readiness query.
   * Checks /api/health with automatic fallback to /health.
   */
  async getHealth(timeoutMs: number = 10000): Promise<HealthStatus> {
    if (this.demoMode) {
      return new Promise((resolve) => setTimeout(() => resolve(DEMO_FIXTURES.health), 100));
    }
    const validateHealth = (data: HealthStatus): HealthStatus => {
      if (!data || typeof data.status !== 'string' || typeof data.model_loaded !== 'boolean') {
        throw new Error('Invalid health payload received from backend.');
      }
      return data;
    };
    try {
      return validateHealth(await this.request<HealthStatus>('/api/health', { timeoutMs }));
    } catch (primaryErr) {
      try {
        return validateHealth(await this.request<HealthStatus>('/health', { timeoutMs }));
      } catch {
        throw primaryErr;
      }
    }
  }

  /**
   * Probes Resurrection AI orchestration service health.
   */
  async getResurrectionHealth(timeoutMs: number = 10000): Promise<ResurrectionHealthStatus> {
    return this.request<ResurrectionHealthStatus>(
      '/health',
      { timeoutMs },
      this.resurrectionBaseUrl
    );
  }

  async getStats(timeoutMs: number = 20000): Promise<TelemetryStats> {
    if (this.demoMode) {
      return new Promise((resolve) => setTimeout(() => resolve(DEMO_FIXTURES.stats), 150));
    }
    return this.request<TelemetryStats>('/api/stats', { timeoutMs });
  }

  async getSystemTelemetry(timeoutMs: number = 10000): Promise<SystemTelemetry> {
    return this.request<SystemTelemetry>('/api/system/telemetry', { timeoutMs });
  }

  async getHistory(
    limit: number = 50,
    offset: number = 0,
    sourceType?: string,
    timeoutMs: number = 20000
  ): Promise<DetectionEvent[]> {
    if (this.demoMode) {
      let filtered = DEMO_FIXTURES.history;
      if (sourceType && sourceType !== 'all') {
        filtered = filtered.filter((e) => e.source_type === sourceType);
      }
      return new Promise((resolve) =>
        setTimeout(() => resolve(filtered.slice(offset, offset + limit)), 150)
      );
    }
    let query = `/api/history?limit=${limit}&offset=${offset}`;
    if (sourceType && sourceType !== 'all') {
      query += `&source_type=${encodeURIComponent(sourceType)}`;
    }
    return this.request<DetectionEvent[]>(query, { timeoutMs });
  }

  async detectSingle(record: FlowRecord, timeoutMs: number = 25000): Promise<DetectionResult> {
    if (this.demoMode) {
      return new Promise((resolve) => setTimeout(() => resolve(DEMO_FIXTURES.sampleResult), 250));
    }
    return this.request<DetectionResult>('/api/detect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(record),
      timeoutMs,
    });
  }

  async detectBatch(records: FlowRecord[], timeoutMs: number = 35000): Promise<DetectionResult[]> {
    if (this.demoMode) {
      const results = records.map((_, i) => ({
        ...DEMO_FIXTURES.sampleResult,
        attack_score: Number((0.2 + (i % 8) * 0.1).toFixed(4)),
        prediction: (i % 2 === 0 ? 'Potential Attack' : 'Normal Traffic') as any,
        class_id: i % 2 === 0 ? 1 : 0,
      }));
      return new Promise((resolve) => setTimeout(() => resolve(results), 300));
    }
    return this.request<DetectionResult[]>('/api/detect/batch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ records }),
      timeoutMs,
    });
  }

  async uploadCSV(file: File, timeoutMs: number = 60000): Promise<CSVUploadResponse> {
    if (this.demoMode) {
      return new Promise((resolve) => setTimeout(() => resolve(DEMO_FIXTURES.csvUpload), 500));
    }
    const formData = new FormData();
    formData.append('file', file);

    return this.request<CSVUploadResponse>('/api/detect/upload', {
      method: 'POST',
      body: formData,
      timeoutMs,
    });
  }
}

export const api = new ApiService();
