import React, { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import * as THREE from 'three';
import { HospitalBuilding } from './HospitalBuilding';
import { CircularRoad } from './CircularRoad';
import { Ambulance } from './Ambulance';
import { TrafficVehicles } from './TrafficVehicles';
import { HealthcareHolograms } from './HealthcareHolograms';

gsap.registerPlugin(ScrollTrigger);

interface WebGLBoundaryState {
  failed: boolean;
}

class WebGLErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, WebGLBoundaryState> {
  state: WebGLBoundaryState = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const CameraRig: React.FC<{
  scrollProgressRef: React.MutableRefObject<number>;
  isMobile: boolean;
  reducedMotion: boolean;
}> = ({ scrollProgressRef, isMobile, reducedMotion }) => {
  const { camera } = useThree();
  const mouseRef = useRef({ x: 0, y: 0 });
  const introRef = useRef({
    px: isMobile ? 0 : 12,
    py: isMobile ? 28 : 26,
    pz: isMobile ? 52 : 48,
    tx: 0,
    ty: 4,
    tz: 0,
    active: !reducedMotion,
  });

  // Cinematic load-in camera glide toward the circular hospital & hero ambulance
  useEffect(() => {
    if (reducedMotion) return;
    const target = isMobile
      ? { px: 0, py: 22, pz: 44, ty: 4 }
      : { px: 7, py: 18.5, pz: 38.5, ty: 4.4 };
    const tl = gsap.to(introRef.current, {
      ...target,
      duration: 2.6,
      ease: 'power3.out',
      onComplete: () => {
        introRef.current.active = false;
      },
    });
    return () => {
      tl.kill();
    };
  }, [isMobile, reducedMotion]);

  // Subtle mouse-based camera parallax (never too sensitive)
  useEffect(() => {
    if (reducedMotion || isMobile) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mouseRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [isMobile, reducedMotion]);

  const targetVec = useRef(new THREE.Vector3(0, 4.4, 0));

  useFrame(() => {
    const s = Math.max(0, Math.min(1, scrollProgressRef.current));
    // Scroll-controlled cinematic sweep from aerial hero -> closer Emergency Dept bay
    const basePx = isMobile ? 0 : introRef.current.px * (1 - s) + -11 * s;
    const basePy = introRef.current.py * (1 - s) + 8.6 * s;
    const basePz = introRef.current.pz * (1 - s) + 27.5 * s;

    const parallaxX = reducedMotion || isMobile ? 0 : mouseRef.current.x * 2.4;
    const parallaxY = reducedMotion || isMobile ? 0 : -mouseRef.current.y * 1.1;

    camera.position.x += (basePx + parallaxX - camera.position.x) * 0.06;
    camera.position.y += (basePy + parallaxY - camera.position.y) * 0.06;
    camera.position.z += (basePz - camera.position.z) * 0.06;

    const lookY = introRef.current.ty * (1 - s) + 3.2 * s;
    const lookZ = s * 6.5; // Focus toward Emergency Department entrance on scroll
    targetVec.current.lerp(new THREE.Vector3(0, lookY, lookZ), 0.06);
    camera.lookAt(targetVec.current);
  });

  return null;
};

export const HospitalScene: React.FC<{
  scrollProgressRef: React.MutableRefObject<number>;
}> = ({ scrollProgressRef }) => {
  const [isMobile, setIsMobile] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mqMobile = window.matchMedia('(max-width: 768px)');
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setIsMobile(mqMobile.matches);
      setReducedMotion(mqReduce.matches);
    };
    update();
    mqMobile.addEventListener('change', update);
    mqReduce.addEventListener('change', update);
    return () => {
      mqMobile.removeEventListener('change', update);
      mqReduce.removeEventListener('change', update);
    };
  }, []);

  const fallbackUI = (
    <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-[#fff5fa] via-[#f2ebff] to-[#ffffff] text-[#241931] p-8 text-center">
      <div>
        <div className="text-lg font-semibold mb-1">Interactive 3D Healthcare Campus</div>
        <p className="text-xs text-[#6d5b80] max-w-sm">
          WebGL is unavailable on this browser/device. Core navigation and emergency dashboards remain fully interactive.
        </p>
      </div>
    </div>
  );

  return (
    <WebGLErrorBoundary fallback={fallbackUI}>
      <div className="w-full h-full relative">
        <Canvas
          shadows
          dpr={isMobile ? [1, 1.35] : [1, 1.8]}
          camera={{ position: [12, 26, 48], fov: isMobile ? 52 : 42, near: 0.5, far: 220 }}
          gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
        >
          {/* Dreamy Pearl-White & Soft Lavender Atmospheric Sky & Fog */}
          <color attach="background" args={['#f0eafa']} />
          <fog attach="fog" args={['#eee6fb', 48, 125]} />

          {/* Soft Luxury Daylight + Lavender/Baby-Pink Rim Lighting */}
          <ambientLight intensity={0.85} color="#fff7fb" />
          <hemisphereLight args={['#f5f0ff', '#f9dce9', 1.15]} />
          <directionalLight
            position={[22, 36, 24]}
            intensity={1.75}
            color="#ffffff"
            castShadow
            shadow-mapSize={[2048, 2048]}
            shadow-camera-left={-30}
            shadow-camera-right={30}
            shadow-camera-top={30}
            shadow-camera-bottom={-30}
          />
          <directionalLight position={[-24, 18, -18]} intensity={0.95} color="#f9a8d4" />
          <directionalLight position={[18, 12, -24]} intensity={0.8} color="#c4b5fd" />

          {/* Core 3D Scene */}
          <HospitalBuilding />
          <CircularRoad />

          {/* Multiple Realistic Moving Ambulances along curved CatmullRomCurve3 paths */}
          <Ambulance
            radius={16.1}
            startAngle={1.15}
            duration={24}
            direction={1}
            scale={1.15}
            isHero
            reducedMotion={reducedMotion}
          />
          <Ambulance
            radius={16.1}
            startAngle={3.4}
            duration={28}
            direction={1}
            scale={1.02}
            reducedMotion={reducedMotion}
          />
          <Ambulance
            radius={20.5}
            startAngle={0.25}
            duration={31}
            direction={-1}
            scale={1.06}
            isHero={!isMobile}
            reducedMotion={reducedMotion}
          />
          {!isMobile && (
            <Ambulance
              radius={20.5}
              startAngle={4.3}
              duration={29}
              direction={-1}
              scale={0.98}
              reducedMotion={reducedMotion}
            />
          )}

          {/* Moving Background Traffic Cars */}
          <TrafficVehicles isMobile={isMobile} reducedMotion={reducedMotion} />

          {/* Glowing Holograms, ECG Waveform, Medical Pins & Horizon Clouds */}
          <HealthcareHolograms reducedMotion={reducedMotion} isMobile={isMobile} />

          {/* Cinematic GSAP Intro + ScrollTrigger + Mouse Parallax Camera */}
          <CameraRig
            scrollProgressRef={scrollProgressRef}
            isMobile={isMobile}
            reducedMotion={reducedMotion}
          />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
};
