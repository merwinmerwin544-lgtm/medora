import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ShieldCheck, Siren, XCircle, Zap } from 'lucide-react';
import { useData } from '../context/DataContext';
import { canApproveExecutions } from '../lib/auth';
import { friendlyStatus } from '../lib/labels';
import type { BedType, SeverityLevel, SpecialtyKey } from '../types/mediflow';
import { GlassPanel, MagneticButton } from '../components/GlassEffects';

export const PatientAllocationPage: React.FC = () => {
  const { submitEmergencyAsync, enqueueBurst, queue, updateEmergencyStatus, authSession, isAdminView } = useData();
  const canDispatch = true;
  const canApprove = canApproveExecutions(authSession?.user.role);
  const navigate = useNavigate();
  const [patientId, setPatientId] = useState('P-1042');
  const [emergencyId, setEmergencyId] = useState(`EMG-${Math.floor(1000 + Math.random() * 9000)}`);
  const [clinicianId, setClinicianId] = useState('DR-ER-01');
  const [severity, setSeverity] = useState<SeverityLevel>('critical');
  const [specialty, setSpecialty] = useState<SpecialtyKey>('cardiology');
  const [bedType, setBedType] = useState<BedType>('icu');
  const [requiresIcu, setRequiresIcu] = useState(true);
  const [requiresVentilator, setRequiresVentilator] = useState(true);
  const [requiresOxygen, setRequiresOxygen] = useState(false);
  const [patientCondition, setPatientCondition] = useState('');
  const [operationalNotes, setOperationalNotes] = useState('');
  const [latitude, setLatitude] = useState('13.0827');
  const [longitude, setLongitude] = useState('80.2707');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string; emergencyId?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await submitEmergencyAsync({
        patientId,
        emergencyId,
        severity,
        specialty,
        bedType,
        requiresIcu: bedType === 'icu' ? true : requiresIcu,
        requiresVentilator,
        requiresOxygen,
        patientCondition,
        operationalNotes,
        clinicianId,
        latitude: Number(latitude),
        longitude: Number(longitude),
      });
      if (res.ok && res.emergencyId) {
        setFeedback({
          ok: true,
          emergencyId: res.emergencyId,
          text: `Request ${res.emergencyId} registered and saved. Checking suitable hospitals now.`,
        });
        setEmergencyId(`EMG-${Math.floor(1000 + Math.random() * 9000)}`);
      } else {
        setFeedback({
          ok: false,
          text: res.error ?? 'Unable to register this emergency request. Please try again.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Patient Intake</h1>
          <p className="text-sm text-slate-600 mt-1">
            Register an emergency patient and find the best matching hospital. Staff must confirm urgency and approve every assignment.
          </p>
        </div>
        {isAdminView && canDispatch && (
          <MagneticButton variant="glass" onClick={() => enqueueBurst(5)}>
            <Zap className="w-4 h-4 text-pink-500" />
            Add 5 Sample Cases
          </MagneticButton>
        )}
      </div>

      <div className="grid xl:grid-cols-12 gap-5">
        <GlassPanel id="intake" variant="strong" reflect={false} className="xl:col-span-5 rounded-3xl p-6">
          <div className="flex items-center gap-2 mb-4 text-base font-bold text-slate-900">
            <Siren className="w-5 h-5 text-pink-500" />
            Register Emergency Request
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Patient ID</label>
                <input
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-pink-400/50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Emergency ID</label>
                <input
                  value={emergencyId}
                  onChange={(e) => setEmergencyId(e.target.value)}
                  className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-pink-400/50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Confirming Staff ID
              </label>
              <input
                value={clinicianId}
                onChange={(e) => setClinicianId(e.target.value)}
                className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-pink-400/50"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="moderate">Moderate</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Specialty</label>
                <select
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value as SpecialtyKey)}
                  className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2"
                >
                  <option value="cardiology">Cardiology</option>
                  <option value="neurology">Neurology</option>
                  <option value="trauma_care">Trauma Care</option>
                  <option value="orthopaedics">Orthopaedics</option>
                  <option value="emergency_care">Emergency Care</option>
                  <option value="critical_care">Critical Care</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bed Type</label>
                <select
                  value={bedType}
                  onChange={(e) => {
                    const v = e.target.value as BedType;
                    setBedType(v);
                    if (v === 'icu') setRequiresIcu(true);
                  }}
                  className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2"
                >
                  <option value="icu">ICU Bed</option>
                  <option value="emergency">Emergency Bed</option>
                  <option value="general">General Bed</option>
                </select>
              </div>
              <div className="flex flex-col justify-end gap-1.5 text-xs font-medium text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={bedType === 'icu' || requiresIcu}
                    disabled={bedType === 'icu'}
                    onChange={(e) => setRequiresIcu(e.target.checked)}
                  />
                  Requires ICU
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={requiresVentilator}
                    onChange={(e) => setRequiresVentilator(e.target.checked)}
                  />
                  Requires Ventilator
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={requiresOxygen}
                    onChange={(e) => setRequiresOxygen(e.target.checked)}
                  />
                  Requires Oxygen
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Patient Condition
              </label>
              <input
                value={patientCondition}
                onChange={(e) => setPatientCondition(e.target.value)}
                placeholder="e.g., Acute chest pain, road accident trauma"
                className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-pink-400/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Additional Clinical Notes
              </label>
              <textarea
                rows={2}
                value={operationalNotes}
                onChange={(e) => setOperationalNotes(e.target.value)}
                placeholder="Optional handover details for the receiving hospital"
                className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-pink-400/50"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Latitude</label>
                <input
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Longitude</label>
                <input
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="w-full rounded-xl bg-white/80 border border-white/90 px-3 py-2"
                />
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
                  feedback.ok ? 'bg-emerald-500/12 text-emerald-700' : 'bg-red-500/12 text-red-700'
                }`}
              >
                <span>{feedback.text}</span>
                {feedback.ok && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        feedback.emergencyId
                          ? `/agents?emergencyId=${encodeURIComponent(feedback.emergencyId)}`
                          : '/agents'
                      )
                    }
                    className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
                  >
                    View System Activity <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {canDispatch ? (
              <MagneticButton type="submit" variant="primary" disabled={submitting} className="w-full">
                {submitting ? 'Registering Request…' : 'Find Recommended Hospitals'}
              </MagneticButton>
            ) : (
              <div className="rounded-xl bg-slate-500/8 border border-slate-400/25 px-3 py-2 text-xs text-slate-600 text-center">
                Submitting requests is restricted to Dispatch Operators and Administrators.
              </div>
            )}
          </form>
        </GlassPanel>

        <GlassPanel variant="strong" reflect={false} className="xl:col-span-7 rounded-3xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              Approval Required Queue ({queue.length})
            </div>
          </div>

          <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1 medora-scroll">
            {queue.map((q) => (
              <div
                key={q.id}
                className="rounded-2xl bg-white/65 border border-white/85 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">{q.emergencyId}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-900/6 text-slate-700 capitalize">
                      {q.severity}
                    </span>
                    <span className="text-xs text-slate-500 capitalize">
                      {q.specialty.replace('_', ' ')} · {q.bedType}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {q.recommendedHospitalId ? (
                      <>
                        Recommended: <strong>{q.recommendedHospitalId}</strong> ({q.recommendedHospitalName}) ·{' '}
                        {q.distanceKm} km away · {q.compatibleCount} suitable
                        {q.availableGeneralBeds !== null && q.availableGeneralBeds !== undefined && (
                          <> · Open: {q.availableGeneralBeds} Gen / {q.availableIcuBeds ?? '—'} ICU / {q.availableVentilators ?? '—'} Vent</>
                        )}
                      </>
                    ) : (
                      <span>
                        {q.status === 'EVALUATING'
                          ? 'Checking 50 hospitals…'
                          : q.status === 'ASSESSMENT_PENDING'
                            ? 'Assessment Pending'
                            : 'No matching hospital found. Please review manually.'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Confirmed by {q.clinicianId} · Status: {friendlyStatus(q.status)}
                  </div>
                </div>

                {canApprove && q.status === 'AWAITING_HUMAN_APPROVAL' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateEmergencyStatus(q.id, 'APPROVED')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => updateEmergencyStatus(q.id, 'REJECTED')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-500/12 text-red-700 text-xs font-semibold hover:bg-red-500/20 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </GlassPanel>
      </div>
    </div>
  );
};
