import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export const CircularRoad: React.FC = () => {
  const dashRef = useRef<THREE.InstancedMesh | null>(null);
  const poleRef = useRef<THREE.InstancedMesh | null>(null);
  const lampRef = useRef<THREE.InstancedMesh | null>(null);
  const treeTrunkRef = useRef<THREE.InstancedMesh | null>(null);
  const treeCrownRef = useRef<THREE.InstancedMesh | null>(null);

  const dashCount = 96;
  const lightCount = 24;
  const treeCount = 22;

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useLayoutEffect(() => {
    // Lane divider dashes along inner & outer boundaries
    if (dashRef.current) {
      for (let i = 0; i < dashCount; i++) {
        const outer = i >= dashCount / 2;
        const idx = outer ? i - dashCount / 2 : i;
        const a = (idx / (dashCount / 2)) * Math.PI * 2;
        const r = outer ? 22.1 : 17.3;
        dummy.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
        dummy.rotation.set(0, -a, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dashRef.current.setMatrixAt(i, dummy.matrix);
      }
      dashRef.current.instanceMatrix.needsUpdate = true;
    }

    // Streetlights circling the inner landscaped plaza
    if (poleRef.current && lampRef.current) {
      for (let i = 0; i < lightCount; i++) {
        const a = (i / lightCount) * Math.PI * 2;
        const r = 14.3;
        dummy.position.set(Math.cos(a) * r, 1.45, Math.sin(a) * r);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(Math.cos(a) * (r + 0.12), 2.95, Math.sin(a) * (r + 0.12));
        dummy.updateMatrix();
        lampRef.current.setMatrixAt(i, dummy.matrix);
      }
      poleRef.current.instanceMatrix.needsUpdate = true;
      lampRef.current.instanceMatrix.needsUpdate = true;
    }

    // Stylized lush green trees on plaza ring (clear of road & ED bay)
    if (treeTrunkRef.current && treeCrownRef.current) {
      let placed = 0;
      for (let i = 0; i < treeCount + 4 && placed < treeCount; i++) {
        const a = (i / (treeCount + 4)) * Math.PI * 2;
        // Leave front emergency entrance bay unobstructed (around +Z / angle PI/2)
        const sinA = Math.sin(a);
        const cosA = Math.cos(a);
        if (sinA > 0.72 && Math.abs(cosA) < 0.55) continue;

        const r = 13.7 + (i % 2 === 0 ? 0.25 : -0.15);
        const s = 0.85 + (i % 3) * 0.18;
        dummy.position.set(cosA * r, 0.7 * s, sinA * r);
        dummy.scale.set(s, s, s);
        dummy.rotation.set(0, a, 0);
        dummy.updateMatrix();
        treeTrunkRef.current.setMatrixAt(placed, dummy.matrix);

        dummy.position.set(cosA * r, 1.75 * s, sinA * r);
        dummy.scale.set(s * 1.15, s * 1.25, s * 1.15);
        dummy.updateMatrix();
        treeCrownRef.current.setMatrixAt(placed, dummy.matrix);
        placed++;
      }
      treeTrunkRef.current.count = placed;
      treeCrownRef.current.count = placed;
      treeTrunkRef.current.instanceMatrix.needsUpdate = true;
      treeCrownRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [dummy]);

  return (
    <group>
      {/* Soft Pastel Lavender-White Ground Plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.08, 0]} receiveShadow>
        <circleGeometry args={[120, 64]} />
        <meshStandardMaterial color="#ece5f7" roughness={0.78} metalness={0.12} />
      </mesh>

      {/* Atmospheric Outer Glowing Baby-Pink & Lavender Halo Rim */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <ringGeometry args={[24.6, 28.2, 96]} />
        <meshBasicMaterial color="#f9a8d4" transparent opacity={0.28} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[24.8, 25.18, 96]} />
        <meshStandardMaterial color="#e9d5ff" emissive="#a78bfa" emissiveIntensity={1.5} toneMapped={false} />
      </mesh>

      {/* Main Concentric Reflective Circular Highway (muted plum-slate for crisp ambulance contrast) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <ringGeometry args={[14.7, 24.9, 96]} />
        <meshStandardMaterial
          color="#463d59"
          roughness={0.38}
          metalness={0.32}
        />
      </mesh>

      {/* Inner Luminous Lavender Curb Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[14.55, 14.8, 96]} />
        <meshStandardMaterial color="#c4b5fd" emissive="#a78bfa" emissiveIntensity={1.6} toneMapped={false} />
      </mesh>

      {/* Inner Pearl-Lilac Plaza Pavement */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
        <ringGeometry args={[12.6, 14.6, 96]} />
        <meshStandardMaterial color="#e8dff5" roughness={0.6} metalness={0.1} />
      </mesh>

      {/* Instanced Dashed White Lane Markings */}
      <instancedMesh ref={dashRef} args={[undefined, undefined, dashCount]}>
        <boxGeometry args={[0.14, 0.02, 1.3]} />
        <meshStandardMaterial color="#cbd5e1" emissive="#94a3b8" emissiveIntensity={0.25} />
      </instancedMesh>

      {/* Instanced Streetlight Poles & Warm Glowing Heads */}
      <instancedMesh ref={poleRef} args={[undefined, undefined, lightCount]}>
        <cylinderGeometry args={[0.055, 0.075, 2.9, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.3} />
      </instancedMesh>
      <instancedMesh ref={lampRef} args={[undefined, undefined, lightCount]}>
        <sphereGeometry args={[0.18, 10, 10]} />
        <meshStandardMaterial color="#fef9c3" emissive="#fde68a" emissiveIntensity={3.2} toneMapped={false} />
      </instancedMesh>

      {/* Instanced Landscaped Trees */}
      <instancedMesh ref={treeTrunkRef} args={[undefined, undefined, treeCount]} castShadow>
        <cylinderGeometry args={[0.12, 0.16, 1.3, 7]} />
        <meshStandardMaterial color="#4b3621" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={treeCrownRef} args={[undefined, undefined, treeCount]} castShadow>
        <dodecahedronGeometry args={[0.85, 1]} />
        <meshStandardMaterial color="#6fa38d" emissive="#3b6e5c" emissiveIntensity={0.08} roughness={0.82} />
      </instancedMesh>
    </group>
  );
};
