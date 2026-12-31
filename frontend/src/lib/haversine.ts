import type {
  BedType,
  HospitalIntelligenceRecord,
  SeverityLevel,
  SpecialtyKey,
} from '../types/mediflow';

const EARTH_MEAN_RADIUS_KM = 6371.0088;

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_MEAN_RADIUS_KM * c * 100) / 100;
}

const SPEC_OFFERED_KEY: Record<SpecialtyKey, keyof HospitalIntelligenceRecord['profile']['specialties']> = {
  cardiology: 'offers_cardiology',
  neurology: 'offers_neurology',
  trauma_care: 'offers_trauma_care',
  orthopaedics: 'offers_orthopaedics',
  emergency_care: 'offers_emergency_care',
  critical_care: 'offers_critical_care',
};

const SPEC_STAFF_KEY: Partial<Record<SpecialtyKey, keyof HospitalIntelligenceRecord['observed_dispatchable_resources']>> = {
  cardiology: 'cardiologists_on_duty',
  neurology: 'neurologists_on_duty',
  orthopaedics: 'orthopaedic_specialists_on_duty',
  trauma_care: 'trauma_specialists_on_duty',
};

export interface LocalMatchResult {
  record: HospitalIntelligenceRecord;
  distanceKm: number;
  compatible: boolean;
  reasons: string[];
  score: number;
}

export function evaluateLocalCandidates(
  hospitals: HospitalIntelligenceRecord[],
  req: {
    latitude: number;
    longitude: number;
    specialty: SpecialtyKey;
    bedType: BedType;
    requiresIcu: boolean;
    requiresVentilator: boolean;
    severity: SeverityLevel;
  }
): LocalMatchResult[] {
  const results = hospitals.map((h) => {
    const reasons: string[] = [];
    const obs = h.observed_dispatchable_resources;
    const status = h.dispatch_assessment.operating_status;

    if (status === 'Completely Unavailable' || !h.dispatch_assessment.dispatch_eligible) {
      reasons.push(`Status: ${status}`);
    }
    if (!h.profile.specialties[SPEC_OFFERED_KEY[req.specialty]]) {
      reasons.push(`Missing specialty: ${req.specialty.replace('_', ' ')}`);
    }
    const staffKey = SPEC_STAFF_KEY[req.specialty];
    if (staffKey && Number(obs[staffKey] ?? 0) < 1) {
      reasons.push(`No ${req.specialty.replace('_', ' ')} specialist on duty`);
    }
    if (req.bedType === 'general' && obs.available_general_beds < 1) {
      reasons.push('No available general beds');
    }
    if ((req.bedType === 'icu' || req.requiresIcu) && obs.available_icu_beds < 1) {
      reasons.push('No available ICU beds');
    }
    if (req.bedType === 'emergency' && obs.available_emergency_beds < 1) {
      reasons.push('No available emergency beds');
    }
    if (req.requiresVentilator && obs.available_ventilators < 1) {
      reasons.push('No available ventilators');
    }

    const distanceKm = haversineKm(
      req.latitude,
      req.longitude,
      h.profile.latitude,
      h.profile.longitude
    );
    const compatible = reasons.length === 0;
    const distScore = Math.max(0, 1 - distanceKm / 50);
    const statusScore = status === 'Operational' ? 1 : status === 'Temporarily Limited' ? 0.5 : 0;
    const headroom = Math.min(1, (obs.available_icu_beds + obs.available_general_beds + obs.available_ventilators) / 40);
    const score = compatible ? Math.round((0.45 * distScore + 0.35 * headroom + 0.2 * statusScore) * 1000) / 1000 : 0;

    return { record: h, distanceKm, compatible, reasons, score };
  });

  return results.sort((a, b) => {
    if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return a.distanceKm - b.distanceKm;
  });
}
