"use client";

import React from "react";

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
  onClick?: () => void;
}

interface StageDonutChartProps {
  title: string;
  subtitle?: string;
  centerValue: string;
  centerLabel: string;
  segments: DonutSegment[];
}

export function StageDonutChart({
  title,
  subtitle,
  centerValue,
  centerLabel,
  segments,
}: StageDonutChartProps) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
      <div className="mb-4">
        <h3 className="text-sm font-extrabold text-[#18181B]">{title}</h3>
        {subtitle && (
          <p className="text-xs text-[#52525B] mt-0.5">{subtitle}</p>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6">
        {/* Clean Matte SVG Donut */}
        <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
          <svg
            viewBox="0 0 140 140"
            className="w-full h-full -rotate-90"
            role="img"
            aria-label={title}
          >
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#F3F4F6"
              strokeWidth="16"
            />
            {total > 0 &&
              segments.map((seg) => {
                if (seg.value <= 0) return null;
                const fraction = seg.value / total;
                const dashLength = fraction * circumference;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += dashLength;
                return (
                  <circle
                    key={seg.label}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={`${dashLength} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    className="transition-all duration-500"
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
            <span className="text-xl font-extrabold text-[#18181B] tabular-nums leading-none">
              {centerValue}
            </span>
            <span className="text-[10px] font-semibold text-[#52525B] mt-1 leading-tight">
              {centerLabel}
            </span>
          </div>
        </div>

        {/* Interactive Legend */}
        <div className="flex-1 w-full space-y-2">
          {segments.map((seg) => {
            const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
            const Wrapper = seg.onClick ? "button" : "div";
            return (
              <Wrapper
                key={seg.label}
                {...(seg.onClick
                  ? { type: "button" as const, onClick: seg.onClick }
                  : {})}
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                  seg.onClick
                    ? "hover:bg-[#F3F4F6] cursor-pointer text-left transition"
                    : ""
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="font-semibold text-[#18181B] truncate">
                    {seg.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="font-bold text-[#18181B]">{seg.value}</span>
                  <span className="text-[11px] font-mono text-[#52525B] w-9 text-right">
                    {pct}%
                  </span>
                </div>
              </Wrapper>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export interface RentComparisonItem {
  id: string;
  code: string;
  label: string;
  beforeRent: number;
  afterRent: number;
  isApproved: boolean;
}

interface BeforeAfterRentChartProps {
  title: string;
  subtitle?: string;
  items: RentComparisonItem[];
  afterLabel?: string;
  emptyText?: string;
}

export function BeforeAfterRentChart({
  title,
  subtitle,
  items,
  afterLabel = "After / Target Rent",
  emptyText = "No sites available yet for rent comparison.",
}: BeforeAfterRentChartProps) {
  const displayItems = items.slice(0, 6);
  const maxRent = displayItems.reduce(
    (m, item) => Math.max(m, item.beforeRent, item.afterRent),
    0
  );

  return (
    <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 flex flex-col justify-between">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-extrabold text-[#18181B]">{title}</h3>
          {subtitle && (
            <p className="text-xs text-[#52525B] mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-[#52525B]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#9CA3AF]" />
            Before Rent
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#18181B]">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F15A24]" />
            {afterLabel}
          </span>
        </div>
      </div>

      {displayItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] p-8 text-center text-xs text-[#52525B]">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-3">
          {displayItems.map((item) => {
            const beforePct =
              maxRent > 0 ? Math.max(6, (item.beforeRent / maxRent) * 100) : 0;
            const afterPct =
              maxRent > 0 ? Math.max(6, (item.afterRent / maxRent) * 100) : 0;
            const saved = Math.max(0, item.beforeRent - item.afterRent);
            const savedPct =
              item.beforeRent > 0
                ? Number(((saved / item.beforeRent) * 100).toFixed(1))
                : 0;

            return (
              <div
                key={item.id}
                className="rounded-xl bg-[#FAFAFB] border border-[#F3F4F6] p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-[#F15A24]">
                      {item.code}
                    </span>
                    <span className="font-semibold text-[#18181B] truncate">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {saved > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.isApproved
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-[#FFF4EE] text-[#C2410C]"
                        }`}
                      >
                        {item.isApproved ? "Saved" : "Target"} ₹
                        {saved.toLocaleString("en-IN")} ({savedPct}%)
                      </span>
                    )}
                  </div>
                </div>

                {/* Grouped Before / After Matte Bars */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[10px] font-semibold text-[#52525B] shrink-0">
                      Before
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-[#E5E7EB] overflow-hidden">
                      <div
                        style={{ width: `${beforePct}%` }}
                        className="h-full rounded-full bg-[#9CA3AF] transition-all duration-500"
                      />
                    </div>
                    <span className="w-20 text-right font-mono text-[11px] font-semibold text-[#52525B] tabular-nums shrink-0">
                      ₹{item.beforeRent.toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[10px] font-semibold text-[#18181B] shrink-0">
                      {item.isApproved ? "After" : "Target"}
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-[#E5E7EB] overflow-hidden">
                      <div
                        style={{ width: `${afterPct}%` }}
                        className={`h-full rounded-full transition-all duration-500 ${
                          item.isApproved ? "bg-[#059669]" : "bg-[#F15A24]"
                        }`}
                      />
                    </div>
                    <span className="w-20 text-right font-mono text-[11px] font-bold text-[#18181B] tabular-nums shrink-0">
                      ₹{item.afterRent.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface HorizontalBreakdownItem {
  label: string;
  value: number;
  formattedValue?: string;
  color: string;
}

export function HorizontalMetricChart({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle?: string;
  items: HorizontalBreakdownItem[];
}) {
  const maxVal = items.reduce((m, i) => Math.max(m, i.value), 0);

  return (
    <div className="rounded-2xl bg-white border border-[#E5E7EB] p-5 space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#18181B]">{title}</h3>
        {subtitle && (
          <p className="text-xs text-[#52525B] mt-0.5">{subtitle}</p>
        )}
      </div>

      <div className="space-y-3">
        {items.map((item) => {
          const widthPct =
            maxVal > 0 && item.value > 0
              ? Math.max(4, Math.round((item.value / maxVal) * 100))
              : 0;
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#18181B]">
                  {item.label}
                </span>
                <span className="font-mono font-bold text-[#18181B] tabular-nums">
                  {item.formattedValue ?? item.value}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#F3F4F6] overflow-hidden">
                <div
                  style={{ width: `${widthPct}%`, backgroundColor: item.color }}
                  className="h-full rounded-full transition-all duration-500"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
