"use client";

import React from "react";
import { RefreshCw } from "lucide-react";

interface CaptchaBoxProps {
  svgDataUrl: string;
  answer: string;
  onChange: (value: string) => void;
  onRefresh: () => void;
}

export function CaptchaBox({
  svgDataUrl,
  answer,
  onChange,
  onRefresh,
}: CaptchaBoxProps) {
  return (
    <div className="rounded-xl bg-[#F8F9FB] border border-[#E5E7EB] p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-[#18181B]">
          Security CAPTCHA *
        </span>
        <button
          type="button"
          onClick={onRefresh}
          className="text-[11px] font-semibold text-[#F15A24] hover:underline inline-flex items-center gap-1"
        >
          <RefreshCw className="w-3 h-3" />
          Refresh
        </button>
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        {svgDataUrl ? (
          <img
            src={svgDataUrl}
            alt="Security CAPTCHA"
            className="h-11 w-[150px] rounded-lg border border-[#E5E7EB] object-contain bg-[#F3F4F6] shrink-0"
          />
        ) : (
          <div className="h-11 w-[150px] rounded-lg bg-[#F3F4F6] animate-pulse shrink-0" />
        )}
        <input
          required
          value={answer}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          placeholder="Enter CAPTCHA code"
          className="min-w-0 w-full flex-1 rounded-xl bg-white border border-[#D1D5DB] focus:border-[#FF5800] px-3 py-2 text-xs font-mono font-bold uppercase tracking-wider text-[#18181B] focus:outline-none"
        />
      </div>
    </div>
  );
}
