import React, { useMemo, useState } from 'react';
import { AlertTriangle, CopyCheck, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useData } from '../context/DataContext';
import { friendlyError, friendlyEventMessage, friendlyStatus } from '../lib/labels';
import { postDynamicReplanning, type APIEnvelope } from '../lib/api';
import { GlassPanel, MagneticButton } from '../components/GlassEffects';

type ScenarioKey = 'CLOSE' | 'LOSE_ICU' | 'LOSE_VENT' | 'INCREASE_ICU';

const SCENARIO_EVENT_TYPE: Record<ScenarioKey, string> = {
  CLOSE: 'OPERATIONAL_STATUS_CHANGED',
  LOSE_ICU: 'ICU_CAPACITY_CHANGED',
  LOSE_VENT: 'VENTILATOR_AVAILABILITY_CHANGED',
  INCREASE_ICU: 'ICU_CAPACITY_CHANGED',
};

export const DynamicReplanningPage: React.FC = () => {
  const { report, backendHealth, lastAgentRun, forecastTimestampUtc, isAdminView } = useData();
  const hospitals = report?.hospitals ?? [];
  const defaultHid =
    lastAgentRun.dispatchResp?.data?.recommendation?.recommended_hospital?.hospital_id ?? 'H023';
  const [targetHid, setTargetHid] = useState(defaultHid);
  const [scenario, setScenario] = useState<ScenarioKey>('CLOSE');
  const [running, setRunning] = useState(false);
  const [lastEventId, setLastEventId] = useState<string | null>(null);
  const [response, setResponse] = useState<APIEnvelope<{ result: Record<string, unknown> }> | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const activeRequest = useMemo(() => {
    if (lastAgentRun.payload) return lastAgentRun.payload;
    return {
      patient_id: 'DEMO-RP-01',
      emergency_id: 'EMG-RP-01',
      latitude: 13.0827,
      longitude: 80.2707,
      emergency_category: 'cardiac' as const,
      clinician_confirmed_severity: 'critical' as const,
      severity_source: 'clinician_confirmed' as const,
      confirmed_by_clinician_id: 'DR-CARD-01',
      required_specialty: 'cardiology' as const,
      requires_icu: true,
      requires_ventilator: true,
      required_bed_type: 'icu' as const,
      request_timestamp_utc: report?.as_of_timestamp_utc ?? forecastTimestampUtc,
    };
  }, [lastAgentRun.payload, report?.as_of_timestamp_utc, forecastTimestampUtc]);

  const targetHospitalBefore = useMemo(
    () => hospitals.find((h) => h.profile.hospital_id === targetHid) ?? null,
    [hospitals, targetHid]
  );

  const handleEvaluate = async (reuseEventId = false) => {
    if (!report) return;
    setRunning(true);
    setErrMsg(null);
    setResponse(null);
    try {
      const updated = JSON.parse(JSON.stringify(report));
      for (const h of updated.hospitals) {
        if (h.profile.hospital_id === targetHid) {
          if (scenario === 'CLOSE') {
            h.dispatch_assessment.operating_status = 'Completely Unavailable';
            h.dispatch_assessment.dispatch_eligible = false;
            h.dispatch_assessment.dispatch_status = 'EXCLUDED_UNAVAILABLE';
            h.dispatch_assessment.dispatch_capacity_factor = 0;
            h.dispatch_assessment.exclusion_reasons = ['SIMULATED_CLOSURE_EVENT'];
            for (const k of [
              'available_general_beds', 'available_icu_beds', 'available_emergency_beds',
              'available_ventilators', 'cardiologists_on_duty', 'neurologists_on_duty',
              'orthopaedic_specialists_on_duty', 'trauma_specialists_on_duty',
              'emergency_doctors_on_duty', 'nurses_on_duty', 'emergency_teams_available',
            ]) {
              h.observed_dispatchable_resources[k] = 0;
            }
          } else if (scenario === 'LOSE_ICU') {
            h.observed_dispatchable_resources.available_icu_beds = 0;
          } else if (scenario === 'LOSE_VENT') {
            h.observed_dispatchable_resources.available_ventilators = 0;
          } else if (scenario === 'INCREASE_ICU') {
            h.observed_dispatchable_resources.available_icu_beds =
              Number(h.observed_dispatchable_resources.available_icu_beds || 0) + 5;
          }
        }
      }

      // Recompute summary counts and ID lists to satisfy HospitalIntelligenceReport invariants.
      if (updated.summary) {
        const opIds: string[] = [];
        const limIds: string[] = [];
        const unavailIds: string[] = [];
        const eligIds: string[] = [];
        const restrIds: string[] = [];
        const exclIds: string[] = [];
        for (const h of updated.hospitals) {
          const hid = String(h.profile.hospital_id);
          const status = h.dispatch_assessment.operating_status;
          if (status === 'Operational') opIds.push(hid);
          else if (status === 'Temporarily Limited') limIds.push(hid);
          else unavailIds.push(hid);

          if (h.dispatch_assessment.dispatch_eligible) {
            eligIds.push(hid);
            if (Number(h.dispatch_assessment.dispatch_capacity_factor) < 1) {
              restrIds.push(hid);
            }
          } else {
            exclIds.push(hid);
          }
        }
        updated.summary.total_hospitals = updated.hospitals.length;
        updated.summary.operational_count = opIds.length;
        updated.summary.temporarily_limited_count = limIds.length;
        updated.summary.completely_unavailable_count = unavailIds.length;
        updated.summary.eligible_count = eligIds.length;
        updated.summary.eligible_restricted_count = restrIds.length;
        updated.summary.excluded_count = exclIds.length;
        updated.summary.eligible_hospital_ids = eligIds;
        updated.summary.restricted_eligible_hospital_ids = restrIds;
        updated.summary.excluded_hospital_ids = exclIds;
        updated.summary.unavailable_hospital_ids = unavailIds;
      }

      const eventId =
        reuseEventId && lastEventId
          ? lastEventId
          : `EVT-${targetHid}-${scenario}-${Date.now().toString().slice(-6)}`;
      setLastEventId(eventId);

      const res = await postDynamicReplanning({
        previous_optimization_id: lastAgentRun.optimizationId ?? 'OPT-RP-BASE',
        previous_workflow_id: lastAgentRun.workflowId ?? 'WF-RP-BASE',
        replan_version: 2,
        previous_report: report,
        updated_report: updated,
        previous_requests: [activeRequest],
        current_requests: [activeRequest],
        external_events: [
          {
            event_id: eventId,
            event_type: SCENARIO_EVENT_TYPE[scenario],
            occurred_at_utc: report.as_of_timestamp_utc,
            hospital_id: targetHid,
            details: { scenario, emergency_id: activeRequest.emergency_id },
          },
        ],
        reference_timestamp_utc: report.as_of_timestamp_utc,
        max_report_age_minutes: 0,
        max_resource_staleness_minutes: 0,
      });
      setResponse(res);
    } catch (err) {
      setErrMsg(
        isAdminView
          ? (err instanceof Error
              ? `Replanning API call failed: ${err.message}. Ensure ai_engine_api.main is running.`
              : 'Backend unreachable.')
          : friendlyError(err instanceof Error ? err.message : null, 'Unable to connect right now. Please try again.')
      );
    } finally {
      setRunning(false);
    }
  };

  const resultObj = response?.data?.result as
    | {
        status?: string;
        version_info?: { replan_version?: number; trigger_event_ids?: string[]; new_workflow_id?: string };
        reassessment?: { reason_codes?: string[]; invalidated_emergency_ids?: string[] };
        updated_optimization_result?: {
          solver_status?: string;
          optimization_status?: string;
          patient_assignments?: Array<{ emergency_id?: string; assigned_hospital_id?: string; distance_km?: number; operating_status?: string }>;
          unassigned_patients?: Array<{ emergency_id?: string; reasons?: string[] }>;
        } | null;
        change_report?: {
          human_readable_summary?: string;
          changed_assignments?: Array<{ emergency_id?: string; previous_hospital_id?: string; updated_hospital_id?: string }>;
        };
        warnings?: string[];
        requires_human_approval?: boolean;
        human_reapproval_required?: boolean;
      }
    | undefined;
  const newAssignments = resultObj?.updated_optimization_result?.patient_assignments ?? [];
  const unassignedCount = resultObj?.updated_optimization_result?.unassigned_patients?.length ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#241931]">Find Another Hospital</h1>
        <p className="text-sm text-[#564666] mt-1">
          Check what happens if a hospital closes or runs out of beds for request{' '}
          <strong className="font-bold">{activeRequest.emergency_id}</strong>. Staff must approve any transfer change.
          {isAdminView && <> (<code>POST /api/v1/ai/replanning/evaluate</code>)</>}
        </p>
      </div>

      <GlassPanel variant="strong" reflect={false} className="rounded-3xl p-6 space-y-4">
        <div className="grid sm:grid-cols-3 gap-3 text-sm items-end">
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">Target Hospital</label>
            <select
              value={targetHid}
              onChange={(e) => setTargetHid(e.target.value)}
              className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2"
            >
              {hospitals.map((h) => (
                <option key={h.profile.hospital_id} value={h.profile.hospital_id}>
                  {h.profile.hospital_id} — {h.profile.hospital_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4a3a5c] mb-1">What Changed?</label>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as ScenarioKey)}
              className="w-full rounded-xl bg-white/80 border border-white/95 px-3 py-2"
            >
              <option value="CLOSE">Hospital Closed</option>
              <option value="LOSE_ICU">No ICU Beds Left</option>
              <option value="LOSE_VENT">No Ventilators Left</option>
              <option value="INCREASE_ICU">5 More ICU Beds Opened</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <MagneticButton variant="primary" onClick={() => void handleEvaluate(false)} disabled={running || !report}>
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Check Backup Options
            </MagneticButton>
            {isAdminView && lastEventId && (
              <button
                type="button"
                disabled={running}
                onClick={() => void handleEvaluate(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/75 border border-white/95 text-xs font-semibold text-[#4a3a5c] hover:bg-white cursor-pointer"
                title="Re-submits the exact same event_id to verify duplicate protection"
              >
                <CopyCheck className="w-3.5 h-3.5 text-[#a78bfa]" />
                Test Duplicate Event
              </button>
            )}
          </div>
        </div>

        {targetHospitalBefore && (
          <div className="rounded-2xl bg-white/65 border border-white/90 px-4 py-2.5 text-xs text-[#4a3a5c]">
            <strong>Current Availability ({targetHid}):</strong> Status <strong>{friendlyStatus(targetHospitalBefore.dispatch_assessment.operating_status)}</strong> ·
            Open General: <strong>{targetHospitalBefore.observed_dispatchable_resources.available_general_beds}</strong> ·
            Open ICU: <strong>{targetHospitalBefore.observed_dispatchable_resources.available_icu_beds}</strong> ·
            Ventilators: <strong>{targetHospitalBefore.observed_dispatchable_resources.available_ventilators}</strong>
          </div>
        )}

        <div className="text-xs text-[#6d5b80]">
          System Status:{' '}
          <strong>
            {backendHealth?.liveBackendConnected
              ? isAdminView
                ? `Connected (OR-Tools: ${backendHealth.ortoolsAvailable ? 'Available' : 'Blocked on Windows'})`
                : 'Connected'
              : 'Unable to Connect'}
          </strong>
          {isAdminView && lastEventId && <> · Last Event ID: <code>{lastEventId}</code></>}
        </div>

        {errMsg && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-3.5 text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errMsg}</span>
          </div>
        )}
      </GlassPanel>

      {resultObj && (
        <GlassPanel variant="strong" reflect={false} className="rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-bold text-[#241931]">Result: {friendlyStatus(resultObj.status)}</h2>
              {isAdminView && resultObj.version_info && (
                <div className="text-xs text-[#6d5b80] mt-0.5">
                  Version: <strong>v{resultObj.version_info.replan_version}</strong> · New Workflow:{' '}
                  <code>{resultObj.version_info.new_workflow_id}</code> · Triggers:{' '}
                  <strong>{resultObj.version_info.trigger_event_ids?.length ?? 0}</strong>
                </div>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/12 text-emerald-700 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4" />
              Approval Required
            </span>
          </div>
          {isAdminView && resultObj.reassessment?.reason_codes && (
            <div className="flex flex-wrap gap-2">
              {resultObj.reassessment.reason_codes.map((c) => (
                <span key={c} className="px-2.5 py-1 rounded-full bg-purple-500/12 text-purple-800 text-xs font-semibold">
                  {c}
                </span>
              ))}
            </div>
          )}
          {newAssignments.length > 0 ? (
            <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/20 p-4 space-y-1.5 text-xs text-[#241931]">
              <div className="font-bold uppercase tracking-wider text-emerald-800">
                New Recommended Hospital{isAdminView && resultObj.updated_optimization_result?.solver_status ? ` (Solver: ${resultObj.updated_optimization_result.solver_status})` : ''}
              </div>
              {newAssignments.map((a) => (
                <div key={String(a.emergency_id)} className="text-sm font-semibold">
                  {String(a.emergency_id)}: <span className="text-[#6d5b80] line-through">{targetHid}</span> → <span className="text-emerald-700">{String(a.assigned_hospital_id)}</span>
                  {a.distance_km != null && <span className="text-xs font-normal text-[#564666]"> ({String(a.distance_km)} km · {friendlyStatus(a.operating_status)})</span>}
                </div>
              ))}
            </div>
          ) : unassignedCount > 0 ? (
            <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-4 text-xs text-rose-800 font-semibold">
              No suitable alternative hospital found with available beds and staff.
            </div>
          ) : null}
          {resultObj.change_report?.human_readable_summary && (
            <p className="text-sm text-[#3c2c4f]">{friendlyEventMessage(resultObj.change_report.human_readable_summary, isAdminView)}</p>
          )}
          {isAdminView && (
            <details className="rounded-2xl bg-white/60 border border-white/85 p-3.5 text-xs">
              <summary className="font-semibold text-[#4a3a5c] cursor-pointer">
                Technical Response Details (Admin)
              </summary>
              <pre className="mt-2 max-h-72 overflow-auto text-[11px] text-[#3c2c4f]">
                {JSON.stringify(response, null, 2)}
              </pre>
            </details>
          )}
        </GlassPanel>
      )}
    </div>
  );
};
