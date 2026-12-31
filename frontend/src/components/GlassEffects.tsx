import React, { useEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';
import { useData } from '../context/DataContext';
import type { OperatingStatus } from '../types/mediflow';

function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return true;
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
}

/* Effect 8: Soft Cursor Spotlight (native cursor remains visible) */
export const CursorSpotlight: React.FC = () => {
  const { motion } = useData();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !motion.spotlightEnabled || motion.reduceMotion || isTouchDevice()) {
      if (el) el.style.opacity = '0';
      return;
    }

    let rafId = 0;
    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let curX = targetX;
    let curY = targetY;
    let visible = false;

    const tick = () => {
      curX += (targetX - curX) * 0.14;
      curY += (targetY - curY) * 0.14;
      el.style.transform = `translate3d(${curX}px, ${curY}px, 0)`;
      if (visible) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        visible = true;
        el.style.opacity = '1';
      }
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    const onLeave = () => {
      visible = false;
      el.style.opacity = '0';
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [motion.spotlightEnabled, motion.reduceMotion]);

  return <div ref={ref} aria-hidden="true" className="cursor-spotlight" />;
};

/* Effect 1 & 3: Glass Panel with Mouse-Following Specular Reflection & Optional Float */
export interface GlassPanelProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'strong' | 'subtle';
  float?: 'none' | 'slow' | 'mid' | 'alt';
  reflect?: boolean;
  children: ReactNode;
}

export const GlassPanel: React.FC<GlassPanelProps> = ({
  variant = 'default',
  float = 'none',
  reflect = true,
  className = '',
  children,
  ...rest
}) => {
  const { motion } = useData();
  const ref = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef(0);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!reflect || motion.reduceMotion || e.pointerType !== 'mouse' || isTouchDevice()) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      el.style.setProperty('--mx', `${x.toFixed(1)}%`);
      el.style.setProperty('--my', `${y.toFixed(1)}%`);
      el.style.setProperty('--glass-reflect-opacity', '1');
    });
  };

  const handlePointerLeave = () => {
    const el = ref.current;
    if (!el) return;
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    el.style.setProperty('--glass-reflect-opacity', '0');
  };

  useEffect(() => () => {
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
  }, []);

  const variantClass =
    variant === 'strong'
      ? 'glass-panel-strong'
      : variant === 'subtle'
        ? 'glass-panel-subtle'
        : '';
  const floatClass =
    !motion.reduceMotion && float !== 'none' ? `float-${float}` : '';

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`glass-panel ${variantClass} ${floatClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
};

/* Effect 2: 3D Perspective Tilt Glass Card (GPU transform + natural reset) */
export interface TiltGlassCardProps extends GlassPanelProps {
  maxTilt?: number;
}

export const TiltGlassCard: React.FC<TiltGlassCardProps> = ({
  maxTilt = 6.5,
  className = '',
  children,
  variant = 'default',
  float = 'none',
  reflect = true,
  ...rest
}) => {
  const { motion } = useData();
  const outerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef(0);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!motion.tiltEnabled || motion.reduceMotion || e.pointerType !== 'mouse' || isTouchDevice()) {
      return;
    }
    const el = outerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    const rx = (-py * maxTilt * 2).toFixed(2);
    const ry = (px * maxTilt * 2).toFixed(2);
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      el.style.transition = 'transform 120ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = `perspective(1100px) rotateX(${rx}deg) rotateY(${ry}deg) translate3d(0, -2px, 0)`;
    });
  };

  const onLeave = () => {
    const el = outerRef.current;
    if (!el) return;
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    el.style.transition = 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.transform = 'perspective(1100px) rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)';
  };

  useEffect(() => () => {
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
  }, []);

  return (
    <div
      ref={outerRef}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      style={{ transformStyle: 'preserve-3d', willChange: 'transform' }}
      className="h-full"
    >
      <GlassPanel
        variant={variant}
        float={float}
        reflect={reflect}
        className={`h-full hover:shadow-[var(--glass-shadow-hover)] ${className}`.trim()}
        {...rest}
      >
        {children}
      </GlassPanel>
    </div>
  );
};

/* Effect 4: Magnetic Hover Button (subtle spring nudge toward cursor) */
export interface MagneticButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  strength?: number;
  variant?: 'primary' | 'glass' | 'danger';
  children: ReactNode;
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  strength = 0.22,
  variant = 'primary',
  className = '',
  children,
  ...rest
}) => {
  const { motion } = useData();
  const ref = useRef<HTMLButtonElement | null>(null);
  const rafRef = useRef(0);

  const onMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (motion.reduceMotion || e.pointerType !== 'mouse' || isTouchDevice()) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = Math.max(-8, Math.min(8, (e.clientX - (rect.left + rect.width / 2)) * strength));
    const dy = Math.max(-6, Math.min(6, (e.clientY - (rect.top + rect.height / 2)) * strength));
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      el.style.transition = 'transform 110ms ease-out, background-color 200ms ease, box-shadow 200ms ease';
      el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    });
  };

  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    el.style.transition = 'transform 460ms cubic-bezier(0.22, 1, 0.36, 1), background-color 200ms ease, box-shadow 200ms ease';
    el.style.transform = 'translate3d(0, 0, 0)';
  };

  useEffect(() => () => {
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
  }, []);

  const styles =
    variant === 'primary'
      ? 'bg-[#a78bfa] hover:bg-[#9575f5] text-white shadow-[0_12px_28px_-10px_rgba(167,139,250,0.65)] hover:shadow-[0_16px_36px_-10px_rgba(149,117,245,0.72)] border border-white/40'
      : variant === 'danger'
        ? 'bg-rose-500/90 text-white hover:bg-rose-600 shadow-[0_12px_26px_-10px_rgba(244,63,94,0.45)] border border-white/25'
        : 'bg-white/68 text-[#36254a] hover:bg-white/90 border border-white/90 shadow-[0_8px_22px_-12px_rgba(126,72,148,0.22)] backdrop-blur-xl';

  return (
    <button
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold cursor-pointer active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${styles} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
};

/* Effect 5: Animated Hospital Status Indicator Dot */
export const StatusIndicator: React.FC<{
  status: OperatingStatus;
  showLabel?: boolean;
  size?: 'sm' | 'md';
}> = ({ status, showLabel = true, size = 'sm' }) => {
  const palette =
    status === 'Operational'
      ? { dot: 'bg-emerald-500', halo: 'bg-emerald-400', text: 'text-emerald-700', bg: 'bg-emerald-500/10', label: 'Available' }
      : status === 'Temporarily Limited'
        ? { dot: 'bg-amber-500', halo: 'bg-amber-400', text: 'text-amber-700', bg: 'bg-amber-500/12', label: 'Limited' }
        : { dot: 'bg-red-500', halo: 'bg-red-400', text: 'text-red-700', bg: 'bg-red-500/12', label: 'Critical / Closed' };

  const dotSz = size === 'md' ? 'w-2.5 h-2.5' : 'w-2 h-2';

  if (!showLabel) {
    return (
      <span className="relative inline-flex items-center justify-center" title={status}>
        <span className={`absolute ${dotSz} rounded-full ${palette.halo} status-dot-halo`} />
        <span className={`relative ${dotSz} rounded-full ${palette.dot}`} />
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium ${palette.bg} ${palette.text}`}>
      <span className="relative inline-flex items-center justify-center">
        <span className={`absolute ${dotSz} rounded-full ${palette.halo} status-dot-halo`} />
        <span className={`relative ${dotSz} rounded-full ${palette.dot}`} />
      </span>
      {palette.label}
    </span>
  );
};
