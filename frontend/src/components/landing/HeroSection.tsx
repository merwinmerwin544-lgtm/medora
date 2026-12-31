import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { motion } from 'framer-motion';

export const HeroSection: React.FC = () => {
  return (
    <section
      id="home"
      className="relative z-10 min-h-screen flex flex-col justify-between px-4 sm:px-8 pt-28 pb-10 pointer-events-none"
    >
      <div className="max-w-7xl w-full mx-auto flex-1 flex items-start sm:items-center">
        <motion.div
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-lg pointer-events-auto glass-crystal rounded-[2rem] p-6 sm:p-8"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#a78bfa]/15 border border-[#a78bfa]/30 text-[11px] font-semibold tracking-wider uppercase text-[#6d4ed8] mb-5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#a78bfa] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#a78bfa]" />
            </span>
            Intelligent Healthcare Network
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[3.3rem] font-extrabold text-[#241931] leading-[1.06] tracking-tight">
            Emergency Care.
            <br />
            <span className="text-[#9575f5]">Reimagined.</span>
          </h1>

          <p className="mt-4 text-sm sm:text-base text-[#564666] leading-relaxed">
            Connecting intelligent healthcare technology with faster emergency response and accessible medical services.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/command-centre"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#a78bfa] hover:bg-[#9575f5] text-white font-semibold text-sm shadow-[0_12px_28px_-8px_rgba(167,139,250,0.65)] transition"
            >
              Explore Healthcare
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href="#about"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-white/75 hover:bg-white text-[#3c2c4f] border border-white/95 font-semibold text-sm backdrop-blur-md transition"
            >
              Discover More
            </a>
          </div>
        </motion.div>
      </div>

      <div className="max-w-7xl w-full mx-auto flex justify-center pointer-events-auto">
        <a
          href="#about"
          className="inline-flex flex-col items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#564666] hover:text-[#241931] transition"
        >
          Scroll to Enter Entrance
          <ChevronDown className="w-4 h-4 animate-bounce text-[#9575f5]" />
        </a>
      </div>
    </section>
  );
};
