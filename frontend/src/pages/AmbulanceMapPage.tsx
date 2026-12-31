import React, { useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMapEvents } from 'react-leaflet';
import { Info, MapPin } from 'lucide-react';
import { useData } from '../context/DataContext';
import { friendlyStatus } from '../lib/labels';
import { evaluateLocalCandidates } from '../lib/haversine';
import { GlassPanel } from '../components/GlassEffects';

const IncidentPicker: React.FC<{ onPick: (lat: number, lon: number) => void }> = ({ onPick }) => {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
};

export const AmbulanceMapPage: React.FC = () => {
  const { report, isAdminView } = useData();
  const [incident, setIncident] = useState<{ lat: number; lon: number }>({
    lat: 13.0827,
    lon: 80.2707,
  });

  const hospitals = report?.hospitals ?? [];
  const center: [number, number] = useMemo(() => {
    if (!hospitals.length) return [13.0827, 80.2707];
    const lat = hospitals.reduce((s, h) => s + h.profile.latitude, 0) / hospitals.length;
    const lon = hospitals.reduce((s, h) => s + h.profile.longitude, 0) / hospitals.length;
    return [lat, lon];
  }, [hospitals]);

  const topRoutes = useMemo(() => {
    if (!hospitals.length) return [];
    return evaluateLocalCandidates(hospitals, {
      latitude: incident.lat,
      longitude: incident.lon,
      specialty: 'cardiology',
      bedType: 'icu',
      requiresIcu: true,
      requiresVentilator: false,
      severity: 'high',
    })
      .filter((m) => m.compatible)
      .slice(0, 3);
  }, [hospitals, incident]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Map &amp; Distances</h1>
          <p className="text-sm text-slate-600 mt-1">
            All {hospitals.length} hospital locations. Click the map to check the nearest matching hospitals.
          </p>
        </div>
      </div>

      {/* Honest telemetry notice */}
      <GlassPanel variant="subtle" reflect={false} className="rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
        <Info className="w-4 h-4 text-pink-500 shrink-0 mt-0.5" />
        <span>
          {isAdminView ? (
            <><strong>No live ambulance GPS telemetry connected.</strong> Live vehicle markers require Member 2&apos;s WebSocket feed (<code>VITE_WS_URL</code>). Hospital markers use synthetic Phase 3 coordinates; dashed lines show <strong>straight-line Haversine distance</strong>.</>
          ) : (
            <><strong>Distance Preview Only:</strong> Live ambulance tracking is not connected. Dashed lines show straight-line distance, not driving time.</>
          )}
        </span>
      </GlassPanel>

      <div className="grid xl:grid-cols-12 gap-4">
        <GlassPanel variant="strong" reflect={false} className="xl:col-span-9 rounded-3xl p-2 h-[540px]">
          <MapContainer center={center} zoom={10} scrollWheelZoom className="w-full h-full">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <IncidentPicker onPick={(lat, lon) => setIncident({ lat, lon })} />

            {/* Hospital Markers */}
            {hospitals.map((h) => {
              const st = h.dispatch_assessment.operating_status;
              const color =
                st === 'Operational'
                  ? '#16a34a'
                  : st === 'Temporarily Limited'
                    ? '#d97706'
                    : '#dc2626';
              return (
                <CircleMarker
                  key={h.profile.hospital_id}
                  center={[h.profile.latitude, h.profile.longitude]}
                  radius={st === 'Completely Unavailable' ? 7 : 8}
                  pathOptions={{ color, fillColor: color, fillOpacity: 0.72, weight: 2 }}
                >
                  <Popup>
                    <div className="space-y-1 text-xs min-w-[180px]">
                      <div className="font-bold text-slate-900">
                        {h.profile.hospital_id} · {h.profile.hospital_name}
                      </div>
                      <div className="text-slate-600">{friendlyStatus(st)}</div>
                      <div className="pt-1 border-t border-purple-100">
                        Current Patients: <strong>
                          {h.observed_dispatchable_resources.current_occupied_general_beds +
                            h.observed_dispatchable_resources.current_occupied_icu_beds +
                            h.observed_dispatchable_resources.current_emergency_ward_occupancy}
                        </strong>
                        <br />
                        Open ICU: <strong>{h.observed_dispatchable_resources.available_icu_beds}</strong> · General:{' '}
                        <strong>{h.observed_dispatchable_resources.available_general_beds}</strong> · Vent:{' '}
                        <strong>{h.observed_dispatchable_resources.available_ventilators}</strong>
                      </div>
                      <div className="text-[10px] text-slate-500">Demo hospital data</div>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

            {/* Incident Marker */}
            <CircleMarker
              center={[incident.lat, incident.lon]}
              radius={10}
              pathOptions={{ color: '#ec4899', fillColor: '#f472b6', fillOpacity: 0.9, weight: 3 }}
            >
              <Popup>
                <div className="text-xs font-semibold text-pink-700">
                  Selected Incident ({incident.lat.toFixed(4)}, {incident.lon.toFixed(4)})
                </div>
              </Popup>
            </CircleMarker>

            {/* Straight-line Haversine preview routes */}
            {topRoutes.map((m, idx) => (
              <Polyline
                key={m.record.profile.hospital_id}
                positions={[
                  [incident.lat, incident.lon],
                  [m.record.profile.latitude, m.record.profile.longitude],
                ]}
                pathOptions={{
                  color: idx === 0 ? '#a855f7' : '#9f8ab8',
                  weight: idx === 0 ? 3 : 2,
                  dashArray: '6 8',
                  opacity: idx === 0 ? 0.9 : 0.55,
                }}
              />
            ))}
          </MapContainer>
        </GlassPanel>

        <GlassPanel variant="strong" reflect={false} className="xl:col-span-3 rounded-3xl p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <MapPin className="w-4 h-4 text-pink-500" />
            Nearest Matching Hospitals
          </div>
          <div className="text-[11px] text-slate-500">
            Selected spot: {incident.lat.toFixed(4)}, {incident.lon.toFixed(4)}
          </div>
          <div className="space-y-2.5 flex-1">
            {topRoutes.map((m, idx) => (
              <div
                key={m.record.profile.hospital_id}
                className="rounded-2xl bg-white/65 border border-white/85 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    #{idx + 1} {m.record.profile.hospital_id}
                  </span>
                </div>
                <div className="text-xs text-slate-700 truncate">{m.record.profile.hospital_name}</div>
                <div className="text-xs font-semibold text-purple-700">{m.distanceKm} km away</div>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-900/8">
            <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Open</div>
            <div className="flex items-center gap-2 mt-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Limited Capacity</div>
            <div className="flex items-center gap-2 mt-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Closed</div>
          </div>
        </GlassPanel>
      </div>
    </div>
  );
};
