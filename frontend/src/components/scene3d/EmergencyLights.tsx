import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface EmergencyLightsProps {
  phaseOffset?: number;
  withPointLight?: boolean;
  scale?: number;
}

export const EmergencyLights: React.FC<EmergencyLightsProps> = ({
  phaseOffset = 0,
  withPointLight = false,
  scale = 1,
}) => {
  const redMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const blueMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const pointRef = useRef<THREE.PointLight | null>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * 7.5 + phaseOffset;
    const redOn = Math.sin(t) > 0;
    const redStrength = redOn ? 4.2 : 0.35;
    const blueStrength = redOn ? 0.35 : 4.2;

    if (redMatRef.current) redMatRef.current.emissiveIntensity = redStrength;
    if (blueMatRef.current) blueMatRef.current.emissiveIntensity = blueStrength;
    if (withPointLight && pointRef.current) {
      pointRef.current.color.set(redOn ? '#ff2a3c' : '#a78bfa');
      pointRef.current.intensity = 6.5;
    }
  });

  return (
    <group scale={scale}>
      {/* Lightbar base housing */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[0.92, 0.1, 0.24]} />
        <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
      </mesh>
      {/* Left Red Beacon */}
      <mesh position={[-0.27, 0.06, 0]}>
        <boxGeometry args={[0.3, 0.13, 0.2]} />
        <meshStandardMaterial
          ref={redMatRef}
          color="#ff3b4a"
          emissive="#ff1e32"
          emissiveIntensity={3.5}
          toneMapped={false}
        />
      </mesh>
      {/* Right Blue Beacon */}
      <mesh position={[0.27, 0.06, 0]}>
        <boxGeometry args={[0.3, 0.13, 0.2]} />
        <meshStandardMaterial
          ref={blueMatRef}
          color="#c4b5fd"
          emissive="#8b5cf6"
          emissiveIntensity={0.4}
          toneMapped={false}
        />
      </mesh>
      {/* Center White Strobe Cap */}
      <mesh position={[0, 0.06, 0]}>
        <boxGeometry args={[0.16, 0.12, 0.2]} />
        <meshStandardMaterial color="#ffffff" emissive="#e0f2fe" emissiveIntensity={1.6} />
      </mesh>
      {withPointLight && (
        <pointLight
          ref={pointRef}
          position={[0, 0.5, 0]}
          distance={10}
          decay={2}
          intensity={6}
          color="#ff2a3c"
        />
      )}
    </group>
  );
};
