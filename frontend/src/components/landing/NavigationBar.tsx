import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Menu, X } from 'lucide-react';

const LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'About', href: '#about' },
  { label: 'Services', href: '#services' },
  { label: 'Technology', href: '#technology' },
  { label: 'Contact', href: '#contact' },
];

export const NavigationBar: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <header className="fixed top-0 inset-x-0 z-50 px-4 sm:px-8 pt-4">
      <div className="max-w-7xl mx-auto glass-crystal rounded-2xl px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <a href="#home" className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-[#a78bfa] text-white flex items-center justify-center shadow-[0_8px_20px_-6px_rgba(167,139,250,0.65)]">
            <Activity className="w-5 h-5" />
          </div>
          <div className="leading-tight">
            <span className="font-bold text-[#241931] tracking-tight text-base">MEDORA</span>
            <span className="hidden sm:block text-[10px] font-medium uppercase tracking-widest text-[#7a688d]">
              Healthcare Network
            </span>
          </div>
        </a>

        <nav className="hidden lg:flex items-center gap-1">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="px-3.5 py-1.5 rounded-xl text-sm font-medium text-[#564666] hover:text-[#241931] hover:bg-white/70 transition"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden sm:flex items-center gap-2.5">
          <Link
            to="/login"
            className="px-4 py-1.5 rounded-xl text-sm font-medium text-[#4a3a5c] hover:text-[#241931] hover:bg-white/70 transition"
          >
            Login
          </Link>
          <Link
            to="/command-centre"
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#a78bfa] text-white hover:bg-[#9575f5] shadow-[0_8px_22px_-6px_rgba(167,139,250,0.65)] transition"
          >
            Get Started
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="lg:hidden p-2 rounded-xl bg-white/70 text-[#241931] hover:bg-white cursor-pointer"
          aria-label="Toggle navigation"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {open && (
        <div className="lg:hidden max-w-7xl mx-auto mt-2 rounded-2xl border border-white/85 bg-white/85 backdrop-blur-2xl p-4 space-y-2 shadow-2xl">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="block px-4 py-2.5 rounded-xl text-sm font-medium text-[#3c2c4f] hover:bg-purple-50"
            >
              {l.label}
            </a>
          ))}
          <div className="pt-2 border-t border-purple-900/10 flex gap-2">
            <Link
              to="/login"
              onClick={() => setOpen(false)}
              className="flex-1 text-center py-2 rounded-xl text-sm font-medium text-[#3c2c4f] bg-white/80"
            >
              Login
            </Link>
            <Link
              to="/command-centre"
              onClick={() => setOpen(false)}
              className="flex-1 text-center py-2 rounded-xl text-sm font-semibold bg-[#a78bfa] text-white"
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
