import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  API_BASE_URL,
  checkBackendHealth,
  getDashboardSummary,
  listRegisteredEmergencies,
  loadHospitalIntelligence,
  loadMLValidation,
  loadPhase8Benchmark,
  patchEmergencyStatus,
  postApprovalAction,
  postBatchOptimization,
  postHospitalIntelligence,
  postOrchestrateRegistered,
  postRegisterEmergency,
  postSingleDispatch,
  postWorkflowApprove,
  postWorkflowStart,
  type APIEnvelope,
  type BackendHealthState,
  type DashboardSummary,
  type HospitalInferenceDelta,
  type InferenceMetadata,
  type OrchestrateResponse,
  type PatientDispatchPayload,
  type RealDispatchRecommendation,
  type WorkflowStatusData,
} from '../lib/api';
import {
  ROLE_LABELS,
  backendLogout,
  clearStoredSession,
  fetchServerAuthConfig,
  fetchVerifiedUser,
  loadStoredSession,
  onAuthFailure,
  postGoogleCredential,
  postLocalLogin,
  postLocalRegister,
  saveStoredSession,
  supabaseSignOut,
  type AuthServerConfig,
  type AuthUserProfile,
  type MedoraRole,
  type StoredAuthSession,
} from '../lib/auth';
import { friendlyError } from '../lib/labels';
import type {
  BedType,
  HospitalIntelligenceReport,
  MLValidationReport,
  Phase8BenchmarkReport,
  QueuedEmergency,
  SeverityLevel,
  SpecialtyKey,
} from '../types/mediflow';

export type AgentStageState = 'IDLE' | 'RUNNING' | 'COMPLETED' | 'INTERRUPTED' | 'ESCALATED' | 'UNAVAILABLE' | 'FAILED';

export interface ApiCallMeta {
  status: string;
  completedAtUtc: string;
  durationMs: number;
}

export interface LiveAgentRunState {
  runSeq: number;
  running: boolean;
  submittedAtUtc: string | null;
  ranAtUtc: string | null;
  payload: PatientDispatchPayload | null;
  workflowId: string | null;
  optimizationId: string | null;
  dispatchResp: APIEnvelope<{ recommendation: RealDispatchRecommendation }> | null;
  batchResp: APIEnvelope<{ report: Record<string, unknown> }> | null;
  workflowResp: APIEnvelope<WorkflowStatusData> | null;
  approveResp: APIEnvelope<WorkflowStatusData> | null;
  apiMeta: {
    dispatch: ApiCallMeta | null;
    batch: ApiCallMeta | null;
    workflowStart: ApiCallMeta | null;
    workflowApprove: ApiCallMeta | null;
  };
  reviewerDecision: 'PENDING' | 'APPROVED' | 'REJECTED' | 'PARTIALLY_APPROVED' | 'ESCALATED_EXTERNAL';
  apiError: string | null;
  stageStates: Record<string, AgentStageState>;
}

export interface EmergencySubmission {
  patientId: string;
  emergencyId: string;
  severity: SeverityLevel;
  specialty: SpecialtyKey;
  bedType: BedType;
  requiresIcu: boolean;
  requiresVentilator: boolean;
  requiresOxygen?: boolean;
  patientCondition?: string;
  operationalNotes?: string;
  clinicianId: string;
  latitude: number;
  longitude: number;
}

export interface MotionPreferences {
  tiltEnabled: boolean;
  spotlightEnabled: boolean;
  reduceMotion: boolean;
}

interface LiveInferenceStatus {
  running: boolean;
  lastRunAtUtc: string | null;
  asOfTimestampUtc: string | null;
  durationMs: number | null;
  hospitalCount: number | null;
  error: string | null;
  source: 'NONE' | 'LIVE_XGBOOST' | 'SNAPSHOT_JSON';
}

interface DataContextValue {
  report: HospitalIntelligenceReport | null;
  previousReport: HospitalIntelligenceReport | null;
  predictionDeltas: Record<string, HospitalInferenceDelta>;
  mlValidation: MLValidationReport | null;
  benchmarks: Phase8BenchmarkReport | null;
  dashboardSummary: DashboardSummary | null;
  backendHealth: BackendHealthState | null;
  loading: boolean;
  error: string | null;
  refreshAll: () => Promise<void>;
  forecastTimestampUtc: string;
  setForecastTimestampUtc: (ts: string) => void;
  liveInference: LiveInferenceStatus;
  runLiveModelInference: (customAsOfUtc?: string) => Promise<void>;
  lastAgentRun: LiveAgentRunState;
  runLiveAgentPipeline: (payload: PatientDispatchPayload) => Promise<{
    ok: boolean;
    error?: string;
    rec?: RealDispatchRecommendation;
    workflowId?: string;
  }>;
  applyOrchestrationResult: (orch: OrchestrateResponse, payload: PatientDispatchPayload) => void;
  submitWorkflowApproval: (
    decision: 'APPROVED' | 'REJECTED' | 'PARTIALLY_APPROVED' | 'ESCALATED_EXTERNAL',
    reviewerId: string,
    reviewerNote: string,
    approvedEmergencyIds?: string[]
  ) => Promise<void>;
  queue: QueuedEmergency[];
  activeRequests: number;
  enqueueEmergency: (sub: EmergencySubmission) => { ok: boolean; error?: string };
  submitEmergencyAsync: (sub: EmergencySubmission) => Promise<{
    ok: boolean;
    emergencyId?: string;
    status?: number;
    error?: string;
  }>;
  enqueueBurst: (count: number) => void;
  updateEmergencyStatus: (id: string, status: QueuedEmergency['status'], note?: string) => void;
  decisionBusyIds: Record<string, boolean>;
  clearCompletedQueue: () => void;
  motion: MotionPreferences;
  setMotion: React.Dispatch<React.SetStateAction<MotionPreferences>>;
  sessionUser: { name: string; role: string; email: string; avatarUrl?: string | null; medoraRole?: MedoraRole; hospitalCode?: string | null } | null;
  authSession: StoredAuthSession | null;
  authConfig: AuthServerConfig | null;
  authReady: boolean;
  authNotice: string | null;
  clearAuthNotice: () => void;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<AuthUserProfile>;
  signInWithGoogle: (credential: string, rememberMe: boolean) => Promise<AuthUserProfile>;
  signUp: (fullName: string, email: string, password: string, confirmPassword: string) => Promise<AuthUserProfile>;
  logout: () => Promise<void>;
  viewMode: 'staff' | 'admin';
  setViewMode: (mode: 'staff' | 'admin') => void;
  isAdminView: boolean;
}

const DataContext = createContext<DataContextValue | null>(null);

const BLOCKED_ACTORS = new Set(['llm', 'ai', 'bot', 'agent', 'gpt', 'chatgpt', 'gemini', 'claude', 'auto']);

const INITIAL_STAGES: Record<string, AgentStageState> = {
  emergency: 'IDLE',
  hospital: 'IDLE',
  dispatch: 'IDLE',
  optimization: 'IDLE',
  orchestrator: 'IDLE',
  approval: 'IDLE',
  replanning: 'IDLE',
};

const INITIAL_AGENT_RUN: LiveAgentRunState = {
  runSeq: 0,
  running: false,
  submittedAtUtc: null,
  ranAtUtc: null,
  payload: null,
  workflowId: null,
  optimizationId: null,
  dispatchResp: null,
  batchResp: null,
  workflowResp: null,
  approveResp: null,
  apiMeta: {
    dispatch: null,
    batch: null,
    workflowStart: null,
    workflowApprove: null,
  },
  reviewerDecision: 'PENDING',
  apiError: null,
  stageStates: INITIAL_STAGES,
};

function specialtyToCategory(sp: SpecialtyKey): PatientDispatchPayload['emergency_category'] {
  if (sp === 'cardiology') return 'cardiac';
  if (sp === 'trauma_care') return 'trauma';
  if (sp === 'neurology') return 'neurological';
  if (sp === 'orthopaedics') return 'orthopaedic';
  return 'general_emergency';
}

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [report, setReport] = useState<HospitalIntelligenceReport | null>(null);
  const [previousReport, setPreviousReport] = useState<HospitalIntelligenceReport | null>(null);
  const [predictionDeltas, setPredictionDeltas] = useState<Record<string, HospitalInferenceDelta>>({});
  const [mlValidation, setMlValidation] = useState<MLValidationReport | null>(null);
  const [benchmarks, setBenchmarks] = useState<Phase8BenchmarkReport | null>(null);
  const [dashboardSummary, setDashboardSummary] = useState<DashboardSummary | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueuedEmergency[]>([]);
  const [decisionBusyIds, setDecisionBusyIds] = useState<Record<string, boolean>>({});
  const [activeRequests, setActiveRequests] = useState(0);
  const [lastAgentRun, setLastAgentRun] = useState<LiveAgentRunState>(INITIAL_AGENT_RUN);
  const [forecastTimestampUtc, setForecastTimestampUtc] = useState<string>('2025-06-29T20:00:00Z');
  const [liveInference, setLiveInference] = useState<LiveInferenceStatus>({
    running: false,
    lastRunAtUtc: null,
    asOfTimestampUtc: null,
    durationMs: null,
    hospitalCount: null,
    error: null,
    source: 'NONE',
  });
  const [authSession, setAuthSession] = useState<StoredAuthSession | null>(() => loadStoredSession());
  const [authConfig, setAuthConfig] = useState<AuthServerConfig | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  const sessionUser = useMemo(() => {
    if (!authSession?.user) return null;
    const u = authSession.user;
    return {
      name: u.full_name || (u.email ? u.email.split('@')[0] : 'Staff User'),
      role: ROLE_LABELS[u.role] ?? u.role,
      email: u.email || '',
      avatarUrl: u.avatar_url ?? null,
      medoraRole: u.role,
      hospitalCode: u.hospital_code,
    };
  }, [authSession]);

  const logout = useCallback(async () => {
    const token = authSession?.accessToken ?? null;
    clearStoredSession();
    setAuthSession(null);
    setAuthNotice(null);
    await Promise.allSettled([backendLogout(API_BASE_URL), supabaseSignOut(token)]);
  }, [authSession?.accessToken]);

  const signInWithGoogle = useCallback(async (credential: string, rememberMe: boolean): Promise<AuthUserProfile> => {
    const { accessToken, expiresAtMs, user } = await postGoogleCredential(API_BASE_URL, credential);
    const stored: StoredAuthSession = {
      accessToken,
      refreshToken: null,
      expiresAtMs,
      user,
      rememberMe,
    };
    saveStoredSession(stored);
    setAuthSession(stored);
    setAuthNotice(null);
    return user;
  }, []);

  const signIn = useCallback(async (email: string, password: string, rememberMe: boolean): Promise<AuthUserProfile> => {
    const { accessToken, expiresAtMs, user } = await postLocalLogin(API_BASE_URL, email, password);
    const stored: StoredAuthSession = {
      accessToken,
      refreshToken: null,
      expiresAtMs,
      user,
      rememberMe,
    };
    saveStoredSession(stored);
    setAuthSession(stored);
    setAuthNotice(null);
    return user;
  }, []);

  const signUp = useCallback(async (fullName: string, email: string, password: string, confirmPassword: string): Promise<AuthUserProfile> => {
    const { accessToken, expiresAtMs, user } = await postLocalRegister(API_BASE_URL, {
      full_name: fullName,
      email,
      password,
      confirm_password: confirmPassword,
    });
    const stored: StoredAuthSession = {
      accessToken,
      refreshToken: null,
      expiresAtMs,
      user,
      rememberMe: false,
    };
    saveStoredSession(stored);
    setAuthSession(stored);
    setAuthNotice(null);
    return user;
  }, []);

  // Verify stored token / HttpOnly cookie against backend on startup & discover server auth mode.
  useEffect(() => {
    let active = true;
    (async () => {
      const cfg = await fetchServerAuthConfig(API_BASE_URL);
      if (!active) return;
      setAuthConfig(cfg);
      const existing = loadStoredSession();
      if (existing) {
        try {
          const verified = await fetchVerifiedUser(API_BASE_URL, existing.accessToken);
          if (!active) return;
          const updated = { ...existing, user: verified };
          saveStoredSession(updated);
          setAuthSession(updated);
        } catch {
          if (!active) return;
          clearStoredSession();
          setAuthSession(null);
          setAuthNotice('Your session expired. Please sign in again.');
        }
      }
      if (active) setAuthReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Listen for 401/403 responses from api.ts.
  useEffect(() => {
    return onAuthFailure((status, message) => {
      if (status === 401) {
        clearStoredSession();
        setAuthSession(null);
        setAuthNotice(message);
      } else if (status === 403) {
        setAuthNotice(message);
      }
    });
  }, []);

  // Automatic session expiration timer.
  useEffect(() => {
    if (!authSession) return;
    const msLeft = authSession.expiresAtMs - Date.now();
    if (msLeft <= 0) {
      clearStoredSession();
      setAuthSession(null);
      setAuthNotice('Your session expired. Please sign in again.');
      return;
    }
    const timer = window.setTimeout(() => {
      clearStoredSession();
      setAuthSession(null);
      setAuthNotice('Your session expired. Please sign in again.');
    }, Math.min(msLeft, 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [authSession]);

  const [viewMode, setViewModeState] = useState<'staff' | 'admin'>(() => {
    try {
      return window.localStorage.getItem('medora_view_mode') === 'admin' ? 'admin' : 'staff';
    } catch {
      return 'staff';
    }
  });
  const setViewMode = useCallback((mode: 'staff' | 'admin') => {
    setViewModeState(mode);
    try {
      window.localStorage.setItem('medora_view_mode', mode);
    } catch {
      // ignore storage errors
    }
  }, []);
  const isAdminView = viewMode === 'admin';

  const [motion, setMotion] = useState<MotionPreferences>(() => {
    try {
      const saved = window.localStorage.getItem('medora_motion_prefs');
      if (saved) return JSON.parse(saved) as MotionPreferences;
    } catch {
      // ignore storage errors
    }
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return {
      tiltEnabled: !prefersReduced,
      spotlightEnabled: !prefersReduced,
      reduceMotion: Boolean(prefersReduced),
    };
  });

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion-active', motion.reduceMotion);
    try {
      window.localStorage.setItem('medora_motion_prefs', JSON.stringify(motion));
    } catch {
      // ignore storage errors
    }
  }, [motion]);

  const abortRef = useRef<AbortController | null>(null);
  const agentAbortRef = useRef<AbortController | null>(null);
  const staticLoadedRef = useRef<boolean>(false);
  const runSeqRef = useRef<number>(0);
  const liveInfSeqRef = useRef<number>(0);
  const forecastTsRef = useRef<string>(forecastTimestampUtc);
  forecastTsRef.current = forecastTimestampUtc;

  const refreshAll = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    setActiveRequests((n) => n + 1);
    try {
      const health = await checkBackendHealth(ctrl.signal);
      if (ctrl.signal.aborted) return;
      setBackendHealth(health);

      // Phase 1 (fast Home Desk render): fetch essential summary & emergency list FIRST.
      const [sRes, eRes] = await Promise.allSettled([
        health.liveBackendConnected ? getDashboardSummary(ctrl.signal) : Promise.resolve(null),
        health.liveBackendConnected ? listRegisteredEmergencies(50, ctrl.signal) : Promise.resolve(null),
      ]);
      if (ctrl.signal.aborted) return;
      if (sRes.status === 'fulfilled' && sRes.value) setDashboardSummary(sRes.value);
      if (eRes.status === 'fulfilled' && eRes.value && Array.isArray(eRes.value.items)) {
        const mappedStatus = (item: typeof eRes.value.items[number]): QueuedEmergency['status'] => {
          const lower = String(item.status || '').toLowerCase();
          if (lower === 'approved' || lower === 'resolved') return 'APPROVED';
          if (lower === 'rejected' || lower === 'cancelled') return 'REJECTED';
          if (lower === 'failed') return 'FAILED';
          if (lower === 'escalated_external') return 'ESCALATED';
          if (lower === 'coordinating' || item.assessment_status === 'coordinating') return 'EVALUATING';
          if (item.has_assessment === false || item.assessment_status === 'pending') return 'ASSESSMENT_PENDING';
          if (item.assessment_status === 'no_suitable_hospital' && !item.recommended_hospital_id) {
            return 'NO_MATCHING_HOSPITAL';
          }
          return 'AWAITING_HUMAN_APPROVAL';
        };
        const seen = new Set<string>();
        const uniqueItems = eRes.value.items.filter((item) => {
          const key = String(item.emergency_id || '').trim();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setQueue(
          uniqueItems.map((item) => ({
            id: `db-${item.emergency_id}`,
            patientId: item.patient_id,
            emergencyId: item.emergency_id,
            severity: item.severity,
            specialty: item.required_specialty,
            bedType: item.required_bed_type,
            requiresIcu: item.requires_icu,
            requiresVentilator: item.requires_ventilator,
            clinicianId: item.clinician_id,
            latitude: item.latitude,
            longitude: item.longitude,
            submittedAtUtc: item.registered_at_utc,
            status: mappedStatus(item),
            recommendedHospitalId: item.recommended_hospital_id ?? null,
            recommendedHospitalName: item.recommended_hospital_name ?? null,
            distanceKm: item.distance_km ?? null,
            compatibleCount: item.compatible_count ?? 0,
            hasAssessment: Boolean(item.has_assessment),
            assessmentStatus: item.assessment_status,
            availableGeneralBeds: item.confirmed_available_general_beds ?? null,
            availableIcuBeds: item.confirmed_available_icu_beds ?? null,
            availableVentilators: item.confirmed_available_ventilators ?? null,
            recommendedHospitalStatus: item.recommended_hospital_status ?? null,
            approvalStatus: item.approval_status ?? null,
            bedReserved: Boolean(item.bed_reserved),
            allocationId: item.allocation_id ?? null,
            needsReassessment: Boolean(item.needs_reassessment),
            recommendationExplanation: item.recommendation_explanation ?? null,
            executionId: item.latest_execution_id ?? undefined,
            workflowId: item.latest_workflow_id ?? undefined,
            source: 'FASTAPI_LIVE',
          }))
        );
      }
      // Unblock UI immediately while cached/live hospital forecasts load in parallel.
      setLoading(false);

      // Phase 2: Hospital intelligence (server-cached when unchanged) + one-time static validation JSONs.
      const tInf0 = performance.now();
      const reportPromise = health.liveBackendConnected
        ? postHospitalIntelligence(forecastTsRef.current, true, ctrl.signal, false).then((env) => {
            if (env.status === 'OK' && env.data?.report) {
              return {
                report: env.data.report,
                meta: env.data.inference_metadata,
                durationMs: Math.round(performance.now() - tInf0),
              };
            }
            throw new Error(env.error?.message ?? 'Forecast Unavailable.');
          })
        : loadHospitalIntelligence(ctrl.signal).then((r) => ({
            report: r,
            meta: undefined as InferenceMetadata | undefined,
            durationMs: null as number | null,
          }));

      const shouldLoadStatic = !staticLoadedRef.current;
      const [rRes, mRes, bRes] = await Promise.allSettled([
        reportPromise,
        shouldLoadStatic ? loadMLValidation(ctrl.signal) : Promise.resolve(null),
        shouldLoadStatic ? loadPhase8Benchmark(ctrl.signal) : Promise.resolve(null),
      ]);
      if (ctrl.signal.aborted) return;
      if (rRes.status === 'fulfilled') {
        const nextReport = rRes.value.report;
        const meta = rRes.value.meta;
        setReport((prev) => {
          if (prev) setPreviousReport(prev);
          return nextReport;
        });
        if (meta?.prediction_deltas) {
          setPredictionDeltas(meta.prediction_deltas);
        }
        setLiveInference({
          running: false,
          lastRunAtUtc: meta?.predicted_at_utc ?? new Date().toISOString(),
          asOfTimestampUtc: nextReport.as_of_timestamp_utc,
          durationMs: meta?.inference_duration_ms ? Math.round(meta.inference_duration_ms) : rRes.value.durationMs,
          hospitalCount: nextReport.hospitals.length,
          error: null,
          source: meta?.source ?? (health.liveBackendConnected ? 'LIVE_XGBOOST' : 'SNAPSHOT_JSON'),
        });
      } else {
        setError('Unable to load hospital information right now. Please refresh.');
        if (health.liveBackendConnected) {
          setLiveInference((prev) => ({
            ...prev,
            running: false,
            error: 'Forecast Unavailable.',
            source: 'NONE',
          }));
        }
      }
      if (shouldLoadStatic) {
        if (mRes.status === 'fulfilled' && mRes.value) setMlValidation(mRes.value);
        if (bRes.status === 'fulfilled' && bRes.value) setBenchmarks(bRes.value);
        if (mRes.status === 'fulfilled' || bRes.status === 'fulfilled') {
          staticLoadedRef.current = true;
        }
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setLoading(false);
        setActiveRequests((n) => Math.max(0, n - 1));
      }
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (authConfig?.auth_required && !authSession) {
      // Clear protected data cleanly when logged out under strict auth (avoids 401 spam & stale data).
      setReport(null);
      setPreviousReport(null);
      setPredictionDeltas({});
      setDashboardSummary(null);
      setQueue([]);
      setError(null);
      setLoading(false);
      return;
    }
    void refreshAll();
    return () => abortRef.current?.abort();
  }, [authReady, authConfig?.auth_required, authSession?.accessToken, refreshAll]);

  const runLiveModelInference = useCallback(async (customAsOfUtc?: string) => {
    const targetAsOf = customAsOfUtc ?? forecastTimestampUtc;
    const seq = ++liveInfSeqRef.current;
    setForecastTimestampUtc(targetAsOf);
    setLiveInference((prev) => ({ ...prev, running: true, error: null }));
    setActiveRequests((n) => n + 1);
    const t0 = performance.now();
    try {
      const env = await postHospitalIntelligence(targetAsOf, true, undefined, true);
      if (seq !== liveInfSeqRef.current) return;
      if (env.status !== 'OK' || !env.data?.report) {
        throw new Error(env.error?.message ?? 'Forecast Unavailable.');
      }
      const durationMs = Math.round(performance.now() - t0);
      const nextReport = env.data.report;
      const meta = env.data.inference_metadata;
      setReport((prev) => {
        if (prev) setPreviousReport(prev);
        return nextReport;
      });
      if (meta?.prediction_deltas) {
        setPredictionDeltas(meta.prediction_deltas);
      }
      setLiveInference({
        running: false,
        lastRunAtUtc: meta?.predicted_at_utc ?? new Date().toISOString(),
        asOfTimestampUtc: nextReport.as_of_timestamp_utc,
        durationMs: meta?.inference_duration_ms ? Math.round(meta.inference_duration_ms) : durationMs,
        hospitalCount: nextReport.hospitals.length,
        error: null,
        source: meta?.source ?? 'LIVE_XGBOOST',
      });
    } catch (err) {
      if (seq !== liveInfSeqRef.current) return;
      setLiveInference((prev) => ({
        ...prev,
        running: false,
        error: err instanceof Error ? err.message : 'Forecast Unavailable.',
      }));
    } finally {
      setActiveRequests((n) => Math.max(0, n - 1));
    }
  }, [forecastTimestampUtc]);

  const runLiveAgentPipeline = useCallback(
    async (
      payload: PatientDispatchPayload
    ): Promise<{
      ok: boolean;
      error?: string;
      rec?: RealDispatchRecommendation;
      workflowId?: string;
    }> => {
      // Abort any previous in-flight pipeline run so stale responses can NEVER overwrite newer results.
      agentAbortRef.current?.abort();
      const ctrl = new AbortController();
      agentAbortRef.current = ctrl;
      const seq = ++runSeqRef.current;

      const stamp = Date.now().toString().slice(-6);
      const wfId = `WF-${payload.emergency_id}-${stamp}`;
      const optId = `OPT-${payload.emergency_id}-${stamp}`;
      const submittedAtUtc = new Date().toISOString();

      // Immediately clear all previous execution results so zero stale data remains visible.
      setLastAgentRun({
        runSeq: seq,
        running: true,
        submittedAtUtc,
        ranAtUtc: null,
        payload,
        workflowId: wfId,
        optimizationId: optId,
        dispatchResp: null,
        batchResp: null,
        workflowResp: null,
        approveResp: null,
        apiMeta: {
          dispatch: null,
          batch: null,
          workflowStart: null,
          workflowApprove: null,
        },
        reviewerDecision: 'PENDING',
        apiError: null,
        stageStates: {
          emergency: 'RUNNING',
          hospital: 'RUNNING',
          dispatch: 'RUNNING',
          optimization: 'RUNNING',
          orchestrator: 'RUNNING',
          approval: 'IDLE',
          replanning: 'IDLE',
        },
      });
      setActiveRequests((n) => n + 1);

      try {
        // 1. REAL Phase 4 Single Dispatch Recommendation
        const tDisp = performance.now();
        const dRes = await postSingleDispatch(payload, ctrl.signal);
        const dispatchMeta: ApiCallMeta = {
          status: dRes.status,
          completedAtUtc: new Date().toISOString(),
          durationMs: Math.round(performance.now() - tDisp),
        };
        if (seq !== runSeqRef.current || ctrl.signal.aborted) {
          return { ok: false, error: 'Superseded by a newer emergency submission.' };
        }
        if (dRes.status === 'ERROR') {
          const msg = isAdminView
            ? (dRes.error?.message ?? 'Dispatch API returned an error.')
            : 'Unable to find matching hospitals right now.';
          setLastAgentRun((prev) =>
            prev.runSeq !== seq
              ? prev
              : {
                  ...prev,
                  running: false,
                  ranAtUtc: new Date().toISOString(),
                  dispatchResp: dRes,
                  apiMeta: { ...prev.apiMeta, dispatch: dispatchMeta },
                  apiError: msg,
                  stageStates: {
                    ...prev.stageStates,
                    emergency: 'FAILED',
                    hospital: 'IDLE',
                    dispatch: 'FAILED',
                    optimization: 'IDLE',
                    orchestrator: 'IDLE',
                  },
                }
          );
          return { ok: false, error: msg };
        }

        const rec = dRes.data?.recommendation;
        const dState: AgentStageState = rec?.escalation_required ? 'ESCALATED' : 'COMPLETED';

        // 2. REAL Phase 5 Batch Optimization + REAL Phase 6 LangGraph Orchestrator (in parallel)
        const tBatch = performance.now();
        const tWf = performance.now();
        const [bSettled, wSettled] = await Promise.allSettled([
          postBatchOptimization(optId, [payload], payload.request_timestamp_utc, ctrl.signal).then((res) => ({
            res,
            meta: {
              status: res.status,
              completedAtUtc: new Date().toISOString(),
              durationMs: Math.round(performance.now() - tBatch),
            } as ApiCallMeta,
          })),
          postWorkflowStart(wfId, optId, [payload], payload.request_timestamp_utc, ctrl.signal).then((res) => ({
            res,
            meta: {
              status: res.status,
              completedAtUtc: new Date().toISOString(),
              durationMs: Math.round(performance.now() - tWf),
            } as ApiCallMeta,
          })),
        ]);

        if (seq !== runSeqRef.current || ctrl.signal.aborted) {
          return { ok: false, error: 'Superseded by a newer emergency submission.' };
        }

        const bRes = bSettled.status === 'fulfilled' ? bSettled.value.res : null;
        const batchMeta = bSettled.status === 'fulfilled' ? bSettled.value.meta : null;
        const wRes = wSettled.status === 'fulfilled' ? wSettled.value.res : null;
        const wfMeta = wSettled.status === 'fulfilled' ? wSettled.value.meta : null;

        const batchReport = bRes?.data?.report as { pipeline_status?: string } | undefined;
        const optState: AgentStageState =
          !bRes || bRes.status === 'ERROR'
            ? 'UNAVAILABLE'
            : batchReport?.pipeline_status === 'COMPONENT_FAILURE_ESCALATED'
              ? 'UNAVAILABLE'
              : batchReport?.pipeline_status === 'RECOMMENDED'
                ? 'COMPLETED'
                : 'ESCALATED';

        const orchState: AgentStageState =
          !wRes || wRes.status === 'ERROR'
            ? 'FAILED'
            : wRes.data?.interrupted_for_human_approval
              ? 'INTERRUPTED'
              : 'COMPLETED';

        const approvalState: AgentStageState =
          wRes?.data?.interrupted_for_human_approval || rec?.recommended_hospital
            ? 'ESCALATED'
            : 'IDLE';

        setLastAgentRun((prev) =>
          prev.runSeq !== seq
            ? prev
            : {
                runSeq: seq,
                running: false,
                submittedAtUtc,
                ranAtUtc: new Date().toISOString(),
                payload,
                workflowId: wRes?.data?.workflow_id ?? wfId,
                optimizationId: optId,
                dispatchResp: dRes,
                batchResp: bRes,
                workflowResp: wRes,
                approveResp: null,
                apiMeta: {
                  dispatch: dispatchMeta,
                  batch: batchMeta,
                  workflowStart: wfMeta,
                  workflowApprove: null,
                },
                reviewerDecision: 'PENDING',
                apiError: null,
                stageStates: {
                  emergency: 'COMPLETED',
                  hospital: 'COMPLETED',
                  dispatch: dState,
                  optimization: optState,
                  orchestrator: orchState,
                  approval: approvalState,
                  replanning: 'IDLE',
                },
              }
        );

        return { ok: true, rec, workflowId: wRes?.data?.workflow_id ?? wfId };
      } catch (err) {
        if (seq !== runSeqRef.current || ctrl.signal.aborted) {
          return { ok: false, error: 'Superseded by a newer emergency submission.' };
        }
        const msg =
          err instanceof Error
            ? 'Unable to connect to the hospital service. Please try again.'
            : 'Unable to connect.';
        setLastAgentRun((prev) =>
          prev.runSeq !== seq
            ? prev
            : {
                ...prev,
                running: false,
                ranAtUtc: new Date().toISOString(),
                apiError: msg,
                stageStates: {
                  emergency: 'UNAVAILABLE',
                  hospital: 'UNAVAILABLE',
                  dispatch: 'UNAVAILABLE',
                  optimization: 'UNAVAILABLE',
                  orchestrator: 'UNAVAILABLE',
                  approval: 'IDLE',
                  replanning: 'IDLE',
                },
              }
        );
        return { ok: false, error: msg };
      } finally {
        setActiveRequests((n) => Math.max(0, n - 1));
      }
    },
    []
  );

  const applyOrchestrationResult = useCallback(
    (orch: OrchestrateResponse, payload: PatientDispatchPayload) => {
      const seq = ++runSeqRef.current;
      const result = (orch.result ?? {}) as Record<string, unknown>;
      const rec = result.dispatch_recommendation as RealDispatchRecommendation | undefined;
      const optReport = result.optimization_result as Record<string, unknown> | undefined;
      const wfData = result.langgraph_workflow as WorkflowStatusData | undefined;
      const optId = String(result.optimization_id ?? `OPT-${orch.emergency_id}`);
      const nowIso = new Date().toISOString();
      const mapStage = (s?: string): AgentStageState => {
        if (!s) return 'IDLE';
        const lower = s.toLowerCase();
        if (lower === 'completed') return 'COMPLETED';
        if (lower === 'running') return 'RUNNING';
        if (lower === 'failed') return 'FAILED';
        if (lower === 'interrupted') return 'INTERRUPTED';
        if (lower === 'skipped') return 'IDLE';
        return 'IDLE';
      };
      const st = orch.agent_statuses ?? {};
      const wfStatusLower = String(orch.status ?? '').toLowerCase();
      const apprLower = String(orch.approval_status ?? '').toLowerCase();
      const durationMs = Math.round(Number(orch.total_duration_ms ?? 0));

      const derivedDecision: LiveAgentRunState['reviewerDecision'] =
        apprLower === 'approved'
          ? 'APPROVED'
          : apprLower === 'rejected'
            ? 'REJECTED'
            : apprLower === 'escalated_external'
              ? 'ESCALATED_EXTERNAL'
              : 'PENDING';

      const orchestratorStage: AgentStageState =
        wfStatusLower === 'failed' || wfStatusLower === 'cancelled'
          ? 'FAILED'
          : wfStatusLower === 'running'
            ? 'RUNNING'
            : wfStatusLower === 'approved_for_manual_dispatch' || wfStatusLower === 'completed'
              ? 'COMPLETED'
              : wfStatusLower === 'rejected_by_human_reviewer' || wfStatusLower === 'escalated_external'
                ? 'ESCALATED'
                : wfStatusLower === 'awaiting_human_approval' || wfData?.interrupted_for_human_approval
                  ? 'INTERRUPTED'
                  : 'COMPLETED';

      const approvalStage: AgentStageState =
        apprLower === 'approved'
          ? 'COMPLETED'
          : apprLower === 'rejected' || apprLower === 'escalated_external'
            ? 'ESCALATED'
            : apprLower === 'cancelled'
              ? 'FAILED'
              : wfStatusLower === 'awaiting_human_approval' || wfData?.interrupted_for_human_approval || rec?.recommended_hospital
                ? 'ESCALATED'
                : 'IDLE';

      const latestDecisionEntry = Array.isArray(orch.decision_history) && orch.decision_history.length > 0
        ? orch.decision_history[orch.decision_history.length - 1]
        : null;

      setLastAgentRun({
        runSeq: seq,
        running: false,
        submittedAtUtc: orch.created_at_utc ?? nowIso,
        ranAtUtc: orch.completed_at_utc ?? orch.updated_at_utc ?? nowIso,
        payload,
        workflowId: orch.workflow_id,
        optimizationId: optId,
        dispatchResp: rec
          ? {
              contract_version: '1.0.0',
              request_id: orch.execution_id,
              status: rec.escalation_required ? 'ESCALATED' : 'OK',
              data: { recommendation: rec },
              warnings: rec.warnings ?? [],
              timestamp_utc: orch.completed_at_utc ?? nowIso,
            }
          : null,
        batchResp: optReport
          ? {
              contract_version: '1.0.0',
              request_id: orch.execution_id,
              status: optReport.pipeline_status === 'COMPONENT_FAILURE_ESCALATED' ? 'ESCALATED' : 'OK',
              data: { report: optReport },
              warnings: [],
              timestamp_utc: orch.completed_at_utc ?? nowIso,
            }
          : null,
        workflowResp: wfData
          ? {
              contract_version: '1.0.0',
              request_id: orch.execution_id,
              status: wfData.interrupted_for_human_approval && apprLower === 'pending' ? 'INTERRUPTED' : 'OK',
              data: wfData,
              warnings: [],
              timestamp_utc: orch.completed_at_utc ?? nowIso,
            }
          : null,
        approveResp: latestDecisionEntry
          ? {
              contract_version: '1.0.0',
              request_id: orch.execution_id,
              status: 'OK',
              data: wfData ?? null,
              warnings: [],
              timestamp_utc: String(latestDecisionEntry.decided_at_utc ?? orch.updated_at_utc ?? nowIso),
            }
          : null,
        apiMeta: {
          dispatch: rec ? { status: rec.escalation_required ? 'ESCALATED' : 'OK', completedAtUtc: orch.completed_at_utc ?? nowIso, durationMs } : null,
          batch: optReport ? { status: String(optReport.pipeline_status ?? 'OK'), completedAtUtc: orch.completed_at_utc ?? nowIso, durationMs } : null,
          workflowStart: wfData ? { status: wfData.interrupted_for_human_approval ? 'INTERRUPTED' : 'OK', completedAtUtc: orch.completed_at_utc ?? nowIso, durationMs } : null,
          workflowApprove: latestDecisionEntry
            ? { status: String(latestDecisionEntry.decision ?? 'OK'), completedAtUtc: String(latestDecisionEntry.decided_at_utc ?? nowIso), durationMs: 0 }
            : null,
        },
        reviewerDecision: derivedDecision,
        apiError: null,
        stageStates: {
          emergency: mapStage(st.emergency_intelligence),
          hospital: mapStage(st.hospital_intelligence),
          dispatch: rec?.escalation_required ? 'ESCALATED' : mapStage(st.intelligent_dispatch),
          optimization: mapStage(st.resource_optimization),
          orchestrator: orchestratorStage,
          approval: approvalStage,
          replanning:
            st.dynamic_replanning === 'completed'
              ? 'COMPLETED'
              : st.dynamic_replanning === 'failed'
                ? 'FAILED'
                : st.dynamic_replanning === 'running'
                  ? 'RUNNING'
                  : 'IDLE',
        },
      });
    },
    []
  );

  const submitWorkflowApproval = useCallback(
    async (
      decision: 'APPROVED' | 'REJECTED' | 'PARTIALLY_APPROVED' | 'ESCALATED_EXTERNAL',
      reviewerId: string,
      reviewerNote: string,
      approvedEmergencyIds: string[] = []
    ) => {
      const wfId = lastAgentRun.workflowId;
      const expectedSeq = lastAgentRun.runSeq;
      if (!wfId) return;
      const t0 = performance.now();
      try {
        const res = await postWorkflowApprove(wfId, {
          reviewer_id: reviewerId.trim() || 'DR-REVIEWER-01',
          decision,
          approved_emergency_ids: approvedEmergencyIds,
          reviewer_note: reviewerNote.trim() || `Human reviewer marked ${decision}.`,
          decided_at_utc: new Date().toISOString(),
        });
        const approveMeta: ApiCallMeta = {
          status: res.status,
          completedAtUtc: new Date().toISOString(),
          durationMs: Math.round(performance.now() - t0),
        };
        setLastAgentRun((prev) =>
          prev.runSeq !== expectedSeq || prev.workflowId !== wfId
            ? prev
            : {
                ...prev,
                approveResp: res,
                apiMeta: { ...prev.apiMeta, workflowApprove: approveMeta },
                reviewerDecision: decision,
                apiError: res.status === 'ERROR' ? res.error?.message ?? 'Approval failed.' : null,
                stageStates: {
                  ...prev.stageStates,
                  approval: res.status === 'ERROR' ? 'FAILED' : decision === 'APPROVED' ? 'COMPLETED' : 'ESCALATED',
                },
              }
        );
      } catch (err) {
        setLastAgentRun((prev) =>
          prev.runSeq !== expectedSeq || prev.workflowId !== wfId
            ? prev
            : {
                ...prev,
                apiError: isAdminView
                  ? (err instanceof Error ? `Approval API failed: ${err.message}` : 'Approval API failed.')
                  : 'Unable to save your approval decision right now. Please try again.',
              }
        );
      }
    },
    [lastAgentRun.workflowId, lastAgentRun.runSeq]
  );

  const enqueueEmergency = useCallback(
    (sub: EmergencySubmission): { ok: boolean; error?: string } => {
      const cleanedId = sub.emergencyId.trim();
      const cleanedClinician = sub.clinicianId.trim();
      if (!cleanedId || !sub.patientId.trim()) {
        return { ok: false, error: 'Patient ID and Emergency ID are mandatory.' };
      }
      if (!cleanedClinician || BLOCKED_ACTORS.has(cleanedClinician.toLowerCase())) {
        return {
          ok: false,
          error: 'Please enter a valid staff ID to confirm this request.',
        };
      }
      if (queue.some((q) => q.emergencyId === cleanedId)) {
        return { ok: false, error: `Request ID '${cleanedId}' is already in the list.` };
      }
      if (
        !Number.isFinite(sub.latitude) ||
        sub.latitude < -90 ||
        sub.latitude > 90 ||
        !Number.isFinite(sub.longitude) ||
        sub.longitude < -180 ||
        sub.longitude > 180
      ) {
        return { ok: false, error: 'Please enter a valid map location.' };
      }

      const itemId = `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: QueuedEmergency = {
        id: itemId,
        patientId: sub.patientId.trim(),
        emergencyId: cleanedId,
        severity: sub.severity,
        specialty: sub.specialty,
        bedType: sub.bedType,
        requiresIcu: sub.requiresIcu,
        requiresVentilator: sub.requiresVentilator,
        clinicianId: cleanedClinician,
        latitude: sub.latitude,
        longitude: sub.longitude,
        submittedAtUtc: new Date().toISOString(),
        status: 'EVALUATING',
        recommendedHospitalId: null,
        recommendedHospitalName: null,
        distanceKm: null,
        compatibleCount: 0,
        source: 'FASTAPI_LIVE',
      };
      setQueue((prev) => [entry, ...prev].slice(0, 120));

      const payload: PatientDispatchPayload = {
        patient_id: entry.patientId,
        emergency_id: entry.emergencyId,
        latitude: entry.latitude,
        longitude: entry.longitude,
        emergency_category: specialtyToCategory(entry.specialty),
        clinician_confirmed_severity: entry.severity,
        severity_source: 'clinician_confirmed',
        confirmed_by_clinician_id: entry.clinicianId,
        required_specialty: entry.specialty,
        requires_icu: entry.requiresIcu,
        requires_ventilator: entry.requiresVentilator,
        required_bed_type: entry.bedType,
        request_timestamp_utc: report?.as_of_timestamp_utc ?? '2025-06-29T20:00:00Z',
      };

      // Persist in backend first, then run the canonical 7-agent /ai/orchestrate pipeline
      // so every submitted emergency has ONE unique record, ONE execution, and ONE approval entry.
      // Never block on cached backendHealth state — always send the real POST request.
      const registerAndOrchestrate = async () => {
        const regRes = await postRegisterEmergency({
          emergency_id: entry.emergencyId,
          patient_id: entry.patientId,
          clinician_id: entry.clinicianId,
          severity: entry.severity,
          required_specialty: entry.specialty,
          required_bed_type: entry.bedType,
          emergency_category: specialtyToCategory(entry.specialty),
          latitude: entry.latitude,
          longitude: entry.longitude,
          requires_icu: entry.requiresIcu,
          requires_ventilator: entry.requiresVentilator,
          requires_oxygen: Boolean(sub.requiresOxygen),
          patient_condition: sub.patientCondition?.trim() || null,
          operational_notes: sub.operationalNotes?.trim() || null,
          request_timestamp_utc: payload.request_timestamp_utc,
        });
        if (!regRes.ok) {
          throw new Error(regRes.error ?? 'Emergency registration failed.');
        }
        setBackendHealth((prev) =>
          prev ? { ...prev, liveBackendConnected: true, dataSourceMode: 'FASTAPI_LIVE' } : prev
        );
        const orch = await postOrchestrateRegistered(entry.emergencyId, payload.request_timestamp_utc);
        applyOrchestrationResult(orch, payload);
        return orch;
      };

      void registerAndOrchestrate()
        .then((orch) => {
          const resultObj = (orch.result ?? {}) as Record<string, unknown>;
          const recObj = resultObj.dispatch_recommendation as RealDispatchRecommendation | undefined;
          const top = recObj?.recommended_hospital ?? null;
          const matchedHosp = top
            ? report?.hospitals.find((h) => h.profile.hospital_id === top.hospital_id)
            : undefined;
          const hName = matchedHosp?.profile.hospital_name ?? top?.hospital_id ?? null;
          setQueue((prev) =>
            prev.map((q) =>
              q.id === itemId
                ? {
                    ...q,
                    status: top ? 'AWAITING_HUMAN_APPROVAL' : 'NO_MATCHING_HOSPITAL',
                    recommendedHospitalId: top?.hospital_id ?? null,
                    recommendedHospitalName: hName,
                    distanceKm: top?.distance_km ?? null,
                    compatibleCount: top ? 1 + (recObj?.alternative_hospitals?.length ?? 0) : 0,
                    hasAssessment: true,
                    assessmentStatus: top ? 'assessed' : 'no_suitable_hospital',
                    availableGeneralBeds: matchedHosp?.observed_dispatchable_resources.available_general_beds ?? null,
                    availableIcuBeds: matchedHosp?.observed_dispatchable_resources.available_icu_beds ?? null,
                    availableVentilators: matchedHosp?.observed_dispatchable_resources.available_ventilators ?? null,
                    recommendedHospitalStatus: matchedHosp?.dispatch_assessment.operating_status ?? null,
                    approvalStatus: orch.approval_status ?? 'pending',
                    recommendationExplanation: recObj?.recommendation_explanation ?? null,
                    executionId: orch.execution_id,
                    workflowId: orch.workflow_id,
                    source: 'FASTAPI_LIVE',
                  }
                : q
            )
          );
          void getDashboardSummary().then(setDashboardSummary).catch(() => {});
        })
        .catch((err) => {
          const rawMsg = err instanceof Error ? err.message : '';
          const msg = isAdminView
            ? (rawMsg || 'Unable to complete request.')
            : friendlyError(rawMsg, 'Unable to complete request right now. Please try again.');
          setError(msg);
          setQueue((prev) =>
            prev.map((q) =>
              q.id === itemId
                ? { ...q, status: 'FAILED', rejectionNote: msg }
                : q
            )
          );
        });

      return { ok: true };
    },
    [queue, report, applyOrchestrationResult, isAdminView]
  );

  const submitEmergencyAsync = useCallback(
    async (
      sub: EmergencySubmission
    ): Promise<{ ok: boolean; emergencyId?: string; status?: number; error?: string }> => {
      const cleanedId = sub.emergencyId.trim();
      const cleanedPatientId = sub.patientId.trim();
      const cleanedClinician = sub.clinicianId.trim();
      if (!cleanedId || !cleanedPatientId) {
        return { ok: false, error: 'Patient ID and Emergency ID are mandatory.' };
      }
      if (!cleanedClinician || BLOCKED_ACTORS.has(cleanedClinician.toLowerCase())) {
        return { ok: false, error: 'Please enter a valid staff ID to confirm this request.' };
      }
      if (
        !Number.isFinite(sub.latitude) ||
        sub.latitude < -90 ||
        sub.latitude > 90 ||
        !Number.isFinite(sub.longitude) ||
        sub.longitude < -180 ||
        sub.longitude > 180
      ) {
        return { ok: false, error: 'Please enter a valid map location.' };
      }

      const payload: PatientDispatchPayload = {
        patient_id: cleanedPatientId,
        emergency_id: cleanedId,
        latitude: sub.latitude,
        longitude: sub.longitude,
        emergency_category: specialtyToCategory(sub.specialty),
        clinician_confirmed_severity: sub.severity,
        severity_source: 'clinician_confirmed',
        confirmed_by_clinician_id: cleanedClinician,
        required_specialty: sub.specialty,
        requires_icu: sub.requiresIcu,
        requires_ventilator: sub.requiresVentilator,
        required_bed_type: sub.bedType,
        request_timestamp_utc: report?.as_of_timestamp_utc ?? '2025-06-29T20:00:00Z',
      };

      // Always hit POST /api/v1/emergencies directly — never gate on stale backendHealth
      // and never silently report "saved locally" if the backend rejected or failed.
      let regRes: Awaited<ReturnType<typeof postRegisterEmergency>>;
      try {
        regRes = await postRegisterEmergency({
          emergency_id: cleanedId,
          patient_id: cleanedPatientId,
          clinician_id: cleanedClinician,
          severity: sub.severity,
          required_specialty: sub.specialty,
          required_bed_type: sub.bedType,
          emergency_category: specialtyToCategory(sub.specialty),
          latitude: sub.latitude,
          longitude: sub.longitude,
          requires_icu: sub.requiresIcu,
          requires_ventilator: sub.requiresVentilator,
          requires_oxygen: Boolean(sub.requiresOxygen),
          patient_condition: sub.patientCondition?.trim() || null,
          operational_notes: sub.operationalNotes?.trim() || null,
          request_timestamp_utc: payload.request_timestamp_utc,
        });
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : '';
        return {
          ok: false,
          error: isAdminView
            ? (rawMsg || 'Network error while contacting POST /api/v1/emergencies.')
            : 'Unable to reach the hospital service right now. Request was not saved — please try again.',
        };
      }

      if (!regRes.ok || !regRes.emergency) {
        const rawErr = regRes.error ?? `Emergency registration failed (HTTP ${regRes.status}).`;
        return {
          ok: false,
          status: regRes.status,
          error: isAdminView
            ? rawErr
            : friendlyError(rawErr, 'Unable to register this emergency request. Please check your details and try again.'),
        };
      }

      const saved = regRes.emergency;
      setBackendHealth((prev) =>
        prev ? { ...prev, liveBackendConnected: true, dataSourceMode: 'FASTAPI_LIVE' } : prev
      );

      const itemId = `db-${saved.emergency_id}`;
      const entry: QueuedEmergency = {
        id: itemId,
        patientId: saved.patient_id,
        emergencyId: saved.emergency_id,
        severity: saved.severity,
        specialty: saved.required_specialty,
        bedType: saved.required_bed_type,
        requiresIcu: saved.requires_icu,
        requiresVentilator: saved.requires_ventilator,
        clinicianId: saved.clinician_id,
        latitude: saved.latitude,
        longitude: saved.longitude,
        submittedAtUtc: saved.registered_at_utc,
        status: 'EVALUATING',
        recommendedHospitalId: null,
        recommendedHospitalName: null,
        distanceKm: null,
        compatibleCount: 0,
        source: 'FASTAPI_LIVE',
      };
      setQueue((prev) => [entry, ...prev.filter((q) => q.emergencyId !== saved.emergency_id)].slice(0, 120));
      void getDashboardSummary().then(setDashboardSummary).catch(() => {});

      void postOrchestrateRegistered(saved.emergency_id, payload.request_timestamp_utc)
        .then((orch) => {
          applyOrchestrationResult(orch, payload);
          const resultObj = (orch.result ?? {}) as Record<string, unknown>;
          const recObj = resultObj.dispatch_recommendation as RealDispatchRecommendation | undefined;
          const top = recObj?.recommended_hospital ?? null;
          const matchedHosp = top
            ? report?.hospitals.find((h) => h.profile.hospital_id === top.hospital_id)
            : undefined;
          const hName = matchedHosp?.profile.hospital_name ?? top?.hospital_id ?? null;
          setQueue((prev) =>
            prev.map((q) =>
              q.id === itemId
                ? {
                    ...q,
                    status: top ? 'AWAITING_HUMAN_APPROVAL' : 'NO_MATCHING_HOSPITAL',
                    recommendedHospitalId: top?.hospital_id ?? null,
                    recommendedHospitalName: hName,
                    distanceKm: top?.distance_km ?? null,
                    compatibleCount: top ? 1 + (recObj?.alternative_hospitals?.length ?? 0) : 0,
                    hasAssessment: true,
                    assessmentStatus: top ? 'assessed' : 'no_suitable_hospital',
                    availableGeneralBeds: matchedHosp?.observed_dispatchable_resources.available_general_beds ?? null,
                    availableIcuBeds: matchedHosp?.observed_dispatchable_resources.available_icu_beds ?? null,
                    availableVentilators: matchedHosp?.observed_dispatchable_resources.available_ventilators ?? null,
                    recommendedHospitalStatus: matchedHosp?.dispatch_assessment.operating_status ?? null,
                    approvalStatus: orch.approval_status ?? 'pending',
                    recommendationExplanation: recObj?.recommendation_explanation ?? null,
                    executionId: orch.execution_id,
                    workflowId: orch.workflow_id,
                    source: 'FASTAPI_LIVE',
                  }
                : q
            )
          );
          void getDashboardSummary().then(setDashboardSummary).catch(() => {});
        })
        .catch((err) => {
          const rawMsg = err instanceof Error ? err.message : '';
          const msg = isAdminView
            ? (rawMsg || 'Coordination failed after registration.')
            : friendlyError(rawMsg, 'Request saved, but checking hospitals could not finish. Please retry from System Activity.');
          setError(msg);
          setQueue((prev) =>
            prev.map((q) =>
              q.id === itemId ? { ...q, status: 'ASSESSMENT_PENDING', rejectionNote: msg } : q
            )
          );
        });

      return { ok: true, emergencyId: saved.emergency_id, status: regRes.status };
    },
    [report, applyOrchestrationResult, isAdminView]
  );

  const enqueueBurst = useCallback(
    (count: number) => {
      const specs: SpecialtyKey[] = ['cardiology', 'trauma_care', 'neurology', 'orthopaedics', 'emergency_care'];
      const sevs: SeverityLevel[] = ['critical', 'high', 'moderate', 'low'];
      const beds: BedType[] = ['icu', 'emergency', 'general'];
      const stamp = Date.now().toString().slice(-5);
      for (let i = 0; i < Math.min(count, 10); i++) {
        enqueueEmergency({
          patientId: `BURST-P${stamp}-${i + 1}`,
          emergencyId: `EMG-BURST-${stamp}-${i + 1}`,
          severity: sevs[i % sevs.length],
          specialty: specs[i % specs.length],
          bedType: beds[i % beds.length],
          requiresIcu: beds[i % beds.length] === 'icu',
          requiresVentilator: i % 3 === 0,
          clinicianId: `DR-TRIAGE-0${(i % 4) + 1}`,
          latitude: 12.97 + (i % 7) * 0.025,
          longitude: 80.17 + (i % 5) * 0.028,
        });
      }
    },
    [enqueueEmergency]
  );

  const updateEmergencyStatus = useCallback(
    (id: string, status: QueuedEmergency['status'], note?: string) => {
      const target = queue.find((q) => q.id === id);
      if (!target) return;

      // Always send Approve / Reject through the real backend approval & LangGraph resume endpoint
      // tied to THIS emergency's own execution_id (never lastAgentRun, never fake optimistic success!).
      if (status === 'APPROVED' || status === 'REJECTED') {
        const action = status === 'APPROVED' ? 'approve' : 'reject';
        const reviewer = authSession?.user.email || target.clinicianId || 'DR-REVIEWER-01';
        const reason = note?.trim() || (status === 'APPROVED' ? `Approved from Home Desk for ${target.emergencyId}` : `Rejected from Home Desk for ${target.emergencyId}`);

        setError(null);
        const runDecision = async () => {
          if (target.executionId) {
            const res = await postApprovalAction(target.executionId, action, {
              reviewer_id: reviewer,
              reason,
              approved_emergency_ids: status === 'APPROVED' ? [target.emergencyId] : [],
            });
            if (res.status >= 400) {
              const rawMsg = String(res.data.message ?? res.data.detail ?? '');
              throw new Error(
                isAdminView
                  ? (rawMsg || `Approval action failed (HTTP ${res.status}).`)
                  : friendlyError(rawMsg, 'Unable to save your decision right now. Please try again.')
              );
            }
            return res.data;
          }
          if (target.workflowId) {
            const res = await postWorkflowApprove(target.workflowId, {
              reviewer_id: reviewer,
              decision: status,
              approved_emergency_ids: status === 'APPROVED' ? [target.emergencyId] : [],
              reviewer_note: reason,
              decided_at_utc: new Date().toISOString(),
            });
            if (res.status === 'ERROR') {
              throw new Error(res.error?.message ?? 'Approval action failed.');
            }
            return res;
          }
          throw new Error(`No coordination run found for ${target.emergencyId}. Run coordination first.`);
        };

        if (decisionBusyIds[id]) return;
        setDecisionBusyIds((prev) => ({ ...prev, [id]: true }));
        void runDecision()
          .then(async (resData) => {
            const dObj = (resData ?? {}) as Record<string, unknown>;
            if (dObj.status === 'PARTIAL_OK' && dObj.workflow_resume_status === 'resume_failed') {
              setError(
                isAdminView
                  ? `Decision saved, but workflow resume failed: ${String(dObj.workflow_resume_error ?? 'retry needed')}`
                  : 'Decision saved. Coordination needs a quick retry to finish.'
              );
            }
            await refreshAll();
          })
          .catch((err) => {
            const rawMsg = err instanceof Error ? err.message : '';
            setError(
              isAdminView
                ? (rawMsg || 'Unable to save approval decision.')
                : friendlyError(rawMsg, 'Unable to save your decision right now. Please try again.')
            );
          })
          .finally(() => {
            setDecisionBusyIds((prev) => {
              const next = { ...prev };
              delete next[id];
              return next;
            });
          });
        return;
      }

      if (target.emergencyId && backendHealth?.liveBackendConnected) {
        void patchEmergencyStatus(
          target.emergencyId,
          status.toLowerCase(),
          note ?? `Updated from desk by ${target.clinicianId}`
        )
          .then(() => refreshAll())
          .catch((err) => setError(err instanceof Error ? err.message : 'Unable to update status.'));
      }
    },
    [queue, decisionBusyIds, authSession?.user.email, backendHealth?.liveBackendConnected, refreshAll, isAdminView]
  );

  const clearCompletedQueue = useCallback(() => {
    setQueue((prev) => prev.filter((q) => q.status === 'QUEUED' || q.status === 'EVALUATING' || q.status === 'AWAITING_HUMAN_APPROVAL'));
  }, []);

  const value = useMemo<DataContextValue>(
    () => ({
      report,
      previousReport,
      predictionDeltas,
      mlValidation,
      benchmarks,
      dashboardSummary,
      backendHealth,
      loading,
      error,
      refreshAll,
      forecastTimestampUtc,
      setForecastTimestampUtc,
      liveInference,
      runLiveModelInference,
      lastAgentRun,
      runLiveAgentPipeline,
      applyOrchestrationResult,
      submitWorkflowApproval,
      queue,
      activeRequests,
      enqueueEmergency,
      submitEmergencyAsync,
      enqueueBurst,
      updateEmergencyStatus,
      decisionBusyIds,
      clearCompletedQueue,
      motion,
      setMotion,
      sessionUser,
      authSession,
      authConfig,
      authReady,
      authNotice,
      clearAuthNotice,
      signIn,
      signInWithGoogle,
      signUp,
      logout,
      viewMode,
      setViewMode,
      isAdminView,
    }),
    [
      report,
      previousReport,
      predictionDeltas,
      mlValidation,
      benchmarks,
      dashboardSummary,
      backendHealth,
      loading,
      error,
      refreshAll,
      forecastTimestampUtc,
      setForecastTimestampUtc,
      liveInference,
      runLiveModelInference,
      lastAgentRun,
      runLiveAgentPipeline,
      applyOrchestrationResult,
      submitWorkflowApproval,
      queue,
      activeRequests,
      enqueueEmergency,
      submitEmergencyAsync,
      enqueueBurst,
      updateEmergencyStatus,
      decisionBusyIds,
      clearCompletedQueue,
      motion,
      sessionUser,
      authSession,
      authConfig,
      authReady,
      authNotice,
      clearAuthNotice,
      signIn,
      signInWithGoogle,
      signUp,
      logout,
      viewMode,
      setViewMode,
      isAdminView,
    ]
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider.');
  return ctx;
}
