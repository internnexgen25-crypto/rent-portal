"use client";

import React, { useEffect, useState } from "react";
import { TopServicesStripe } from "./ServicesMarquee";

const BG_SLIDES = [
  { src: "/slides/wave-blue.jpg", label: "Satin Horizon" },
  { src: "/slides/wave-orange.jpg", label: "Signal Wave" },
  { src: "/slides/slide-2.jpg", label: "Glass Ribbon" },
  { src: "/slides/slide-1.jpg", label: "Commercial Atrium" },
  { src: "/slides/slide-3.jpg", label: "Modern Campus" },
];

export function AuthPageShell({ children }: { children: React.ReactNode }) {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % BG_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between bg-[#F4F5F7]">
      {/* Multi-Background Cross-Fading Full-Bleed Layer */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {BG_SLIDES.map((slide, idx) => (
          <img
            key={slide.src}
            src={slide.src}
            alt=""
            className={`absolute inset-0 w-full h-full object-cover transition-all duration-1000 ease-in-out ${
              idx === activeIdx
                ? "opacity-100 scale-100"
                : "opacity-0 scale-105"
            }`}
          />
        ))}
        {/* Soft Diffusion Overlay for Crisp Contrast */}
        <div className="absolute inset-0 bg-gradient-to-br from-white/30 via-white/10 to-black/15 backdrop-blur-[1px]" />
      </div>

      {/* Top Continuously Moving Services Stripe */}
      <div className="relative z-10">
        <TopServicesStripe />
      </div>

      {/* Centered Card Stage */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        {children}
      </main>
    </div>
  );
}
