import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { HospitalScene } from '../components/scene3d/HospitalScene';
import { NavigationBar } from '../components/landing/NavigationBar';
import { HeroSection } from '../components/landing/HeroSection';
import { ScrollSections } from '../components/landing/ScrollSections';

gsap.registerPlugin(ScrollTrigger);

export const LandingPage: React.FC = () => {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef(0);

  useEffect(() => {
    const trigger = ScrollTrigger.create({
      trigger: pageRef.current,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.6,
      onUpdate: (self) => {
        scrollProgressRef.current = self.progress;
      },
    });
    return () => {
      trigger.kill();
    };
  }, []);

  return (
    <div ref={pageRef} className="relative min-h-screen bg-[#f0eafa] text-[#241931] overflow-x-clip">
      {/* Fixed Full-Screen Interactive 3D Hospital + Curved Road + Moving Ambulances */}
      <div className="fixed inset-0 z-0">
        <HospitalScene scrollProgressRef={scrollProgressRef} />
        {/* Soft pastel baby-pink & lavender vignette */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 54% 48%, transparent 38%, rgba(249, 224, 238, 0.42) 100%)',
          }}
        />
      </div>

      {/* Transparent Glass Navigation */}
      <NavigationBar />

      {/* Full-Screen Hero Overlay */}
      <HeroSection />

      {/* Cinematic Scroll-Controlled Sections */}
      <ScrollSections />
    </div>
  );
};
