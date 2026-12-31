import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BedDouble,
  CheckCircle2,
  HeartPulse,
  ShieldCheck,
  Siren,
  Users,
  Wind,
  Zap,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { canApproveExecutions } from '../lib/auth';
import { friendlyStatus } from '../lib/labels';
import { GlassPanel, MagneticButton, TiltGlassCard } from '../components/GlassEffects';

export const CommandCentrePage: React.FC = () => {
  const { report, dashboardSummary, backendHealth, error, queue, activeRequests, enqueueBurst, updateEmergencyStatus, decisionBusyIds, clearCompletedQueue, authSession, isAdminView } = useData();
  const [queueFilter, setQueueFilter] = useState<'ACTIVE' | 'HISTORY' | 'ALL'>('ACTIVE');
  const [visibleCount, setVisibleCount] = useState<number>(12);

  const filteredQueue = useMemo(() => {
    const isSyntheticTest = (eid: string) => eid.startsWith('EMG-BURST-');
    if (queueFilter === 'ALL') return queue;
    if (queueFilter === 'HISTORY') {
      return queue.filter(
        (q) =>
          q.status === 'APPROVED' ||
          q.status === 'REJECTED' ||
          q.status === 'ESCALATED' ||
          q.status === 'FAILED' ||
          isSyntheticTest(q.emergencyId)
      );
    }
    return queue.filter(
      (q) =>
        !isSyntheticTest(q.emergencyId) &&
        (q.status === 'QUEUED' ||
          q.status === 'ASSESSMENT_PENDING' ||
          q.status === 'EVALUATING' ||
          q.status === 'AWAITING_HUMAN_APPROVAL' ||
          q.status === 'NO_MATCHING_HOSPITAL')
    );
  }, [queue, queueFilter]);
  const navigate = useNavigate();
  const userRole = authSession?.user.role ?? null;
  const userHospitalCode = authSession?.user.hospital_code ?? null;
  const isViewer = userRole === 'VIEWER';
  const isAdmin = userRole === 'ADMIN';
  const isHospitalAdmin = userRole === 'HOSPITAL_ADMIN';
  const canDispatch = true;
  const canApprove = canApproveExecutions(userRole);

  const hospitals = report?.hospitals ?? [];
  const totals = useMemo(() => hospitals.reduce(
    (acc, h) => {
      const o = h.observed_dispatchable_resources;
      acc.genAvail += o.available_general_beds;
      acc.icuAvail += o.available_icu_beds;
      acc.ventAvail += o.available_ventilators;
      acc.occGen += o.current_occupied_general_beds;
      acc.occIcu += o.current_occupied_icu_beds;
      acc.occEr += o.current_emergency_ward_occupancy;
      return acc;
    },
    { genAvail: 0, icuAvail: 0, ventAvail: 0, occGen: 0, occIcu: 0, occEr: 0 }
  ), [hospitals]);
  const totalOccupiedPatients = totals.occGen + totals.occIcu + totals.occEr;
  const visibleQueue = useMemo(() => filteredQueue.slice(0, visibleCount), [filteredQueue, visibleCount]);

  const pendingCount = dashboardSummary
    ? dashboardSummary.emergencies.pending_approvals
    : queue.filter((q) => q.status === 'AWAITING_HUMAN_APPROVAL').length;
  const escalatedCount = queue.filter((q) => q.status === 'ESCALATED').length;
  const criticalCount = dashboardSummary
    ? dashboardSummary.emergencies.critical
    : queue.filter((q) => q.severity === 'critical').length;
  const totalRegistered = dashboardSummary ? dashboardSummary.emergencies.total : queue.length;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#241931]">Emergency Command Centre</h1>
          <p className="text-sm text-[#564666] mt-1">
            Live bed overview across {report?.summary.total_hospitals ?? 50} hospitals. Staff must approve every patient assignment.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {isAdmin && (
            <MagneticButton variant="glass" onClick={() => navigate('/admin/users')}>
              <Users className="w-4 h-4 text-[#7c5cd6]" />
              Manage Users
            </MagneticButton>
          )}
          {isHospitalAdmin && (
            <MagneticButton variant="glass" onClick={() => navigate('/hospitals')}>
              <BedDouble className="w-4 h-4 text-pink-600" />
              {userHospitalCode ? `Update ${userHospitalCode}` : 'My Hospital Beds'}
            </MagneticButton>
          )}
          {canDispatch && (
            <>
              {isAdminView && (
                <MagneticButton variant="glass" onClick={() => enqueueBurst(8)}>
                  <Zap className="w-4 h-4 text-pink-500" />
                  Add 8 Sample Cases
                </MagneticButton>
              )}
              <MagneticButton variant="primary" onClick={() => navigate('/allocation')}>
                <Siren className="w-4 h-4" />
                New Emergency Request
              </MagneticButton>
            </>
          )}
          {isViewer && (
            <MagneticButton variant="glass" onClick={() => navigate('/hospitals')}>
              <BedDouble className="w-4 h-4 text-[#7c5cd6]" />
              View Hospitals
            </MagneticButton>
          )}
        </div>
      </div>

      {isHospitalAdmin && userHospitalCode && (
        <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 text-xs text-[#4a3a5c] border border-pink-400/25 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Assigned Hospital: {userHospitalCode}</strong> — You can manage bed availability and respond to requests assigned to your hospital.
          </span>
        </GlassPanel>
      )}

      {/* KPI Glass Grid — includes Total Current Patients (Occupied) + Available Beds */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        {[
          {
            label: 'Total Current Patients',
            value: totalOccupiedPatients.toLocaleString(),
            sub: `Gen ${totals.occGen.toLocaleString()} · ICU ${totals.occIcu.toLocaleString()} · ER ${totals.occEr.toLocaleString()}`,
            icon: Users,
            tone: 'from-pink-400/25 to-purple-400/18 text-pink-600',
            float: 'slow' as const,
          },
          {
            label: 'Available ICU Beds',
            value: (dashboardSummary?.hospitals.available_icu_beds ?? totals.icuAvail).toLocaleString(),
            sub: 'Currently open',
            icon: HeartPulse,
            tone: 'from-purple-400/22 to-fuchsia-300/18 text-purple-600',
            float: 'mid' as const,
          },
          {
            label: 'Available General Beds',
            value: (dashboardSummary?.hospitals.available_general_beds ?? totals.genAvail).toLocaleString(),
            sub: 'Currently open',
            icon: BedDouble,
            tone: 'from-emerald-400/20 to-teal-300/15 text-emerald-600',
            float: 'alt' as const,
          },
          {
            label: 'Available Ventilators',
            value: (dashboardSummary?.hospitals.available_ventilators ?? totals.ventAvail).toLocaleString(),
            sub: 'Currently ready',
            icon: Wind,
            tone: 'from-violet-400/22 to-pink-300/18 text-violet-600',
            float: 'slow' as const,
          },
          {
            label: 'Waiting for Approval',
            value: String(pendingCount),
            sub: `${totalRegistered} saved · ${criticalCount} critical · ${escalatedCount || activeRequests} active`,
            icon: ShieldCheck,
            tone: 'from-amber-400/22 to-rose-300/18 text-amber-600',
            float: 'none' as const,
          },
        ].map((card) => (
          <TiltGlassCard key={card.label} variant="strong" float={card.float} maxTilt={6} className="rounded-3xl p-5">
            <div className="flex items-start justify-between">
              <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${card.tone} flex items-center justify-center`}>
                <card.icon className="w-5 h-5" />
              </div>
              <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${backendHealth?.liveBackendConnected ? 'bg-emerald-500/12 text-emerald-700' : 'bg-white/75 text-purple-700/75'}`}>
                {backendHealth?.liveBackendConnected ? 'Live' : 'Snapshot'}
              </span>
            </div>
            <div className="mt-4 text-2xl xl:text-3xl font-extrabold text-[#241931]">{card.value}</div>
            <div className="text-sm font-semibold text-[#3c2c4f] mt-0.5">{card.label}</div>
            <div className="text-[11px] text-[#7c6a8f] mt-1">{card.sub}</div>
          </TiltGlassCard>
        ))}
      </div>

      {/* Main Split: Concurrent Emergency Queue + Network Status Snapshot */}
      <div className="grid xl:grid-cols-12 gap-5">
        <GlassPanel id="requests" variant="strong" reflect={false} className="xl:col-span-8 rounded-3xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div>
              <h2 className="text-lg font-bold text-[#241931]">Emergency Requests</h2>
              <p className="text-xs text-[#6d5b80]">
                Review recommended hospitals and approve or reject each case.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {(['ACTIVE', 'HISTORY', 'ALL'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setQueueFilter(tab)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-xl border cursor-pointer transition ${
                    queueFilter === tab
                      ? 'bg-[#a78bfa] text-white border-[#a78bfa]'
                      : 'bg-white/70 text-[#564666] border-white/90 hover:bg-white'
                  }`}
                >
                  {tab === 'ACTIVE' ? 'Active' : tab === 'HISTORY' ? 'History' : 'All'}
                </button>
              ))}
              <button
                type="button"
                onClick={clearCompletedQueue}
                className="text-xs font-semibold text-purple-700 hover:text-pink-600 px-3 py-1.5 rounded-xl bg-white/70 border border-white/90 cursor-pointer transition"
              >
                Clear Resolved
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-3 rounded-2xl bg-rose-500/10 border border-rose-400/30 px-4 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-[#7a688d] border-b border-purple-900/10">
                  <th className="py-2.5 pr-3">Emergency</th>
                  <th className="py-2.5 pr-3">Severity</th>
                  <th className="py-2.5 pr-3">Specialty</th>
                  <th className="py-2.5 pr-3">Recommended Hospital</th>
                  <th className="py-2.5 pr-3">Confirmed Beds</th>
                  <th className="py-2.5 pr-3">Approval</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-900/6 text-sm">
                {filteredQueue.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#7a688d] text-sm">
                      {queueFilter === 'ACTIVE'
                        ? 'No active emergency requests right now. Submit a new request to begin coordination.'
                        : 'No matching emergency records found.'}
                    </td>
                  </tr>
                ) : (
                  visibleQueue.map((item) => (
                    <tr key={item.id} className="hover:bg-pink-50/50 transition">
                      <td className="py-3 pr-3 font-semibold text-[#241931] whitespace-nowrap">
                        {item.emergencyId}
                        <div className="text-[11px] font-normal text-[#7a688d]">{item.patientId}</div>
                      </td>
                      <td className="py-3 pr-3 capitalize">
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                            item.severity === 'critical'
                              ? 'bg-rose-500/14 text-rose-700'
                              : item.severity === 'high'
                                ? 'bg-amber-500/14 text-amber-700'
                                : 'bg-purple-500/12 text-purple-700'
                          }`}
                        >
                          {item.severity}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-[#564666] capitalize whitespace-nowrap">
                        {item.specialty.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 pr-3 text-[#3c2c4f]">
                        {item.recommendedHospitalId ? (
                          <div>
                            <span className="font-semibold">{item.recommendedHospitalId}</span>{' '}
                            {item.distanceKm !== null && item.distanceKm !== undefined && (
                              <span className="text-xs text-[#7a688d]">({item.distanceKm} km)</span>
                            )}
                            <div className="text-[11px] text-[#7a688d] break-words max-w-[240px]">
                              {item.recommendedHospitalName ?? `${item.compatibleCount} suitable`}
                            </div>
                          </div>
                        ) : item.status === 'EVALUATING' ? (
                          <span className="text-xs text-pink-600">Checking hospitals…</span>
                        ) : item.status === 'ASSESSMENT_PENDING' ? (
                          <span className="text-xs text-amber-700 font-medium">Assessment Pending</span>
                        ) : item.status === 'NO_MATCHING_HOSPITAL' ? (
                          <span className="text-xs text-rose-600 font-medium">No Matching Hospital</span>
                        ) : (
                          <span className="text-xs text-amber-700 font-medium">Assessment Pending</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#3c2c4f] whitespace-nowrap">
                        {item.recommendedHospitalId && item.availableGeneralBeds !== null && item.availableGeneralBeds !== undefined ? (
                          <div className="space-y-0.5">
                            <div>Gen: <strong>{item.availableGeneralBeds}</strong> · ICU: <strong>{item.availableIcuBeds ?? '—'}</strong></div>
                            <div className="text-[11px] text-[#7a688d]">Vent: <strong>{item.availableVentilators ?? '—'}</strong></div>
                          </div>
                        ) : (
                          <span className="text-[#7a688d]">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs font-medium text-[#4a3a5c]">
                            {friendlyStatus(item.approvalStatus && item.approvalStatus !== 'pending' ? item.approvalStatus : item.status)}
                          </span>
                          {item.bedReserved && (
                            <span className="text-[10px] font-semibold text-emerald-700">Bed Reserved</span>
                          )}
                          {item.needsReassessment && !item.bedReserved && (
                            <span className="text-[10px] font-semibold text-amber-700">Capacity Changed</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {canApprove && item.status === 'AWAITING_HUMAN_APPROVAL' ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              disabled={Boolean(decisionBusyIds[item.id])}
                              onClick={() => updateEmergencyStatus(item.id, 'APPROVED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-700 text-xs font-semibold hover:bg-emerald-500/25 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> {decisionBusyIds[item.id] ? 'Saving…' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(decisionBusyIds[item.id])}
                              onClick={() => updateEmergencyStatus(item.id, 'REJECTED')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/12 text-rose-700 text-xs font-semibold hover:bg-rose-500/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <AlertCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                item.executionId
                                  ? `/agents?executionId=${encodeURIComponent(item.executionId)}`
                                  : `/agents?emergencyId=${encodeURIComponent(item.emergencyId)}`
                              )
                            }
                            className="text-xs font-semibold text-[#7c5cd6] hover:underline cursor-pointer"
                          >
                            View
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {filteredQueue.length > visibleCount && (
            <div className="mt-4 flex items-center justify-between text-xs text-[#6d5b80]">
              <span>Showing {visibleQueue.length} of {filteredQueue.length} requests</span>
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + 15)}
                className="px-4 py-1.5 rounded-full bg-white/80 hover:bg-white border border-white/95 font-semibold text-[#5b3cc4] cursor-pointer transition"
              >
                Show more
              </button>
            </div>
          )}
        </GlassPanel>

        <GlassPanel variant="strong" reflect={false} className="xl:col-span-4 rounded-3xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-5 h-5 text-pink-500" />
            <h2 className="text-lg font-bold text-[#241931]">Hospital Load Snapshot</h2>
          </div>

          <div className="space-y-3 flex-1 overflow-y-auto max-h-[380px] pr-1 medora-scroll">
            {hospitals.slice(0, 10).map((h) => {
              const o = h.observed_dispatchable_resources;
              const occTotal =
                o.current_occupied_general_beds +
                o.current_occupied_icu_beds +
                o.current_emergency_ward_occupancy;
              return (
                <div
                  key={h.profile.hospital_id}
                  className="rounded-2xl bg-white/65 border border-white/85 p-3.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#241931] truncate">
                      {h.profile.hospital_id} · {h.profile.hospital_name}
                    </div>
                    <div className="text-xs text-[#6d5b80] mt-0.5">
                      <span className="font-semibold text-pink-600">{occTotal} patients</span> · Open ICU{' '}
                      {o.available_icu_beds} · General {o.available_general_beds}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => navigate('/hospitals')}
            className="mt-4 w-full py-2.5 rounded-2xl bg-gradient-to-r from-pink-500/12 to-purple-500/12 hover:from-pink-500/20 hover:to-purple-500/20 text-sm font-semibold text-purple-700 border border-white/90 cursor-pointer transition"
          >
            View All {hospitals.length} Hospitals
          </button>
        </GlassPanel>
      </div>
    </div>
  );
};
