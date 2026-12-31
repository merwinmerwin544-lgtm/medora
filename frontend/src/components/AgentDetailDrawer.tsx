import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Loader2, Sparkles, X, XCircle } from 'lucide-react';
import { DrawerPortal } from './DrawerPortal';
import {
  predictTargetModel,
  type AgentDetailRecord,
  type TargetPredictionResult,
} from '../lib/api';
import { useData } from '../context/DataContext';
import { AGENT_DISPLAY_NAMES, friendlyError, friendlyEventMessage, friendlyRecommendationReason, friendlyStatus } from '../lib/labels';

type ModelTargetKey = 'general-beds' | 'icu-beds' | 'emergency-demand';

const MODEL_CARDS: Array<{ key: ModelTargetKey; title: string; subtitle: string }> = [
  { key: 'general-beds', title: 'Expected General Bed Usage', subtitle: 'Estimated general beds in use in 3 hours' },
  { key: 'icu-beds', title: 'Expected ICU Bed Usage', subtitle: 'Estimated ICU beds in use in 3 hours' },
  { key: 'emergency-demand', title: 'Expected Emergency Demand', subtitle: 'Estimated arrivals over the next 3 hours' },
];

interface AgentDetailDrawerProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  record: AgentDetailRecord | null;
  fallbackTitle: string;
  asOfTimestampUtc?: string;
  defaultHospitalId?: string;
  onClose: () => void;
}

const STATUS_STYLE: Record<string, string> = {
  completed: 'bg-emerald-500/15 text-emerald-700',
  running: 'bg-[#a78bfa]/20 text-[#5b3cc4]',
  failed: 'bg-rose-500/15 text-rose-700',
  skipped: 'bg-amber-500/15 text-amber-800',
  interrupted: 'bg-[#a78bfa]/20 text-[#5b3cc4]',
  idle: 'bg-slate-500/12 text-slate-600',
  not_executed: 'bg-slate-500/12 text-slate-600',
};

function statusLabel(st?: string): string {
  return friendlyStatus(st);
}

export const AgentDetailDrawer: React.FC<AgentDetailDrawerProps> = ({
  open,
  loading,
  error,
  record,
  fallbackTitle,
  asOfTimestampUtc,
  defaultHospitalId,
  onClose,
}) => {
  const { isAdminView } = useData();
  const [selectedModel, setSelectedModel] = useState<ModelTargetKey | null>(null);
  const [modelHospitalId, setModelHospitalId] = useState<string>(defaultHospitalId || 'H001');
  const [modelLoading, setModelLoading] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [modelResult, setModelResult] = useState<TargetPredictionResult | null>(null);

  useEffect(() => {
    if (defaultHospitalId) setModelHospitalId(defaultHospitalId);
  }, [defaultHospitalId]);

  useEffect(() => {
    if (!open) {
      setSelectedModel(null);
      setModelResult(null);
      setModelError(null);
    }
  }, [open, record?.agent_id]);

  const handleRunModelCard = async (target: ModelTargetKey) => {
    setSelectedModel(target);
    setModelLoading(true);
    setModelError(null);
    setModelResult(null);
    try {
      const cleanId = modelHospitalId.trim().toUpperCase() || 'H001';
      const res = await predictTargetModel(target, cleanId, asOfTimestampUtc);
      setModelResult(res);
    } catch (err) {
      setModelError(
        isAdminView
          ? (err instanceof Error ? err.message : 'Model prediction failed.')
          : friendlyError(err instanceof Error ? err.message : null, 'Forecast Not Available.')
      );
    } finally {
      setModelLoading(false);
    }
  };

  if (!open) return null;

  const out = (record?.output ?? {}) as Record<string, unknown>;
  const proc = (record?.processing_details ?? {}) as Record<string, unknown>;
  const logs = record?.logs ?? [];
  const notExecuted = !record || record.status === 'not_executed' || record.status === 'idle';

  return (
    <DrawerPortal
      open={open}
      onClose={onClose}
      ariaLabel={record?.agent_name ?? fallbackTitle}
      maxWidthClass="max-w-2xl"
      header={
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-[#241931] break-words">
                {record?.agent_id
                  ? isAdminView
                    ? (AGENT_DISPLAY_NAMES[record.agent_id]?.admin ?? record.agent_name)
                    : (AGENT_DISPLAY_NAMES[record.agent_id]?.staff ?? fallbackTitle)
                  : fallbackTitle}
              </h2>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                  STATUS_STYLE[record?.status ?? 'not_executed'] ?? STATUS_STYLE.not_executed
                }`}
              >
                {statusLabel(record?.status)}
              </span>
            </div>
            {(isAdminView ? record?.description : (record?.agent_id ? AGENT_DISPLAY_NAMES[record.agent_id]?.desc : null) ?? record?.description) && (
              <p className="text-xs text-[#564666] mt-1 leading-relaxed">
                {isAdminView
                  ? record?.description
                  : (record?.agent_id ? AGENT_DISPLAY_NAMES[record.agent_id]?.desc : null) ?? record?.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close agent details"
            className="p-2 rounded-xl bg-white/80 hover:bg-white border border-white/90 text-[#241931] cursor-pointer shrink-0 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      }
    >

        {/* Loading State */}
        {loading && (
          <div className="rounded-2xl bg-white/65 border border-white/90 p-6 flex items-center gap-3 text-sm text-[#5b3cc4]">
            <Loader2 className="w-5 h-5 animate-spin" />
            Fetching actual backend execution details…
          </div>
        )}

        {/* API Error State */}
        {!loading && error && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-400/30 p-4 text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Empty / Not Executed State */}
        {!loading && !error && notExecuted && (
          <div className="rounded-2xl bg-white/65 border border-white/90 p-6 text-center space-y-2">
            <div className="text-sm font-bold text-[#241931]">Not Started</div>
            <p className="text-xs text-[#6d5b80]">
              This step has not run yet. Start coordination on the System Activity page to see details.
            </p>
          </div>
        )}

        {/* Executed Agent Details */}
        {!loading && !error && record && !notExecuted && (
          <>
            {/* Timing & Identity Strip */}
            <div className={`grid grid-cols-2 ${isAdminView ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-2.5 text-xs`}>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">{isAdminView ? 'Execution ID' : 'Reference Number'}</div>
                <div className="font-mono font-semibold text-[#241931] truncate mt-0.5" title={record.execution_id}>
                  {record.execution_id}
                </div>
              </div>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d] inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Started
                </div>
                <div className="font-mono text-[#241931] mt-0.5">
                  {record.started_at ? `${record.started_at.slice(11, 19)} UTC` : '—'}
                </div>
              </div>
              <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                <div className="text-[10px] font-bold uppercase text-[#7a688d]">Completed</div>
                <div className="font-mono text-[#241931] mt-0.5">
                  {record.completed_at ? `${record.completed_at.slice(11, 19)} UTC` : '—'}
                </div>
              </div>
              {isAdminView && (
                <div className="rounded-2xl bg-white/70 border border-white/90 p-3">
                  <div className="text-[10px] font-bold uppercase text-[#7a688d]">Duration</div>
                  <div className="font-bold text-[#241931] mt-0.5">
                    {record.duration_ms !== null && record.duration_ms !== undefined
                      ? `${record.duration_ms} ms`
                      : '—'}
                  </div>
                </div>
              )}
            </div>

            {/* Error Banner if Agent Failed */}
            {record.error && (
              <div className="rounded-2xl bg-rose-500/12 border border-rose-400/35 p-3.5 text-xs text-rose-800 flex items-start gap-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">{isAdminView ? 'Execution Error' : 'Unable to Complete'}</div>
                  <div className="mt-0.5">{isAdminView ? record.error : friendlyError(record.error)}</div>
                </div>
              </div>
            )}

            {/* Tailored Structured Highlights Per Agent */}
            {record.agent_id === 'emergency_intelligence' && Boolean(record.output) && (
              <div className="rounded-2xl bg-white/72 border border-white/90 p-4 text-xs space-y-1.5">
                <div className="font-bold uppercase tracking-wider text-[#6d5b80] mb-1">Emergency Assessment Summary</div>
                <div>Patient ID: <strong>{String(out.patient_id ?? '—')}</strong> · Emergency ID: <strong>{String(out.emergency_id ?? '—')}</strong></div>
                <div>Category: <strong className="capitalize">{String(out.emergency_category ?? '—').replace(/_/g, ' ')}</strong> · Urgency: <strong className="capitalize">{String(out.clinician_confirmed_severity ?? '—')}</strong></div>
                <div>Specialty: <strong className="capitalize">{String(out.required_specialty ?? '—').replace(/_/g, ' ')}</strong> · Bed: <strong className="uppercase">{String(out.required_bed_type ?? '—')}</strong></div>
                <div>ICU Required: <strong>{out.requires_icu ? 'Yes' : 'No'}</strong> · Ventilator Required: <strong>{out.requires_ventilator ? 'Yes' : 'No'}</strong></div>
              </div>
            )}

            {record.agent_id === 'hospital_intelligence' && Boolean(record.output) && (
              <div className="space-y-3">
                <div className="rounded-2xl bg-white/72 border border-white/90 p-4 text-xs space-y-2">
                  <div className="font-bold uppercase tracking-wider text-[#6d5b80]">
                    {isAdminView ? 'Hospital Intelligence & XGBoost Summary' : 'Hospital Information Summary'}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>Checked: <strong>{String((out.summary as Record<string, unknown> | undefined)?.total_hospitals ?? '—')}</strong></div>
                    <div>Open: <strong>{String((out.summary as Record<string, unknown> | undefined)?.operational_count ?? '—')}</strong></div>
                    <div>Limited: <strong>{String((out.summary as Record<string, unknown> | undefined)?.temporarily_limited_count ?? '—')}</strong></div>
                    <div>Closed: <strong>{String((out.summary as Record<string, unknown> | undefined)?.completely_unavailable_count ?? '—')}</strong></div>
                  </div>
                  {Array.isArray(out.sample_predictions) && (
                    <div className="pt-2 border-t border-purple-900/10 space-y-1">
                      <div className="text-[11px] font-semibold text-[#5b3cc4]">
                        {isAdminView ? 'Sample Live XGBoost Outputs (+3h advisory, separate from free beds)' : 'Sample Hospital Forecasts (next 3 hours)'}
                      </div>
                      {(out.sample_predictions as Array<Record<string, unknown>>).slice(0, 5).map((sp) => (
                        <div key={String(sp.hospital_id)} className="text-[11px] text-[#3c2c4f]">
                          <strong>{String(sp.hospital_id)}</strong>: Open Gen {String(sp.obs_gen_avail)} / ICU {String(sp.obs_icu_avail)} · Expected Gen {String(sp.pred_gen_occ)} / ICU {String(sp.pred_icu_occ)} / Demand {String(sp.pred_er_3h)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3 Clickable Individual Forecast Cards */}
                <div className="rounded-2xl bg-white/72 border border-[#a78bfa]/30 p-4 text-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold uppercase tracking-wider text-[#5b3cc4] inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" /> Check Hospital Forecast
                      </div>
                      <p className="text-[11px] text-[#6d5b80] mt-0.5">
                        Estimate only. Always confirm actual open beds before transfer.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="text-[10px] font-bold uppercase text-[#7a688d]" htmlFor="drawer-hosp-id">
                        Hospital
                      </label>
                      <input
                        id="drawer-hosp-id"
                        value={modelHospitalId}
                        onChange={(e) => setModelHospitalId(e.target.value)}
                        placeholder="H001"
                        className="w-20 rounded-lg bg-white/90 border border-purple-900/15 px-2 py-1 font-mono text-[11px] font-semibold text-[#241931]"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-2">
                    {MODEL_CARDS.map((card) => {
                      const active = selectedModel === card.key;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          onClick={() => void handleRunModelCard(card.key)}
                          disabled={modelLoading}
                          className={`text-left rounded-xl border p-3 transition cursor-pointer disabled:opacity-60 ${
                            active
                              ? 'bg-[#a78bfa]/15 border-[#a78bfa] shadow-sm'
                              : 'bg-white/80 border-white/95 hover:border-[#a78bfa]/50'
                          }`}
                        >
                          <div className="font-bold text-[#241931] text-[12px]">{card.title}</div>
                          <div className="text-[10px] text-[#6d5b80] mt-0.5">{card.subtitle}</div>
                        </button>
                      );
                    })}
                  </div>

                  {modelLoading && (
                    <div className="rounded-xl bg-white/75 p-3 flex items-center gap-2 text-[#5b3cc4]">
                      <Loader2 className="w-4 h-4 animate-spin" /> {isAdminView ? `Running live prediction for ${modelHospitalId.toUpperCase()}…` : `Updating forecast for ${modelHospitalId.toUpperCase()}…`}
                    </div>
                  )}

                  {modelError && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 p-3 text-rose-800 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" /> {modelError}
                    </div>
                  )}

                  {modelResult && (() => {
                    const row = modelResult.predictions[0];
                    if (!row) return null;
                    const validOk = row.validation_status === 'VALID';
                    return (
                      <div className="rounded-xl bg-white/85 border border-[#a78bfa]/25 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#241931]">
                              {isAdminView ? modelResult.display_name : 'Expected Demand'}{' '}
                              {isAdminView && (
                                <span className="text-[10px] font-mono text-[#6d5b80]">({modelResult.model_version})</span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#564666]">
                              {row.hospital_id} · <strong>{row.hospital_name}</strong>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isAdminView && (
                              <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800">
                                Synthetic Test Prediction (Advisory)
                              </span>
                            )}
                            <span
                              className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                validOk
                                  ? 'bg-emerald-500/15 text-emerald-700'
                                  : 'bg-rose-500/15 text-rose-700'
                              }`}
                            >
                              {isAdminView ? row.validation_status : friendlyStatus(row.validation_status)}
                            </span>
                          </div>
                        </div>

                        <div className={`grid grid-cols-2 ${isAdminView ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-2 text-[11px]`}>
                          <div className="rounded-lg bg-[#a78bfa]/8 p-2">
                            <div className="text-[9px] uppercase font-bold text-[#6d5b80]">Expected (+{modelResult.forecast_horizon_hours}h)</div>
                            <div className="font-extrabold text-[#241931] text-sm">
                              {row.prediction_raw.toFixed(0)} <span className="text-[10px] font-normal">{modelResult.target_unit}</span>
                            </div>
                          </div>
                          <div className="rounded-lg bg-slate-500/8 p-2">
                            <div className="text-[9px] uppercase font-bold text-[#6d5b80]">Used / Total</div>
                            <div className="font-bold text-[#241931]">
                              {row.current_value ?? '—'} / {row.operational_capacity ?? '—'}
                            </div>
                          </div>
                          <div className="rounded-lg bg-emerald-500/8 p-2">
                            <div className="text-[9px] uppercase font-bold text-emerald-800">Est. Open</div>
                            <div className="font-bold text-[#241931]">
                              {row.estimated_available_advisory !== null ? row.estimated_available_advisory.toFixed(0) : '—'}
                            </div>
                          </div>
                          {isAdminView && (
                            <div className="rounded-lg bg-white/90 border border-purple-900/10 p-2">
                              <div className="text-[9px] uppercase font-bold text-[#6d5b80]">Inference Time</div>
                              <div className="font-bold text-[#241931]">{modelResult.inference_duration_ms} ms</div>
                            </div>
                          )}
                        </div>

                        {isAdminView && row.inputs_summary && Object.keys(row.inputs_summary).length > 0 && (
                          <div className="text-[10px] text-[#564666] flex flex-wrap gap-x-3 gap-y-1">
                            {Object.entries(row.inputs_summary).map(([k, v]) => (
                              <span key={k}>
                                <span className="text-[#7a688d]">{k.replace(/_/g, ' ')}:</span>{' '}
                                <strong className="font-mono">{typeof v === 'number' ? Number(v.toFixed(2)) : String(v)}</strong>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="text-[10px] text-[#7a688d] flex flex-wrap justify-between gap-2 pt-1 border-t border-purple-900/8">
                          {isAdminView ? (
                            <>
                              <span>As of: <code>{modelResult.as_of_timestamp_utc}</code></span>
                              <span>Predicted: <code>{modelResult.predicted_at_utc}</code></span>
                            </>
                          ) : (
                            <span>Forecast updated: {modelResult.predicted_at_utc.slice(11, 16)} UTC (Estimate only)</span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {record.agent_id === 'intelligent_dispatch' && Boolean(record.output) && (
              <div className="rounded-2xl bg-white/72 border border-white/90 p-4 text-xs space-y-1.5">
                <div className="font-bold uppercase tracking-wider text-[#6d5b80]">Recommended Hospital</div>
                <div>Status: <strong>{friendlyStatus(String(out.dispatch_status ?? ''))}</strong></div>
                <div>
                  Hospital:{' '}
                  <strong>{String((out.recommended_hospital as Record<string, unknown> | null)?.hospital_id ?? 'None')}</strong>{' '}
                  {Boolean((out.recommended_hospital as Record<string, unknown> | null)?.distance_km) && (
                    <>({String((out.recommended_hospital as Record<string, unknown>).distance_km)} km away)</>
                  )}
                </div>
                <div>Not Suitable: <strong>{Array.isArray(out.rejected_hospitals) ? out.rejected_hospitals.length : 0}</strong> · Alternatives: <strong>{Array.isArray(out.alternative_hospitals) ? out.alternative_hospitals.length : 0}</strong></div>
                {Boolean(out.recommendation_explanation) && (
                  <p className="text-[#564666] pt-1">
                    {friendlyRecommendationReason(String(out.recommendation_explanation), isAdminView, {
                      distanceKm: (out.recommended_hospital as Record<string, unknown> | null)?.distance_km as number | string | null,
                    })}
                  </p>
                )}
              </div>
            )}

            {record.agent_id === 'resource_optimization' && (
              <div className="rounded-2xl bg-white/72 border border-white/90 p-4 text-xs space-y-1.5">
                <div className="font-bold uppercase tracking-wider text-[#6d5b80]">Hospital Allocation</div>
                <div>Status: <strong>{friendlyStatus(String(out.pipeline_status ?? proc.pipeline_status ?? record.status))}</strong></div>
                <div>
                  Patients: <strong>{String(proc.patient_count ?? '—')}</strong> · Hospitals: <strong>{String(proc.hospital_count ?? '—')}</strong>
                  {isAdminView && <> · OR-Tools: <strong>{String(proc.ortools_available ?? 'false')}</strong></>}
                </div>
                <div>Assigned: <strong>{Array.isArray((out.optimization_result as Record<string, unknown> | null)?.patient_assignments) ? ((out.optimization_result as Record<string, unknown>).patient_assignments as unknown[]).length : 0}</strong></div>
              </div>
            )}

            {record.agent_id === 'dynamic_replanning' && (() => {
              const primary = out.primary_hospital as Record<string, unknown> | null | undefined;
              const backup = out.backup_hospital as Record<string, unknown> | null | undefined;
              const statusStr = String(out.status ?? record.status ?? 'IDLE');
              const friendlyRp =
                statusStr === 'REPLANNING_TRIGGERED_ALTERNATIVE_READY'
                  ? 'Alternative Hospital Found'
                  : statusStr === 'NO_REPLANNING_REQUIRED'
                    ? 'No Hospital Change Needed'
                    : statusStr === 'REPLANNING_CONTINGENCY_READY'
                      ? 'Backup Hospital Verified'
                      : statusStr === 'NO_ALTERNATIVE_AVAILABLE'
                        ? 'No Alternative Hospital Found'
                        : statusStr === 'NO_PRIMARY_TO_REPLACE'
                          ? 'No Primary Hospital Found'
                          : friendlyStatus(statusStr);
              const reasonCodes = Array.isArray(out.live_reason_codes) ? out.live_reason_codes.map(String) : [];
              return (
                <div className="rounded-2xl bg-white/72 border border-white/90 p-4 text-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold uppercase tracking-wider text-[#6d5b80]">Find Another Hospital</div>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        statusStr === 'NO_ALTERNATIVE_AVAILABLE' || record.status === 'failed'
                          ? 'bg-rose-500/15 text-rose-700'
                          : statusStr === 'REPLANNING_TRIGGERED_ALTERNATIVE_READY'
                            ? 'bg-amber-500/15 text-amber-800'
                            : 'bg-emerald-500/15 text-emerald-700'
                      }`}
                    >
                      {friendlyRp}
                    </span>
                  </div>

                  {Boolean(out.reason) && <p className="text-[#241931]">{friendlyEventMessage(String(out.reason), isAdminView)}</p>}

                  {(primary || backup) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {primary && (
                        <div className="rounded-xl bg-white/80 border border-purple-900/10 p-3 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-[#6d5b80]">Primary Hospital</div>
                          <div className="text-sm font-bold text-[#241931]">
                            {String(primary.hospital_id)} · {String(primary.city ?? '')}
                          </div>
                          <div className="text-[11px] text-[#564666]">
                            Distance: <strong>{String(primary.distance_km ?? '—')} km</strong> · Status: <strong>{friendlyStatus(String(primary.operating_status ?? ''))}</strong>
                          </div>
                          <div className="text-[11px] text-[#564666]">
                            Open: <strong>{String(primary.open_general_beds ?? '—')} Gen</strong> · <strong>{String(primary.open_icu_beds ?? '—')} ICU</strong> · <strong>{String(primary.open_ventilators ?? '—')} Vent</strong>
                          </div>
                          <div className="text-[11px] text-[#5b3cc4]">
                            Expected (+3h): <strong>{String(primary.pred_gen_occ_3h ?? '—')} Gen</strong> · <strong>{String(primary.pred_icu_occ_3h ?? '—')} ICU</strong> · <strong>~{String(primary.pred_er_3h ?? '—')} ER</strong> ({friendlyStatus(String(primary.advisory_surge_risk ?? ''))})
                          </div>
                        </div>
                      )}
                      {backup && (
                        <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/25 p-3 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-emerald-800">Verified Backup Hospital</div>
                          <div className="text-sm font-bold text-[#241931]">
                            {String(backup.hospital_id)} · {String(backup.city ?? '')}
                          </div>
                          <div className="text-[11px] text-[#564666]">
                            Distance: <strong>{String(backup.distance_km ?? '—')} km</strong>
                            {typeof backup.distance_delta_km === 'number' && (
                              <> ({backup.distance_delta_km >= 0 ? '+' : ''}{backup.distance_delta_km.toFixed(1)} km vs primary)</>
                            )}
                          </div>
                          <div className="text-[11px] text-[#564666]">
                            Open: <strong>{String(backup.open_general_beds ?? '—')} Gen</strong> · <strong>{String(backup.open_icu_beds ?? '—')} ICU</strong> · <strong>{String(backup.open_ventilators ?? '—')} Vent</strong>
                          </div>
                          <div className="text-[11px] text-emerald-800">
                            Expected (+3h): <strong>{String(backup.pred_gen_occ_3h ?? '—')} Gen</strong> · <strong>{String(backup.pred_icu_occ_3h ?? '—')} ICU</strong> · <strong>~{String(backup.pred_er_3h ?? '—')} ER</strong> ({friendlyStatus(String(backup.advisory_surge_risk ?? ''))})
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#564666]">
                    <span>Alerts Detected: <strong>{String(out.trigger_count ?? 0)}</strong></span>
                    <span>Changes Detected: <strong>{out.live_changes_detected ? 'Yes' : 'None'}</strong></span>
                    <span>High Demand Alert: <strong>{out.surge_contingency_triggered ? 'Yes' : 'No'}</strong></span>
                    {isAdminView && <span>Solver: <strong>{String(out.solver_status ?? proc.solver_status ?? '—')}</strong></span>}
                    {isAdminView && <span>Version: <strong>v{String(out.replan_version ?? proc.replan_version ?? '—')}</strong></span>}
                  </div>

                  {isAdminView && reasonCodes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {reasonCodes.map((rc) => (
                        <span key={rc} className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-800">
                          {rc}
                        </span>
                      ))}
                    </div>
                  )}

                  {isAdminView && Boolean(out.change_summary) && (
                    <p className="text-[11px] text-[#564666]">{String(out.change_summary)}</p>
                  )}

                  <p className="text-[10px] text-[#6d5b80] pt-1 border-t border-purple-900/10">
                    {isAdminView
                      ? String(out.note ?? 'Advisory contingency check only. Human approval required before any switch.')
                      : 'Backup check only — no patient is moved automatically without staff approval.'}
                  </p>
                </div>
              );
            })()}

            {/* Admin-only Backend Execution Logs & Raw JSON Inspectors */}
            {isAdminView && (
              <>
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6d5b80]">
                    Backend Execution Logs ({logs.length})
                  </h3>
                  {logs.length === 0 ? (
                    <p className="text-xs text-[#6d5b80]">No log entries recorded.</p>
                  ) : (
                    <ol className="space-y-1.5 text-xs">
                      {logs.map((lg, i) => (
                        <li
                          key={`${lg.timestamp_utc}-${i}`}
                          className="rounded-xl bg-white/70 border border-white/90 px-3 py-2 flex items-start gap-2"
                        >
                          {lg.status === 'failed' ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-600 mt-0.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <code className="text-[10px] font-bold text-[#5b3cc4]">
                              {lg.timestamp_utc.slice(11, 23)} UTC
                            </code>{' '}
                            <span className="text-[#241931]">{lg.message}</span>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div className="space-y-2 text-xs">
                  {record.input !== null && (
                    <details className="rounded-2xl bg-white/60 border border-white/85 p-3">
                      <summary className="font-semibold text-[#4a3a5c] cursor-pointer">Input Received (JSON)</summary>
                      <pre className="mt-2 max-h-56 overflow-auto text-[11px] text-[#3c2c4f]">
                        {JSON.stringify(record.input, null, 2)}
                      </pre>
                    </details>
                  )}
                  {record.processing_details !== null && (
                    <details className="rounded-2xl bg-white/60 border border-white/85 p-3">
                      <summary className="font-semibold text-[#4a3a5c] cursor-pointer">Processing Details (JSON)</summary>
                      <pre className="mt-2 max-h-56 overflow-auto text-[11px] text-[#3c2c4f]">
                        {JSON.stringify(record.processing_details, null, 2)}
                      </pre>
                    </details>
                  )}
                  {record.output !== null && (
                    <details className="rounded-2xl bg-white/60 border border-white/85 p-3" open>
                      <summary className="font-semibold text-[#4a3a5c] cursor-pointer">Actual Output (JSON)</summary>
                      <pre className="mt-2 max-h-64 overflow-auto text-[11px] text-[#3c2c4f]">
                        {JSON.stringify(record.output, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              </>
            )}
          </>
        )}
    </DrawerPortal>
  );
};
