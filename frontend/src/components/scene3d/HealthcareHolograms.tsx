import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const LocationPin: React.FC<{
  position: [number, number, number];
  phase: number;
  scale?: number;
}> = ({ position, phase, scale = 1 }) => {
  const ref = useRef<THREE.Group | null>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.position.y = position[1] + Math.sin(t * 1.4 + phase) * 0.42;
    ref.current.rotation.y = Math.sin(t * 0.6 + phase) * 0.35;
  });

  return (
    <group ref={ref} position={position} scale={scale}>
      {/* Pin stem */}
      <mesh position={[0, -0.75, 0]}>
        <coneGeometry args={[0.42, 1.15, 20]} />
        <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={0.8} toneMapped={false} />
      </mesh>
      {/* Outer white glow disc */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.78, 0.78, 0.22, 28]} />
        <meshStandardMaterial color="#ffffff" emissive="#f8fafc" emissiveIntensity={0.65} />
      </mesh>
      {/* Red outer rim */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.8, 0.1, 10, 32]} />
        <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.2} toneMapped={false} />
      </mesh>
      {/* Red Medical Cross */}
      <mesh position={[0, 0, 0.13]}>
        <boxGeometry args={[0.24, 0.78, 0.08]} />
        <meshStandardMaterial color="#dc2626" emissive="#ef4444" emissiveIntensity={0.9} />
      </mesh>
      <mesh position={[0, 0, 0.13]}>
        <boxGeometry args={[0.78, 0.24, 0.08]} />
        <meshStandardMaterial color="#dc2626" emissive="#ef4444" emissiveIntensity={0.9} />
      </mesh>
    </group>
  );
};

export const HealthcareHolograms: React.FC<{ reducedMotion?: boolean; isMobile?: boolean }> = ({
  reducedMotion = false,
  isMobile = false,
}) => {
  const ringsRef = useRef<(THREE.Mesh | null)[]>([]);
  const orbitRef = useRef<THREE.Group | null>(null);
  const ecgRef = useRef<THREE.Mesh | null>(null);

  // Build glowing 3D ECG heartbeat waveform tube
  const ecgGeometry = useMemo(() => {
    const pts = [
      new THREE.Vector3(-4.2, 0, 0),
      new THREE.Vector3(-2.6, 0, 0),
      new THREE.Vector3(-1.9, 0.55, 0),
      new THREE.Vector3(-1.2, 0, 0),
      new THREE.Vector3(-0.7, -0.65, 0),
      new THREE.Vector3(-0.15, 2.5, 0),
      new THREE.Vector3(0.45, -1.05, 0),
      new THREE.Vector3(1.0, 0, 0),
      new THREE.Vector3(1.85, 0.75, 0),
      new THREE.Vector3(2.6, 0, 0),
      new THREE.Vector3(4.2, 0, 0),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.18);
    return new THREE.TubeGeometry(curve, 96, 0.09, 10, false);
  }, []);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.getElapsedTime();
    ringsRef.current.forEach((mesh, idx) => {
      if (!mesh) return;
      mesh.rotation.z = t * (0.25 + idx * 0.08) * (idx % 2 === 0 ? 1 : -1);
      mesh.position.y = 11.4 + idx * 0.65 + Math.sin(t * 1.1 + idx) * 0.25;
    });
    if (orbitRef.current) {
      orbitRef.current.rotation.y = t * 0.18;
    }
    if (ecgRef.current) {
      ecgRef.current.position.y = 12.2 + Math.sin(t * 1.4) * 0.22;
      ecgRef.current.rotation.y = Math.sin(t * 0.35) * 0.25;
    }
  });

  const pinCoords: [number, number, number][] = isMobile
    ? [
        [0, 14.2, 8.2],
        [-7.5, 13.4, 2.0],
        [7.5, 13.4, 2.0],
      ]
    : [
        [-2.2, 13.8, 8.8],
        [3.6, 13.6, 8.2],
        [-8.6, 13.0, 2.2],
        [8.4, 13.2, 2.4],
        [-6.4, 14.0, -7.2],
        [6.6, 13.8, -7.0],
      ];

  const cloudPositions: [number, number, number, number][] = [
    [-28, 12, -32, 8],
    [-16, 14, -36, 9],
    [18, 13, -34, 8.5],
    [30, 11, -28, 7.5],
    [-38, 9, -18, 6.5],
    [38, 10, -20, 7],
  ];

  return (
    <group>
      {/* Concentric Glowing Lavender & Baby-Pink Holographic Rings */}
      {[4.5, 6.8, 9.2].map((r, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            ringsRef.current[idx] = el;
          }}
          position={[0, 11.4 + idx * 0.65, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[r, 0.085, 10, 96]} />
          <meshStandardMaterial
            color={idx === 1 ? '#f9a8d4' : '#c4b5fd'}
            emissive={idx === 1 ? '#f472b6' : '#a78bfa'}
            emissiveIntensity={2.0 - idx * 0.3}
            transparent
            opacity={0.78 - idx * 0.14}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Central Luminous Lavender Holographic Column */}
      <mesh position={[0, 7.8, 0]}>
        <cylinderGeometry args={[1.9, 3.6, 7.2, 32, 1, true]} />
        <meshBasicMaterial
          color="#c4b5fd"
          transparent
          opacity={0.16}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Glowing 3D ECG Heartbeat Waveform */}
      <mesh ref={ecgRef} geometry={ecgGeometry} position={[0, 12.2, 0]}>
        <meshStandardMaterial
          color="#ffffff"
          emissive="#ec6ca8"
          emissiveIntensity={2.2}
          toneMapped={false}
        />
      </mesh>

      {/* Orbiting Soft Lavender Energy Arc */}
      <group ref={orbitRef}>
        <mesh position={[0, 9.2, 0]} rotation={[Math.PI / 2 + 0.14, 0, 0]}>
          <torusGeometry args={[13.8, 0.08, 10, 128, Math.PI * 1.4]} />
          <meshStandardMaterial
            color="#e9d5ff"
            emissive="#a78bfa"
            emissiveIntensity={1.9}
            transparent
            opacity={0.72}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Floating Red & White Medical Cross Location Pins */}
      {pinCoords.map((pos, idx) => (
        <LocationPin key={idx} position={pos} phase={idx * 1.15} scale={idx < 2 ? 1.15 : 0.92} />
      ))}

      {/* Soft Dreamy White & Baby-Pink Horizon Clouds */}
      {cloudPositions.map(([x, y, z, s], idx) => (
        <group key={`cloud-${idx}`} position={[x, y, z]} scale={s}>
          <mesh>
            <sphereGeometry args={[1, 14, 14]} />
            <meshStandardMaterial color="#ffffff" emissive="#fce7f3" emissiveIntensity={0.28} transparent opacity={0.72} roughness={1} />
          </mesh>
          <mesh position={[0.9, -0.2, 0.2]} scale={0.78}>
            <sphereGeometry args={[1, 12, 12]} />
            <meshStandardMaterial color="#fff1f7" transparent opacity={0.62} roughness={1} />
          </mesh>
          <mesh position={[-0.85, -0.25, -0.1]} scale={0.72}>
            <sphereGeometry args={[1, 12, 12]} />
            <meshStandardMaterial color="#f3e8ff" transparent opacity={0.58} roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
