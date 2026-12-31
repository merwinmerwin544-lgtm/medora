export type OperatingStatus =
  | 'Operational'
  | 'Temporarily Limited'
  | 'Completely Unavailable';

export type SeverityLevel = 'low' | 'moderate' | 'high' | 'critical';
export type BedType = 'general' | 'icu' | 'emergency';
export type SpecialtyKey =
  | 'cardiology'
  | 'neurology'
  | 'trauma_care'
  | 'orthopaedics'
  | 'emergency_care'
  | 'critical_care';

export interface SpecialtyCapabilities {
  offers_cardiology: boolean;
  offers_neurology: boolean;
  offers_trauma_care: boolean;
  offers_orthopaedics: boolean;
  offers_emergency_care: boolean;
  offers_critical_care: boolean;
}

export interface HospitalProfile {
  hospital_id: string;
  hospital_name: string;
  hospital_type: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  address: string;
  hospital_contact: string;
  total_bed_capacity: number;
  general_bed_capacity: number;
  icu_bed_capacity: number;
  emergency_bed_capacity: number;
  ventilator_capacity: number;
  operational_general_beds: number;
  operational_icu_beds: number;
  reserved_beds_total: number;
  blocked_beds_total: number;
  specialties: SpecialtyCapabilities;
}

export interface ObservedDispatchableResources {
  is_forecast: false;
  is_confirmed_live_availability: false;
  is_synthetic: true;
  data_source: string;
  resource_timestamp_utc: string;
  resource_age_minutes: number;
  resource_status: string;
  dispatch_cap_factor_applied: number;
  available_general_beds: number;
  available_icu_beds: number;
  available_emergency_beds: number;
  available_ventilators: number;
  total_ventilators: number;
  cardiologists_on_duty: number;
  neurologists_on_duty: number;
  orthopaedic_specialists_on_duty: number;
  trauma_specialists_on_duty: number;
  emergency_doctors_on_duty: number;
  nurses_on_duty: number;
  emergency_teams_available: number;
  current_occupied_general_beds: number;
  current_occupied_icu_beds: number;
  current_emergency_ward_occupancy: number;
}

export interface ForecastTPlus3H {
  is_forecast: true;
  is_confirmed_availability: false;
  is_synthetic: true;
  forecast_origin_timestamp_utc: string;
  occupancy_target_timestamp_utc: string;
  predicted_occupied_general_beds_raw: number;
  predicted_occupied_general_beds_rounded: number;
  predicted_occupied_icu_beds_raw: number;
  predicted_occupied_icu_beds_rounded: number;
  predicted_emergency_arrivals_next_3h_raw: number;
  predicted_emergency_arrivals_next_3h_rounded: number;
  projected_general_utilization_ratio: number;
  projected_icu_utilization_ratio: number;
  advisory_surge_risk_indicator: string;
}

export interface DispatchAssessment {
  dispatch_eligible: boolean;
  dispatch_status: string;
  operating_status: OperatingStatus;
  dispatch_capacity_factor: number;
  exclusion_reasons: string[];
  active_restrictions: string[];
  resource_warnings: string[];
}

export interface HospitalIntelligenceRecord {
  profile: HospitalProfile;
  dispatch_assessment: DispatchAssessment;
  observed_dispatchable_resources: ObservedDispatchableResources;
  forecast_t_plus_3h: ForecastTPlus3H;
}

export interface IntelligenceSummary {
  total_hospitals: number;
  operational_count: number;
  temporarily_limited_count: number;
  completely_unavailable_count: number;
  eligible_count: number;
  eligible_restricted_count: number;
  excluded_count: number;
  eligible_hospital_ids: string[];
  restricted_eligible_hospital_ids: string[];
  excluded_hospital_ids: string[];
  unavailable_hospital_ids: string[];
}

export interface HospitalIntelligenceReport {
  schema_version: string;
  generated_at_utc: string;
  as_of_timestamp_utc: string;
  forecast_horizon_hours: number;
  safety_notices: string[];
  summary: IntelligenceSummary;
  hospitals: HospitalIntelligenceRecord[];
}

export interface MLTargetReport {
  rows: number;
  hospitals_covered: number;
  all_50_hospitals_covered: boolean;
  has_inf: boolean;
  negative_prediction_count: number;
  model_metrics: { mae: number; rmse: number; r2: number };
  baseline_metrics: { mae: number; rmse: number; r2: number };
  beats_baseline_mae: boolean;
  beats_baseline_rmse: boolean;
  mae_improvement_pct: number;
}

export interface MLValidationReport {
  synthetic_only: boolean;
  real_world_accuracy_claimed: boolean;
  disclaimer: string;
  targets: Record<'general_beds' | 'icu_beds' | 'emergency_demand', MLTargetReport>;
  live_inference_check: {
    as_of_timestamp_utc: string;
    feature_count: number;
    exact_35_features_ordered: boolean;
    feature_null_count: number;
    prediction_hospital_count: number;
    deterministic_repeated_predictions: boolean;
    all_predictions_finite: boolean;
  };
}

export interface BenchmarkWorkload {
  emergency_count: number;
  dispatch_batch_build_ms: number;
  constraint_build_ms: number;
  shared_constraint_count: number;
  solver_status: string;
  optimization_status: string;
  solver_ms: number | null;
  peak_python_memory_mb: number;
}

export interface Phase8BenchmarkReport {
  generated_at_utc: string;
  ortools_available: boolean;
  ortools_unavailable_reason: string | null;
  hospital_count: number;
  phase3_hospital_intelligence: {
    init_load_ms: number;
    snapshot_inference_ms: number;
    total_ms: number;
    peak_python_memory_mb: number;
  } | null;
  workloads: BenchmarkWorkload[];
}

export interface QueuedEmergency {
  id: string;
  patientId: string;
  emergencyId: string;
  severity: SeverityLevel;
  specialty: SpecialtyKey;
  bedType: BedType;
  requiresIcu: boolean;
  requiresVentilator: boolean;
  clinicianId: string;
  latitude: number;
  longitude: number;
  submittedAtUtc: string;
  status:
    | 'QUEUED'
    | 'ASSESSMENT_PENDING'
    | 'EVALUATING'
    | 'AWAITING_HUMAN_APPROVAL'
    | 'NO_MATCHING_HOSPITAL'
    | 'APPROVED'
    | 'REJECTED'
    | 'ESCALATED'
    | 'FAILED';
  recommendedHospitalId: string | null;
  recommendedHospitalName: string | null;
  distanceKm: number | null;
  compatibleCount: number;
  hasAssessment?: boolean;
  assessmentStatus?: string;
  availableGeneralBeds?: number | null;
  availableIcuBeds?: number | null;
  availableVentilators?: number | null;
  recommendedHospitalStatus?: string | null;
  approvalStatus?: string | null;
  bedReserved?: boolean;
  allocationId?: string | null;
  needsReassessment?: boolean;
  recommendationExplanation?: string | null;
  executionId?: string;
  workflowId?: string;
  source?: 'FASTAPI_LIVE' | 'LOCAL_SNAPSHOT';
  rejectionNote?: string;
}
