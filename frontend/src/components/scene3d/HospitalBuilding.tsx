import React, { useMemo } from 'react';
import * as THREE from 'three';

function createEmergencySignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#3b2c54';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#c4b5fd';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EMERGENCY', 256, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MedicalBadge: React.FC<{ position: [number, number, number]; rotation?: [number, number, number]; scale?: number }> = ({
  position,
  rotation = [0, 0, 0],
  scale = 1,
}) => (
  <group position={position} rotation={rotation} scale={scale}>
    <mesh>
      <cylinderGeometry args={[1.05, 1.05, 0.22, 32]} />
      <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={0.65} />
    </mesh>
    <mesh position={[0, 0.14, 0]}>
      <cylinderGeometry args={[0.88, 0.88, 0.08, 32]} />
      <meshStandardMaterial color="#ffffff" emissive="#e0f2fe" emissiveIntensity={0.5} />
    </mesh>
    <mesh position={[0, 0.2, 0]}>
      <boxGeometry args={[0.3, 0.08, 1.05]} />
      <meshStandardMaterial color="#dc2626" emissive="#ef4444" emissiveIntensity={0.85} />
    </mesh>
    <mesh position={[0, 0.2, 0]}>
      <boxGeometry args={[1.05, 0.08, 0.3]} />
      <meshStandardMaterial color="#dc2626" emissive="#ef4444" emissiveIntensity={0.85} />
    </mesh>
  </group>
);

const CurvedTower: React.FC<{
  position: [number, number, number];
  height: number;
  radius: number;
  floors: number;
}> = ({ position, height, radius, floors }) => {
  const slabHeight = height / floors;
  return (
    <group position={position}>
      {/* Main Reflective Ocean-Blue Glass Core */}
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius * 1.02, height, 32]} />
        <meshPhysicalMaterial
          color="#9b82dc"
          emissive="#a78bfa"
          emissiveIntensity={0.14}
          metalness={0.55}
          roughness={0.18}
          reflectivity={0.9}
          clearcoat={0.8}
          clearcoatRoughness={0.12}
        />
      </mesh>
      {/* Architectural Floor Slabs & Subtle Illuminated Window Bands */}
      {Array.from({ length: floors + 1 }).map((_, idx) => {
        const y = idx * slabHeight;
        const glowBand = idx === floors || idx === Math.floor(floors / 2) || idx === 2;
        return (
          <mesh key={idx} position={[0, y, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[radius + 0.14, radius + 0.14, 0.18, 32]} />
            <meshStandardMaterial
              color={glowBand ? '#f5f0ff' : '#fbf8ff'}
              emissive={glowBand ? '#a78bfa' : '#d8b4fe'}
              emissiveIntensity={glowBand ? 1.4 : 0.08}
              metalness={0.3}
              roughness={0.28}
              toneMapped={!glowBand}
            />
          </mesh>
        );
      })}
      {/* Vertical Structural Mullions */}
      {[0, 1, 2, 3, 4, 5].map((m) => {
        const a = (m / 6) * Math.PI * 2;
        return (
          <mesh
            key={`mul-${m}`}
            position={[Math.cos(a) * (radius + 0.04), height / 2, Math.sin(a) * (radius + 0.04)]}
          >
            <boxGeometry args={[0.14, height, 0.14]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.25} />
          </mesh>
        );
      })}
      {/* Rooftop Mechanical Core */}
      <mesh position={[0, height + 0.45, 0]} castShadow>
        <cylinderGeometry args={[radius * 0.56, radius * 0.62, 0.85, 20]} />
        <meshStandardMaterial color="#b8cde0" metalness={0.45} roughness={0.4} />
      </mesh>
    </group>
  );
};

export const HospitalBuilding: React.FC = () => {
  const emergencyTex = useMemo(() => createEmergencySignTexture(), []);

  // 6 Majestic curved cylindrical towers arranged in a futuristic circular ring
  const towers = [
    { angle: 0, dist: 7.4, height: 8.6, radius: 2.55, floors: 7 },
    { angle: Math.PI / 3, dist: 7.2, height: 9.8, radius: 2.65, floors: 8 },
    { angle: (2 * Math.PI) / 3, dist: 7.4, height: 9.2, radius: 2.6, floors: 7 },
    { angle: Math.PI, dist: 7.2, height: 10.6, radius: 2.8, floors: 8 },
    { angle: (4 * Math.PI) / 3, dist: 7.4, height: 8.9, radius: 2.5, floors: 7 },
    { angle: (5 * Math.PI) / 3, dist: 7.2, height: 9.6, radius: 2.65, floors: 8 },
  ];

  return (
    <group>
      {/* Elevated Circular Campus Podium */}
      <mesh position={[0, 0.25, 0]} receiveShadow>
        <cylinderGeometry args={[12.8, 13.4, 0.5, 64]} />
        <meshStandardMaterial color="#f5eefa" metalness={0.25} roughness={0.4} />
      </mesh>
      {/* Luminous Lavender Rim Strip around Podium */}
      <mesh position={[0, 0.52, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[12.85, 0.09, 12, 96]} />
        <meshStandardMaterial color="#c4b5fd" emissive="#a78bfa" emissiveIntensity={1.9} toneMapped={false} />
      </mesh>

      {/* Central Luminous Lavender-Glass Atrium Core */}
      <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[5.4, 5.8, 4.2, 48]} />
        <meshPhysicalMaterial
          color="#d8b4fe"
          emissive="#a78bfa"
          emissiveIntensity={0.25}
          transparent
          opacity={0.68}
          metalness={0.22}
          roughness={0.12}
          clearcoat={1}
        />
      </mesh>
      <mesh position={[0, 4.35, 0]}>
        <cylinderGeometry args={[4.4, 5.4, 0.65, 48]} />
        <meshStandardMaterial color="#fff7fb" emissive="#c4b5fd" emissiveIntensity={0.45} />
      </mesh>

      {/* Ring of 6 Curved Glass Towers */}
      {towers.map((t, idx) => (
        <CurvedTower
          key={idx}
          position={[Math.cos(t.angle) * t.dist, 0.5, Math.sin(t.angle) * t.dist]}
          height={t.height}
          radius={t.radius}
          floors={t.floors}
        />
      ))}

      {/* Glowing Skybridges linking the ring */}
      {towers.map((t, idx) => {
        const next = towers[(idx + 1) % towers.length];
        const x1 = Math.cos(t.angle) * t.dist;
        const z1 = Math.sin(t.angle) * t.dist;
        const x2 = Math.cos(next.angle) * next.dist;
        const z2 = Math.sin(next.angle) * next.dist;
        const mx = (x1 + x2) / 2;
        const mz = (z1 + z2) / 2;
        const angle = Math.atan2(x2 - x1, z2 - z1);
        return (
          <mesh key={`br-${idx}`} position={[mx, 4.2, mz]} rotation={[0, angle, 0]}>
            <boxGeometry args={[1.15, 0.9, 6.2]} />
            <meshStandardMaterial color="#f5d0fe" emissive="#c084fc" emissiveIntensity={0.35} metalness={0.45} roughness={0.22} />
          </mesh>
        );
      })}

      {/* Prominent Front Emergency Department Entrance Bay (facing z > 0) */}
      <group position={[0, 0.5, 11.4]}>
        <mesh position={[0, 1.85, -1.2]} castShadow receiveShadow>
          <boxGeometry args={[6.4, 3.7, 3.4]} />
          <meshPhysicalMaterial color="#8a72c9" metalness={0.5} roughness={0.2} />
        </mesh>
        {/* Cantilevered Ambulance Drop-off Canopy */}
        <mesh position={[0, 3.05, 1.2]} castShadow>
          <boxGeometry args={[7.2, 0.34, 3.2]} />
          <meshStandardMaterial color="#ffffff" metalness={0.25} roughness={0.28} />
        </mesh>
        {/* Canopy Glowing Lavender Trim */}
        <mesh position={[0, 3.22, 2.75]}>
          <boxGeometry args={[7.25, 0.14, 0.14]} />
          <meshStandardMaterial color="#f9a8d4" emissive="#a78bfa" emissiveIntensity={2.2} toneMapped={false} />
        </mesh>
        {/* Illuminated EMERGENCY Signboard */}
        <mesh position={[0, 3.75, 1.1]}>
          <boxGeometry args={[4.4, 1.05, 0.18]} />
          <meshBasicMaterial map={emergencyTex} />
        </mesh>
        {/* Warm Pearl Interior Glow */}
        <pointLight position={[0, 2.2, 1.6]} color="#f5d0fe" intensity={6} distance={14} decay={2} />
        {/* Canopy Support Pillars */}
        {[-2.9, 2.9].map((x) => (
          <mesh key={x} position={[x, 1.45, 2.35]} castShadow>
            <cylinderGeometry args={[0.16, 0.18, 2.9, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.25} />
          </mesh>
        ))}
      </group>

      {/* Iconic Facade Red Medical Cross Badges */}
      <MedicalBadge position={[0, 6.4, 10.15]} rotation={[Math.PI / 2, 0, 0]} scale={1.15} />
      <MedicalBadge position={[-5.2, 5.9, 8.9]} rotation={[Math.PI / 2, 0, -0.55]} scale={0.8} />
      <MedicalBadge position={[5.2, 5.9, 8.9]} rotation={[Math.PI / 2, 0, 0.55]} scale={0.8} />
    </group>
  );
};
