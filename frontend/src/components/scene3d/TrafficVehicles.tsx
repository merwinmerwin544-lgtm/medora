import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';

interface CarSpec {
  id: number;
  radius: number;
  startAngle: number;
  duration: number;
  direction: 1 | -1;
  color: string;
}

const CAR_COLORS = ['#ffffff', '#fbcfe8', '#ddd6fe', '#f8fafc', '#e9d5ff', '#fce7f3'];

const MovingCar: React.FC<{ spec: CarSpec; reducedMotion: boolean }> = ({ spec, reducedMotion }) => {
  const ref = useRef<THREE.Group | null>(null);
  const progressRef = useRef({ t: (spec.startAngle / (Math.PI * 2)) % 1 });

  const curve = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const segs = 36;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * spec.radius, 0.04, Math.sin(a) * spec.radius));
    }
    return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  }, [spec.radius]);

  useEffect(() => {
    if (reducedMotion) return;
    const startT = ((spec.startAngle / (Math.PI * 2)) % 1 + 1) % 1;
    progressRef.current.t = startT;
    const tween = gsap.to(progressRef.current, {
      t: startT + spec.direction,
      duration: spec.duration,
      repeat: -1,
      ease: 'none',
    });
    return () => {
      tween.kill();
    };
  }, [spec.duration, spec.direction, spec.startAngle, reducedMotion]);

  const posTmp = useMemo(() => new THREE.Vector3(), []);
  const tanTmp = useMemo(() => new THREE.Vector3(), []);
  const lookTmp = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const u = ((progressRef.current.t % 1) + 1) % 1;
    curve.getPointAt(u, posTmp);
    curve.getTangentAt(u, tanTmp).multiplyScalar(spec.direction);
    g.position.copy(posTmp);
    lookTmp.copy(posTmp).add(tanTmp);
    g.lookAt(lookTmp);
  });

  return (
    <group ref={ref} scale={0.78}>
      <mesh position={[0, 0.36, 0]} castShadow>
        <boxGeometry args={[1.18, 0.42, 2.25]} />
        <meshStandardMaterial color={spec.color} metalness={0.55} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.72, -0.14]} castShadow>
        <boxGeometry args={[1.02, 0.36, 1.18]} />
        <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.14} />
      </mesh>
      {/* Headlights */}
      {[-0.36, 0.36].map((x) => (
        <mesh key={x} position={[x, 0.38, 1.13]}>
          <boxGeometry args={[0.2, 0.1, 0.04]} />
          <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={2.8} toneMapped={false} />
        </mesh>
      ))}
      {/* Taillights */}
      {[-0.36, 0.36].map((x) => (
        <mesh key={`r-${x}`} position={[x, 0.38, -1.13]}>
          <boxGeometry args={[0.22, 0.1, 0.04]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.6} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
};

export const TrafficVehicles: React.FC<{ isMobile?: boolean; reducedMotion?: boolean }> = ({
  isMobile = false,
  reducedMotion = false,
}) => {
  const cars = useMemo<CarSpec[]>(() => {
    const count = isMobile ? 6 : 16;
    const list: CarSpec[] = [];
    for (let i = 0; i < count; i++) {
      const outer = i % 2 === 0;
      list.push({
        id: i,
        radius: outer ? 23.4 : 18.8,
        startAngle: (i / count) * Math.PI * 2 + (outer ? 0.15 : 0.4),
        duration: outer ? 34 + (i % 5) * 4 : 28 + (i % 4) * 3,
        direction: outer ? -1 : 1,
        color: CAR_COLORS[i % CAR_COLORS.length],
      });
    }
    return list;
  }, [isMobile]);

  return (
    <group>
      {cars.map((spec) => (
        <MovingCar key={spec.id} spec={spec} reducedMotion={reducedMotion} />
      ))}
    </group>
  );
};
