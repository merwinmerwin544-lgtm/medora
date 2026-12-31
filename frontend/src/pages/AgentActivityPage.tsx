import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Siren,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useData, type AgentStageState } from '../context/DataContext';
import { friendlyError, friendlyEventMessage, friendlyRecommendationReason, friendlyStatus } from '../lib/labels';
import { buildAuthenticatedWsUrl, canApproveExecutions } from '../lib/auth';
import {
  getExecutionAgent,
  getExecutionDetail,
  getModelsStatus,
  getRegisteredEmergency,
  listExecutions,
  postApprovalAction,
  postOrchestrateRegistered,
  postRegisterEmergency,
  WS_URL,
  type AgentDetailRecord,
  type BloodGroup,
  type ModelsStatusResponse,
  type OrchestrateResponse,
  type PatientDispatchPayload,
  type RegisteredEmergency,
  type TimelineEvent,
} from '../lib/api';
import type { BedType, SeverityLevel, SpecialtyKey } from '../types/mediflow';
import { GlassPanel, MagneticButton } from '../components/GlassEffects';
import { AgentDetailDrawer } from '../components/AgentDetailDrawer';
import { HumanApprovalDrawer, OrchestratorDrawer } from '../components/WorkflowApprovalDrawers';

const STAGE_TO_AGENT_ID: Record<string, string> = {
  emergency: 'emergency_intelligence',
  hospital: 'hospital_intelligence',
  dispatch: 'intelligent_dispatch',
  optimization: 'resource_optimization',
  orchestrator: 'multi_agent_orchestrator',
  approval: 'human_approval_gate',
  replanning: 'dynamic_replanning',
};

type CardDisplayState = AgentStageState | 'SKIPPED' | 'NO_REPLANNING';

const STAGE_LABEL: Record<CardDisplayState, string> = {
  IDLE: 'Not Executed',
  RUNNING: 'Processing',
  COMPLETED: 'Completed Successfully',
  SKIPPED: 'Not Executed',
  NO_REPLANNING: 'No Hospital Change Needed',
  INTERRUPTED: 'Paused for Approval',
  ESCALATED: 'Waiting for Approval',
  UNAVAILABLE: 'Needs Attention',
  FAILED: 'Unable to Complete',
};

const FLOW_AGENTS = [
  { key: 'emergency', agentId: 'emergency_intelligence', label: '1. Emergency Assessment', kind: 'agent' as const },
  { key: 'hospital', agentId: 'hospital_intelligence', label: '2. Hospital Information', kind: 'agent' as const },
  { key: 'dispatch', agentId: 'intelligent_dispatch', label: '3. Hospital Recommendation', kind: 'agent' as const },
  { key: 'optimization', agentId: 'resource_optimization', label: '4. Best Hospital Selection', kind: 'agent' as const },
  { key: 'orchestrator', agentId: 'multi_agent_orchestrator', label: '5. Coordination Process', kind: 'workflow' as const },
  { key: 'approval', agentId: 'human_approval_gate', label: '6. Approval Required', kind: 'workflow' as const },
  { key: 'replanning', agentId: 'dynamic_replanning', label: '7. Find Another Hospital', kind: 'agent' as const },
];

const STAGE_BADGE: Record<CardDisplayState, string> = {
  IDLE: 'bg-slate-500/10 text-slate-600',
  RUNNING: 'bg-purple-500/15 text-purple-700',
  COMPLETED: 'bg-emerald-500/15 text-emerald-700',
  SKIPPED: 'bg-amber-500/15 text-amber-800',
  NO_REPLANNING: 'bg-sky-500/15 text-sky-800',
  INTERRUPTED: 'bg-[#a78bfa]/20 text-[#5b3cc4]',
  ESCALATED: 'bg-amber-500/15 text-amber-800',
  UNAVAILABLE: 'bg-rose-500/12 text-rose-700',
  FAILED: 'bg-rose-500/15 text-rose-700',
};

function rawStatusToCardState(raw?: string | null): CardDisplayState {
  if (!raw) return 'IDLE';
  const lower = raw.toLowerCase();
  if (lower === 'completed' || lower === 'approved' || lower === 'approved_for_manual_dispatch') return 'COMPLETED';
  if (lower === 'running' || lower === 'in_progress') return 'RUNNING';
  if (lower === 'skipped') return 'SKIPPED';
  if (lower === 'interrupted' || lower === 'awaiting_human_approval') return 'INTERRUPTED';
  if (lower === 'escalated' || lower === 'escalated_external' || lower === 'rejected' || lower === 'rejected_by_human_reviewer') return 'ESCALATED';
  if (lower === 'unavailable') return 'UNAVAILABLE';
  if (lower === 'failed' || lower === 'cancelled') return 'FAILED';
  return 'IDLE';
}

function formatUtcTime(iso?: string | null): string {
  if (!iso) return '—';
  return iso.length >= 19 ? `${iso.slice(11, 19)} UTC` : iso;
}

function makeFreshEmergencyId(): string {
  return `EMG-LIVE-${Math.floor(100 + Math.random() * 900)}`;
}

export const AgentActivityPage: React.FC = () => {
  const {
    backendHealth,
    report,
    previousReport,
    predictionDeltas,
    forecastTimestampUtc,
    liveInference,
    runLiveModelInference,
    lastAgentRun,
    applyOrchestrationResult,
    submitWorkflowApproval,
    isAdminView,
    refreshAll,
    authSession,
  } = useData();
  const isViewerRole = false;
  const canDispatch = true;
  const canApproveAction = canApproveExecutions(authSession?.user.role);

  const [emergencyId, setEmergencyId] = useState<string>(() => lastAgentRun.payload?.emergency_id ?? makeFreshEmergencyId());
  const [patientId, setPatientId] = useState<string>(() => lastAgentRun.payload?.patient_id ?? 'DEMO-P101');
  const [clinicianId, setClinicianId] = useState<string>(() => lastAgentRun.payload?.confirmed_by_clinician_id ?? 'DR-CARD-01');
  const [reviewerNote, setReviewerNote] = useState('Reviewed recommended hospital and confirmed availability.');
  const [severity, setSeverity] = useState<SeverityLevel>(() => lastAgentRun.payload?.clinician_confirmed_severity ?? 'critical');
  const [specialty, setSpecialty] = useState<SpecialtyKey>(() => lastAgentRun.payload?.required_specialty ?? 'cardiology');
  const [bedType, setBedType] = useState<BedType>(() => lastAgentRun.payload?.required_bed_type ?? 'icu');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>('unknown');
  const [requiresVentilator, setRequiresVentilator] = useState<boolean>(() => lastAgentRun.payload?.requires_ventilator ?? true);
  const [requiresOxygen, setRequiresOxygen] = useState<boolean>(false);
  const [latitude, setLatitude] = useState<string>(() => (lastAgentRun.payload ? String(lastAgentRun.payload.latitude) : '13.0827'));
  const [longitude, setLongitude] = useState<string>(() => (lastAgentRun.payload ? String(lastAgentRun.payload.longitude) : '80.2707'));
  const [registering, setRegistering] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [orchError, setOrchError] = useState<string | null>(null);
  const [coordSuccessMsg, setCoordSuccessMsg] = useState<string | null>(null);
  const [coordPermissionMsg, setCoordPermissionMsg] = useState<string | null>(null);
  const [registeredEmergency, setRegisteredEmergency] = useState<RegisteredEmergency | null>(null);
  const [predQuery, setPredQuery] = useState('');
  const [wsConnected, setWsConnected] = useState(false);
  const [wsEvents, setWsEvents] = useState<TimelineEvent[]>([]);
  const [modelsInfo, setModelsInfo] = useState<ModelsStatusResponse | null>(null);
  const [orchRunning, setOrchRunning] = useState(false);
  const [inlineDecisionBusy, setInlineDecisionBusy] = useState(false);
  const [orchExecId, setOrchExecId] = useState<string | null>(null);
  const [orchExecMeta, setOrchExecMeta] = useState<{
    status: string;
    approval_status: string;
    created_at_utc?: string;
    updated_at_utc?: string | null;
    completed_at_utc?: string | null;
    total_duration_ms?: number | null;
  } | null>(null);
  const [backendAgentStatuses, setBackendAgentStatuses] = useState<Record<string, string>>({});
  const [backendAgentRecords, setBackendAgentRecords] = useState<Record<string, AgentDetailRecord>>({});
  const [execLoadError, setExecLoadError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState('');
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerRecord, setDrawerRecord] = useState<AgentDetailRecord | null>(null);
  const [orchDrawerOpen, setOrchDrawerOpen] = useState(false);
  const [approvalDrawerOpen, setApprovalDrawerOpen] = useState(false);

  const hydrateFromFullExecution = (full: OrchestrateResponse, fallbackPayload?: PatientDispatchPayload) => {
    setOrchExecId(full.execution_id);
    setOrchExecMeta({
      status: full.status,
      approval_status: full.approval_status ?? 'pending',
      created_at_utc: full.created_at_utc,
      updated_at_utc: full.updated_at_utc,
      completed_at_utc: full.completed_at_utc,
      total_duration_ms: full.total_duration_ms,
    });
    setBackendAgentStatuses(full.agent_statuses ?? {});
    if (full.agents && typeof full.agents === 'object') {
      setBackendAgentRecords(full.agents);
    }
    if (Array.isArray(full.timeline) && full.timeline.length > 0) {
      setWsEvents(full.timeline);
    }
    const resObj = (full.result ?? {}) as Record<string, unknown>;
    const assessedPayload = (resObj.emergency_assessment as PatientDispatchPayload | undefined) ?? fallbackPayload;
    if (assessedPayload) {
      applyOrchestrationResult(full, assessedPayload);
    }
  };

  const refreshLatestExecution = (signal?: AbortSignal, targetExecId?: string | null) => {
    setExecLoadError(null);
    if (targetExecId) {
      getExecutionDetail(targetExecId, signal)
        .then((full) => {
          hydrateFromFullExecution(full);
          void refreshAll();
        })
        .catch((err) => {
          if (signal?.aborted) return;
          setExecLoadError(err instanceof Error ? err.message : 'Unable to load updated workflow status.');
        });
      return;
    }
    listExecutions(1, signal)
      .then((res) => {
        const latest = res.items?.[0];
        if (!latest) {
          setOrchExecId(null);
          setOrchExecMeta(null);
          setBackendAgentStatuses({});
          setBackendAgentRecords({});
          return null;
        }
        setOrchExecId(latest.execution_id);
        setBackendAgentStatuses(latest.agent_statuses ?? {});
        return getExecutionDetail(latest.execution_id, signal);
      })
      .then((full) => {
        if (full) hydrateFromFullExecution(full);
      })
      .catch((err) => {
        if (signal?.aborted) return;
        setExecLoadError(err instanceof Error ? err.message : 'Unable to load latest workflow status.');
      });
  };

  const [searchParams] = useSearchParams();
  const requestedExecId = searchParams.get('executionId');
  const requestedEmergencyId = searchParams.get('emergencyId');

  // Restore exact requested execution (?executionId=... or ?emergencyId=...) or latest execution from backend.
  useEffect(() => {
    const ctrl = new AbortController();
    getModelsStatus(ctrl.signal)
      .then(setModelsInfo)
      .catch(() => {});
    if (requestedExecId) {
      refreshLatestExecution(ctrl.signal, requestedExecId);
    } else if (requestedEmergencyId) {
      getRegisteredEmergency(requestedEmergencyId, ctrl.signal)
        .then((emg) => {
          setRegisteredEmergency(emg);
          setEmergencyId(emg.emergency_id);
          setPatientId(emg.patient_id);
          setClinicianId(emg.clinician_id);
          setSeverity(emg.severity);
          setSpecialty(emg.required_specialty);
          setBedType(emg.required_bed_type);
          setRequiresVentilator(emg.requires_ventilator);
          setRequiresOxygen(Boolean(emg.requires_oxygen));
          setLatitude(String(emg.latitude));
          setLongitude(String(emg.longitude));
          if (emg.latest_execution_id) {
            refreshLatestExecution(ctrl.signal, emg.latest_execution_id);
          }
        })
        .catch(() => {
          refreshLatestExecution(ctrl.signal);
        });
    } else if (backendHealth?.liveBackendConnected) {
      refreshLatestExecution(ctrl.signal);
    }
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendHealth?.liveBackendConnected, requestedExecId, requestedEmergencyId]);

  // Open side drawer and fetch actual standardized backend record for the clicked agent.
  const openAgentDrawer = async (cardKey: string, title: string) => {
    if (cardKey === 'orchestrator') {
      setOrchDrawerOpen(true);
      return;
    }
    if (cardKey === 'approval') {
      setApprovalDrawerOpen(true);
      return;
    }

    setDrawerOpen(true);
    setDrawerTitle(title);
    setDrawerError(null);
    setDrawerRecord(null);

    const agentId = STAGE_TO_AGENT_ID[cardKey];
    if (!agentId) {
      setDrawerLoading(false);
      setDrawerRecord(null);
      return;
    }

    if (!orchExecId) {
      setDrawerLoading(false);
      setDrawerRecord(null);
      return;
    }

    setDrawerLoading(true);
    try {
      const rec = await getExecutionAgent(orchExecId, agentId);
      setDrawerRecord(rec);
    } catch (err) {
      setDrawerError(
        isAdminView
          ? (err instanceof Error ? err.message : 'Failed to load agent execution details.')
          : 'Unable to load step details right now.'
      );
    } finally {
      setDrawerLoading(false);
    }
  };

  // Subscribe to real-time backend WebSocket execution stream (zero fake timers).
  useEffect(() => {
    if (!backendHealth?.liveBackendConnected) {
      setWsConnected(false);
      return;
    }
    let socket: WebSocket | null = null;
    let hospitalRefreshTimer: number | null = null;
    try {
      socket = new WebSocket(buildAuthenticatedWsUrl(WS_URL));
      socket.onopen = () => setWsConnected(true);
      socket.onclose = () => setWsConnected(false);
      socket.onerror = () => setWsConnected(false);
      socket.onmessage = (msg) => {
        try {
          const evt = JSON.parse(msg.data as string) as TimelineEvent;
          if (evt.event_type === 'connected') return;
          if (evt.event_type === 'hospital_updated') {
            if (hospitalRefreshTimer !== null) window.clearTimeout(hospitalRefreshTimer);
            hospitalRefreshTimer = window.setTimeout(() => {
              hospitalRefreshTimer = null;
              void refreshAll();
            }, 350);
          }
          if (
            evt.event_type === 'approval_approve' ||
            evt.event_type === 'approval_reject' ||
            evt.event_type === 'approval_escalate' ||
            evt.event_type === 'workflow_cancelled' ||
            evt.event_type === 'replanning_completed' ||
            evt.event_type === 'replanning_no_alternative' ||
            evt.event_type === 'approval_required'
          ) {
            refreshLatestExecution();
          }
          setWsEvents((prev) => {
            const key = `${evt.execution_id ?? ''}|${evt.timestamp_utc}|${evt.event_type}|${evt.message}`;
            const exists = prev.some(
              (p) => `${p.execution_id ?? ''}|${p.timestamp_utc}|${p.event_type}|${p.message}` === key
            );
            return exists ? prev : [...prev.slice(-49), evt];
          });
          if (evt.agent && evt.status) {
            setBackendAgentStatuses((prev) => ({ ...prev, [evt.agent!]: evt.status! }));
          }
        } catch {
          // ignore malformed frames
        }
      };
    } catch {
      setWsConnected(false);
    }
    return () => {
      if (hospitalRefreshTimer !== null) window.clearTimeout(hospitalRefreshTimer);
      socket?.close();
    };
  }, [backendHealth?.liveBackendConnected, refreshAll]);

  const isCurrentEmergencyRegistered = Boolean(
    registeredEmergency && registeredEmergency.emergency_id === emergencyId.trim()
  );

  const validateRegistrationInputs = (): string | null => {
    const eid = emergencyId.trim();
    const pid = patientId.trim();
    const cid = clinicianId.trim();
    const blocked = new Set(['llm', 'ai', 'agent', 'bot', 'gpt', 'chatgpt', 'gemini', 'claude', 'auto', 'system']);
    if (!eid) return 'Emergency ID is required.';
    if (!pid) return 'Patient ID is required.';
    if (!cid) return 'Human Clinician ID is required.';
    if (blocked.has(cid.toLowerCase())) {
      return 'AI/LLM/automated actors cannot confirm severity. Enter a valid human clinician ID.';
    }
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!latitude.trim() || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      return 'Latitude must be a valid number between -90 and 90.';
    }
    if (!longitude.trim() || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return 'Longitude must be a valid number between -180 and 180.';
    }
    return null;
  };

  const handleRunLiveAnalysis = async () => {
    setRegError(null);
    setOrchError(null);
    const validationErr = validateRegistrationInputs();
    if (validationErr) {
      setRegError(validationErr);
      return;
    }
    if (!backendHealth?.liveBackendConnected) {
      setRegError(
        isAdminView
          ? 'FastAPI backend is offline. Start ai_engine_api.main on 127.0.0.1:8000 first.'
          : 'Unable to load information. Please try again.'
      );
      return;
    }
    setRegistering(true);
    try {
      const payload = buildPayload();
      const res = await postRegisterEmergency({
        emergency_id: payload.emergency_id,
        patient_id: payload.patient_id,
        clinician_id: payload.confirmed_by_clinician_id,
        severity: payload.clinician_confirmed_severity,
        required_specialty: payload.required_specialty,
        required_bed_type: payload.required_bed_type,
        emergency_category: payload.emergency_category,
        blood_group: bloodGroup,
        latitude: payload.latitude,
        longitude: payload.longitude,
        requires_icu: payload.requires_icu,
        requires_ventilator: payload.requires_ventilator,
        requires_oxygen: requiresOxygen,
        required_resources: {
          requires_icu: payload.requires_icu,
          requires_ventilator: payload.requires_ventilator,
          requires_oxygen: requiresOxygen,
          bed_type: payload.required_bed_type,
          blood_group: bloodGroup,
        },
        request_timestamp_utc: payload.request_timestamp_utc,
      });
      if (!res.ok || !res.emergency) {
        setRegisteredEmergency(null);
        setRegError(
          isAdminView
            ? (res.error ?? `Emergency registration failed (HTTP ${res.status}).`)
            : 'Emergency registration failed. Please check the entered details.'
        );
        return;
      }
      setRegisteredEmergency(res.emergency);
    } catch (err) {
      setRegisteredEmergency(null);
      setRegError(
        isAdminView
          ? (err instanceof Error ? err.message : 'Emergency registration request failed.')
          : 'Emergency registration failed.'
      );
    } finally {
      setRegistering(false);
    }
  };

  const handleRunOrchestratorWS = async (targetEmgOverride?: RegisteredEmergency) => {
    if (orchRunning || registering || running) return;
    setOrchError(null);
    setCoordSuccessMsg(null);
    setCoordPermissionMsg(null);
    if (!canDispatch) {
      setCoordPermissionMsg(
        'Your account does not have permission to start AI coordination. Only Dispatch Operators and Administrators can run emergency coordination.'
      );
      return;
    }
    const activeTarget = targetEmgOverride ?? (
      registeredEmergency && registeredEmergency.emergency_id === emergencyId.trim()
        ? registeredEmergency
        : null
    );
    if (!activeTarget) {
      setOrchError('Please register this emergency first.');
      return;
    }
    if (!backendHealth?.liveBackendConnected) {
      setOrchError(
        isAdminView
          ? 'FastAPI backend is offline. Start ai_engine_api.main on 127.0.0.1:8000 first.'
          : 'Unable to load information. Please try again.'
      );
      return;
    }
    setOrchRunning(true);
    setWsEvents([]);
    setOrchExecId(null);
    setOrchExecMeta(null);
    setBackendAgentStatuses({});
    setBackendAgentRecords({});
    setDrawerOpen(false);
    try {
      const res = await postOrchestrateRegistered(
        activeTarget.emergency_id,
        forecastTimestampUtc
      );
      // Hydrate top flow strip, all 7 cards, timestamps, recommendation panel, and approval state from ONE record.
      hydrateFromFullExecution(res, activeTarget.patient_request);
      setCoordSuccessMsg(
        isAdminView
          ? `AI coordination completed (${res.execution_id}) — all 7 stages executed and paused for approval.`
          : `Coordination completed (Case Reference: ${res.execution_id}) — all 7 steps ran and are waiting for approval.`
      );
      // Refresh persisted emergency status from DB so UI shows latest backend status.
      try {
        const refreshed = await getRegisteredEmergency(activeTarget.emergency_id);
        setRegisteredEmergency(refreshed);
      } catch {
        // Non-fatal status refresh error
      }
    } catch (err) {
      setOrchError(
        isAdminView
          ? (err instanceof Error ? err.message : 'AI coordination orchestration failed.')
          : 'Something went wrong. Please try again.'
      );
    } finally {
      setOrchRunning(false);
    }
  };

  // One-click prominent header button: validates RBAC, registers emergency if needed, then runs full 7-stage workflow.
  const handleTopRunCoordination = async () => {
    if (orchRunning || registering || running) return;
    setOrchError(null);
    setCoordSuccessMsg(null);
    setCoordPermissionMsg(null);
    if (!canDispatch) {
      setCoordPermissionMsg(
        'Your account does not have permission to start AI coordination. Only Dispatch Operators and Administrators can run emergency coordination.'
      );
      return;
    }
    // Always attempt the real backend request instead of gating on cached backendHealth state.
    if (registeredEmergency && registeredEmergency.emergency_id === emergencyId.trim()) {
      await handleRunOrchestratorWS(registeredEmergency);
      return;
    }

    const validationErr = validateRegistrationInputs();
    if (validationErr) {
      setOrchError(validationErr);
      return;
    }
    setRegistering(true);
    let newlyRegistered: RegisteredEmergency | null = null;
    try {
      const payload = buildPayload();
      const regRes = await postRegisterEmergency({
        emergency_id: payload.emergency_id,
        patient_id: payload.patient_id,
        clinician_id: payload.confirmed_by_clinician_id,
        severity: payload.clinician_confirmed_severity,
        required_specialty: payload.required_specialty,
        required_bed_type: payload.required_bed_type,
        emergency_category: payload.emergency_category,
        blood_group: bloodGroup,
        latitude: payload.latitude,
        longitude: payload.longitude,
        requires_icu: payload.requires_icu,
        requires_ventilator: payload.requires_ventilator,
        requires_oxygen: requiresOxygen,
        required_resources: {
          requires_icu: payload.requires_icu,
          requires_ventilator: payload.requires_ventilator,
          requires_oxygen: requiresOxygen,
          bed_type: payload.required_bed_type,
          blood_group: bloodGroup,
        },
        request_timestamp_utc: payload.request_timestamp_utc,
      });
      if (!regRes.ok || !regRes.emergency) {
        if (regRes.status === 409) {
          // Already registered in DB (e.g., after page refresh): reuse the existing record and run a fresh coordination!
          try {
            const existing = await getRegisteredEmergency(payload.emergency_id);
            newlyRegistered = existing;
            setRegisteredEmergency(existing);
          } catch {
            setOrchError(
              isAdminView
                ? (regRes.error ?? `Emergency '${payload.emergency_id}' already exists.`)
                : 'Emergency already exists. Generate a new Emergency ID or refresh.'
            );
            return;
          }
        } else {
          setOrchError(
            isAdminView
              ? (regRes.error ?? `Emergency registration failed (HTTP ${regRes.status}).`)
              : 'Emergency registration failed. Please check the entered details.'
          );
          return;
        }
      } else {
        newlyRegistered = regRes.emergency;
        setRegisteredEmergency(newlyRegistered);
      }
    } catch (err) {
      setOrchError(
        isAdminView
          ? (err instanceof Error ? err.message : 'Emergency registration request failed.')
          : 'Emergency registration failed. Please try again.'
      );
      return;
    } finally {
      setRegistering(false);
    }

    if (newlyRegistered) {
      await handleRunOrchestratorWS(newlyRegistered);
    }
  };

  // Keep form fields synchronized whenever a newer pipeline run starts from any page (/allocation, /command-centre, etc.)
  useEffect(() => {
    const p = lastAgentRun.payload;
    if (!p) return;
    setEmergencyId(p.emergency_id);
    setPatientId(p.patient_id);
    setClinicianId(p.confirmed_by_clinician_id);
    setSeverity(p.clinician_confirmed_severity);
    setSpecialty(p.required_specialty);
    setBedType(p.required_bed_type);
    setRequiresVentilator(p.requires_ventilator);
    setLatitude(String(p.latitude));
    setLongitude(String(p.longitude));
  }, [lastAgentRun.runSeq, lastAgentRun.payload]);

  const buildPayload = (): PatientDispatchPayload => ({
    patient_id: patientId.trim(),
    emergency_id: emergencyId.trim(),
    latitude: Number(latitude),
    longitude: Number(longitude),
    emergency_category:
      specialty === 'cardiology'
        ? 'cardiac'
        : specialty === 'trauma_care'
          ? 'trauma'
          : specialty === 'neurology'
            ? 'neurological'
            : specialty === 'orthopaedics'
              ? 'orthopaedic'
              : 'general_emergency',
    clinician_confirmed_severity: severity,
    severity_source: 'clinician_confirmed',
    confirmed_by_clinician_id: clinicianId.trim(),
    required_specialty: specialty,
    requires_icu: bedType === 'icu',
    requires_ventilator: requiresVentilator,
    required_bed_type: bedType,
    request_timestamp_utc: forecastTimestampUtc,
  });

  const {
    runSeq,
    running,
    submittedAtUtc,
    ranAtUtc,
    dispatchResp,
    batchResp,
    workflowResp,
    approveResp,
    apiMeta,
    apiError,
    stageStates,
    reviewerDecision,
    workflowId,
    optimizationId,
  } = lastAgentRun;

  const activeEmgId = lastAgentRun.payload?.emergency_id ?? null;
  const formDiffersFromActiveRun = Boolean(activeEmgId && emergencyId.trim() !== activeEmgId);

  const rec = dispatchResp?.data?.recommendation;
  const wfData = workflowResp?.data;
  const hap = wfData?.human_approval_payload;
  const advisoryRankings = hap?.advisory_phase4_rankings ?? [];
  const topHospitalId = rec?.recommended_hospital?.hospital_id ?? null;
  const hasActiveExecution = Boolean(orchExecId || activeEmgId || wfData);

  // SINGLE SOURCE OF TRUTH driving both the top progress strip and all 7 cards below.
  const resolveCardState = (cardKey: string): CardDisplayState => {
    if (running) {
      return stageStates[cardKey] ?? 'RUNNING';
    }
    if (!hasActiveExecution) {
      return 'IDLE';
    }
    if (cardKey === 'replanning') {
      const rpRec = backendAgentRecords.dynamic_replanning;
      const rpOut = (rpRec?.output ?? {}) as Record<string, unknown>;
      const rpStatus = String(rpOut.status ?? '');
      const backendSt = backendAgentStatuses.dynamic_replanning;
      const apprPending = (orchExecMeta?.approval_status ?? 'pending').toLowerCase() === 'pending';
      if (apprPending && (backendSt === 'not_executed' || backendSt === 'idle')) {
        return 'IDLE';
      }
      if (apprPending && backendSt === 'awaiting_human_approval') {
        return 'ESCALATED';
      }
      if (backendSt === 'completed' && rpStatus === 'NO_REPLANNING_REQUIRED') {
        return 'NO_REPLANNING';
      }
      if (backendSt) return rawStatusToCardState(backendSt);
      return stageStates.replanning ?? 'IDLE';
    }
    const agentId = STAGE_TO_AGENT_ID[cardKey];
    if (cardKey === 'orchestrator') {
      const backendSt = backendAgentStatuses.multi_agent_orchestrator;
      if (backendSt && backendSt !== 'not_executed') return rawStatusToCardState(backendSt);
      if (orchExecMeta?.status) return rawStatusToCardState(orchExecMeta.status);
      return stageStates.orchestrator ?? 'IDLE';
    }
    if (cardKey === 'approval') {
      const apprRaw = orchExecMeta?.approval_status?.toLowerCase();
      if (apprRaw === 'approved') return 'COMPLETED';
      if (apprRaw === 'rejected' || apprRaw === 'escalated_external') return 'ESCALATED';
      if (apprRaw === 'cancelled') return 'FAILED';
      const backendSt = backendAgentStatuses.human_approval_gate;
      if (backendSt && backendSt !== 'not_executed') return rawStatusToCardState(backendSt);
      if (orchExecMeta?.status?.toLowerCase() === 'awaiting_human_approval') return 'ESCALATED';
      if (approveResp?.status === 'OK') {
        return reviewerDecision === 'APPROVED' ? 'COMPLETED' : 'ESCALATED';
      }
      return stageStates.approval ?? 'IDLE';
    }
    if (agentId) {
      const backendSt = backendAgentStatuses[agentId];
      if (backendSt) return rawStatusToCardState(backendSt);
      return stageStates[cardKey] ?? 'IDLE';
    }
    return stageStates[cardKey] ?? 'IDLE';
  };

  const predictionRows = useMemo(() => {
    const list = report?.hospitals ?? [];
    const q = predQuery.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (h) =>
            h.profile.hospital_id.toLowerCase().includes(q) ||
            h.profile.hospital_name.toLowerCase().includes(q) ||
            h.profile.city.toLowerCase().includes(q)
        )
      : list;
    // Always surface the active recommended hospital at the top when present.
    const sorted = [...filtered].sort((a, b) => {
      if (topHospitalId) {
        if (a.profile.hospital_id === topHospitalId) return -1;
        if (b.profile.hospital_id === topHospitalId) return 1;
      }
      return a.profile.hospital_id.localeCompare(b.profile.hospital_id);
    });
    return q ? sorted.slice(0, 20) : sorted.slice(0, 10);
  }, [report, predQuery, topHospitalId]);

  const stageCards: Array<{
    key: string;
    agentId?: string;
    kind: 'agent' | 'workflow';
    title: string;
    icon: React.FC<{ className?: string }>;
    badgeId: string | null;
    lastRunAt: string | null;
    detail: string;
  }> = [
    {
      key: 'emergency',
      agentId: 'emergency_intelligence',
      kind: 'agent',
      title: '1. Emergency Assessment',
      icon: Siren,
      badgeId: activeEmgId ? `Request: ${activeEmgId}` : null,
      lastRunAt: backendAgentRecords.emergency_intelligence?.completed_at ?? orchExecMeta?.created_at_utc ?? null,
      detail: lastAgentRun.payload
        ? `Reviewed ${lastAgentRun.payload.emergency_id} (${lastAgentRun.payload.clinician_confirmed_severity} urgency, ${lastAgentRun.payload.required_specialty.replace('_', ' ')}).`
        : 'Checks patient details, urgency level, and required care.',
    },
    {
      key: 'hospital',
      agentId: 'hospital_intelligence',
      kind: 'agent',
      title: '2. Hospital Information',
      icon: Activity,
      badgeId: activeEmgId ? `Request: ${activeEmgId}` : null,
      lastRunAt: backendAgentRecords.hospital_intelligence?.completed_at ?? orchExecMeta?.completed_at_utc ?? null,
      detail:
        running
          ? `Checking 50 hospitals for ${activeEmgId}…`
          : liveInference.source === 'LIVE_XGBOOST'
            ? `Hospital forecasts updated for ${liveInference.hospitalCount} hospitals.`
            : `${report?.summary.operational_count ?? 38} open · ${report?.summary.temporarily_limited_count ?? 10} limited · ${report?.summary.completely_unavailable_count ?? 2} closed.`,
    },
    {
      key: 'dispatch',
      agentId: 'intelligent_dispatch',
      kind: 'agent',
      title: '3. Hospital Recommendation',
      icon: GitBranch,
      badgeId: rec ? `Request: ${rec.emergency_id}` : activeEmgId ? `Request: ${activeEmgId}` : null,
      lastRunAt: backendAgentRecords.intelligent_dispatch?.completed_at ?? orchExecMeta?.completed_at_utc ?? null,
      detail: running
        ? `Finding matching hospitals for ${activeEmgId}…`
        : rec
          ? `Best match: ${rec.recommended_hospital?.hospital_id ?? 'None'} (${rec.recommended_hospital?.distance_km ?? '—'} km away) · ${rec.rejected_hospitals.length} unsuitable excluded.`
          : 'Matches patient needs, open beds, and distance.',
    },
    {
      key: 'optimization',
      agentId: 'resource_optimization',
      kind: 'agent',
      title: '4. Best Hospital Selection',
      icon: Cpu,
      badgeId: isAdminView && optimizationId ? `Batch: ${optimizationId}` : null,
      lastRunAt: backendAgentRecords.resource_optimization?.completed_at ?? orchExecMeta?.completed_at_utc ?? null,
      detail: running
        ? `Checking beds and staff…`
        : backendAgentRecords.resource_optimization?.error
          ? (isAdminView ? backendAgentRecords.resource_optimization.error : 'Automatic assignment unavailable. Please review manually.')
          : batchResp
            ? backendHealth?.ortoolsAvailable
              ? `Result: ${friendlyStatus((batchResp.data?.report as { pipeline_status?: string } | undefined)?.pipeline_status ?? batchResp.status)}`
              : isAdminView
                ? 'OR-Tools solver unavailable on Windows.'
                : 'Automatic assignment unavailable. Please review manually.'
            : 'Checks beds, ventilators, and staff so nothing is double-booked.',
    },
    {
      key: 'orchestrator',
      kind: 'workflow',
      title: '5. Coordination Process',
      icon: Bot,
      badgeId: workflowId ? `${isAdminView ? 'Workflow' : 'Reference'}: ${workflowId}` : null,
      lastRunAt: orchExecMeta?.updated_at_utc ?? orchExecMeta?.completed_at_utc ?? ranAtUtc ?? null,
      detail: running
        ? 'Coordinating steps…'
        : hasActiveExecution
          ? `Status: ${friendlyStatus(orchExecMeta?.status ?? (wfData?.interrupted_for_human_approval ? 'awaiting_human_approval' : wfData?.pipeline_status ?? 'completed'))}.`
          : backendHealth?.langgraphAvailable
            ? 'Ready to coordinate steps and wait for approval.'
            : 'Manual review mode active.',
    },
    {
      key: 'approval',
      kind: 'workflow',
      title: '6. Approval Required',
      icon: ShieldCheck,
      badgeId: workflowId ? `${isAdminView ? 'Workflow' : 'Reference'}: ${workflowId}` : null,
      lastRunAt: orchExecMeta?.updated_at_utc ?? null,
      detail: running
        ? 'Waiting for results…'
        : approveResp || (orchExecMeta?.approval_status && orchExecMeta.approval_status !== 'pending')
          ? `Decision saved: ${friendlyStatus(orchExecMeta?.approval_status ?? reviewerDecision)}. Nothing is booked automatically.`
          : hasActiveExecution
            ? 'Waiting for staff approval before hospital assignment.'
            : 'Staff must approve every recommendation.',
    },
    {
      key: 'replanning',
      agentId: 'dynamic_replanning',
      kind: 'agent',
      title: '7. Find Another Hospital',
      icon: RefreshCw,
      badgeId: activeEmgId ? `Request: ${activeEmgId}` : null,
      lastRunAt: backendAgentRecords.dynamic_replanning?.completed_at ?? null,
      detail: (() => {
        const rpRec = backendAgentRecords.dynamic_replanning;
        const rpState = resolveCardState('replanning');
        const rpOut = (rpRec?.output ?? {}) as Record<string, unknown>;
        const backup = rpOut.backup_hospital as Record<string, unknown> | null | undefined;
        const primary = rpOut.primary_hospital as Record<string, unknown> | null | undefined;
        const triggerCount = Number(rpOut.trigger_count ?? 0);
        const dur = typeof rpRec?.duration_ms === 'number' ? `${Math.round(rpRec.duration_ms)} ms` : null;
        if (rpState === 'FAILED') {
          return isAdminView
            ? (rpRec?.error ?? 'Dynamic Replanning failed.')
            : 'Unable to check backup hospitals right now.';
        }
        if (rpState === 'RUNNING') {
          return `Checking backup hospitals for ${activeEmgId}…`;
        }
        if (rpState === 'NO_REPLANNING' && backup?.hospital_id) {
          const deltaRaw = typeof backup.distance_delta_km === 'number' ? backup.distance_delta_km : null;
          const deltaTxt = deltaRaw !== null ? ` (${deltaRaw >= 0 ? '+' : ''}${deltaRaw.toFixed(1)} km)` : '';
          return isAdminView
            ? `No replanning needed · Backup verified: ${String(backup.hospital_id)} (${String(backup.distance_km ?? '—')} km${deltaTxt}) · CP-SAT: ${String(rpOut.solver_status ?? 'OK')}${dur ? ` · ${dur}` : ''}`
            : `No hospital change needed. Backup ready: ${String(backup.hospital_id)} (${String(backup.distance_km ?? '—')} km away).`;
        }
        if (rpState === 'COMPLETED' && backup?.hospital_id) {
          const deltaRaw = typeof backup.distance_delta_km === 'number' ? backup.distance_delta_km : null;
          const deltaTxt = deltaRaw !== null ? ` (${deltaRaw >= 0 ? '+' : ''}${deltaRaw.toFixed(1)} km)` : '';
          const alertTxt =
            rpOut.status === 'REPLANNING_TRIGGERED_ALTERNATIVE_READY'
              ? ` · ${triggerCount} alert${triggerCount === 1 ? '' : 's'} detected`
              : primary?.hospital_id
                ? ` · Primary ${String(primary.hospital_id)} OK`
                : '';
          return isAdminView
            ? `Backup: ${String(backup.hospital_id)} (${String(backup.distance_km ?? '—')} km${deltaTxt})${alertTxt} · CP-SAT: ${String(rpOut.solver_status ?? 'OK')}${dur ? ` · ${dur}` : ''}`
            : `Alternative hospital found: ${String(backup.hospital_id)} (${String(backup.distance_km ?? '—')} km away)${alertTxt}.`;
        }
        if (rpState === 'COMPLETED' && rpOut.status === 'NO_ALTERNATIVE_AVAILABLE') {
          return 'No backup hospital meets all requirements — manual review advised.';
        }
        if (rpState === 'COMPLETED' && rpOut.status === 'NO_PRIMARY_TO_REPLACE') {
          return 'No primary hospital matched; manual escalation needed.';
        }
        if (rpState === 'SKIPPED' || rpState === 'IDLE') {
          return isAdminView
            ? 'Not executed on this run — click Run AI Coordination for live Phase 7 replanning evaluation.'
            : 'Not executed yet. Click Start Coordination to check for backup hospitals.';
        }
        return 'Checks live hospital changes, surge risk, and backup hospitals.';
      })(),
    },
  ];

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#241931]">System Activity</h1>
          <p className="text-sm text-[#564666] mt-1">
            {isAdminView
              ? 'Admin View · Connected to ai_engine_api.main (XGBoost, Dispatch, OR-Tools, LangGraph).'
              : 'Register an emergency, update hospital forecasts, and review recommended hospitals.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleTopRunCoordination()}
            disabled={orchRunning || registering || running || !backendHealth?.liveBackendConnected}
            title={
              canDispatch
                ? 'Start the complete 7-stage emergency coordination workflow'
                : 'Requires Dispatch Operator or Administrator permission'
            }
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition shadow-[0_10px_22px_-8px_rgba(124,92,214,0.65)] ${
              canDispatch
                ? 'bg-gradient-to-r from-[#7c5cd6] to-[#ec4899] text-white hover:brightness-105 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                : 'bg-slate-200/80 text-slate-600 cursor-pointer hover:bg-slate-200'
            }`}
          >
            {orchRunning || registering ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Bot className="w-3.5 h-3.5" />
            )}
            {orchRunning || registering ? 'Running Coordination…' : 'Run AI Coordination'}
          </button>
          <button
            type="button"
            onClick={() => void runLiveModelInference()}
            disabled={liveInference.running || !backendHealth?.liveBackendConnected}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#a78bfa] text-white hover:bg-[#9370f7] disabled:opacity-50 cursor-pointer transition shadow-[0_8px_18px_-8px_rgba(167,139,250,0.7)]"
          >
            {liveInference.running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Update Hospital Forecasts
          </button>
          <span
            className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
              backendHealth?.liveBackendConnected
                ? 'bg-emerald-500/15 text-emerald-700'
                : 'bg-amber-500/15 text-amber-800'
            }`}
          >
            {backendHealth?.liveBackendConnected
              ? isAdminView
                ? `FastAPI Connected · OR-Tools: ${backendHealth.ortoolsAvailable ? 'ON' : 'WinError 127'} · LangGraph: ${backendHealth.langgraphAvailable ? 'ON' : 'OFF'}`
                : 'Connected'
              : 'Unable to Connect'}
          </span>
        </div>
      </div>

      {coordPermissionMsg && (
        <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-xs text-amber-900 bg-amber-500/10 border border-amber-400/35 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{coordPermissionMsg}</span>
        </GlassPanel>
      )}

      {orchError && (
        <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-xs text-rose-800 bg-rose-500/10 border border-rose-400/35 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{orchError}</span>
        </GlassPanel>
      )}

      {coordSuccessMsg && !orchError && (
        <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-xs text-emerald-800 bg-emerald-500/10 border border-emerald-400/35 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{coordSuccessMsg}</span>
        </GlassPanel>
      )}

      {liveInference.error && (
        <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-xs text-rose-800 bg-rose-500/10 border border-rose-400/30 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{isAdminView ? `Forecast error: ${liveInference.error}` : 'Forecast Unavailable. Current bed counts are still shown.'}</span>
        </GlassPanel>
      )}

      {liveInference.source === 'LIVE_XGBOOST' && (
        <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-xs text-emerald-800 bg-emerald-500/10 border border-emerald-400/30 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {isAdminView ? (
              <><strong>Verified Live Model Inference:</strong> All 3 XGBoost pipelines executed for <code>{liveInference.asOfTimestampUtc}</code> across {liveInference.hospitalCount} hospitals in <strong>{liveInference.durationMs} ms</strong>.</>
            ) : (
              <><strong>Forecasts Updated:</strong> Expected bed usage and demand refreshed for {liveInference.hospitalCount} hospitals.</>
            )}
          </span>
        </GlassPanel>
      )}

      {/* Time Window Selector */}
      <GlassPanel variant="subtle" reflect={false} className="rounded-3xl p-4 space-y-2.5 border border-[#a78bfa]/25">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">
              Forecast Time Window
            </div>
            <p className="text-[11px] text-[#564666]">
              Choose a time to update expected bed usage and emergency demand for all 50 hospitals.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Morning · Mar 15, 08:00', ts: '2025-03-15T08:00:00Z' },
              { label: 'Afternoon · May 10, 14:00', ts: '2025-05-10T14:00:00Z' },
              { label: 'Evening · Jun 29, 20:00', ts: '2025-06-29T20:00:00Z' },
            ].map((p) => (
              <button
                key={p.ts}
                type="button"
                disabled={liveInference.running || !backendHealth?.liveBackendConnected}
                onClick={() => void runLiveModelInference(p.ts)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                  forecastTimestampUtc === p.ts
                    ? 'bg-[#a78bfa] text-white border-[#a78bfa]'
                    : 'bg-white/75 text-[#4a3a5c] border-white/95 hover:bg-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Simple Plain-Language Summary Cards for Focus Hospital (Top Recommended or H001) */}
        {(() => {
          const focus =
            report?.hospitals.find((h) => h.profile.hospital_id === (topHospitalId ?? 'H001')) ??
            report?.hospitals[0];
          if (!focus) return null;
          const o = focus.observed_dispatchable_resources;
          const f = focus.forecast_t_plus_3h;
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
              <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/20 p-3">
                <div className="text-[10px] font-bold uppercase text-emerald-800">Current Available Beds ({focus.profile.hospital_id})</div>
                <div className="text-lg font-extrabold text-[#241931] mt-0.5">
                  {o.available_general_beds} Gen · {o.available_icu_beds} ICU
                </div>
                <div className="text-[10px] text-[#564666]">Currently open for patients.</div>
              </div>
              <div className="rounded-2xl bg-[#a78bfa]/10 border border-[#a78bfa]/25 p-3">
                <div className="text-[10px] font-bold uppercase text-[#5b3cc4]">Expected General Bed Usage</div>
                <div className="text-lg font-extrabold text-[#241931] mt-0.5">
                  {f.predicted_occupied_general_beds_raw.toFixed(0)} beds
                </div>
                <div className="text-[10px] text-[#564666]">Estimate for 3 hours ahead.</div>
              </div>
              <div className="rounded-2xl bg-[#a78bfa]/10 border border-[#a78bfa]/25 p-3">
                <div className="text-[10px] font-bold uppercase text-[#5b3cc4]">Expected ICU Bed Usage</div>
                <div className="text-lg font-extrabold text-[#241931] mt-0.5">
                  {f.predicted_occupied_icu_beds_raw.toFixed(0)} ICU
                </div>
                <div className="text-[10px] text-[#564666]">Estimate for 3 hours ahead.</div>
              </div>
              <div className="rounded-2xl bg-pink-500/8 border border-pink-400/25 p-3">
                <div className="text-[10px] font-bold uppercase text-pink-700">Expected Emergency Demand</div>
                <div className="text-lg font-extrabold text-[#241931] mt-0.5">
                  ~{f.predicted_emergency_arrivals_next_3h_raw.toFixed(0)} patients
                </div>
                <div className="text-[10px] text-[#564666]">Demand level: <strong>{friendlyStatus(f.advisory_surge_risk_indicator)}</strong>.</div>
              </div>
            </div>
          );
        })()}
      </GlassPanel>

      {/* Submission Panel — hidden for read-only Viewers */}
      {!isViewerRole && (
      <GlassPanel variant="strong" reflect={false} className="rounded-3xl p-6 space-y-3">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-[#4a3a5c]">Emergency ID</label>
              <button
                type="button"
                onClick={() => setEmergencyId(makeFreshEmergencyId())}
                className="text-[11px] font-semibold text-[#7c5ce0] hover:underline cursor-pointer"
              >
                New ID
              </button>
            </div>
            <input value={emergencyId} onChange={(e) => setEmergencyId(e.target.value)} className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Patient ID</label>
            <input value={patientId} onChange={(e) => setPatientId(e.target.value)} className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Staff ID</label>
            <input value={clinicianId} onChange={(e) => setClinicianId(e.target.value)} className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Urgency Level</label>
            <select value={severity} onChange={(e) => setSeverity(e.target.value as SeverityLevel)} className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2">
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="moderate">Moderate</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Specialty</label>
            <select value={specialty} onChange={(e) => setSpecialty(e.target.value as SpecialtyKey)} className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2">
              <option value="cardiology">Cardiology</option>
              <option value="neurology">Neurology</option>
              <option value="trauma_care">Trauma Care</option>
              <option value="orthopaedics">Orthopaedics</option>
              <option value="emergency_care">Emergency Care</option>
              <option value="critical_care">Critical Care</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Bed Type</label>
            <select value={bedType} onChange={(e) => setBedType(e.target.value as BedType)} className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2">
              <option value="icu">ICU</option>
              <option value="emergency">Emergency</option>
              <option value="general">General</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Blood Group</label>
            <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value as BloodGroup)} className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2">
              <option value="unknown">Unknown / Not Specified</option>
              <option value="A+">A+</option>
              <option value="A-">A-</option>
              <option value="B+">B+</option>
              <option value="B-">B-</option>
              <option value="AB+">AB+</option>
              <option value="AB-">AB-</option>
              <option value="O+">O+</option>
              <option value="O-">O-</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Lat</label>
              <input value={latitude} onChange={(e) => setLatitude(e.target.value)} className="w-full rounded-xl bg-white/80 border border-white/95 px-2.5 py-2" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Lon</label>
              <input value={longitude} onChange={(e) => setLongitude(e.target.value)} className="w-full rounded-xl bg-white/80 border border-white/95 px-2.5 py-2" />
            </div>
          </div>
          <div className="flex flex-col justify-end gap-2 lg:col-span-4 sm:flex-row sm:items-center sm:justify-between pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#4a3a5c]">
                <input type="checkbox" checked={requiresVentilator} onChange={(e) => setRequiresVentilator(e.target.checked)} className="accent-[#a78bfa]" />
                Requires Ventilator
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#4a3a5c]">
                <input type="checkbox" checked={requiresOxygen} onChange={(e) => setRequiresOxygen(e.target.checked)} className="accent-[#a78bfa]" />
                Requires Oxygen
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <MagneticButton variant="primary" onClick={() => void handleRunLiveAnalysis()} disabled={registering || running || orchRunning}>
                {registering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Siren className="w-4 h-4" />}
                Register Emergency
              </MagneticButton>
              <button
                type="button"
                disabled={registering || running || orchRunning || !backendHealth?.liveBackendConnected || !isCurrentEmergencyRegistered}
                title={
                  isCurrentEmergencyRegistered
                    ? 'Start checking hospitals for this emergency'
                    : 'Register the emergency first'
                }
                onClick={() => void handleRunOrchestratorWS()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/85 border border-[#a78bfa]/50 text-xs font-semibold text-[#5b3cc4] hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {orchRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bot className="w-3.5 h-3.5" />}
                Run AI Coordination
              </button>
            </div>
          </div>
        </div>

        {isCurrentEmergencyRegistered && registeredEmergency && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>
                Registered <code>{registeredEmergency.emergency_id}</code> · Status:{' '}
                <strong>{registeredEmergency.status.replace(/_/g, ' ')}</strong> · Patient:{' '}
                <code>{registeredEmergency.patient_id}</code> · Blood Group:{' '}
                <strong>{registeredEmergency.blood_group ?? 'unknown'}</strong>
                {registeredEmergency.requires_oxygen ? ' · Oxygen: Yes' : ''}
              </span>
            </div>
            <span className="text-[11px] text-emerald-800">
              {isAdminView ? registeredEmergency.registered_at_utc : formatUtcTime(registeredEmergency.registered_at_utc)}
            </span>
          </div>
        )}

        {!isCurrentEmergencyRegistered && emergencyId.trim() && (
          <div className="rounded-xl bg-purple-500/8 border border-purple-400/25 px-3 py-2 text-[11px] text-[#4a3a5c]">
            Click <strong>Register Emergency</strong> to save <code>{emergencyId.trim()}</code> before clicking <strong>Run AI Coordination</strong>.
          </div>
        )}

        {(regError || orchError) && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3.5 text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{isAdminView ? (regError ?? orchError) : friendlyError(regError ?? orchError)}</span>
          </div>
        )}

        {formDiffersFromActiveRun && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-[11px] text-amber-900">
            <strong>Pending Submission:</strong> Form input is set to <code>{emergencyId}</code>. The steps below currently show the previous case (<code>{activeEmgId}</code>) until you register and start <code>{emergencyId}</code>.
          </div>
        )}

        {apiError && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3.5 text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{apiError}</span>
          </div>
        )}
      </GlassPanel>
      )}

      {/* Active Execution Identity & API Timestamps Bar */}
      {activeEmgId && (
        <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-xs space-y-2 border border-[#a78bfa]/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-[#241931]">
              <span><strong>Case #{runSeq}</strong></span>
              <span>Emergency ID: <code className="px-1.5 py-0.5 rounded bg-white/80 font-bold">{activeEmgId}</code></span>
              <span>{isAdminView ? 'Workflow ID' : 'Reference Number'}: <code className="px-1.5 py-0.5 rounded bg-white/80 font-bold">{workflowId}</code></span>
              {isAdminView && <span>Optimization ID: <code className="px-1.5 py-0.5 rounded bg-white/80 font-bold">{optimizationId}</code></span>}
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] text-[#6d5b80]">
              <Clock className="w-3.5 h-3.5" />
              Submitted: <code>{isAdminView ? submittedAtUtc : formatUtcTime(submittedAtUtc)}</code>
              {ranAtUtc && <> · Completed: <code>{isAdminView ? ranAtUtc : formatUtcTime(ranAtUtc)}</code></>}
            </div>
          </div>
          {isAdminView && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              {[
                { label: 'Dispatch API', meta: apiMeta.dispatch },
                { label: 'Batch Opt API', meta: apiMeta.batch },
                { label: 'LangGraph Start', meta: apiMeta.workflowStart },
                { label: 'LangGraph Resume', meta: apiMeta.workflowApprove },
              ].map((item) => (
                <span
                  key={item.label}
                  className="px-2.5 py-1 rounded-full bg-white/75 border border-white/90 text-[#4a3a5c]"
                >
                  <strong>{item.label}:</strong>{' '}
                  {item.meta
                    ? `${item.meta.status} (${item.meta.durationMs} ms · ${item.meta.completedAtUtc.slice(11, 23)}Z)`
                    : running
                      ? 'RUNNING…'
                      : '—'}
                </span>
              ))}
            </div>
          )}
        </GlassPanel>
      )}

      {/* Interactive Activity Flow Strip (Unified Source of Truth) */}
      <GlassPanel variant="subtle" reflect={false} className="rounded-3xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#6d5b80]">
            {isAdminView ? 'Agent Execution Flow (Synced with cards below · click to inspect)' : 'Coordination Steps (Click any step to view details)'}
          </div>
          {orchExecId && (
            <span className="text-[11px] font-mono font-semibold text-[#5b3cc4] bg-white/80 px-2.5 py-0.5 rounded-full border border-white/95">
              {isAdminView ? `Execution: ${orchExecId}` : `Ref: ${orchExecId}`}
            </span>
          )}
        </div>
        {execLoadError && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-xs text-amber-900">
            {isAdminView ? execLoadError : 'Sign in to load live coordination history.'}
          </div>
        )}
        {!hasActiveExecution && !execLoadError && (
          <div className="rounded-xl bg-white/65 border border-white/90 px-3 py-2 text-xs text-[#564666]">
            No active case yet. Click <strong>Run AI Coordination</strong> to start all 7 coordination steps.
          </div>
        )}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2">
          {FLOW_AGENTS.map((node) => {
            const cState = resolveCardState(node.key);
            const recItem = backendAgentRecords[node.agentId];
            const tsText = formatUtcTime(recItem?.completed_at ?? recItem?.started_at ?? null);
            const durText = typeof recItem?.duration_ms === 'number' ? `${Math.round(recItem.duration_ms)} ms` : '—';
            const hasOut = Boolean(recItem?.output && Object.keys(recItem.output).length > 0);
            return (
              <button
                key={node.agentId}
                type="button"
                onClick={() => void openAgentDrawer(node.key, node.label)}
                className={`text-left px-3 py-2.5 rounded-2xl border cursor-pointer hover:brightness-95 transition border-white/85 flex flex-col gap-1 ${STAGE_BADGE[cState]}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold leading-tight truncate">{node.label}</span>
                </div>
                <span className="text-[10px] font-semibold opacity-90">{STAGE_LABEL[cState]}</span>
                <div className="text-[9px] font-mono opacity-80 flex items-center justify-between gap-1 pt-0.5 border-t border-current/15">
                  <span>{tsText}</span>
                  {isAdminView && <span>{durText}</span>}
                </div>
                <div className="text-[9px] opacity-80">
                  {hasOut ? (isAdminView ? 'Output ready' : 'Details ready') : cState === 'FAILED' ? (isAdminView ? 'Error logged' : 'Needs attention') : cState === 'RUNNING' ? 'Processing…' : 'Waiting'}
                </div>
              </button>
            );
          })}
        </div>
      </GlassPanel>

      {/* 7-Stage Clickable Cards (5 Agent Steps + 2 Workflow Gates) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">
            {isAdminView ? 'AI Agents (5) & Workflow Gates (2)' : 'Hospital Checks & Approvals'}
          </div>
          <div className="flex items-center gap-2 text-[10px] font-semibold">
            <span className="px-2 py-0.5 rounded-full bg-purple-500/12 text-[#5b3cc4]">{isAdminView ? 'Agent Step' : 'Hospital Check'}</span>
            <span className="px-2 py-0.5 rounded-full bg-pink-500/12 text-pink-700">{isAdminView ? 'Workflow Gate' : 'Review & Approval'}</span>
          </div>
        </div>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 pb-6">
          {stageCards.map((st) => {
            const cState = resolveCardState(st.key);
            const isGate = st.kind === 'workflow';
            return (
              <GlassPanel
                key={st.key}
                variant="strong"
                reflect={false}
                role="button"
                tabIndex={0}
                onClick={() => void openAgentDrawer(st.key, st.title)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void openAgentDrawer(st.key, st.title);
                  }
                }}
                className={`rounded-3xl p-5 cursor-pointer hover:border-[#a78bfa]/60 hover:shadow-[0_18px_40px_-14px_rgba(167,139,250,0.45)] transition outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] ${
                  isGate ? 'border-pink-400/30 bg-gradient-to-br from-white/75 to-pink-50/45' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                        isGate ? 'bg-pink-500/15 text-pink-700' : 'bg-[#a78bfa]/15 text-[#7c5cd6]'
                      }`}
                    >
                      <st.icon className="w-5 h-5" />
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        isGate ? 'bg-pink-500/12 text-pink-700' : 'bg-purple-500/10 text-[#5b3cc4]'
                      }`}
                    >
                      {isGate ? (isAdminView ? 'Workflow Gate' : 'Review & Approval') : (isAdminView ? 'Agent Step' : 'Hospital Check')}
                    </span>
                  </div>
                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full shrink-0 ${STAGE_BADGE[cState]}`}>
                    {STAGE_LABEL[cState]}
                  </span>
                </div>
                <div className="text-sm font-bold text-[#241931]">{st.title}</div>
                {isAdminView && st.agentId && (
                  <div className="text-[10px] font-mono text-[#7a688d] mt-0.5">{st.agentId}</div>
                )}
                {st.badgeId && (
                  <div className="text-[10px] font-mono text-[#7c5ce0] mt-0.5 truncate" title={st.badgeId}>
                    {st.badgeId}
                  </div>
                )}
                <p className="text-xs text-[#564666] leading-relaxed mt-1.5">{st.detail}</p>
                <div className="mt-3 pt-2.5 border-t border-purple-900/8 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-[#7a688d] inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {st.lastRunAt ? formatUtcTime(st.lastRunAt) : 'Not run yet'}
                  </span>
                  <span className="text-[11px] font-semibold text-[#7c5ce0] inline-flex items-center gap-1">
                    View details <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </GlassPanel>
            );
          })}
        </div>
      </div>

      {/* Real Recommendation Output + LangGraph Human Approval Resume Controls */}
      {!running && (rec || wfData) && (
        <GlassPanel variant="strong" reflect={false} className="rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#241931]">
                Recommended Hospital for {rec?.emergency_id ?? activeEmgId}: {rec?.recommended_hospital?.hospital_id ?? 'No Matching Hospital'}
              </h2>
              <p className="text-xs text-[#564666] mt-0.5">
                {rec?.recommendation_explanation
                  ? friendlyRecommendationReason(rec.recommendation_explanation, isAdminView, {
                      distanceKm: rec.recommended_hospital?.distance_km,
                    })
                  : wfData?.human_approval_payload?.instructions
                    ? friendlyEventMessage(String(wfData.human_approval_payload.instructions), isAdminView)
                    : ''}
              </p>
              {typeof rec?.recommended_hospital?.distance_km === 'number' && rec.recommended_hospital.distance_km > 100 && (
                <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-400/35 text-[11px] font-semibold text-amber-900">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Long distance ({rec.recommended_hospital.distance_km.toFixed(1)} km straight-line) — closer hospitals may be excluded or unavailable.
                </div>
              )}
            </div>
            {workflowId && canApproveAction && (() => {
              const assignableIds = hap?.assignable_emergency_ids ?? [];
              const apprSt = orchExecMeta?.approval_status?.toLowerCase();
              const decisionFinalized =
                approveResp?.status === 'OK' ||
                (apprSt !== undefined && apprSt !== 'pending');
              const canApprove = assignableIds.length > 0 && !decisionFinalized && !inlineDecisionBusy;
              const runInlineDecision = async (action: 'approve' | 'reject' | 'escalate') => {
                if (inlineDecisionBusy || decisionFinalized) return;
                setOrchError(null);
                setCoordSuccessMsg(null);
                setInlineDecisionBusy(true);
                try {
                  if (orchExecId) {
                    const reviewer = authSession?.user.email || clinicianId.trim() || 'DR-REVIEWER-01';
                    const reasonText =
                      reviewerNote.trim() ||
                      (action === 'approve'
                        ? 'Approved from System Activity.'
                        : action === 'reject'
                          ? 'Rejected from System Activity.'
                          : 'Escalated externally from System Activity.');
                    const res = await postApprovalAction(orchExecId, action, {
                      reviewer_id: reviewer,
                      reason: reasonText,
                      authority: action === 'escalate' ? 'Regional Medical Control' : undefined,
                      approved_emergency_ids: action === 'approve' ? assignableIds : [],
                    });
                    if (res.status >= 400) {
                      const raw = String(res.data.message ?? res.data.detail ?? '');
                      setOrchError(
                        isAdminView
                          ? (raw || `Decision failed (HTTP ${res.status}).`)
                          : friendlyError(raw, 'Unable to save your decision right now. Please try again.')
                      );
                      return;
                    }
                    const d = res.data.decision as Record<string, unknown> | undefined;
                    if (res.data.status === 'PARTIAL_OK' && res.data.workflow_resume_status === 'resume_failed') {
                      setCoordSuccessMsg(null);
                      setOrchError(
                        isAdminView
                          ? `Decision saved, but workflow resume failed: ${String(res.data.workflow_resume_error ?? 'retry needed')}`
                          : 'Your decision was saved, but the coordination step needs a quick retry to finish.'
                      );
                      refreshLatestExecution(undefined, orchExecId);
                      return;
                    }
                    setCoordSuccessMsg(
                      action === 'approve'
                        ? `Approved successfully${d?.bed_reserved ? ' — Bed Reserved.' : '.'}`
                        : action === 'reject'
                          ? 'Recommendation rejected. Check Find Another Hospital for alternatives.'
                          : 'Escalation recorded for manual action — no external hospital was contacted automatically.'
                    );
                    refreshLatestExecution(undefined, orchExecId);
                  } else {
                    await submitWorkflowApproval(
                      action === 'approve' ? 'APPROVED' : action === 'reject' ? 'REJECTED' : 'ESCALATED_EXTERNAL',
                      clinicianId,
                      reviewerNote,
                      action === 'approve' ? assignableIds : []
                    );
                  }
                } catch (err) {
                  setOrchError(
                    isAdminView
                      ? (err instanceof Error ? err.message : 'Decision failed.')
                      : friendlyError(err instanceof Error ? err.message : null, 'Unable to save your decision right now.')
                  );
                } finally {
                  setInlineDecisionBusy(false);
                }
              };
              return (
                <div className="flex flex-wrap items-center gap-2">
                  {decisionFinalized && (
                    <span className="px-3 py-1.5 rounded-xl bg-[#a78bfa]/15 text-[#5b3cc4] text-xs font-bold">
                      Decision Recorded: {friendlyStatus(apprSt && apprSt !== 'pending' ? apprSt : reviewerDecision)}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!canApprove}
                    title={
                      decisionFinalized
                        ? 'Decision already saved for this request.'
                        : canApprove
                          ? 'Approve this recommended hospital'
                          : isAdminView
                            ? 'Disabled: 0 assignable CP-SAT proposals.'
                            : 'Approval is unavailable right now. Please reject or escalate for manual review.'
                    }
                    onClick={() => void runInlineDecision('approve')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500/15 text-emerald-700 text-xs font-semibold hover:bg-emerald-500/25 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {inlineDecisionBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    {inlineDecisionBusy ? 'Processing…' : `Approve (${assignableIds.length} ${isAdminView ? 'Assignable' : 'Ready'})`}
                  </button>
                  <button
                    type="button"
                    disabled={decisionFinalized || inlineDecisionBusy}
                    onClick={() => void runInlineDecision('escalate')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/15 text-amber-800 text-xs font-semibold hover:bg-amber-500/25 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4" /> Escalate External
                  </button>
                  <button
                    type="button"
                    disabled={decisionFinalized || inlineDecisionBusy}
                    onClick={() => void runInlineDecision('reject')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/15 text-rose-700 text-xs font-semibold hover:bg-rose-500/25 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" /> Reject
                  </button>
                </div>
              );
            })()}
          </div>

          {workflowId && (
            <div>
              <label className="block text-[11px] font-semibold text-[#6d5b80] mb-1">
                Reviewer Note
              </label>
              <input
                value={reviewerNote}
                onChange={(e) => setReviewerNote(e.target.value)}
                className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2 text-xs text-[#241931]"
              />
            </div>
          )}

          {/* Structured Dispatch Rankings & Eligibility Table */}
          {rec && (
            <div className="rounded-2xl bg-white/70 border border-white/90 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">
                  Matching Hospitals ({rec.emergency_id})
                </h3>
                <span className="text-[11px] text-[#564666]">
                  Suitable: <strong>{(rec.recommended_hospital ? 1 : 0) + rec.alternative_hospitals.length}</strong> · Not Suitable: <strong>{rec.rejected_hospitals.length}</strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-purple-900/10 text-[#6d5b80]">
                      <th className="py-1.5 pr-3">Rank</th>
                      <th className="py-1.5 pr-3">Hospital</th>
                      <th className="py-1.5 pr-3">Suitability</th>
                      <th className="py-1.5 pr-3">Distance</th>
                      <th className="py-1.5">{isAdminView ? 'Score' : 'Recommendation Match'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-purple-900/6 text-[#241931]">
                    {[...(rec.recommended_hospital ? [rec.recommended_hospital] : []), ...rec.alternative_hospitals].map(
                      (cand) => (
                        <tr key={cand.hospital_id}>
                          <td className="py-1.5 pr-3 font-bold">#{cand.rank}</td>
                          <td className="py-1.5 pr-3 font-semibold">{cand.hospital_id}</td>
                          <td className="py-1.5 pr-3">{friendlyStatus(cand.compatibility_status)}</td>
                          <td className="py-1.5 pr-3">{cand.distance_km} km</td>
                          <td className="py-1.5">
                            {isAdminView
                              ? cand.total_score
                              : Number.isFinite(Number(cand.total_score))
                                ? `${Math.round(Number(cand.total_score) * 100)}%`
                                : '—'}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
              {rec.rejected_hospitals.length > 0 && (
                <div className="text-[11px] text-[#564666] pt-2 border-t border-purple-900/6">
                  <strong>Excluded Hospitals (sample):</strong>{' '}
                  {rec.rejected_hospitals
                    .slice(0, 5)
                    .map((rj) => {
                      const rawReason = rj.rejection_reasons[0] ?? rj.operating_status;
                      return `${rj.hospital_id} (${isAdminView ? rawReason : friendlyStatus(rawReason)})`;
                    })
                    .join(' · ')}
                  {rec.rejected_hospitals.length > 5 ? ` · +${rec.rejected_hospitals.length - 5} more` : ''}
                </div>
              )}
            </div>
          )}

          {/* Allocation Details — simplified in Staff View, full diagnostics in Admin View */}
          {batchResp?.data?.report && isAdminView && (() => {
            const br = batchResp.data.report as {
              pipeline_status?: string;
              optimization_result?: {
                optimization_status?: string;
                solver_status?: string;
                patient_assignments?: Array<{
                  emergency_id?: string;
                  patient_id?: string;
                  assigned_hospital_id?: string;
                  operating_status?: string;
                  required_bed_type?: string;
                  uses_icu?: boolean;
                  uses_ventilator?: boolean;
                  distance_km?: number;
                }>;
                unassigned_patients?: Array<{
                  emergency_id?: string;
                  clinician_confirmed_severity?: string;
                  reasons?: string[];
                }>;
              } | null;
              conflict_report?: {
                contested_resources?: Array<{
                  hospital_id?: string;
                  resource_name?: string;
                  capacity?: number;
                  allocated?: number;
                  remaining?: number;
                  resource_state?: string;
                }>;
              } | null;
              escalation_report?: {
                escalation_records?: Array<{
                  emergency_id?: string;
                  priority?: string;
                  escalation_status?: string;
                  attribution_status?: string;
                  attribution_basis?: string;
                  recommended_actions?: string[];
                }>;
              } | null;
            };
            const assignments = br.optimization_result?.patient_assignments ?? [];
            const unassigned = br.optimization_result?.unassigned_patients ?? [];
            const conflicts = br.conflict_report?.contested_resources ?? [];
            const escRecords = br.escalation_report?.escalation_records ?? [];

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4a3a5c]">
                  <div>
                    <strong>Optimization Status:</strong>{' '}
                    <code>{br.optimization_result?.optimization_status ?? br.pipeline_status}</code>
                    {br.optimization_result?.solver_status && (
                      <> · <strong>Solver:</strong> <code>{br.optimization_result.solver_status}</code></>
                    )}
                  </div>
                  <div>
                    <strong>Assigned:</strong> {assignments.length} · <strong>Unassigned:</strong> {unassigned.length} ·{' '}
                    <strong>Conflicts:</strong> {conflicts.length} · <strong>Escalations:</strong> {escRecords.length}
                  </div>
                </div>

                <div className="grid lg:grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-white/70 border border-white/90 p-4 text-xs space-y-2">
                    <div className="font-bold uppercase tracking-wider text-[#6d5b80]">
                      Optimization Assignments ({assignments.length})
                    </div>
                    {assignments.length === 0 ? (
                      <p className="text-[#564666]">
                        No CP-SAT assignments produced (pipeline: <code>{br.pipeline_status}</code>).{' '}
                        {!backendHealth?.ortoolsAvailable ? 'Run in Colab / Docker / Linux to enable real OR-Tools CP-SAT.' : ''}
                      </p>
                    ) : (
                      <ul className="space-y-1.5 text-[#241931]">
                        {assignments.map((a) => (
                          <li key={a.emergency_id} className="border-b border-purple-900/6 pb-1 last:border-0">
                            <div>
                              <strong>{a.emergency_id}</strong> → <strong>{a.assigned_hospital_id}</strong> ({a.operating_status})
                            </div>
                            <div className="text-[11px] text-[#564666]">
                              Bed: {a.required_bed_type} · ICU: {a.uses_icu ? 'Yes' : 'No'} · Vent: {a.uses_ventilator ? 'Yes' : 'No'} · {a.distance_km} km
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-2xl bg-white/70 border border-white/90 p-4 text-xs space-y-2">
                    <div className="font-bold uppercase tracking-wider text-[#6d5b80]">
                      Resource Conflicts ({conflicts.length})
                    </div>
                    {conflicts.length === 0 ? (
                      <p className="text-[#564666]">
                        {br.conflict_report
                          ? 'No shared resource contention detected.'
                          : 'Conflict analyzer awaiting Stage 5 CP-SAT output.'}
                      </p>
                    ) : (
                      <ul className="space-y-1.5 text-[#241931]">
                        {conflicts.slice(0, 8).map((c, idx) => (
                          <li key={`${c.hospital_id}-${c.resource_name}-${idx}`}>
                            <strong>{c.hospital_id}</strong> {c.resource_name}: {c.allocated}/{c.capacity} used ({c.remaining} left · {c.resource_state})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-2xl bg-white/70 border border-white/90 p-4 text-xs space-y-2">
                    <div className="font-bold uppercase tracking-wider text-[#6d5b80]">
                      Unassigned &amp; Escalations ({escRecords.length || unassigned.length})
                    </div>
                    {escRecords.length > 0 ? (
                      <ul className="space-y-1.5 text-[#241931]">
                        {escRecords.map((er) => (
                          <li key={er.emergency_id} className="border-b border-purple-900/6 pb-1 last:border-0">
                            <div>
                              <strong>{er.emergency_id}</strong> · {er.priority} · {er.escalation_status}
                            </div>
                            <div className="text-[11px] text-[#564666]">
                              Attribution: {er.attribution_status} — {er.attribution_basis ?? er.recommended_actions?.[0] ?? ''}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : unassigned.length > 0 ? (
                      <ul className="space-y-1.5 text-[#241931]">
                        {unassigned.map((u) => (
                          <li key={u.emergency_id}>
                            <strong>{u.emergency_id}</strong> ({u.clinician_confirmed_severity}): {u.reasons?.join('; ')}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[#564666]">
                        {br.pipeline_status === 'COMPONENT_FAILURE_ESCALATED'
                          ? 'Upstream escalation triggered: Stage 5 OR-Tools unavailable on Windows; human review required.'
                          : 'No unassigned emergency escalations.'}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {approveResp && (
            <div className="rounded-2xl bg-[#a78bfa]/10 border border-[#a78bfa]/30 p-3.5 text-xs text-[#3c2c4f]">
              {isAdminView ? (
                <><strong>LangGraph Resume Response ({workflowId}):</strong> HTTP envelope status <code>{approveResp.status}</code>{approveResp.error ? ` — ${approveResp.error.message}` : ` — Final status: ${approveResp.data?.pipeline_status}`}</>
              ) : (
                <><strong>Request Updated:</strong> {approveResp.error ? friendlyError(approveResp.error.message) : friendlyStatus(approveResp.data?.pipeline_status)}</>
              )}
            </div>
          )}

          {isAdminView && (
            <div className="grid md:grid-cols-2 gap-3">
              {workflowResp && (
                <details className="rounded-2xl bg-white/60 border border-white/85 p-3.5 text-xs">
                  <summary className="font-semibold text-[#4a3a5c] cursor-pointer">
                    Inspect Real Phase 6 LangGraph Response (JSON)
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto text-[11px] text-[#3c2c4f]">
                    {JSON.stringify(workflowResp, null, 2)}
                  </pre>
                </details>
              )}
              {batchResp && (
                <details className="rounded-2xl bg-white/60 border border-white/85 p-3.5 text-xs">
                  <summary className="font-semibold text-[#4a3a5c] cursor-pointer">
                    Inspect Real Phase 5 Optimization API Response (JSON)
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto text-[11px] text-[#3c2c4f]">
                    {JSON.stringify(batchResp, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          )}
        </GlassPanel>
      )}

      {/* Live Updates Timeline & Forecast Status */}
      <div className="grid lg:grid-cols-12 gap-4">
        <GlassPanel variant="strong" reflect={false} className="lg:col-span-7 rounded-3xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-[#241931]">
              {isAdminView ? `Real-Time Agent Execution Timeline ${orchExecId ? `(${orchExecId})` : ''}` : `Recent Updates ${orchExecId ? `(${orchExecId})` : ''}`}
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                wsConnected ? 'bg-emerald-500/15 text-emerald-700' : 'bg-slate-500/12 text-slate-600'
              }`}
            >
              {wsConnected ? 'Live Updates On' : 'Live Updates Off'}
            </span>
          </div>
          {wsEvents.length === 0 ? (
            <p className="text-xs text-[#6d5b80]">
              Click <strong>Run AI Coordination</strong> to see live progress here.
            </p>
          ) : (
            <ol className="space-y-1.5 max-h-56 overflow-y-auto text-xs pr-1">
              {wsEvents.map((ev, i) => (
                <li
                  key={`${ev.timestamp_utc}-${i}`}
                  className="rounded-xl bg-white/70 border border-white/90 px-3 py-2 flex items-start justify-between gap-3"
                >
                  <div>
                    <code className="text-[11px] font-bold text-[#5b3cc4]">
                      {ev.timestamp_utc.slice(11, 19)} UTC
                    </code>{' '}
                    — <span className="text-[#241931]">{friendlyEventMessage(ev.message, isAdminView)}</span>
                  </div>
                  {ev.status && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-800 shrink-0">
                      {friendlyStatus(ev.status)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </GlassPanel>

        <GlassPanel variant="strong" reflect={false} className="lg:col-span-5 rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-bold text-[#241931]">
              {isAdminView ? 'Startup ML Model Registry' : 'Forecast Services'}
            </div>
            <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700">
              {modelsInfo?.status ? friendlyStatus(modelsInfo.status) : 'Loading'}
            </span>
          </div>
          {modelsInfo ? (
            <div className="space-y-2 text-xs">
              {isAdminView && (
                <div className="text-[11px] text-[#6d5b80]">
                  Loaded once at startup in <strong>{modelsInfo.startup_load_duration_ms} ms</strong> ·{' '}
                  <strong>{modelsInfo.expected_feature_count}</strong> ordered features (synthetic only)
                </div>
              )}
              {modelsInfo.models.map((m) => (
                <div
                  key={m.model_name}
                  className="rounded-xl bg-white/70 border border-white/90 px-3 py-2"
                >
                  <div className="flex justify-between font-semibold text-[#241931]">
                    <span>
                      {isAdminView
                        ? ((m as { display_name?: string }).display_name ?? m.model_name)
                        : m.model_name === 'general_beds'
                          ? 'Expected General Bed Usage'
                          : m.model_name === 'icu_beds'
                            ? 'Expected ICU Bed Usage'
                            : 'Expected Emergency Demand'}
                    </span>
                    <span className={m.loaded ? 'text-emerald-700' : 'text-rose-700'}>
                      {m.loaded ? 'Ready' : 'Forecast Unavailable'}
                    </span>
                  </div>
                  {isAdminView && m.historical_synthetic_metrics && (
                    <div className="text-[10px] text-[#564666] mt-0.5">
                      Historical test MAE: {m.historical_synthetic_metrics.mae?.toFixed(3)} · RMSE:{' '}
                      {m.historical_synthetic_metrics.rmse?.toFixed(3)} · R²:{' '}
                      {m.historical_synthetic_metrics.r2?.toFixed(5)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#6d5b80]">Unable to connect to forecast services right now.</p>
          )}
        </GlassPanel>
      </div>

      {/* Hospital-wise Forecasts vs. Open Beds */}
      <GlassPanel variant="strong" reflect={false} className="rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#241931]">
              {isAdminView ? 'Hospital-Wise XGBoost Predictions vs. Observed Resources' : 'Hospital Beds & Expected Demand'}
            </h2>
            <p className="text-xs text-[#564666] mt-0.5">
              {isAdminView ? (
                <>Source: <strong>{liveInference.source === 'LIVE_XGBOOST' ? `LIVE XGBoost Inference (${liveInference.durationMs ?? '—'} ms)` : liveInference.source === 'SNAPSHOT_JSON' ? 'Static Snapshot Fallback' : 'Unavailable'}</strong>{liveInference.lastRunAtUtc ? ` · Predicted ${formatUtcTime(liveInference.lastRunAtUtc)}` : ''} · Forecasts (+3h horizon) are strictly advisory.</>
              ) : (
                <>Estimates for the next 3 hours help you plan ahead{liveInference.lastRunAtUtc ? ` (updated ${formatUtcTime(liveInference.lastRunAtUtc)})` : ''}. Always confirm open beds before transfer.</>
              )}
            </p>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-[#a78bfa] absolute left-3 top-2" />
            <input
              type="text"
              value={predQuery}
              onChange={(e) => setPredQuery(e.target.value)}
              placeholder="Search hospital or city…"
              className="rounded-xl bg-white/80 border border-white/95 pl-9 pr-3 py-1.5 text-xs text-[#241931] w-56"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-purple-900/10 text-[#6d5b80] uppercase tracking-wider text-[10px]">
                <th className="py-2 pr-3">Hospital</th>
                <th className="py-2 px-2">Status</th>
                <th className="py-2 px-2 bg-emerald-500/8">Open General</th>
                <th className="py-2 px-2 bg-emerald-500/8">Open ICU</th>
                <th className="py-2 px-2 bg-emerald-500/8">Ventilators</th>
                <th className="py-2 px-2 bg-[#a78bfa]/10">Expected General Bed Usage</th>
                <th className="py-2 px-2 bg-[#a78bfa]/10">Expected ICU Bed Usage</th>
                <th className="py-2 px-2 bg-pink-500/8">Expected Emergency Demand</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-purple-900/6 text-[#241931]">
              {predictionRows.map((h) => {
                const o = h.observed_dispatchable_resources;
                const f = h.forecast_t_plus_3h;
                const hid = h.profile.hospital_id;
                const isTop = topHospitalId === hid;
                const d = predictionDeltas[hid];
                const prevH = previousReport?.hospitals.find((ph) => ph.profile.hospital_id === hid);
                const fmtDelta = (delta: number | null | undefined, prevVal: number | undefined, curVal: number) => {
                  const val =
                    delta !== null && delta !== undefined
                      ? delta
                      : prevVal !== undefined
                        ? curVal - prevVal
                        : null;
                  if (val === null || Math.abs(val) < 0.01) return null;
                  const sign = val > 0 ? '+' : '';
                  const cls = val > 0 ? 'text-amber-700' : 'text-emerald-700';
                  return (
                    <span className={`ml-1 text-[10px] font-semibold ${cls}`}>
                      ({sign}{isAdminView ? val.toFixed(2) : val.toFixed(0)})
                    </span>
                  );
                };
                return (
                  <tr key={hid} className={isTop ? 'bg-[#a78bfa]/10 font-semibold' : ''}>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {hid} · {h.profile.city}
                      {isTop && (
                        <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-[#a78bfa] text-white">
                          Recommended
                        </span>
                      )}
                      {d?.override_applied && isAdminView && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800">
                          Adjusted
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap">{friendlyStatus(h.dispatch_assessment.operating_status)}</td>
                    <td className="py-2 px-2 bg-emerald-500/5">{o.available_general_beds}</td>
                    <td className="py-2 px-2 bg-emerald-500/5">{o.available_icu_beds}</td>
                    <td className="py-2 px-2 bg-emerald-500/5">{o.available_ventilators}</td>
                    <td className="py-2 px-2 bg-[#a78bfa]/6">
                      {isAdminView ? f.predicted_occupied_general_beds_raw.toFixed(2) : f.predicted_occupied_general_beds_raw.toFixed(0)}
                      {fmtDelta(d?.general_beds?.delta, prevH?.forecast_t_plus_3h.predicted_occupied_general_beds_raw, f.predicted_occupied_general_beds_raw)}
                    </td>
                    <td className="py-2 px-2 bg-[#a78bfa]/6">
                      {isAdminView ? f.predicted_occupied_icu_beds_raw.toFixed(2) : f.predicted_occupied_icu_beds_raw.toFixed(0)}
                      {fmtDelta(d?.icu_beds?.delta, prevH?.forecast_t_plus_3h.predicted_occupied_icu_beds_raw, f.predicted_occupied_icu_beds_raw)}
                    </td>
                    <td className="py-2 px-2 bg-pink-500/5">
                      {isAdminView ? f.predicted_emergency_arrivals_next_3h_raw.toFixed(2) : f.predicted_emergency_arrivals_next_3h_raw.toFixed(0)}
                      {fmtDelta(d?.emergency_demand?.delta, prevH?.forecast_t_plus_3h.predicted_emergency_arrivals_next_3h_raw, f.predicted_emergency_arrivals_next_3h_raw)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </GlassPanel>
      {/* Side Drawer for Clicked Agent Details */}
      <AgentDetailDrawer
        open={drawerOpen}
        loading={drawerLoading}
        error={drawerError}
        record={drawerRecord}
        fallbackTitle={drawerTitle}
        asOfTimestampUtc={forecastTimestampUtc}
        defaultHospitalId={topHospitalId ?? 'H001'}
        onClose={() => setDrawerOpen(false)}
      />
      <OrchestratorDrawer
        open={orchDrawerOpen}
        executionId={orchExecId}
        reviewerId={clinicianId}
        onClose={() => setOrchDrawerOpen(false)}
        onChanged={(eid) => refreshLatestExecution(undefined, eid ?? orchExecId)}
      />
      <HumanApprovalDrawer
        open={approvalDrawerOpen}
        executionId={orchExecId}
        reviewerId={clinicianId}
        onClose={() => setApprovalDrawerOpen(false)}
        onChanged={(eid) => refreshLatestExecution(undefined, eid ?? orchExecId)}
      />
    </div>
  );
};
