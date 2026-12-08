"use client";

import React from "react";
import { TopServicesStripe, BottomServicesStripe } from "./ServicesMarquee";

export function AuthPageShell({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden flex flex-col justify-between"
      style={{
        background:
          "linear-gradient(135deg, #F8FAFC 0%, #FFFFFF 52%, #FFF3EC 100%)",
      }}
    >
      {/* Subtle Light Grid & Soft Drifting Pastel Accents */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(24,24,27,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(24,24,27,0.035) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div
        className="fixed -top-36 -left-32 w-[520px] h-[520px] rounded-full pointer-events-none animate-bg-drift"
        style={{
          background:
            "radial-gradient(circle, rgba(241,90,36,0.16) 0%, rgba(241,90,36,0.04) 55%, transparent 75%)",
        }}
      />
      <div
        className="fixed -bottom-40 -right-28 w-[560px] h-[560px] rounded-full pointer-events-none animate-bg-drift-reverse"
        style={{
          background:
            "radial-gradient(circle, rgba(241,90,36,0.12) 0%, rgba(251,146,60,0.04) 52%, transparent 75%)",
        }}
      />

      {/* Top Continuously Moving Services Stripe */}
      <div className="relative z-10">
        <TopServicesStripe />
      </div>

      {/* Centered Card Area */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        {children}
      </main>

      {/* Bottom Continuously Moving Services Stripe */}
      <div className="relative z-10">
        <BottomServicesStripe />
      </div>
    </div>
  );
}
