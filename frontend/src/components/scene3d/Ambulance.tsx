import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import { EmergencyLights } from './EmergencyLights';

interface AmbulanceProps {
  radius: number;
  startAngle?: number;
  duration?: number;
  direction?: 1 | -1;
  scale?: number;
  isHero?: boolean;
  reducedMotion?: boolean;
}

const CrossMark: React.FC<{ position: [number, number, number]; rotation?: [number, number, number]; size?: number }> = ({
  position,
  rotation = [0, 0, 0],
  size = 1,
}) => (
  <group position={position} rotation={rotation} scale={size}>
    <mesh>
      <boxGeometry args={[0.16, 0.5, 0.03]} />
      <meshStandardMaterial color="#dc2626" emissive="#b91c1c" emissiveIntensity={0.25} />
    </mesh>
    <mesh>
      <boxGeometry args={[0.5, 0.16, 0.03]} />
      <meshStandardMaterial color="#dc2626" emissive="#b91c1c" emissiveIntensity={0.25} />
    </mesh>
  </group>
);

export const Ambulance: React.FC<AmbulanceProps> = ({
  radius,
  startAngle = 0,
  duration = 26,
  direction = 1,
  scale = 1,
  isHero = false,
  reducedMotion = false,
}) => {
  const groupRef = useRef<THREE.Group | null>(null);
  const wheelRefs = useRef<(THREE.Mesh | null)[]>([]);
  const progressRef = useRef({ t: (startAngle / (Math.PI * 2)) % 1 });

  // Build smooth closed CatmullRomCurve3 along the circular road
  const curve = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const segs = 48;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, 0.05, Math.sin(a) * radius));
    }
    return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  }, [radius]);

  // GSAP continuous loop along the curve
  useEffect(() => {
    if (reducedMotion) return;
    const startT = ((startAngle / (Math.PI * 2)) % 1 + 1) % 1;
    progressRef.current.t = startT;
    const tween = gsap.to(progressRef.current, {
      t: startT + direction,
      duration,
      repeat: -1,
      ease: 'none',
    });
    return () => {
      tween.kill();
    };
  }, [duration, direction, startAngle, reducedMotion]);

  const posTmp = useMemo(() => new THREE.Vector3(), []);
  const tanTmp = useMemo(() => new THREE.Vector3(), []);
  const lookTmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const u = ((progressRef.current.t % 1) + 1) % 1;
    curve.getPointAt(u, posTmp);
    curve.getTangentAt(u, tanTmp);
    tanTmp.multiplyScalar(direction);
    g.position.copy(posTmp);
    lookTmp.copy(posTmp).add(tanTmp);
    g.lookAt(lookTmp);

    if (!reducedMotion) {
      const spin = delta * (14 / (duration / 20));
      for (const w of wheelRefs.current) {
        if (w) w.rotation.x += spin;
      }
    }
  });

  const wheelPositions: [number, number, number][] = [
    [-0.64, 0.28, 0.88],
    [0.64, 0.28, 0.88],
    [-0.64, 0.28, -0.96],
    [0.64, 0.28, -0.96],
  ];

  return (
    <group ref={groupRef} scale={scale}>
      {/* Main Rear Medical Box */}
      <mesh position={[0, 0.98, -0.45]} castShadow receiveShadow>
        <boxGeometry args={[1.32, 1.18, 2.15]} />
        <meshStandardMaterial color="#f8fafc" metalness={0.22} roughness={0.26} />
      </mesh>
      {/* Roof Cap */}
      <mesh position={[0, 1.6, -0.45]} castShadow>
        <boxGeometry args={[1.24, 0.12, 2.02]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.3} roughness={0.32} />
      </mesh>
      {/* Bold Red Emergency Stripe wrapping sides & back */}
      <mesh position={[0, 0.78, -0.45]}>
        <boxGeometry args={[1.345, 0.2, 2.17]} />
        <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.2} roughness={0.35} />
      </mesh>
      {/* Subtle Lavender Accent Stripe */}
      <mesh position={[0, 0.62, -0.45]}>
        <boxGeometry args={[1.34, 0.08, 2.16]} />
        <meshStandardMaterial color="#a78bfa" emissive="#c4b5fd" emissiveIntensity={0.35} />
      </mesh>
      {/* Red Cross Marks (Left, Right, Rear) */}
      <CrossMark position={[0.67, 1.18, -0.45]} rotation={[0, Math.PI / 2, 0]} size={0.95} />
      <CrossMark position={[-0.67, 1.18, -0.45]} rotation={[0, -Math.PI / 2, 0]} size={0.95} />
      <CrossMark position={[0, 1.16, -1.53]} rotation={[0, Math.PI, 0]} size={0.85} />

      {/* Forward Cab */}
      <mesh position={[0, 0.78, 0.96]} castShadow receiveShadow>
        <boxGeometry args={[1.22, 0.78, 0.96]} />
        <meshStandardMaterial color="#f8fafc" metalness={0.25} roughness={0.25} />
      </mesh>
      {/* Lower Front Hood / Bumper */}
      <mesh position={[0, 0.48, 1.32]} castShadow>
        <boxGeometry args={[1.24, 0.34, 0.48]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.35} />
      </mesh>
      {/* Tinted Reflective Windshield */}
      <mesh position={[0, 0.96, 1.18]} rotation={[0.38, 0, 0]}>
        <boxGeometry args={[1.08, 0.44, 0.08]} />
        <meshStandardMaterial color="#0f172a" metalness={0.92} roughness={0.08} />
      </mesh>
      {/* Side Cab Windows */}
      <mesh position={[0.62, 0.95, 0.9]}>
        <boxGeometry args={[0.04, 0.34, 0.56]} />
        <meshStandardMaterial color="#0f172a" metalness={0.9} roughness={0.1} />
      </mesh>
      <mesh position={[-0.62, 0.95, 0.9]}>
        <boxGeometry args={[0.04, 0.34, 0.56]} />
        <meshStandardMaterial color="#0f172a" metalness={0.9} roughness={0.1} />
      </mesh>
      {/* Undercarriage Chassis */}
      <mesh position={[0, 0.34, -0.05]}>
        <boxGeometry args={[1.18, 0.16, 2.75]} />
        <meshStandardMaterial color="#1e293b" roughness={0.75} />
      </mesh>

      {/* Headlights */}
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} position={[x, 0.52, 1.56]}>
          <boxGeometry args={[0.24, 0.12, 0.06]} />
          <meshStandardMaterial color="#fefce8" emissive="#fef08a" emissiveIntensity={3.6} toneMapped={false} />
        </mesh>
      ))}
      {/* Subtle Headlight Ground Glow */}
      {isHero && (
        <pointLight position={[0, 0.65, 2.2]} color="#fef9c3" intensity={5.5} distance={9} decay={2} />
      )}
      {/* Taillights */}
      {[-0.44, 0.44].map((x) => (
        <mesh key={`tail-${x}`} position={[x, 0.54, -1.53]}>
          <boxGeometry args={[0.22, 0.14, 0.05]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={3.2} toneMapped={false} />
        </mesh>
      ))}

      {/* Flashing Red/Blue Emergency Roof Lightbar */}
      <group position={[0, 1.72, 0.36]}>
        <EmergencyLights phaseOffset={startAngle * 2} withPointLight={isHero} scale={1.08} />
      </group>

      {/* Rotating Wheels */}
      {wheelPositions.map((pos, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            wheelRefs.current[idx] = el;
          }}
          position={pos}
          rotation={[0, 0, Math.PI / 2]}
          castShadow
        >
          <cylinderGeometry args={[0.28, 0.28, 0.2, 16]} />
          <meshStandardMaterial color="#111827" roughness={0.85} metalness={0.2} />
        </mesh>
      ))}
    </group>
  );
};
