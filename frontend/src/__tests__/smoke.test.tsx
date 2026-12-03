import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiService, DEMO_FIXTURES, resolveApiBaseUrl } from '../services/api';
import { FlowRecord } from '../types';

describe('Frontend API Client Smoke & Integration Tests', () => {
  let api: ApiService;

  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    api = new ApiService('http://127.0.0.1:8000');
    api.setDemoMode(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  it('verifies a real request and response using a known test fixture', async () => {
    const knownFixture = {
      prediction: 'Potential Attack',
      class_id: 1,
      attack_score: 0.9412,
      threshold: 0.5,
      severity: 'High',
      model: 'NØX-MLP-v1',
      timestamp: '2026-11-04T12:00:00Z',
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => knownFixture,
    });
    global.fetch = fetchMock as any;

    const testFlow: FlowRecord = {
      dur: 0.05,
      proto: 'tcp',
      service: 'http',
      state: 'FIN',
      spkts: 10,
      dpkts: 8,
      sbytes: 1000,
      dbytes: 2000,
    };

    const result = await api.detectSingle(testFlow);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/detect',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testFlow),
      })
    );
    expect(result.prediction).toBe('Potential Attack');
    expect(result.class_id).toBe(1);
    expect(result.attack_score).toBe(0.9412);
    expect(result.severity).toBe('High');
    expect(result.model).toBe('NØX-MLP-v1');
  });

  it('formats invalid requests into documented, actionable errors (FastAPI 422)', async () => {
    const fastApi422Response = {
      error: 'Validation Error',
      message: 'The submitted network traffic parameters failed schema validation.',
      detail: [
        {
          type: 'float_parsing',
          loc: ['body', 'dur'],
          msg: 'Input should be a valid number, unable to parse string as an extractable float',
        },
      ],
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      statusText: 'Unprocessable Entity',
      json: async () => fastApi422Response,
    }) as any;

    await expect(api.detectSingle({ dur: 'invalid-string' as any })).rejects.toThrow(
      /body\.dur: Input should be a valid number/
    );
  });

  it('visibly reports a backend outage and never disguises it with silent demo data', async () => {
    // Simulate connection failure (e.g., backend server not running)
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    expect(api.isDemoMode()).toBe(false);

    // Live mode must reject with actionable connection error, NEVER return fallback demo stats!
    await expect(api.getStats()).rejects.toThrow(
      /Backend service at http:\/\/127\.0\.0\.1:8000\/api\/stats is unreachable/
    );
  });

  it('serves benchmark test fixtures only in explicitly selected DEMO mode', async () => {
    // Enable explicit Demo Mode
    api.setDemoMode(true);
    expect(api.isDemoMode()).toBe(true);

    // Must return demo fixtures without querying fetch
    const health = await api.getHealth();
    expect(health.status).toBe('ready');
    expect(health.model_loaded).toBe(true);
    expect(health.model_version).toContain('DEMO BENCHMARK');
    expect(health.is_demo).toBe(true);

    const stats = await api.getStats();
    expect(stats.total_records_analyzed).toBe(DEMO_FIXTURES.stats.total_records_analyzed);
    expect(stats.predicted_normal_count).toBe(DEMO_FIXTURES.stats.predicted_normal_count);

    // Exit Demo Mode: live mode resumed
    api.setDemoMode(false);
    expect(api.isDemoMode()).toBe(false);
  });

  it('handles backend timeout gracefully with cold-start diagnostic guidance', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    global.fetch = vi.fn().mockRejectedValue(abortError);

    await expect(api.getHealth(2000)).rejects.toThrow(
      /Connection timed out \(2s\) waiting for http:\/\/127\.0\.0\.1:8000/
    );
  });

  it('correctly maps Resurrection orchestration backend health endpoint', async () => {
    const mockResurrectionHealth = {
      status: 'ready',
      system: 'Resurrection AI',
      version: '0.1.0',
      process_health: 'healthy',
      readiness: true,
      environment: 'development',
      timestamp: '2026-11-04T12:00:00Z',
      modules: {
        nox: { status: 'ready', model_loaded: true },
        threat_intelligence: { status: 'ready', model_loaded: null },
      },
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockResurrectionHealth,
    }) as any;

    const resHealth = await api.getResurrectionHealth();
    expect(resHealth.system).toBe('Resurrection AI');
    expect(resHealth.process_health).toBe('healthy');
    expect(resHealth.readiness).toBe(true);
    expect(resHealth.modules.nox.model_loaded).toBe(true);
  });

  it('rejects non-JSON HTML responses from static SPA rewrites so static deployments never report operational', async () => {
    const staticApi = new ApiService('');
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'text/html; charset=utf-8' : null) },
      json: async () => ({}),
    }) as any;

    await expect(staticApi.getHealth()).rejects.toThrow(/Unexpected non-JSON response/i);
  });
});

