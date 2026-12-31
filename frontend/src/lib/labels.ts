/**
 * Consistent plain-language healthcare labels, status text, and safe error
 * messages used across the MEDORA Hospital Staff interface.
 *
 * Technical identifiers, raw backend errors, model metrics, and JSON payloads
 * are reserved for Admin / Developer View only.
 */

export const STATUS_LABELS: Record<string, string> = {
  // Core statuses
  COMPLETED: 'Completed Successfully',
  completed: 'Completed Successfully',
  RUNNING: 'Processing',
  running: 'Processing',
  FAILED: 'Unable to Complete',
  failed: 'Unable to Complete',
  IDLE: 'Not Started',
  idle: 'Not Started',
  not_executed: 'Not Executed',
  SKIPPED: 'Not Executed',
  skipped: 'Not Executed',
  QUEUED: 'Waiting',
  ASSESSMENT_PENDING: 'Assessment Pending',
  NO_MATCHING_HOSPITAL: 'No Matching Hospital',
  no_suitable_hospital: 'No Matching Hospital',
  EVALUATING: 'Checking Hospitals',
  // Approval & request statuses
  AWAITING_HUMAN_APPROVAL: 'Waiting for Approval',
  awaiting_human_approval: 'Waiting for Approval',
  INTERRUPTED: 'Paused for Approval',
  interrupted: 'Paused for Approval',
  APPROVED: 'Approved',
  approved: 'Approved',
  approved_for_manual_dispatch: 'Approved',
  REJECTED: 'Rejected',
  rejected: 'Rejected',
  rejected_by_human_reviewer: 'Rejected',
  PARTIALLY_APPROVED: 'Partially Approved',
  partially_approved: 'Partially Approved',
  ESCALATED: 'Needs Review',
  ESCALATED_EXTERNAL: 'Sent to External Team',
  escalated_external: 'Sent to External Team',
  CANCELLED: 'Cancelled',
  cancelled: 'Cancelled',
  PENDING: 'Waiting for Approval',
  pending: 'Waiting for Approval',
  registered: 'Registered',
  coordinating: 'Processing',
  // Resource / hospital / model statuses
  INSUFFICIENT_CAPACITY: 'Not Enough Beds',
  MODEL_UNAVAILABLE: 'Forecast Not Available',
  UNAVAILABLE: 'Needs Attention',
  READY: 'Ready',
  ERROR: 'Something went wrong',
  VALID: 'Checked',
  ABOVE_OPERATIONAL_CAPACITY: 'Above Normal Capacity',
  NON_FINITE: 'Forecast Not Available',
  NEGATIVE_OUT_OF_RANGE: 'Forecast Not Available',
  NO_SUITABLE_HOSPITAL: 'No Matching Hospital',
  NO_SUITABLE_ASSIGNMENTS: 'No Matching Hospital',
  RECOMMENDED: 'Recommended',
  RECOMMENDED_RESTRICTED: 'Recommended (Limited Capacity)',
  PARTIAL_RECOMMENDED_WITH_ESCALATION: 'Partially Assigned',
  COMPONENT_FAILURE_ESCALATED: 'Needs Review',
  DUPLICATE_REQUEST_REJECTED: 'Already Submitted',
  INVALID_COORDINATES_ESCALATED: 'Invalid Location',
  DATA_STALE_ESCALATED: 'Hospital Information Out of Date',
  NO_REOPTIMIZATION_NEEDED: 'No Hospital Change Needed',
  NO_REPLANNING_REQUIRED: 'No Hospital Change Needed',
  REPLANNING_TRIGGERED_ALTERNATIVE_READY: 'Alternative Hospital Found',
  REPLANNING_CONTINGENCY_READY: 'Backup Hospital Verified',
  NO_ALTERNATIVE_AVAILABLE: 'No Alternative Hospital Found',
  NO_PRIMARY_TO_REPLACE: 'No Primary Hospital Found',
  DUPLICATE_EVENT_IGNORED: 'Already Checked',
  SKIPPED_NO_CHANGE_EVENT: 'Not Executed',
  // Hospital operating statuses
  Operational: 'Open',
  'Temporarily Limited': 'Limited Capacity',
  'Completely Unavailable': 'Closed',
  // Compatibility statuses
  COMPATIBLE: 'Suitable',
  COMPATIBLE_RESTRICTED: 'Suitable (Limited)',
  INCOMPATIBLE: 'Not Suitable',
  LOW: 'Low',
  MODERATE: 'Moderate',
  HIGH: 'High',
  CRITICAL: 'Critical',
  NOT_APPLICABLE_UNAVAILABLE: 'Closed',
};

export function friendlyStatus(raw?: string | null): string {
  if (!raw) return 'Not Started';
  if (STATUS_LABELS[raw]) return STATUS_LABELS[raw];
  const lower = raw.toLowerCase();
  if (STATUS_LABELS[lower]) return STATUS_LABELS[lower];
  return raw
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function friendlyError(raw?: string | null, fallback = 'Something went wrong. Please try again.'): string {
  if (!raw) return fallback;
  const text = raw.toLowerCase();
  if (text.includes('failed to fetch') || text.includes('not reachable') || text.includes('offline') || text.includes('networkerror') || text.includes('aborted')) {
    return 'Unable to load information. Please try again.';
  }
  if (text.includes('duplicate') || text.includes('already registered') || text.includes('409')) {
    return 'This request number is already used. Please enter a new one.';
  }
  if (text.includes('clinician') || text.includes('reviewer') || text.includes('llm') || text.includes('bot')) {
    return 'Please check the entered details.';
  }
  if (text.includes('latitude') || text.includes('longitude') || text.includes('coordinate')) {
    return 'Please check the entered location.';
  }
  if (text.includes('blood_group') || text.includes('blood group')) {
    return 'Please check the entered blood group.';
  }
  if (text.includes('not found') || text.includes('not registered') || text.includes('404')) {
    return 'Please register this emergency first.';
  }
  if (text.includes('no suitable') || text.includes('no compatible')) {
    return 'No suitable hospital found.';
  }
  if (text.includes('model') || text.includes('xgboost') || text.includes('inference') || text.includes('joblib')) {
    return 'Forecast Not Available.';
  }
  if (text.includes('ortools') || text.includes('cp-sat') || text.includes('winerror') || text.includes('langgraph') || text.includes('no module')) {
    return 'Please review the recommended hospitals and approve manually.';
  }
  if (text.includes('database') || text.includes('postgres') || text.includes('sqlite') || text.includes('sqlalchemy')) {
    return 'Unable to load information.';
  }
  if (text.includes('stale') || text.includes('timestamp')) {
    return 'Hospital information is out of date. Please refresh.';
  }
  if (text.includes('traceback') || text.includes('exception') || text.includes('typeerror') || text.includes('valueerror') || text.includes('attributeerror') || text.includes('http ')) {
    return 'Something went wrong. Please try again.';
  }
  if (text.includes('reason')) {
    return 'Please add a short reason.';
  }
  if (text.includes('authority')) {
    return 'Please enter the receiving team name.';
  }
  return raw.length > 100 ? fallback : raw;
}

export function friendlyEventMessage(msg: string, isAdmin: boolean): string {
  if (isAdmin) return msg;
  const lower = msg.toLowerCase();
  if (lower.includes('langgraph') && (lower.includes('could not start') || lower.includes('no module'))) {
    return 'Coordination paused for manual review.';
  }
  if (lower.includes('or-tools') || lower.includes('winerror')) {
    return 'Automatic bed assignment is unavailable right now. Please review the recommended hospitals.';
  }
  if (lower.includes('xgboost') || lower.includes('model_inference') || lower.includes('35 features')) {
    return 'Hospital forecasts updated for all hospitals.';
  }
  if (lower.includes('running 3 xgboost')) {
    return 'Updating hospital forecasts…';
  }
  if (lower.includes('emergency intelligence agent started')) {
    return 'Reviewing emergency request details…';
  }
  if (lower.includes('hospital intelligence agent started')) {
    return 'Checking hospital beds and availability…';
  }
  if (lower.includes('intelligent dispatch agent started')) {
    return 'Finding the best matching hospitals…';
  }
  if (lower.includes('resource optimization engine started')) {
    return 'Checking beds, staff, and equipment…';
  }
  if (lower.includes('dynamic replanning skipped')) {
    return 'No backup hospital change needed right now. Waiting for approval.';
  }
  if (lower.includes('human approval gate')) {
    return 'Waiting for staff approval.';
  }
  return msg
    .replace(/Emergency Intelligence Agent/gi, 'Emergency Assessment')
    .replace(/Hospital Intelligence Agent/gi, 'Hospital Information')
    .replace(/Intelligent Dispatch Agent/gi, 'Hospital Recommendation')
    .replace(/Resource Optimization Engine/gi, 'Best Hospital Selection')
    .replace(/Dynamic Replanning Agent/gi, 'Find Another Hospital')
    .replace(/Multi-Agent Orchestrat(or|ion)/gi, 'Coordination Process')
    .replace(/LangGraph workflow/gi, 'Emergency request')
    .replace(/LangGraph/gi, 'Coordination Process')
    .replace(/XGBoost model|XGBoost/gi, 'Expected Demand')
    .replace(/ML Pipeline/gi, 'Forecasting')
    .replace(/API execution/gi, 'Hospital Check')
    .replace(/Feature Hash/gi, 'Data Check')
    .replace(/Total Score/gi, 'Recommendation Match')
    .replace(/Execution Trace/gi, 'Processing Details')
    .replace(/Backend Status/gi, 'Service Status')
    .replace(/Model Prediction/gi, 'Expected Demand')
    .replace(/Model Inference/gi, 'Generate Predictions')
    .replace(/Predicted Occupancy/gi, 'Expected Bed Usage')
    .replace(/Data Synchronization/gi, 'Update Information')
    .replace(/System Initialization/gi, 'Getting Ready')
    .replace(/Processing Request/gi, 'Please Wait')
    .replace(/Backend Connection/gi, 'System Status')
    .replace(/Database Connection Failed/gi, 'Unable to Load Information')
    .replace(/API Error/gi, 'Something went wrong')
    .replace(/Human Approval Gate/gi, 'Approval Required')
    .replace(/Execution ID/gi, 'Case Reference')
    .replace(/Workflow Status/gi, 'Request Status')
    .replace(/re-?optimi[sz]ation/gi, 're-check')
    .replace(/NO_REPLANNING_REQUIRED/g, 'No Hospital Change Needed')
    .replace(/REPLANNING_TRIGGERED_ALTERNATIVE_READY/g, 'Alternative Hospital Found')
    .replace(/OR-Tools/gi, 'Hospital Check')
    .replace(/CP-SAT/gi, 'Hospital Check')
    .replace(/WebSocket/gi, 'Live Updates')
    .replace(/FastAPI/gi, 'Hospital Service')
    .replace(/PostgreSQL|SQLite/gi, 'records');
}

export function friendlyRecommendationReason(
  raw?: string | null,
  isAdmin = false,
  opts?: { distanceKm?: number | string | null; status?: string | null }
): string {
  if (isAdmin && raw) return raw;
  const distNum = typeof opts?.distanceKm === 'number' ? opts.distanceKm : Number(opts?.distanceKm);
  const hasDist = Number.isFinite(distNum) && distNum > 0;
  const distPhrase = hasDist ? ` (${distNum.toFixed(1)} km away)` : '';
  const statusText = opts?.status && String(opts.status).toLowerCase().includes('limited')
    ? 'is operating with limited capacity'
    : 'is open and ready for care';
  if (!raw) {
    return `Recommended because this hospital meets the patient's medical needs, has suitable available resources, and ${statusText}${distPhrase}.`;
  }
  const lower = raw.toLowerCase();
  if (lower.includes('total_score') || lower.includes('hard medical compatibility') || lower.includes('haversine')) {
    return `Recommended because this hospital meets the patient's medical requirements, has suitable available beds and staff, ${statusText}, and is a strong nearby match${distPhrase}.`;
  }
  if (lower.includes('no suitable') || lower.includes('no compatible')) {
    return 'No open hospital currently meets all medical and bed requirements. Please escalate for manual review.';
  }
  return friendlyEventMessage(raw, false);
}

export const AGENT_DISPLAY_NAMES: Record<string, { staff: string; admin: string; desc: string }> = {
  emergency_intelligence: {
    staff: 'Emergency Assessment',
    admin: 'Emergency Assessment (Emergency Intelligence Agent)',
    desc: 'Checks patient details, urgency level, and required care.',
  },
  hospital_intelligence: {
    staff: 'Hospital Information',
    admin: 'Hospital Information (Hospital Intelligence Agent)',
    desc: 'Reviews open hospitals, available beds, and expected demand.',
  },
  intelligent_dispatch: {
    staff: 'Hospital Recommendation',
    admin: 'Hospital Recommendation (Intelligent Dispatch Agent)',
    desc: 'Matches patient needs, open beds, and distance to suggest hospitals.',
  },
  resource_optimization: {
    staff: 'Best Hospital Selection',
    admin: 'Best Hospital Selection (Resource Optimization Engine)',
    desc: 'Selects the best option while checking shared beds and staff.',
  },
  multi_agent_orchestrator: {
    staff: 'Coordination Process',
    admin: 'Coordination Process (LangGraph Multi-Agent Orchestrator)',
    desc: 'Guides every step of the case and pauses for staff approval.',
  },
  human_approval_gate: {
    staff: 'Approval Required',
    admin: 'Approval Required (Human Approval Gate)',
    desc: 'Waits for an authorized team member to approve or reject.',
  },
  dynamic_replanning: {
    staff: 'Find Another Hospital',
    admin: 'Find Another Hospital (Dynamic Replanning Agent)',
    desc: 'Checks for changes and prepares a backup hospital when needed.',
  },
};

export function friendlyHospitalStatus(status?: string | null): string {
  return friendlyStatus(status);
}

export function friendlyBedType(bed?: string | null): string {
  if (!bed) return '—';
  if (bed.toLowerCase() === 'icu') return 'ICU';
  if (bed.toLowerCase() === 'emergency') return 'Emergency';
  if (bed.toLowerCase() === 'general') return 'General';
  return bed;
}

export function friendlySpecialty(sp?: string | null): string {
  if (!sp) return '—';
  return sp.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
