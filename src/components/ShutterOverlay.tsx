"use client";

import React from "react";
import { RentalPortalLogo } from "./DroxcareLogo";

export type ShutterPhase = "idle" | "closing" | "loading" | "opening";

interface ShutterOverlayProps {
  phase: ShutterPhase;
  statusText?: string;
}

export function ShutterOverlay({ phase, statusText }: ShutterOverlayProps) {
  if (phase === "idle") return null;

  const isVisible = phase === "closing" || phase === "loading";

  return (
    <div
      aria-live="polite"
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 transition-opacity duration-300 ${
        isVisible ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      }`}
      style={{
        background:
          "linear-gradient(135deg, rgba(248,250,252,0.96) 0%, rgba(255,255,255,0.97) 55%, rgba(255,243,236,0.97) 100%)",
      }}
    >
      <div
        className={`w-full max-w-sm rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_20px_60px_rgba(15,23,42,0.10)] px-8 py-8 text-center space-y-5 transition-transform duration-300 ${
          isVisible ? "scale-100 translate-y-0" : "scale-95 translate-y-2"
        }`}
      >
        <div className="flex justify-center">
          <RentalPortalLogo variant="light" size="lg" />
        </div>

        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F15A24]">
            Rental Portal
          </div>
          <p className="text-xs font-semibold text-[#52525B]">
            {statusText || "Preparing your workspace..."}
          </p>
        </div>

        <div className="h-1.5 w-full rounded-full bg-[#F3F4F6] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[#F15A24] animate-pulse mx-auto" />
        </div>
      </div>
    </div>
  );
}
