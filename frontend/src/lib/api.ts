import type {
  BedType,
  HospitalIntelligenceReport,
  MLValidationReport,
  Phase8BenchmarkReport,
  SeverityLevel,
  SpecialtyKey,
} from '../types/mediflow';

import { authHeaders, emitAuthFailure } from './auth';

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://127.0.0.1:8000/api/v1';

export const WS_URL: string =
  (import.meta.env.VITE_WS_URL as string | undefined) || 'ws://127.0.0.1:8000/ws/live';

export interface BackendHealthState {
  liveBackendConnected: boolean;
  dataSourceMode: 'FASTAPI_LIVE' | 'SNAPSHOT_JSON_MODE';
  endpointChecked: string;
  ortoolsAvailable: boolean;
  langgraphAvailable: boolean;
  lastCheckedUtc: string;
  detail: string;
}

export interface APIEnvelope<T = unknown> {
  contract_version: string;
  request_id: string;
  correlation_id?: string | null;
  status: 'OK' | 'ERROR' | 'ESCALATED' | 'INTERRUPTED';
  data?: T | null;
  error?: {
    code: string;
    message: string;
    http_status: number;
    stage?: string | null;
    retryable?: boolean;
  } | null;
  warnings: string[];
  safety_flags?: Record<string, boolean>;
  timestamp_utc: string;
}

export interface PatientDispatchPayload {
  patient_id: string;
  emergency_id: string;
  latitude: number;
  longitude: number;
  emergency_category: 'cardiac' | 'trauma' | 'neurological' | 'orthopaedic' | 'respiratory' | 'general_emergency';
  clinician_confirmed_severity: SeverityLevel;
  severity_source: 'clinician_confirmed';
  confirmed_by_clinician_id: string;
  required_specialty: SpecialtyKey;
  requires_icu: boolean;
  requires_ventilator: boolean;
  required_bed_type: BedType;
  request_timestamp_utc: string;
}

export interface RealDispatchRecommendation {
  emergency_id: string;
  patient_id: string;
  dispatch_status: string;
  recommended_hospital: {
    hospital_id: string;
    rank: number;
    total_score: number;
    distance_km: number;
    compatibility_status: string;
    ranking_explanation: string;
    warnings: string[];
  } | null;
  alternative_hospitals: Array<{
    hospital_id: string;
    rank: number;
    total_score: number;
    distance_km: number;
    compatibility_status: string;
    ranking_explanation: string;
    warnings: string[];
  }>;
  rejected_hospitals: Array<{
    hospital_id: string;
    operating_status: string;
    rejection_reasons: string[];
  }>;
  recommendation_explanation: string;
  escalation_required: boolean;
  escalation_recommendation: string | null;
  warnings: string[];
  automatic_dispatch_performed: boolean;
  requires_human_approval: boolean;
  is_synthetic_data: boolean;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  const callerSignal = options.signal;
  if (callerSignal) {
    callerSignal.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  try {
    const isApiCall = url.startsWith(API_BASE_URL.replace(/\/$/, ''));
    const headers = isApiCall ? authHeaders(options.headers) : options.headers;
    const res = await fetch(url, {
      ...options,
      headers,
      credentials: isApiCall ? 'include' : options.credentials,
      signal: ctrl.signal,
    });
    if (isApiCall && !url.endsWith('/health') && !url.endsWith('/auth/config')) {
      if (res.status === 401) {
        emitAuthFailure(401, 'Your session expired. Please sign in again.');
      } else if (res.status === 403) {
        emitAuthFailure(403, 'You do not have permission to perform this action.');
      }
    }
    return res;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface WorkflowStatusData {
  workflow_id: string;
  pipeline_status: string;
  interrupted_for_human_approval: boolean;
  human_approval_payload: {
    workflow_id: string;
    optimization_id: string;
    pipeline_status: string;
    as_of_timestamp_utc: string;
    assignable_emergency_ids: string[];
    proposed_assignments: Array<Record<string, unknown>>;
    unassigned_patients: Array<Record<string, unknown>>;
    restricted_hospital_ids: string[];
    conflict_summary: Record<string, unknown> | null;
    escalation_summary: Record<string, unknown> | null;
    advisory_phase4_rankings: Array<{
      emergency_id: string;
      patient_id: string;
      top_ranked_hospital_id: string | null;
      ranked_candidates: Array<{
        hospital_id: string;
        rank: number;
        total_score: number;
        distance_km: number;
        compatibility_status: string;
      }>;
    }>;
    warnings: string[];
    instructions: string;
  } | null;
  final_recommendation: Record<string, unknown> | null;
}

export async function checkBackendHealth(signal?: AbortSignal): Promise<BackendHealthState> {
  const healthUrl = `${API_BASE_URL.replace(/\/$/, '')}/health`;
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetchWithTimeout(healthUrl, { signal }, 4500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as APIEnvelope<{
      ortools_available?: boolean;
      langgraph_available?: boolean;
    }>;
    const data = body?.data ?? {};
    return {
      liveBackendConnected: true,
      dataSourceMode: 'FASTAPI_LIVE',
      endpointChecked: healthUrl,
      ortoolsAvailable: Boolean(data.ortools_available),
      langgraphAvailable: Boolean(data.langgraph_available),
      lastCheckedUtc: checkedAt,
      detail: 'Connected to MEDORA AI FastAPI integration bridge.',
    };
  } catch {
    return {
      liveBackendConnected: false,
      dataSourceMode: 'SNAPSHOT_JSON_MODE',
      endpointChecked: healthUrl,
      ortoolsAvailable: false,
      langgraphAvailable: false,
      lastCheckedUtc: checkedAt,
      detail:
        'FastAPI backend is not reachable. Displaying verified Phase 3/8 synthetic JSON snapshots only; live AI dispatch/optimization endpoints require starting ai_engine_api.main.',
    };
  }
}

export async function postSingleDispatch(
  patientRequest: PatientDispatchPayload,
  signal?: AbortSignal
): Promise<APIEnvelope<{ recommendation: RealDispatchRecommendation }>> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/dispatch/recommend`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patient_request: patientRequest,
        require_constraints_match: false,
        max_report_age_minutes: 0,
        max_resource_staleness_minutes: 0,
        allow_duplicate: true,
      }),
      signal,
    },
    15000
  );
  return (await res.json()) as APIEnvelope<{ recommendation: RealDispatchRecommendation }>;
}

export async function postBatchOptimization(
  optimizationId: string,
  requests: PatientDispatchPayload[],
  asOfUtc: string,
  signal?: AbortSignal
): Promise<APIEnvelope<{ report: Record<string, unknown> }>> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/optimization/batch`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        optimization_id: optimizationId,
        requests,
        as_of_timestamp_utc: asOfUtc,
        max_optimization_time_seconds: 15,
        max_report_age_minutes: 0,
        max_resource_staleness_minutes: 0,
      }),
      signal,
    },
    25000
  );
  return (await res.json()) as APIEnvelope<{ report: Record<string, unknown> }>;
}

export async function postDynamicReplanning(
  payload: Record<string, unknown>,
  signal?: AbortSignal
): Promise<APIEnvelope<{ result: Record<string, unknown> }>> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/replanning/evaluate`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    25000
  );
  return (await res.json()) as APIEnvelope<{ result: Record<string, unknown> }>;
}

export interface PredictionDeltaEntry {
  current: number;
  previous: number | null;
  delta: number | null;
}

export interface HospitalInferenceDelta {
  feature_hash: string;
  override_applied?: boolean;
  general_beds: PredictionDeltaEntry;
  icu_beds: PredictionDeltaEntry;
  emergency_demand: PredictionDeltaEntry;
}

export interface InferenceMetadata {
  source: 'LIVE_XGBOOST' | 'SNAPSHOT_JSON';
  as_of_timestamp_utc?: string | null;
  predicted_at_utc?: string | null;
  inference_duration_ms?: number | null;
  hospital_count?: number;
  override_adjusted_hospitals?: string[];
  prediction_deltas?: Record<string, HospitalInferenceDelta>;
  is_synthetic_data?: boolean;
  is_confirmed_availability?: boolean;
  cache_hit?: boolean;
}

export async function postHospitalIntelligence(
  asOfUtc?: string,
  liveInference = true,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<APIEnvelope<{ report: HospitalIntelligenceReport; inference_metadata?: InferenceMetadata }>> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/hospital-intelligence?live_inference=${liveInference}&force_refresh=${forceRefresh}`;
  const bodyPayload: Record<string, unknown> = { max_resource_staleness_minutes: 0 };
  if (asOfUtc) bodyPayload.as_of_timestamp_utc = asOfUtc;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
      signal,
    },
    liveInference ? 60000 : 12000
  );
  return (await res.json()) as APIEnvelope<{ report: HospitalIntelligenceReport; inference_metadata?: InferenceMetadata }>;
}

export async function postWorkflowStart(
  workflowId: string,
  optimizationId: string,
  rawRequests: PatientDispatchPayload[],
  asOfUtc: string,
  signal?: AbortSignal
): Promise<APIEnvelope<WorkflowStatusData>> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/workflows/start`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workflow_id: workflowId,
        optimization_id: optimizationId,
        raw_requests: rawRequests,
        as_of_timestamp_utc: asOfUtc,
        max_report_age_minutes: 0,
        max_resource_staleness_minutes: 0,
        max_approval_pause_minutes: 0,
        include_phase4_ranking_context: true,
      }),
      signal,
    },
    25000
  );
  return (await res.json()) as APIEnvelope<WorkflowStatusData>;
}

export async function postWorkflowApprove(
  workflowId: string,
  decision: {
    reviewer_id: string;
    decision: 'APPROVED' | 'PARTIALLY_APPROVED' | 'ESCALATED_EXTERNAL' | 'REJECTED';
    approved_emergency_ids: string[];
    reviewer_note: string;
    decided_at_utc: string;
  },
  signal?: AbortSignal
): Promise<APIEnvelope<WorkflowStatusData>> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/workflows/${encodeURIComponent(workflowId)}/approve`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workflow_id: workflowId,
        decision,
      }),
      signal,
    },
    20000
  );
  return (await res.json()) as APIEnvelope<WorkflowStatusData>;
}

export async function loadHospitalIntelligence(
  signal?: AbortSignal
): Promise<HospitalIntelligenceReport> {
  const res = await fetchWithTimeout('/data/hospital_intelligence_report.json', { signal }, 8000);
  if (!res.ok) {
    throw new Error(`Failed to load hospital_intelligence_report.json (HTTP ${res.status})`);
  }
  return (await res.json()) as HospitalIntelligenceReport;
}

export async function loadMLValidation(signal?: AbortSignal): Promise<MLValidationReport> {
  const res = await fetchWithTimeout('/data/ml_validation_report.json', { signal }, 6000);
  if (!res.ok) {
    throw new Error(`Failed to load ml_validation_report.json (HTTP ${res.status})`);
  }
  return (await res.json()) as MLValidationReport;
}

export async function loadPhase8Benchmark(signal?: AbortSignal): Promise<Phase8BenchmarkReport> {
  const res = await fetchWithTimeout('/data/phase8_benchmark_report.json', { signal }, 6000);
  if (!res.ok) {
    throw new Error(`Failed to load phase8_benchmark_report.json (HTTP ${res.status})`);
  }
  return (await res.json()) as Phase8BenchmarkReport;
}

export interface WhatIfSimulationResponse {
  status: 'OK' | 'ERROR';
  message?: string;
  hospital_id: string;
  as_of_timestamp_utc: string;
  generated_at_utc: string;
  is_what_if_simulation: boolean;
  forecast_used_as_capacity: boolean;
  operational_capacity: { general_beds: number; icu_beds: number };
  baseline: {
    inputs: {
      occupied_general_beds: number;
      occupied_icu_beds: number;
      emergency_arrivals: number;
      previous_24_hour_arrivals: number;
    };
    predictions: {
      general_beds_occupied_plus_3h: number;
      icu_beds_occupied_plus_3h: number;
      emergency_arrivals_next_3h: number;
    };
  };
  scenario: {
    inputs: {
      occupied_general_beds: number;
      available_general_beds: number;
      occupied_icu_beds: number;
      available_icu_beds: number;
      emergency_arrivals: number;
      previous_24_hour_arrivals: number;
    };
    predictions: {
      general_beds_occupied_plus_3h: number;
      icu_beds_occupied_plus_3h: number;
      emergency_arrivals_next_3h: number;
    };
  };
  deltas: {
    general_beds_occupied_plus_3h: number;
    icu_beds_occupied_plus_3h: number;
    emergency_arrivals_next_3h: number;
  };
}

export async function postPredictionSimulation(
  payload: {
    hospital_id: string;
    as_of_timestamp_utc: string;
    general_occupancy_pct: number;
    icu_occupancy_pct: number;
    emergency_arrivals_per_hour: number;
    sync_lags_and_rolling?: boolean;
  },
  signal?: AbortSignal
): Promise<WhatIfSimulationResponse> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/predictions/simulate`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    30000
  );
  return (await res.json()) as WhatIfSimulationResponse;
}

export interface TimelineEvent {
  execution_id?: string;
  event_type: string;
  agent?: string | null;
  status?: string | null;
  message: string;
  timestamp_utc: string;
  details?: Record<string, unknown>;
}

export interface ModelsStatusResponse {
  status: 'READY' | 'ERROR';
  loaded_at_utc: string | null;
  startup_load_duration_ms: number | null;
  load_error?: string | null;
  expected_feature_count: number;
  synthetic_only?: boolean;
  is_live_hospital_data?: boolean;
  models: Array<{
    model_name: string;
    display_name?: string;
    available: boolean;
    loaded: boolean;
    feature_count: number;
    historical_synthetic_metrics?: { mae?: number; rmse?: number; r2?: number } | null;
  }>;
  historical_metrics_note?: string;
}

export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown';

export interface EmergencyRegistrationPayload {
  emergency_id: string;
  patient_id: string;
  clinician_id: string;
  severity: SeverityLevel;
  required_specialty: SpecialtyKey;
  required_bed_type: BedType;
  emergency_category?: PatientDispatchPayload['emergency_category'];
  blood_group?: BloodGroup | null;
  latitude: number;
  longitude: number;
  requires_icu: boolean;
  requires_ventilator: boolean;
  requires_oxygen: boolean;
  required_resources?: Record<string, unknown>;
  patient_condition?: string | null;
  operational_notes?: string | null;
  request_timestamp_utc: string;
}

export interface RegisteredEmergency {
  emergency_id: string;
  patient_id: string;
  clinician_id: string;
  emergency_category: string;
  severity: SeverityLevel;
  required_specialty: SpecialtyKey;
  required_bed_type: BedType;
  requires_icu: boolean;
  requires_ventilator: boolean;
  requires_oxygen: boolean;
  blood_group: string | null;
  latitude: number;
  longitude: number;
  required_resources: Record<string, unknown>;
  patient_condition?: string | null;
  operational_notes: string | null;
  request_timestamp_utc: string;
  status: string;
  validation_status: string;
  registered_at_utc: string;
  updated_at_utc: string;
  latest_execution_id: string | null;
  latest_workflow_id: string | null;
  latest_optimization_id: string | null;
  error_message: string | null;
  patient_request: PatientDispatchPayload;
  has_assessment?: boolean;
  assessment_status?: string;
  recommended_hospital_id?: string | null;
  recommended_hospital_name?: string | null;
  distance_km?: number | null;
  compatible_count?: number;
  confirmed_available_general_beds?: number | null;
  confirmed_available_icu_beds?: number | null;
  confirmed_available_ventilators?: number | null;
  recommended_hospital_status?: string | null;
  approval_status?: string | null;
  bed_reserved?: boolean;
  allocation_id?: string | null;
  needs_reassessment?: boolean;
  recommendation_explanation?: string | null;
}

export async function postRegisterEmergency(
  payload: EmergencyRegistrationPayload,
  signal?: AbortSignal
): Promise<{ ok: boolean; status: number; emergency?: RegisteredEmergency; error?: string; code?: string }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/emergencies`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    12000
  );
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: String(body.message ?? body.detail ?? `Emergency registration failed (HTTP ${res.status}).`),
      code: body.code ? String(body.code) : undefined,
    };
  }
  return {
    ok: true,
    status: res.status,
    emergency: body as unknown as RegisteredEmergency,
  };
}

export async function getRegisteredEmergency(
  emergencyId: string,
  signal?: AbortSignal
): Promise<RegisteredEmergency> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/emergencies/${encodeURIComponent(emergencyId)}`;
  const res = await fetchWithTimeout(url, { signal }, 8000);
  if (!res.ok) throw new Error(`Emergency '${emergencyId}' not found (HTTP ${res.status}).`);
  return (await res.json()) as RegisteredEmergency;
}

const inFlightGets = new Map<string, Promise<unknown>>();

function dedupeGet<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightGets.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fetcher().finally(() => {
    inFlightGets.delete(key);
  });
  inFlightGets.set(key, promise);
  return promise;
}

export async function listRegisteredEmergencies(
  limit = 20,
  signal?: AbortSignal
): Promise<{ items: RegisteredEmergency[]; total: number; limit: number }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/emergencies?limit=${limit}`;
  return dedupeGet(url, async () => {
    const res = await fetchWithTimeout(url, { signal }, 8000);
    if (!res.ok) throw new Error(`Failed to list emergencies (HTTP ${res.status}).`);
    return (await res.json()) as { items: RegisteredEmergency[]; total: number; limit: number };
  });
}

export async function patchEmergencyStatus(
  emergencyId: string,
  status: string,
  note?: string
): Promise<{ ok: boolean; status: number; emergency?: RegisteredEmergency; error?: string }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/emergencies/${encodeURIComponent(emergencyId)}/status`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note: note ?? null }),
    },
    10000
  );
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    return { ok: false, status: res.status, error: String(body.message ?? `HTTP ${res.status}`) };
  }
  return { ok: true, status: res.status, emergency: body as unknown as RegisteredEmergency };
}

export interface DashboardSummary {
  status: string;
  timestamp_utc: string;
  hospitals: {
    total_hospitals: number;
    operational: number;
    limited: number;
    unavailable: number;
    available_general_beds: number;
    available_icu_beds: number;
    available_ventilators: number;
    expected_emergency_demand_3h: number;
  };
  emergencies: {
    total: number;
    critical: number;
    by_status: Record<string, number>;
    by_severity: Record<string, number>;
    pending_approvals: number;
    completed_allocations: number;
  };
  executions: {
    total: number;
  };
}

export interface DataProvenanceResponse {
  pg_connected: boolean;
  synthetic_data_only: boolean;
  is_live_hospital_data: boolean;
  pg_data_classification?: string;
  ml_models_trained_on_synthetic_data?: boolean;
  ml_forecasts_experimental?: boolean;
  pg_vs_ml_hospital_id_mismatch_detected?: boolean;
  pg_table_counts?: Record<string, number>;
  pg_resource_balance_inconsistent_rows?: number;
  pg_resource_last_verified_min?: string | null;
  pg_resource_last_verified_max?: string | null;
  cohort_sample_comparison?: Array<{
    hospital_code: string;
    pg_city: string;
    pg_name: string;
    csv_ml_city: string;
    csv_ml_name: string;
    cohort_mismatch: boolean;
  }>;
  recommendation?: string;
}

export async function getDataProvenance(signal?: AbortSignal): Promise<DataProvenanceResponse> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/db/provenance`;
  return dedupeGet(url, async () => {
    const res = await fetchWithTimeout(url, { signal }, 12000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as DataProvenanceResponse;
  });
}

export async function getDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/dashboard/summary`;
  return dedupeGet(url, async () => {
    const res = await fetchWithTimeout(url, { signal }, 8000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as DashboardSummary;
  });
}

export async function patchHospitalStatus(
  hospitalId: string,
  operatingStatus: 'Operational' | 'Temporarily Limited' | 'Completely Unavailable'
): Promise<{ ok: boolean; status: number; error?: string; hospital?: Record<string, unknown> }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/hospitals/${encodeURIComponent(hospitalId)}/status`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operating_status: operatingStatus }),
    },
    10000
  );
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    return { ok: false, status: res.status, error: String(body.message ?? `HTTP ${res.status}`) };
  }
  return { ok: true, status: res.status, hospital: body.hospital as Record<string, unknown> | undefined };
}

export async function putHospitalResources(
  hospitalId: string,
  resources: {
    available_general_beds?: number;
    available_icu_beds?: number;
    available_emergency_beds?: number;
    available_ventilators?: number;
  }
): Promise<{ ok: boolean; status: number; error?: string; hospital?: Record<string, unknown> }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/hospitals/${encodeURIComponent(hospitalId)}/resources`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(resources),
    },
    10000
  );
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    return { ok: false, status: res.status, error: String(body.message ?? `HTTP ${res.status}`) };
  }
  return { ok: true, status: res.status, hospital: body.hospital as Record<string, unknown> | undefined };
}

export async function getModelsStatus(signal?: AbortSignal): Promise<ModelsStatusResponse> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/models/status`;
  const res = await fetchWithTimeout(url, { signal }, 6000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as ModelsStatusResponse;
}

export interface OrchestrateResponse {
  execution_id: string;
  emergency_id: string;
  workflow_id: string;
  status: string;
  approval_status?: string;
  created_at_utc?: string;
  updated_at_utc?: string | null;
  completed_at_utc?: string | null;
  total_duration_ms?: number | null;
  agent_statuses: Record<string, string>;
  agents?: Record<string, AgentDetailRecord>;
  decision_history?: Array<Record<string, unknown>>;
  timeline: TimelineEvent[];
  result: Record<string, unknown>;
}

export async function postOrchestrate(
  patientRequest: PatientDispatchPayload,
  asOfUtc?: string,
  signal?: AbortSignal
): Promise<OrchestrateResponse> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/orchestrate`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patient_request: patientRequest,
        as_of_timestamp_utc: asOfUtc ?? patientRequest.request_timestamp_utc,
        live_inference: true,
      }),
      signal,
    },
    60000
  );
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(body.message ?? body.detail ?? `Orchestration failed (HTTP ${res.status}).`));
  }
  return body as unknown as OrchestrateResponse;
}

export async function postOrchestrateRegistered(
  emergencyId: string,
  asOfUtc?: string,
  signal?: AbortSignal,
  demandModelVersion: 'v1' | 'v2' = 'v1'
): Promise<OrchestrateResponse> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/orchestrate`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        emergency_id: emergencyId,
        as_of_timestamp_utc: asOfUtc ?? null,
        live_inference: true,
        demand_model_version: demandModelVersion,
      }),
      signal,
    },
    60000
  );
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(body.message ?? body.detail ?? `Orchestration failed (HTTP ${res.status}).`));
  }
  return body as unknown as OrchestrateResponse;
}

export interface AgentDetailRecord {
  agent_id: string;
  agent_name: string;
  description: string;
  execution_id: string;
  status: 'not_executed' | 'idle' | 'running' | 'completed' | 'failed' | 'skipped' | 'interrupted';
  input: unknown;
  processing_details: Record<string, unknown> | null;
  output: unknown;
  logs: Array<{
    timestamp_utc: string;
    event_type: string;
    status?: string | null;
    message: string;
  }>;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
  error: string | null;
}

export async function getExecutionAgent(
  executionId: string,
  agentId: string,
  signal?: AbortSignal
): Promise<AgentDetailRecord> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/execution/${encodeURIComponent(executionId)}/agents/${encodeURIComponent(agentId)}`;
  const res = await fetchWithTimeout(url, { signal }, 10000);
  if (!res.ok) throw new Error(`Failed to fetch agent details (HTTP ${res.status})`);
  return (await res.json()) as AgentDetailRecord;
}

export async function getExecutionDetail(
  executionId: string,
  signal?: AbortSignal,
  includeRaw = true
): Promise<OrchestrateResponse> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/execution/${encodeURIComponent(executionId)}?include_raw=${includeRaw}`;
  const res = await fetchWithTimeout(url, { signal }, 12000);
  if (!res.ok) throw new Error(`Failed to fetch execution details (HTTP ${res.status})`);
  return (await res.json()) as OrchestrateResponse;
}

export async function listExecutions(
  limit = 10,
  signal?: AbortSignal
): Promise<{
  items: Array<{
    execution_id: string;
    emergency_id: string;
    workflow_id: string;
    status: string;
    approval_status?: string;
    created_at_utc: string;
    completed_at_utc: string | null;
    agent_statuses: Record<string, string>;
  }>;
}> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/executions?limit=${limit}`;
  const res = await fetchWithTimeout(url, { signal }, 8000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as {
    items: Array<{
      execution_id: string;
      emergency_id: string;
      workflow_id: string;
      status: string;
      approval_status?: string;
      created_at_utc: string;
      completed_at_utc: string | null;
      agent_statuses: Record<string, string>;
    }>;
  };
}

export interface TargetPredictionResult {
  status: string;
  model_name: string;
  display_name: string;
  model_version: string;
  target_unit: string;
  forecast_horizon_hours: number;
  data_source_label: string;
  as_of_timestamp_utc: string;
  predicted_at_utc: string;
  inference_duration_ms: number;
  feature_count: number;
  hospital_count: number;
  predictions: Array<{
    hospital_id: string;
    hospital_name: string;
    prediction_raw: number;
    prediction_rounded: number;
    current_value: number | null;
    operational_capacity: number | null;
    estimated_available_advisory: number | null;
    validation_status: string;
    feature_hash?: string;
    inputs_summary: Record<string, number>;
  }>;
}

export async function predictTargetModel(
  target: 'general-beds' | 'icu-beds' | 'emergency-demand',
  hospitalId?: string,
  asOfUtc?: string,
  modelVersion: 'v1' | 'v2' = 'v1'
): Promise<TargetPredictionResult> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/predictions/${target}`;
  const payload: Record<string, unknown> = {
    hospital_id: hospitalId ?? null,
    as_of_timestamp_utc: asOfUtc ?? null,
  };
  if (target === 'emergency-demand') {
    payload.model_version = modelVersion;
  }
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    25000
  );
  if (!res.ok) throw new Error(`Prediction failed (HTTP ${res.status})`);
  return (await res.json()) as TargetPredictionResult;
}

export async function postRefreshPredictions(
  hospitalId?: string,
  asOfUtc?: string
): Promise<Record<string, unknown>> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/predictions/refresh`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hospital_id: hospitalId ?? null,
        as_of_timestamp_utc: asOfUtc ?? null,
      }),
    },
    60000
  );
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(body.message ?? `Forecast refresh failed (HTTP ${res.status}).`));
  }
  return body;
}

export async function getWorkflowOverview(executionId: string): Promise<Record<string, unknown>> {
  const res = await fetchWithTimeout(`${API_BASE_URL.replace(/\/$/, '')}/ai/workflows/${encodeURIComponent(executionId)}`, {}, 10000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

export async function getPendingApprovals(): Promise<{ items: Array<Record<string, unknown>> }> {
  const res = await fetchWithTimeout(`${API_BASE_URL.replace(/\/$/, '')}/ai/approvals/pending`, {}, 10000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { items: Array<Record<string, unknown>> };
}

export async function getApprovalDetail(executionId: string): Promise<Record<string, unknown>> {
  const res = await fetchWithTimeout(`${API_BASE_URL.replace(/\/$/, '')}/ai/approvals/${encodeURIComponent(executionId)}`, {}, 10000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

export async function postApprovalAction(
  executionId: string,
  action: 'approve' | 'reject' | 'escalate',
  body: { reviewer_id: string; reason: string; authority?: string; approved_emergency_ids?: string[] }
): Promise<{ status: number; data: Record<string, unknown> }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/approvals/${encodeURIComponent(executionId)}/${action}`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    20000
  );
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

export async function postResumeRetry(
  executionId: string
): Promise<{ status: number; data: Record<string, unknown> }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/workflows/${encodeURIComponent(executionId)}/resume-retry`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
    25000
  );
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

export async function postCancelWorkflow(
  executionId: string,
  reviewerId: string,
  reason: string
): Promise<{ status: number; data: Record<string, unknown> }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/workflows/${encodeURIComponent(executionId)}/cancel`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reviewer_id: reviewerId, reason }),
    },
    15000
  );
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

export interface AdminUserItem {
  id: string;
  email: string;
  full_name: string;
  db_role: 'ADMIN' | 'DISPATCHER' | 'HOSPITAL_STAFF' | 'DOCTOR' | 'PARAMEDIC' | 'VIEWER';
  role: 'ADMIN' | 'HOSPITAL_ADMIN' | 'DISPATCH_OPERATOR' | 'VIEWER';
  is_active: boolean;
  avatar_url: string | null;
  auth_provider: string;
  hospital_code: string | null;
  created_at: string | null;
  updated_at: string | null;
  last_login_at: string | null;
}

export interface AdminUsersResponse {
  items: AdminUserItem[];
  total: number;
  limit: number;
  offset: number;
  summary: {
    total_users: number;
    active_users: number;
    inactive_users: number;
    admin_count: number;
    viewer_count: number;
  };
}

export async function listAdminUsers(params: {
  search?: string;
  role?: string;
  isActive?: boolean | null;
  limit?: number;
  offset?: number;
} = {}): Promise<AdminUsersResponse> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.role && params.role !== 'ALL') qs.set('role', params.role);
  if (params.isActive !== null && params.isActive !== undefined) qs.set('is_active', String(params.isActive));
  qs.set('limit', String(params.limit ?? 100));
  qs.set('offset', String(params.offset ?? 0));
  const url = `${API_BASE_URL.replace(/\/$/, '')}/admin/users?${qs.toString()}`;
  const res = await fetchWithTimeout(url, {}, 12000);
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(body.detail ?? body.message ?? `Failed to load users (HTTP ${res.status}).`));
  }
  return body as unknown as AdminUsersResponse;
}

export async function patchAdminUserRole(
  userId: string,
  role: string,
  hospitalCode?: string | null
): Promise<{ status: string; user: AdminUserItem }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/admin/users/${encodeURIComponent(userId)}/role`;
  const payload: Record<string, unknown> = { role };
  if (hospitalCode !== undefined) payload.hospital_code = hospitalCode || null;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    12000
  );
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(body.detail ?? body.message ?? `Role update failed (HTTP ${res.status}).`));
  }
  return body as unknown as { status: string; user: AdminUserItem };
}

export async function patchAdminUserStatus(
  userId: string,
  isActive: boolean
): Promise<{ status: string; user: AdminUserItem }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/admin/users/${encodeURIComponent(userId)}/status`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: isActive }),
    },
    12000
  );
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(body.detail ?? body.message ?? `Status update failed (HTTP ${res.status}).`));
  }
  return body as unknown as { status: string; user: AdminUserItem };
}

export async function postReplanExecution(
  executionId: string,
  body: {
    excluded_hospital_id?: string;
    reason?: string;
    trigger_type?: string;
    reviewer_id?: string;
    persist_hospital_closure?: boolean;
  }
): Promise<{ status: number; data: Record<string, unknown> }> {
  const url = `${API_BASE_URL.replace(/\/$/, '')}/ai/executions/${encodeURIComponent(executionId)}/replan`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    60000
  );
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}
