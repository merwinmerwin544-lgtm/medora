import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Loader2, RefreshCw, ShieldCheck, X, XCircle } from 'lucide-react';
import { DrawerPortal } from './DrawerPortal';
import {
  getApprovalDetail,
  getPendingApprovals,
  getWorkflowOverview,
  postApprovalAction,
  postCancelWorkflow,
  postReplanExecution,
} from '../lib/api';
import { useData } from '../context/DataContext';
import { canApproveExecutions } from '../lib/auth';
import { AGENT_DISPLAY_NAMES, friendlyError, friendlyEventMessage, friendlyRecommendationReason, friendlyStatus } from '../lib/labels';

interface DrawerProps {
  open: boolean;
  executionId: string | null;
  reviewerId: string;
  onClose: () => void;
  onChanged?: (executionId?: string | null) => void;
}

export const OrchestratorDrawer: React.FC<DrawerProps> = ({
  open,
  executionId,
  reviewerId,
  onClose,
  onChanged,
}) => {
  const { isAdminView } = useData();
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadWorkflow = async () => {
    if (!executionId) return;
    setLoading(true);
    setErr(null);
    try {
      const fresh = await getWorkflowOverview(executionId);
      setData(fresh);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to load information.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !executionId) return;
    setActionMsg(null);
    void loadWorkflow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, executionId]);

  if (!open) return null;

  const transitions = (data?.transitions as Array<Record<string, unknown>> | undefined) ?? [];
  const statuses = (data?.agent_statuses as Record<string, string> | undefined) ?? {};
  const decisions = (data?.decision_history as Array<Record<string, unknown>> | undefined) ?? [];

  const handleCancel = async () => {
    if (!executionId || cancelling) return;
    setCancelling(true);
    setErr(null);
    setActionMsg(null);
    try {
      const res = await postCancelWorkflow(executionId, reviewerId || 'DR-SUP-01', 'Cancelled from Coordination Process drawer.');
      if (res.status === 200) {
        setActionMsg('Request cancelled.');
        await loadWorkflow();
        onChanged?.();
      } else {
        setErr(isAdminView ? String(res.data.message ?? 'Cancel failed.') : friendlyError(String(res.data.message ?? ''), 'Unable to cancel right now.'));
      }
    } catch (e) {
      setErr(isAdminView ? (e instanceof Error ? e.message : 'Cancel failed.') : 'Unable to cancel right now.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <DrawerPortal
      open={open}
      onClose={onClose}
      ariaLabel="Coordination Process"
      maxWidthClass="max-w-2xl"
      header={
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#241931]">Coordination Process</h2>
            <p className="text-xs text-[#564666] mt-0.5">
              {isAdminView ? 'Multi-Agent Orchestrator (LangGraph) — persisted execution state & handoffs' : 'See each step for this emergency request.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {executionId && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadWorkflow()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-white/90 text-xs font-semibold text-[#4a3a5c] disabled:opacity-50 cursor-pointer transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh Status</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/80 hover:bg-white border border-white/90 text-[#241931] cursor-pointer transition"
              aria-label="Close Coordination Process"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      }
    >

        {loading && <div className="text-sm text-[#5b3cc4] flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading request…</div>}
        {err && <div className="rounded-xl bg-rose-500/10 text-rose-800 p-3 text-xs">{isAdminView ? err : friendlyError(err)}</div>}
        {!executionId && !loading && <div className="text-xs text-[#6d5b80]">No request started yet. Submit an emergency and start coordination first.</div>}

        {data && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">{isAdminView ? 'Execution ID' : 'Reference Number'}</div>
                <div className="font-mono font-semibold truncate">{String(data.execution_id)}</div>
              </div>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">Emergency ID</div>
                <div className="font-mono font-semibold truncate">{String(data.emergency_id)}</div>
              </div>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">Request Status</div>
                <div className="font-bold text-[#5b3cc4]">{friendlyStatus(String(data.status))}</div>
              </div>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">Recommended Hospital</div>
                <div className="font-bold text-[#241931]">{String(data.assigned_hospital_id ?? data.recommended_hospital_id ?? 'None')}</div>
              </div>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">Started</div>
                <div className="font-medium text-[#4a3a5c]">{data.created_at_utc ? `${String(data.created_at_utc).slice(11, 19)} UTC` : '—'}</div>
              </div>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">{isAdminView ? 'Solver / Duration' : 'Last Update'}</div>
                <div className="font-medium text-[#4a3a5c]">
                  {isAdminView
                    ? `${String(data.solver_status ?? '—')} · ${data.total_duration_ms ? `${String(data.total_duration_ms)} ms` : '—'}`
                    : data.updated_at_utc ? `${String(data.updated_at_utc).slice(11, 19)} UTC` : '—'}
                </div>
              </div>
            </div>
            {Array.isArray(data.excluded_hospital_ids) && (data.excluded_hospital_ids as string[]).length > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-xs text-amber-900">
                Excluded hospitals: <strong>{(data.excluded_hospital_ids as string[]).join(', ')}</strong>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">Steps</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {Object.entries(statuses).map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-white/75 border border-white/90 px-3 py-2.5 flex justify-between items-center gap-2">
                    <span className="font-medium text-[#241931] break-words">{AGENT_DISPLAY_NAMES[k]?.staff ?? k.replace(/_/g, ' ')}</span>
                    <span className="text-[10px] font-bold text-[#5b3cc4] shrink-0 text-right">{friendlyStatus(v)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">Updates ({transitions.length})</h3>
              {transitions.length === 0 ? (
                <p className="text-xs text-[#6d5b80]">No updates recorded yet.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {transitions.map((t, idx) => (
                    <div key={idx} className="rounded-xl bg-white/70 border border-white/90 px-3 py-2 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-semibold text-[#241931]">
                        <span>{AGENT_DISPLAY_NAMES[String(t.source_agent)]?.staff ?? String(t.source_agent).replace(/_/g, ' ')}</span>
                        <ArrowRight className="w-3 h-3 text-[#a78bfa]" />
                        <span>{AGENT_DISPLAY_NAMES[String(t.destination_agent)]?.staff ?? String(t.destination_agent).replace(/_/g, ' ')}</span>
                      </div>
                      <div className="text-[11px] text-[#564666]">{friendlyEventMessage(String(t.data_transferred), isAdminView)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {Boolean(data.can_cancel) && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancel()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/15 text-rose-700 text-xs font-semibold hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Cancel Request
                </button>
                {actionMsg && <span className="text-xs text-[#4a3a5c]">{actionMsg}</span>}
              </div>
            )}

            {decisions.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">Decision History</h3>
                {decisions.map((d, i) => (
                  <div key={i} className="rounded-xl bg-white/70 border border-white/90 p-3 text-xs">
                    <strong>{friendlyStatus(String(d.decision))}</strong> by {String(d.reviewer_id)} · {String(d.decided_at_utc).slice(11, 19)} UTC
                    <div className="text-[#564666]">{String(d.reason)}</div>
                  </div>
                ))}
              </div>
            )}

            {isAdminView && (
              <details className="rounded-2xl bg-white/60 border border-white/85 p-3 text-xs">
                <summary className="font-semibold text-[#4a3a5c] cursor-pointer">Technical Details (JSON)</summary>
                <pre className="mt-2 max-h-60 overflow-auto text-[11px]">{JSON.stringify(data, null, 2)}</pre>
              </details>
            )}
          </>
        )}
    </DrawerPortal>
  );
};

export const HumanApprovalDrawer: React.FC<DrawerProps> = ({
  open,
  executionId,
  reviewerId,
  onClose,
  onChanged,
}) => {
  const { isAdminView, authSession } = useData();
  const canActOnApproval = canApproveExecutions(authSession?.user.role);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [pending, setPending] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState<string | null>(executionId);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [reason, setReason] = useState('');
  const [authority, setAuthority] = useState('Regional Medical Control');
  const [reviewer, setReviewer] = useState(reviewerId || 'DR-SUP-01');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'approve' | 'reject' | 'replan' | 'escalate' | null>(null);

  const loadAll = async (targetId: string | null) => {
    setLoading(true);
    setErr(null);
    try {
      const p = await getPendingApprovals();
      setPending(p.items ?? []);
      const pick = targetId ?? (p.items?.[0]?.execution_id as string | undefined) ?? null;
      setSelectedId(pick);
      if (pick) {
        const d = await getApprovalDetail(pick);
        setDetail(d);
        const rows = (d?.hospital_comparison as Array<Record<string, unknown>> | undefined) ?? [];
        setSelectedHospitalId(rows[0]?.hospital_id ? String(rows[0].hospital_id) : null);
      } else {
        setDetail(null);
        setSelectedHospitalId(null);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setConfirmAction(null);
    void loadAll(executionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, executionId]);

  if (!open) return null;

  const submit = async (action: 'approve' | 'reject' | 'escalate') => {
    if (!selectedId || submitting || !canActOnApproval) return;
    setSubmitting(action);
    setConfirmAction(null);
    setErr(null);
    setMsg(null);
    try {
      const res = await postApprovalAction(selectedId, action, {
        reviewer_id: reviewer,
        reason,
        authority: action === 'escalate' ? authority : undefined,
        approved_emergency_ids: (detail?.assignable_emergency_ids as string[] | undefined) ?? [],
      });
      if (res.status >= 400) {
        setErr(
          isAdminView
            ? String(res.data.message ?? `Action failed (HTTP ${res.status})`)
            : friendlyError(String(res.data.message ?? ''))
        );
      } else {
        const d = res.data.decision as Record<string, unknown> | undefined;
        const alt = d?.next_alternative_hospital as Record<string, unknown> | null | undefined;
        setMsg(
          isAdminView
            ? `Saved: ${friendlyStatus(String(d?.decision))} (HTTP ${res.status}).` +
                (action === 'escalate' ? ' Manual action required (no external hospital contacted).' : '') +
                (alt ? ` Next option: ${String(alt.hospital_id)} (${String(alt.distance_km)} km).` : '')
            : `Decision saved: ${friendlyStatus(String(d?.decision))}.` +
                (action === 'escalate' ? ' Manual action required — no external hospital was contacted automatically.' : '') +
                (alt ? ` Next suitable hospital: ${String(alt.hospital_id)} (${String(alt.distance_km)} km away).` : '')
        );
        await loadAll(selectedId);
        onChanged?.(selectedId);
      }
    } catch (e) {
      setErr(isAdminView ? (e instanceof Error ? e.message : 'Request failed.') : friendlyError(e instanceof Error ? e.message : null));
    } finally {
      setSubmitting(null);
    }
  };

  const handleRequestAlternative = async () => {
    if (!selectedId || submitting) return;
    const cleanReason = reason.trim() || 'User requested another hospital recommendation.';
    setSubmitting('replan');
    setConfirmAction(null);
    setErr(null);
    setMsg(null);
    try {
      if (canActOnApproval && detail && String(detail.approval_status) === 'pending') {
        const rj = await postApprovalAction(selectedId, 'reject', {
          reviewer_id: reviewer,
          reason: cleanReason,
          approved_emergency_ids: [],
        });
        if (rj.status >= 400 && rj.status !== 409) {
          setErr(isAdminView ? String(rj.data.message ?? `Reject failed (HTTP ${rj.status})`) : friendlyError(String(rj.data.message ?? '')));
          return;
        }
      }
      const topRec = detail?.recommended_hospital as Record<string, unknown> | null | undefined;
      const rp = await postReplanExecution(selectedId, {
        excluded_hospital_id: topRec ? String(topRec.hospital_id) : undefined,
        reason: cleanReason,
        trigger_type: 'OPERATIONAL_STATUS_CHANGED',
        reviewer_id: reviewer,
      });
      if (rp.status >= 400) {
        setErr(isAdminView ? String(rp.data.message ?? `Replan failed (HTTP ${rp.status})`) : friendlyError(String(rp.data.message ?? '')));
        return;
      }
      const newExec = rp.data.new_execution as Record<string, unknown> | null | undefined;
      const newHid = rp.data.new_assigned_hospital_id as string | null | undefined;
      if (newExec?.execution_id && newHid) {
        setMsg(
          isAdminView
            ? `New hospital found: ${newHid} (replaced ${String(rp.data.previous_hospital_id ?? 'previous')}). New execution: ${String(newExec.execution_id)} — awaiting approval.`
            : `Alternative hospital found: ${newHid} (replacing ${String(rp.data.previous_hospital_id ?? 'previous')}). Case Reference: ${String(newExec.execution_id)} — waiting for approval.`
        );
        await loadAll(String(newExec.execution_id));
      } else {
        setMsg('No suitable alternative hospital found with available beds and staff.');
        await loadAll(selectedId);
      }
      onChanged?.(newExec?.execution_id ? String(newExec.execution_id) : selectedId);
    } catch (e) {
      setErr(isAdminView ? (e instanceof Error ? e.message : 'Replan failed.') : 'Unable to find another hospital right now.');
    } finally {
      setSubmitting(null);
    }
  };

  const requestConfirmedAction = (act: 'approve' | 'reject' | 'replan' | 'escalate') => {
    setErr(null);
    if (act !== 'replan' && !canActOnApproval) {
      setErr('Only Administrators and assigned Hospital Administrators can submit final approval, rejection, or external escalation decisions.');
      return;
    }
    if ((act === 'reject' || act === 'escalate') && !reason.trim()) {
      setErr(`Please enter a decision reason before choosing ${act === 'reject' ? 'Reject Recommendation' : 'Escalate Externally'}.`);
      return;
    }
    if (act === 'escalate' && !authority.trim()) {
      setErr('Please enter a designated authority before escalating externally.');
      return;
    }
    setConfirmAction(act);
  };

  const comparison = (detail?.hospital_comparison as Array<Record<string, unknown>> | undefined) ?? [];
  const history = (detail?.decision_history as Array<Record<string, unknown>> | undefined) ?? [];
  const infMeta = detail?.inference_metadata as Record<string, unknown> | null | undefined;
  const emg = detail?.emergency_assessment as Record<string, unknown> | null | undefined;
  const rpEval = detail?.dynamic_replanning_evaluation as Record<string, unknown> | null | undefined;
  const rpBackup = rpEval?.backup_hospital as Record<string, unknown> | null | undefined;
  const finalized = detail ? String(detail.approval_status) !== 'pending' : false;
  const activeComp =
    comparison.find((h) => String(h.hospital_id) === selectedHospitalId) ?? comparison[0] ?? null;
  const fmtVal = (v: unknown): string =>
    v !== undefined && v !== null && v !== '' ? String(v) : 'Data unavailable';

  const confirmLabels: Record<'approve' | 'reject' | 'replan' | 'escalate', string> = {
    approve: 'Approve Allocation',
    reject: 'Reject Recommendation',
    replan: isAdminView ? 'Request Replanning' : 'Find Another Hospital',
    escalate: 'Escalate Externally',
  };

  return (
    <DrawerPortal
      open={open}
      onClose={onClose}
      ariaLabel="Approval Required"
      maxWidthClass="max-w-4xl"
      header={
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-[#241931] inline-flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#a78bfa] shrink-0" /> Approval Required
            </h2>
            <p className="text-xs text-[#564666] mt-0.5">
              {isAdminView
                ? 'Review confirmed capacity separately from +3h advisory forecasts, compare hospitals, then approve, reject, replan, or escalate.'
                : 'Review current available beds separately from 3-hour estimates, compare hospitals, then approve, reject, find another hospital, or escalate.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={loading || Boolean(submitting)}
              onClick={() => void loadAll(selectedId)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-white/90 text-xs font-semibold text-[#4a3a5c] disabled:opacity-50 cursor-pointer transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/80 hover:bg-white border border-white/90 text-[#241931] cursor-pointer transition"
              aria-label="Close Approval Required"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      }
    >

        {loading && <div className="text-sm text-[#5b3cc4] flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading approval queue…</div>}
        {err && <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 text-rose-800 p-3 text-xs">{err}</div>}
        {msg && <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 p-3 text-xs">{msg}</div>}

        {/* Pending Queue */}
        <div className="space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">Waiting for Approval ({pending.length})</div>
          {pending.length === 0 ? (
            <p className="text-xs text-[#6d5b80]">No pending cases right now.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {pending.map((p) => {
                const eid = String(p.execution_id);
                return (
                  <button
                    key={eid}
                    type="button"
                    onClick={() => {
                      setConfirmAction(null);
                      void loadAll(eid);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      selectedId === eid ? 'bg-[#a78bfa] text-white border-[#a78bfa]' : 'bg-white/75 text-[#4a3a5c] border-white/95'
                    }`}
                  >
                    {String(p.emergency_id)} → {String(p.recommended_hospital_id ?? 'None')}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {detail && (
          <>
            {/* Case-specific Emergency Context */}
            <div className="rounded-2xl bg-white/75 border border-white/95 p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#241931]">
                  Emergency <code>{String(detail.emergency_id)}</code> · Ref <code>{String(detail.execution_id)}</code>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#a78bfa]/15 text-[#5b3cc4]">
                  {friendlyStatus(String(detail.approval_status))}
                </span>
              </div>
              {emg && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#4a3a5c]">
                  <span>Severity: <strong>{String(emg.clinician_confirmed_severity ?? '—')}</strong></span>
                  <span>Specialty: <strong>{String(emg.required_specialty ?? '—').replace(/_/g, ' ')}</strong></span>
                  <span>Bed: <strong>{String(emg.required_bed_type ?? '—').toUpperCase()}</strong></span>
                  <span>Location: <strong>{String(emg.latitude ?? '—')}, {String(emg.longitude ?? '—')}</strong></span>
                  <span>Ventilator: <strong>{emg.requires_ventilator ? 'Yes' : 'No'}</strong></span>
                </div>
              )}
              <div className="text-[10px] text-[#6d5b80] flex flex-wrap gap-x-3 gap-y-1">
                {isAdminView ? (
                  <>
                    <span>Hospital window: <code>{String(detail.as_of_timestamp_utc ?? '—')}</code></span>
                    {Boolean(infMeta?.predicted_at_utc) && <span>Forecast generated: <code>{String(infMeta?.predicted_at_utc)}</code></span>}
                    {Boolean(infMeta?.source) && <span>Source: <strong>{String(infMeta?.source)}</strong></span>}
                  </>
                ) : (
                  <>
                    <span>Hospital data updated: <strong>{detail.as_of_timestamp_utc ? `${String(detail.as_of_timestamp_utc).slice(0, 16).replace('T', ' ')} UTC` : '—'}</strong></span>
                    {Boolean(infMeta?.predicted_at_utc) && <span>Estimates updated: <strong>{String(infMeta?.predicted_at_utc).slice(11, 16)} UTC</strong></span>}
                  </>
                )}
              </div>
              {Boolean(detail.recommendation_explanation) && (
                <p className="text-[#564666] pt-1 border-t border-purple-900/10">
                  {friendlyRecommendationReason(String(detail.recommendation_explanation), isAdminView, {
                    distanceKm: comparison[0]?.distance_km as number | string | null,
                    status: comparison[0]?.operating_status as string | null,
                  })}
                </p>
              )}
            </div>

            {/* 3 Clearly Separated Panels for the SELECTED Hospital (never falls back to another hospital's beds) */}
            {activeComp && (() => {
              const hid = String(activeComp.hospital_id ?? '—');
              const hName = String(activeComp.hospital_name ?? hid);
              const openGen = activeComp.available_general_beds;
              const openIcu = activeComp.available_icu_beds;
              const curGenOcc = activeComp.occupied_general_beds ?? activeComp.current_occupied_general_beds;
              const curIcuOcc = activeComp.occupied_icu_beds ?? activeComp.current_occupied_icu_beds;
              const opGen = activeComp.operational_general_beds ?? activeComp.total_general_beds;
              const opIcu = activeComp.operational_icu_beds ?? activeComp.total_icu_beds;
              const totGen = activeComp.total_general_beds;
              const totIcu = activeComp.total_icu_beds;
              const predGen = activeComp.predicted_occupied_general_beds;
              const predIcu = activeComp.predicted_occupied_icu_beds;
              const predEr = activeComp.predicted_emergency_demand_3h;
              const futGen = activeComp.estimated_future_available_general_beds;
              const futIcu = activeComp.estimated_future_available_icu_beds;
              const surge = activeComp.advisory_surge_risk;
              const isPrimaryRow = comparison[0] && String(comparison[0].hospital_id) === hid;
              return (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#6d5b80] mr-1">Inspect Hospital:</span>
                      {comparison.map((row) => {
                        const rHid = String(row.hospital_id);
                        const active = rHid === hid;
                        return (
                          <button
                            key={rHid}
                            type="button"
                            onClick={() => setSelectedHospitalId(rHid)}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border cursor-pointer transition ${
                              active
                                ? 'bg-[#5b3cc4] text-white border-[#5b3cc4] shadow-sm'
                                : 'bg-white/80 text-[#3f3051] border-purple-900/12 hover:bg-white'
                            }`}
                          >
                            #{String(row.rank)} {rHid} · {fmtVal(row.available_general_beds)}G / {fmtVal(row.available_icu_beds)}I
                          </button>
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-[#6d5b80]">
                      {isPrimaryRow ? 'Recommended (#1)' : 'Alternative'}
                      {isAdminView && detail?.hospital_comparison_source ? ` · ${String(detail.hospital_comparison_source)}` : ''}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-2xl bg-emerald-500/8 border border-emerald-500/25 p-3.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Current Available Beds</div>
                      <div className="font-bold text-[#241931] truncate">{hid} · {hName}</div>
                      <div>Available General: <strong>{fmtVal(openGen)}</strong>{openGen !== undefined && openGen !== null ? ' beds' : ''}</div>
                      <div>Available ICU: <strong>{fmtVal(openIcu)}</strong>{openIcu !== undefined && openIcu !== null ? ' beds' : ''}</div>
                      <div>
                        General Usage:{' '}
                        <strong>
                          {curGenOcc !== undefined && opGen !== undefined ? `${String(curGenOcc)} / ${String(opGen)}` : 'Data unavailable'}
                        </strong>
                        {totGen !== undefined && totGen !== null && <span className="text-[10px] text-[#564666]"> (Total: {String(totGen)})</span>}
                      </div>
                      <div>
                        ICU Usage:{' '}
                        <strong>
                          {curIcuOcc !== undefined && opIcu !== undefined ? `${String(curIcuOcc)} / ${String(opIcu)}` : 'Data unavailable'}
                        </strong>
                        {totIcu !== undefined && totIcu !== null && <span className="text-[10px] text-[#564666]"> (Total: {String(totIcu)})</span>}
                      </div>
                      <div>Status: <strong>{activeComp.operating_status ? friendlyStatus(String(activeComp.operating_status)) : 'Data unavailable'}</strong></div>
                    </div>
                    <div className="rounded-2xl bg-[#a78bfa]/10 border border-[#a78bfa]/30 p-3.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#5b3cc4]">Expected Hospital Demand</div>
                      <div>Expected General Bed Usage: <strong>{fmtVal(predGen)}</strong>{predGen !== undefined && predGen !== null ? ' beds' : ''}</div>
                      <div>Expected ICU Bed Usage: <strong>{fmtVal(predIcu)}</strong>{predIcu !== undefined && predIcu !== null ? ' beds' : ''}</div>
                      <div>Expected Emergency Demand: <strong>{predEr !== undefined && predEr !== null ? `~${String(predEr)} patients` : 'Data unavailable'}</strong></div>
                      <div>Hospital Demand Level: <strong>{surge ? friendlyStatus(String(surge)) : 'Data unavailable'}</strong></div>
                      {isAdminView && Boolean(activeComp.feature_hash) && (
                        <div className="text-[10px] font-mono text-[#6d5b80]">hash: {String(activeComp.feature_hash)}</div>
                      )}
                    </div>
                    <div className="rounded-2xl bg-sky-500/8 border border-sky-500/25 p-3.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-sky-800">Estimated Future Bed Availability</div>
                      <div>Estimated General Beds: <strong>{fmtVal(futGen)}</strong>{futGen !== undefined && futGen !== null ? ' beds' : ''}</div>
                      <div>Estimated ICU Beds: <strong>{fmtVal(futIcu)}</strong>{futIcu !== undefined && futIcu !== null ? ' beds' : ''}</div>
                      <p className="text-[10px] text-[#564666] pt-1">
                        Estimate only — never guaranteed availability. Always confirm open beds before transfer.
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            {rpBackup && (
              <div className="rounded-2xl bg-white/70 border border-purple-400/25 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>Pre-verified Backup:</strong> {String(rpBackup.hospital_id)} ({String(rpBackup.distance_km ?? '—')} km
                  {typeof rpBackup.distance_delta_km === 'number' && `, ${rpBackup.distance_delta_km >= 0 ? '+' : ''}${rpBackup.distance_delta_km.toFixed(1)} km`})
                </span>
                <span className="text-[10px] font-semibold text-[#5b3cc4]">{friendlyStatus(String(rpEval?.status ?? ''))}</span>
              </div>
            )}

            {/* Full Hospital-Specific Comparison Table (Exact Bed Counts & Occupancy — Click Row to Inspect) */}
            {comparison.length > 0 && (
              <div className="rounded-2xl bg-white/75 border border-white/95 p-4 overflow-x-auto space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">
                    Hospital Comparison ({comparison.length} Ranked · Click row to inspect)
                  </div>
                  <span className="text-[10px] text-[#6d5b80]">
                    Actual capacity from each hospital&apos;s own record
                  </span>
                </div>
                <table className="w-full text-left text-[11px] border-collapse min-w-[780px]">
                  <thead>
                    <tr className="border-b border-purple-900/12 text-[#6d5b80] uppercase text-[10px]">
                      <th className="py-1.5 pr-2">Hospital</th>
                      <th className="py-1.5 px-1.5 bg-slate-500/6">Total General</th>
                      <th className="py-1.5 px-1.5 bg-slate-500/6">Occupied General</th>
                      <th className="py-1.5 px-1.5 bg-emerald-500/10">Open General</th>
                      <th className="py-1.5 px-1.5 bg-slate-500/6">Total ICU</th>
                      <th className="py-1.5 px-1.5 bg-slate-500/6">Occupied ICU</th>
                      <th className="py-1.5 px-1.5 bg-emerald-500/10">Open ICU</th>
                      <th className="py-1.5 px-1.5 bg-[#a78bfa]/10">{isAdminView ? 'Pred Gen/ICU' : 'Expected Gen/ICU'}</th>
                      <th className="py-1.5 px-1.5">Dist</th>
                      <th className="py-1.5 pl-1.5">{isAdminView ? 'Score' : 'Match'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-purple-900/8 text-[#241931]">
                    {comparison.map((h) => {
                      const hid = String(h.hospital_id);
                      const isSelected = activeComp && String(activeComp.hospital_id) === hid;
                      const totG = h.operational_general_beds ?? h.total_general_beds;
                      const occG = h.occupied_general_beds ?? h.current_occupied_general_beds;
                      const totI = h.operational_icu_beds ?? h.total_icu_beds;
                      const occI = h.occupied_icu_beds ?? h.current_occupied_icu_beds;
                      const scoreNum = typeof h.total_score === 'number' ? h.total_score : Number(h.total_score);
                      const matchText = Number.isFinite(scoreNum)
                        ? isAdminView
                          ? scoreNum.toFixed(4)
                          : `${Math.round(scoreNum * 100)}%`
                        : 'Data unavailable';
                      return (
                        <tr
                          key={hid}
                          onClick={() => setSelectedHospitalId(hid)}
                          title={friendlyRecommendationReason(
                            h.ranking_explanation ? String(h.ranking_explanation) : null,
                            isAdminView,
                            { distanceKm: h.distance_km as number | string | null, status: h.operating_status as string | null }
                          )}
                          className={`cursor-pointer transition ${isSelected ? 'bg-[#a78bfa]/18 font-semibold' : 'hover:bg-[#a78bfa]/8'}`}
                        >
                          <td className="py-2 pr-2 whitespace-nowrap">
                            #{String(h.rank)} {hid}
                            {Boolean(h.hospital_name) && (
                              <div className="text-[10px] font-normal text-[#564666] max-w-[160px] truncate">{String(h.hospital_name)}</div>
                            )}
                          </td>
                          <td className="py-2 px-1.5 bg-slate-500/4 whitespace-nowrap">{fmtVal(totG)}</td>
                          <td className="py-2 px-1.5 bg-slate-500/4 whitespace-nowrap">{fmtVal(occG)}</td>
                          <td className="py-2 px-1.5 bg-emerald-500/8 whitespace-nowrap font-bold text-emerald-800">{fmtVal(h.available_general_beds)}</td>
                          <td className="py-2 px-1.5 bg-slate-500/4 whitespace-nowrap">{fmtVal(totI)}</td>
                          <td className="py-2 px-1.5 bg-slate-500/4 whitespace-nowrap">{fmtVal(occI)}</td>
                          <td className="py-2 px-1.5 bg-emerald-500/8 whitespace-nowrap font-bold text-emerald-800">{fmtVal(h.available_icu_beds)}</td>
                          <td className="py-2 px-1.5 bg-[#a78bfa]/6 whitespace-nowrap">
                            {h.predicted_occupied_general_beds !== undefined && h.predicted_occupied_icu_beds !== undefined
                              ? `${String(h.predicted_occupied_general_beds)} / ${String(h.predicted_occupied_icu_beds)}`
                              : 'Data unavailable'}
                          </td>
                          <td className="py-2 px-1.5 whitespace-nowrap">{fmtVal(h.distance_km)} km</td>
                          <td className="py-2 pl-1.5 whitespace-nowrap">{matchText}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Approval Decision Controls */}
            <div className="rounded-2xl bg-white/75 border border-white/95 p-4 space-y-3 text-xs">
              <div className="font-bold uppercase tracking-wider text-[#6d5b80]">Human Approval Decision</div>
              {!canActOnApproval && (
                <div className="rounded-xl bg-sky-500/10 border border-sky-400/30 px-3 py-2 text-[11px] text-sky-900">
                  You can review all details, compare hospitals, and click <strong>{isAdminView ? 'Request Replanning' : 'Find Another Hospital'}</strong> for alternatives. Final approval and rejection require an authorized Hospital Staff Reviewer, Dispatch Coordinator, or Administrator.
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#4a3a5c] mb-1">Human Reviewer ID</label>
                  <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} disabled={!canActOnApproval} className="w-full rounded-xl bg-white border border-purple-900/10 px-3 py-1.5 disabled:opacity-60" />
                </div>
                <div>
                  <label className="block font-semibold text-[#4a3a5c] mb-1">Authority (for Escalate Externally)</label>
                  <input value={authority} onChange={(e) => setAuthority(e.target.value)} disabled={!canActOnApproval} className="w-full rounded-xl bg-white border border-purple-900/10 px-3 py-1.5 disabled:opacity-60" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#4a3a5c] mb-1">Decision Reason (required for Reject / Escalate)</label>
                <input value={reason} onChange={(e) => setReason(e.target.value)} disabled={!canActOnApproval} placeholder="Enter clinical or operational reason…" className="w-full rounded-xl bg-white border border-purple-900/10 px-3 py-1.5 disabled:opacity-60" />
              </div>

              {confirmAction && (
                <div className="rounded-xl bg-[#a78bfa]/12 border border-[#a78bfa]/40 p-3 space-y-2">
                  <div className="font-bold text-[#241931]">
                    Confirm: {confirmLabels[confirmAction]}
                  </div>
                  <p className="text-[11px] text-[#4a3a5c]">
                    Case <strong>{String(detail.emergency_id)}</strong> · Hospital{' '}
                    <strong>{String(comparison[0]?.hospital_id ?? 'None')}</strong> · Reviewer <strong>{reviewer}</strong>.
                    {reason.trim() ? ` Reason: "${reason.trim()}"` : ''} No bed is reserved or ambulance dispatched automatically.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={Boolean(submitting)}
                      onClick={() => {
                        if (confirmAction === 'replan') {
                          void handleRequestAlternative();
                        } else {
                          void submit(confirmAction);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#5b3cc4] text-white font-semibold hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      Confirm & Submit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-3.5 py-1.5 rounded-lg bg-white text-[#4a3a5c] font-semibold border border-purple-900/15 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canActOnApproval || finalized || !detail.can_approve || Boolean(submitting)}
                  onClick={() => requestConfirmedAction('approve')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                >
                  {submitting === 'approve' ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Approve Allocation
                </button>
                <button
                  type="button"
                  disabled={!canActOnApproval || finalized || Boolean(submitting)}
                  onClick={() => requestConfirmedAction('reject')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-45 cursor-pointer"
                >
                  {submitting === 'reject' ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                  Reject Recommendation
                </button>
                <button
                  type="button"
                  disabled={Boolean(submitting)}
                  onClick={() => requestConfirmedAction('replan')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7c5cd6] text-white font-semibold hover:bg-[#6a4bc2] disabled:opacity-45 cursor-pointer"
                >
                  {submitting === 'replan' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  {isAdminView ? 'Request Replanning' : 'Find Another Hospital'}
                </button>
                <button
                  type="button"
                  disabled={!canActOnApproval || finalized || Boolean(submitting)}
                  onClick={() => requestConfirmedAction('escalate')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-white font-semibold hover:bg-amber-600 disabled:opacity-45 cursor-pointer"
                >
                  {submitting === 'escalate' ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
                  Escalate Externally
                </button>
              </div>
            </div>

            {history.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <div className="font-bold uppercase tracking-wider text-[#6d5b80]">Decision History</div>
                {history.map((h, i) => (
                  <div key={i} className="rounded-xl bg-white/70 border border-white/90 px-3 py-2 break-words">
                    <strong>{friendlyStatus(String(h.decision))}</strong> by {String(h.reviewer_id)} — {String(h.reason)} ({String(h.decided_at_utc).slice(11, 19)} UTC)
                  </div>
                ))}
              </div>
            )}
          </>
        )}
    </DrawerPortal>
  );
};
