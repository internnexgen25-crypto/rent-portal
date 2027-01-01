"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  Flame,
  MailCheck,
  Plus,
  XCircle,
} from "lucide-react";
import { NegotiationCase, UserRole } from "@/types/portal";
import { extractLeaseDatesFromNotes } from "@/lib/leaseClassifier";
import {
  CaseSlaStatus,
  HeatTier,
  MonthlyCohortPoint,
  VendorSummaryRow,
} from "@/lib/sla";

export function AnimatedSavingNumber({
  value,
  prefix = "₹",
  suffix = "",
  className = "",
  replayKey = 0,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  replayKey?: number;
}) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const target = Math.max(0, Math.round(value || 0));
    const duration = 1150;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      // Smooth cubic ease-out rolling odometer count
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    setDisplay(0);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, replayKey]);

  return (
    <span key={`${value}-${replayKey}`} className={`animate-digit-rotate tabular-nums ${className}`}>
      {prefix}
      {display.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  displayValue?: string;
  color: string;
  onClick?: () => void;
}

interface MiniRingLegend {
  label: string;
  color: string;
}

interface MiniRingKpiCardProps {
  metric: string;
  title: string;
  subtitle?: string;
  ringValue: string;
  ringPercent: number;
  ringColor?: string;
  ringTrackColor?: string;
  segments?: { value: number; color: string }[];
  legends: MiniRingLegend[];
  onAddClick?: () => void;
}

export function MiniRingKpiCard({
  metric,
  title,
  subtitle,
  ringValue,
  ringPercent,
  ringColor = "#FF5800",
  ringTrackColor = "#FFAC80",
  segments,
  legends,
  onAddClick,
}: MiniRingKpiCardProps) {
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, ringPercent));

  let segOffset = 0;
  const totalSeg = segments
    ? segments.reduce((s, x) => s + Math.max(0, x.value), 0)
    : 0;

  return (
    <div className="h-full rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-4 flex flex-col justify-between portal-card-hover hover:border-[#FF5800]/35">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-xl font-extrabold text-[#121214] tabular-nums tracking-tight">
              {metric}
            </span>
            <span className="text-xs font-bold text-[#424242]">{title}</span>
          </div>
          {subtitle && (
            <div className="text-[11px] font-semibold text-[#FF5800] mt-0.5">
              {subtitle}
            </div>
          )}
        </div>

        {/* Mini SVG Ring */}
        <div className="relative w-14 h-14 shrink-0 flex items-center justify-center animate-donut-pop">
          <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
            <circle
              cx="32"
              cy="32"
              r={radius}
              fill="none"
              stroke={segments ? "#F4F5F7" : ringTrackColor}
              strokeOpacity={segments ? 1 : 0.35}
              strokeWidth="6"
            />
            {segments && totalSeg > 0 ? (
              segments.map((seg, i) => {
                if (seg.value <= 0) return null;
                const dash = (seg.value / totalSeg) * circumference;
                const offset = -segOffset;
                segOffset += dash;
                return (
                  <circle
                    key={i}
                    cx="32"
                    cy="32"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="6"
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                    className="transition-all duration-700"
                  />
                );
              })
            ) : (
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
                className="transition-all duration-700"
              />
            )}
          </svg>
          {ringValue && (
            <span className="absolute text-[11px] font-extrabold text-[#121214] tabular-nums">
              {ringValue}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 pt-2 flex items-end justify-between gap-2">
        <div className="space-y-1">
          {legends.map((l) => (
            <div
              key={l.label}
              className="flex items-center gap-1.5 text-[10px] font-semibold text-[#424242]"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: l.color }}
              />
              <span className="truncate">{l.label}</span>
            </div>
          ))}
        </div>

        {onAddClick && (
          <button
            type="button"
            onClick={onAddClick}
            className="w-6 h-6 rounded-md hover:bg-[#F4F5F7] text-[#FF5800] flex items-center justify-center transition shrink-0"
            title="Inspect details"
          >
            <Plus className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function SignalActionKpiCard({
  eyebrow,
  amount,
  unit,
  ctaLabel,
  onClick,
  tone = "orange",
}: {
  eyebrow: string;
  amount: string;
  unit?: string;
  ctaLabel: string;
  onClick: () => void;
  tone?: "orange" | "ink";
}) {
  const isOrange = tone === "orange";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-full w-full text-left rounded-xl p-4 flex flex-col justify-between transition-all shadow-sm group portal-card-hover ${
        isOrange
          ? "bg-gradient-to-br from-[#FF5800] to-[#E04E00] text-white"
          : "bg-gradient-to-br from-[#121214] to-[#231F25] text-white"
      }`}
    >
      <div className="text-xs font-medium leading-snug text-white/95">
        {eyebrow}
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-2">
        <div>
          <span className="text-2xl font-extrabold tabular-nums tracking-tight">
            {amount}
          </span>
          {unit && (
            <span className="text-[11px] font-medium text-white/85 ml-1">
              {unit}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white/95 group-hover:translate-x-0.5 transition-transform shrink-0">
          {ctaLabel}
          <ArrowRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </button>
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

export function VerticalRentColumnChart({
  title,
  items,
  badgeText,
  emptyText = "Add stores to view rent comparison columns.",
}: {
  title: string;
  items: RentComparisonItem[];
  badgeText?: string;
  emptyText?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const display = items.slice(0, 12);
  const maxVal = Math.max(
    10000,
    ...display.map((d) => Math.max(d.beforeRent, d.afterRent))
  );
  const step = Math.ceil(maxVal / 4 / 5000) * 5000 || 25000;
  const chartMax = step * 4;
  const yTicks = [4, 3, 2, 1, 0].map((i) => i * step);

  return (
    <div className="h-full rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between portal-card-hover">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-5 flex-wrap">
          <h3 className="text-sm font-extrabold text-[#121214]">{title}</h3>
          <div className="flex items-center gap-4 text-[11px] font-semibold text-[#424242]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5800]" />
              Before Rent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FFAC80]" />
              After / Target
            </span>
          </div>
        </div>
        {badgeText && (
          <span className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FA] px-2.5 py-1 text-[11px] font-semibold text-[#424242]">
            {badgeText}
          </span>
        )}
      </div>

      {display.length === 0 ? (
        <div className="flex-1 min-h-[210px] rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8F9FA] flex items-center justify-center text-xs text-[#424242] p-6">
          {emptyText}
        </div>
      ) : (
        <div className="relative flex-1 min-h-[220px] flex pt-2">
          {/* Y-Axis Labels */}
          <div className="flex flex-col justify-between pr-3 pb-6 text-[10px] font-mono text-[#424242]/75 text-right select-none">
            {yTicks.map((t) => (
              <span key={t}>
                {t >= 1000 ? `${Math.round(t / 1000)}k` : t}
              </span>
            ))}
          </div>

          {/* Plot Canvas */}
          <div className="flex-1 relative flex flex-col justify-between">
            {/* Gridlines */}
            <div className="absolute inset-x-0 top-1.5 bottom-6 flex flex-col justify-between pointer-events-none">
              {yTicks.map((t) => (
                <div key={t} className="w-full border-t border-[#F4F5F7]" />
              ))}
            </div>

            {/* Grouped Vertical Bars */}
            <div className="relative z-10 flex-1 flex items-end justify-around gap-2 pb-1 px-1">
              {display.map((item, idx) => {
                const beforeH = Math.max(
                  6,
                  Math.round((item.beforeRent / chartMax) * 100)
                );
                const afterH = Math.max(
                  6,
                  Math.round((item.afterRent / chartMax) * 100)
                );
                const isHovered = hoveredIdx === idx;
                return (
                  <div
                    key={item.id}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="relative flex-1 max-w-[54px] h-full flex flex-col justify-end items-center group"
                  >
                    {isHovered && (
                      <div className="absolute -top-2 z-20 -translate-y-full rounded-lg bg-[#121214] text-white px-2.5 py-1.5 text-[10px] shadow-lg whitespace-nowrap pointer-events-none">
                        <div className="font-bold text-[#FFAC80]">
                          {item.code}
                        </div>
                        <div>Before: ₹{item.beforeRent.toLocaleString("en-IN")}</div>
                        <div>
                          {item.isApproved ? "After" : "Target"}: ₹
                          {item.afterRent.toLocaleString("en-IN")}
                        </div>
                        {item.beforeRent > item.afterRent && (
                          <div className="text-emerald-400 font-bold">
                            Save: ₹
                            {(item.beforeRent - item.afterRent).toLocaleString("en-IN")}
                            /mo (
                            {Math.round(
                              ((item.beforeRent - item.afterRent) / item.beforeRent) *
                                100
                            )}
                            %)
                          </div>
                        )}
                      </div>
                    )}

                    <div className="w-full h-[170px] flex items-end justify-center gap-1">
                      <div
                        style={{
                          height: `${beforeH}%`,
                          animationDelay: `${idx * 45}ms`,
                        }}
                        className="w-2.5 sm:w-3 rounded-t-full bg-[#FF5800] transition-all duration-300 group-hover:bg-[#E04E00] animate-bar-rise"
                      />
                      <div
                        style={{
                          height: `${afterH}%`,
                          animationDelay: `${idx * 45 + 90}ms`,
                        }}
                        className={`w-2.5 sm:w-3 rounded-t-full transition-all duration-300 animate-bar-rise ${
                          item.isApproved ? "bg-[#121214]" : "bg-[#FFAC80]"
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* X-Axis Store Codes */}
            <div className="flex items-center justify-around gap-2 pt-1 border-t border-[#E5E7EB]">
              {display.map((item) => (
                <span
                  key={item.id}
                  className="flex-1 text-center text-[10px] font-mono font-semibold text-[#424242] truncate max-w-[54px]"
                  title={item.label}
                >
                  {item.code.slice(-6)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export interface TrendPoint {
  label: string;
  value: number;
  formatted: string;
}

export function SavingsTrendAreaChart({
  title,
  badgeText,
  points,
}: {
  title: string;
  badgeText?: string;
  points: TrendPoint[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const safePoints =
    points.length >= 2
      ? points
      : [
          { label: "Start", value: 0, formatted: "₹0" },
          ...(points.length === 1
            ? points
            : [{ label: "Current", value: 0, formatted: "₹0" }]),
        ];

  const maxVal = Math.max(1, ...safePoints.map((p) => p.value));
  const width = 420;
  const height = 165;
  const padX = 16;
  const padTop = 22;
  const padBot = 14;

  const coords = safePoints.map((p, i) => {
    const x =
      padX + (i / Math.max(1, safePoints.length - 1)) * (width - padX * 2);
    const y =
      height -
      padBot -
      (p.value / maxVal) * (height - padTop - padBot);
    return { x, y, ...p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`)
    .join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${
    height - padBot
  } L ${coords[0].x} ${height - padBot} Z`;

  const peak = coords.reduce(
    (best, c) => (c.value >= best.value ? c : best),
    coords[0]
  );

  return (
    <div className="h-full rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between portal-card-hover">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-extrabold text-[#121214]">{title}</h3>
        {badgeText && (
          <span className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FA] px-2.5 py-1 text-[11px] font-semibold text-[#424242]">
            {badgeText}
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-[195px] flex flex-col justify-between">
        {hoveredIdx !== null && coords[hoveredIdx] && (
          <div className="absolute top-1 right-2 z-20 rounded-lg bg-[#121214] text-white px-2.5 py-1 text-[10px] font-bold shadow-md pointer-events-none">
            <span className="text-[#FFAC80] font-mono mr-1.5">
              {coords[hoveredIdx].label}:
            </span>
            <span>{coords[hoveredIdx].formatted}</span>
          </div>
        )}
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[175px] overflow-visible"
        >
          <defs>
            <linearGradient id="portalAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF5800" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#FFAC80" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0.2, 0.5, 0.8].map((r) => (
            <line
              key={r}
              x1={padX}
              x2={width - padX}
              y1={height * r}
              y2={height * r}
              stroke="#F4F5F7"
              strokeWidth="1"
            />
          ))}

          {hoveredIdx !== null && coords[hoveredIdx] && (
            <line
              x1={coords[hoveredIdx].x}
              x2={coords[hoveredIdx].x}
              y1={padTop - 4}
              y2={height - padBot}
              stroke="#FFAC80"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          <path d={areaPath} fill="url(#portalAreaGrad)" />
          <path
            d={linePath}
            fill="none"
            stroke="#FF5800"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1000}
            className="animate-line-draw"
          />

          {coords.map((c, idx) => (
            <g
              key={idx}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <circle cx={c.x} cy={c.y} r={12} fill="transparent" />
              <circle
                cx={c.x}
                cy={c.y}
                r={hoveredIdx === idx ? 6 : c === peak ? 4.5 : 3.2}
                fill={
                  hoveredIdx === idx
                    ? "#FF5800"
                    : c === peak
                    ? "#121214"
                    : "#FF5800"
                }
                stroke="#FFFFFF"
                strokeWidth="1.5"
                className="transition-all duration-200"
              />
            </g>
          ))}
        </svg>

        {/* Peak Callout Pill */}
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#424242] border-t border-[#E5E7EB] pt-2">
          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar">
            {safePoints.map((p, i) => (
              <span
                key={i}
                className="shrink-0"
                title={`${p.label}: ${p.formatted}`}
              >
                {p.label}
              </span>
            ))}
          </div>
          <span className="rounded bg-[#121214] text-[#FFAC80] px-2 py-0.5 font-bold shrink-0">
            Peak: {peak.formatted}
          </span>
        </div>
      </div>
    </div>
  );
}

interface StageDonutChartProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  centerValue: string;
  centerLabel: string;
  segments: DonutSegment[];
}

export function StageDonutChart({
  title,
  subtitle,
  badgeText,
  centerValue,
  centerLabel,
  segments,
}: StageDonutChartProps) {
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;
  const hoveredSeg = hoveredLabel
    ? segments.find((s) => s.label === hoveredLabel)
    : undefined;

  return (
    <div className="h-full rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_2px_10px_rgba(18,18,20,0.04)] p-5 flex flex-col overflow-hidden portal-card-hover">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-[#121214]">{title}</h3>
          {subtitle && (
            <p className="text-[11px] text-[#52525B] mt-0.5 leading-snug">{subtitle}</p>
          )}
        </div>
        {badgeText && (
          <span className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FA] px-2.5 py-1 text-[10.5px] font-bold text-[#424242] shrink-0">
            {badgeText}
          </span>
        )}
      </div>

      <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-3.5 min-w-0">
        <div className="relative w-28 h-28 sm:w-32 sm:h-32 shrink-0 flex items-center justify-center animate-donut-pop">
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
              stroke="#F4F5F7"
              strokeWidth="17"
            />
            {total > 0 &&
              segments.map((seg) => {
                if (seg.value <= 0) return null;
                const fraction = seg.value / total;
                const dashLength = fraction * circumference;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += dashLength;
                const isActive = hoveredLabel === seg.label;
                return (
                  <circle
                    key={seg.label}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isActive ? "21" : "17"}
                    strokeOpacity={hoveredLabel && !isActive ? 0.45 : 1}
                    strokeDasharray={`${dashLength} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    onMouseEnter={() => setHoveredLabel(seg.label)}
                    onMouseLeave={() => setHoveredLabel(null)}
                    onClick={seg.onClick}
                    className={`transition-all duration-300 ${
                      seg.onClick ? "cursor-pointer" : ""
                    }`}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
            <span className="text-sm sm:text-[15px] font-extrabold text-[#121214] tabular-nums leading-tight">
              {hoveredSeg && total > 0
                ? `${Math.round((hoveredSeg.value / total) * 100)}%`
                : centerValue}
            </span>
            <span className="text-[9.5px] font-semibold text-[#52525B] mt-1 leading-tight line-clamp-2 max-w-[84px]">
              {hoveredSeg ? hoveredSeg.label : centerLabel}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full sm:w-auto min-w-0 space-y-1.5">
          {segments.map((seg) => {
            const Wrapper = seg.onClick ? "button" : "div";
            const pctShare =
              total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
            return (
              <Wrapper
                key={seg.label}
                {...(seg.onClick
                  ? { type: "button" as const, onClick: seg.onClick }
                  : {})}
                onMouseEnter={() => setHoveredLabel(seg.label)}
                onMouseLeave={() => setHoveredLabel(null)}
                className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11.5px] transition ${
                  hoveredLabel === seg.label ? "bg-[#F4F5F7]" : ""
                } ${seg.onClick ? "hover:bg-[#F4F5F7] cursor-pointer text-left" : ""}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="font-semibold text-[#424242] leading-tight">
                    {seg.label}
                  </span>
                </div>
                <span className="font-bold text-[#121214] tabular-nums shrink-0 whitespace-nowrap">
                  {seg.displayValue ?? seg.value}{" "}
                  <span className="text-[10px] font-mono text-[#52525B]">
                    ({pctShare}%)
                  </span>
                </span>
              </Wrapper>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* Kept for backwards-compatible horizontal bar breakdowns where needed */
export function HorizontalMetricChart({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle?: string;
  items: {
    label: string;
    value: number;
    formattedValue?: string;
    color: string;
  }[];
}) {
  const maxVal = items.reduce((m, i) => Math.max(m, i.value), 0);

  return (
    <div className="h-full rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between space-y-4">
      <div>
        <h3 className="text-sm font-extrabold text-[#121214]">{title}</h3>
        {subtitle && (
          <p className="text-xs text-[#424242] mt-0.5">{subtitle}</p>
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
                <span className="font-semibold text-[#121214]">
                  {item.label}
                </span>
                <span className="font-mono font-bold text-[#121214] tabular-nums">
                  {item.formattedValue ?? item.value}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#F4F5F7] overflow-hidden">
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

/* Client Zomato-Style Live Order Tracker (Strictly External Client Milestones) */
const CLIENT_MILESTONES = [
  { key: "given", title: "Site Given", sub: "Received on Portal" },
  { key: "negotiating", title: "Negotiation Started", sub: "Under Discussion" },
  { key: "approved", title: "Rent Approved", sub: "Final Terms Ready" },
  { key: "agreement", title: "Agreement Draft & Approved", sub: "Client Sign-Off" },
  { key: "billing", title: "Billing Issued", sub: "6-Mo Saving + ₹1,800" },
] as const;

function getMilestoneIndex(c: NegotiationCase): number {
  const isAgApproved =
    c.agreementStatus === "CLIENT_APPROVED" ||
    c.agreementStatus === "FINAL_DOCUMENT_CREATED" ||
    c.agreementStatus === "PENDING_EXECUTION" ||
    c.agreementStatus === "APPROVED_SENT" ||
    c.agreementStatus === "EXECUTED";
  if (c.billId || (isAgApproved && c.stage === "APPROVED")) return 4;
  if (
    c.agreementStatus === "SENT_TO_CLIENT" ||
    c.agreementStatus === "UNDER_CLIENT_REVIEW" ||
    c.agreementStatus === "REVISION_REQUESTED" ||
    isAgApproved
  ) {
    return 3;
  }
  if (c.stage === "APPROVED" || c.stage === "REJECTED") return 2;
  // Once assigned/in discussion, show Negotiation Started!
  return 1;
}

export function ZomatoSiteTracker({
  siteCase: c,
  onReviewAgreement,
  compact = false,
  role,
}: {
  siteCase: NegotiationCase;
  onReviewAgreement?: (c: NegotiationCase) => void;
  compact?: boolean;
  role?: UserRole;
}) {
  const isVendorView = role === "VENDOR";
  const isRejected = c.stage === "REJECTED";
  const isApproved = c.stage === "APPROVED";
  const isExec =
    c.agreementStatus === "EXECUTED" ||
    c.agreementStatus === "APPROVED_SENT" ||
    c.agreementStatus === "CLIENT_APPROVED";
  const draftReady =
    c.agreementStatus === "SENT_TO_CLIENT" ||
    c.agreementStatus === "UNDER_CLIENT_REVIEW" ||
    c.agreementStatus === "REVISION_REQUESTED";

  const activeIdx = getMilestoneIndex(c);
  const revisedRent = isApproved
    ? c.agreedRent ?? c.currentRent
    : c.agreedRent && c.agreedRent < c.currentRent
    ? c.agreedRent
    : c.targetRent;
  const monthlySaving = Math.max(0, c.currentRent - revisedRent);
  const effectiveFrom =
    c.revisedRentEffectiveDate ||
    c.agreementEffectiveDate ||
    (isApproved ? "Immediate" : "Upon Approval");
  const leaseMonths = c.leaseTermMonths || 36;
  const remMonths = c.savings?.remainingLeaseMonths ?? leaseMonths;
  const remTotalSaving = isApproved
    ? c.savings?.remainingLeaseSavings ?? monthlySaving * remMonths
    : c.savings?.projectedRemainingLeaseSavings ?? monthlySaving * remMonths;
  const estBill = isVendorView
    ? monthlySaving * 3
    : monthlySaving * 6 + (isApproved ? 1800 : 0);

  return (
    <div
      className={`rounded-2xl bg-[#F8F9FA] border border-[#E5E7EB] transition-all duration-200 hover:shadow-sm ${
        compact ? "p-3.5 space-y-2.5" : "p-4 space-y-3.5"
      }`}
    >
      {/* Top Bar: Lease Duration, Months Left, Effective Month & Lease-Left Total */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-0.5 font-bold text-[#121214]">
            Lease: {leaseMonths}m ({remMonths}m Left)
          </span>
          <span className="rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-0.5 font-bold text-[#FF5800]">
            Revised Rent From: {isApproved ? effectiveFrom : "Upon Approval"}
          </span>
          {isRejected ? (
            <span className="rounded-lg bg-red-50 border border-red-200 px-2.5 py-0.5 font-bold text-red-700">
              Rejected — No Saving
            </span>
          ) : isApproved && revisedRent > c.currentRent ? (
            <span className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-bold text-amber-800 tabular-nums">
              Renewed: +
              {Number(
                (((revisedRent - c.currentRent) / Math.max(1, c.currentRent)) * 100).toFixed(1)
              )}
              % (+₹{(revisedRent - c.currentRent).toLocaleString("en-IN")}/mo)
            </span>
          ) : isApproved && revisedRent === c.currentRent ? (
            <span className="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-0.5 font-bold text-blue-800">
              Flat Renewal: 0% Hike (Same Rent)
            </span>
          ) : (
            <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 font-bold text-emerald-800 tabular-nums">
              {isApproved ? "Lease-Left Saving" : "Proj. Lease Saving"}: ₹
              {remTotalSaving.toLocaleString("en-IN")} ({remMonths}m × ₹
              {monthlySaving.toLocaleString("en-IN")}/mo • ₹
              {(monthlySaving * 12).toLocaleString("en-IN")}/yr)
            </span>
          )}
          <span className="rounded-lg bg-white border border-[#E5E7EB] px-2.5 py-0.5 font-semibold text-[#424242]">
            Portal Assigned: {shortDate(c.portalAssignedAt || c.createdAt) || "Recent"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {draftReady && onReviewAgreement && (
            <button
              type="button"
              onClick={() => onReviewAgreement(c)}
              className="rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white px-2.5 py-1 text-[10.5px] font-bold transition"
            >
              Review &amp; Approve Draft →
            </button>
          )}
          {isApproved && monthlySaving > 0 && (
            <span className="font-bold text-emerald-700 tabular-nums">
              {isVendorView
                ? `Vendor Payout: ₹${estBill.toLocaleString("en-IN")} (3m saved rent)`
                : `Billing Basis: ₹${estBill.toLocaleString("en-IN")} (6m + ₹1,800)`}
            </span>
          )}
        </div>
      </div>

      {/* Zomato-Style 5-Node Horizontal Stepper */}
      <div className="relative pt-1">
        <div className="grid grid-cols-5 gap-1.5 items-start">
          {CLIENT_MILESTONES.map((step, idx) => {
            const stoppedRejected = isRejected && idx === 2;
            const pastRejected = isRejected && idx > 2;
            const completed =
              !isRejected &&
              (idx < activeIdx ||
                (idx === 4 && (Boolean(c.billId) || (isExec && isApproved))) ||
                (idx === 3 && isExec) ||
                (idx === 2 && isApproved));
            const current =
              !isRejected && !completed && idx === activeIdx;

            const circleCls = stoppedRejected
              ? "bg-red-600 text-white ring-4 ring-red-100"
              : completed
              ? "bg-emerald-600 text-white"
              : current
              ? "bg-[#FF5800] text-white ring-4 ring-orange-100"
              : pastRejected
              ? "bg-gray-200 text-gray-400"
              : "bg-white border-2 border-gray-300 text-gray-400";

            const barCls =
              idx === 0
                ? ""
                : stoppedRejected
                ? "bg-red-400"
                : !isRejected && idx <= activeIdx
                ? completed
                  ? "bg-emerald-500"
                  : "bg-[#FF5800]"
                : "bg-gray-200";

            const subLabel =
              idx === 0
                ? shortDate(c.portalAssignedAt || c.createdAt) || step.sub
                : idx === 1
                ? !isRejected && activeIdx === 1
                  ? "Negotiating Now"
                  : "Completed"
                : idx === 2
                ? stoppedRejected
                  ? "Declined"
                  : isApproved
                  ? monthlySaving > 0
                    ? `Saved ₹${monthlySaving.toLocaleString("en-IN")}/mo`
                    : revisedRent > c.currentRent
                    ? `+${Number((((revisedRent - c.currentRent) / Math.max(1, c.currentRent)) * 100).toFixed(1))}% Renewal`
                    : "Flat Renewal"
                  : monthlySaving > 0
                  ? `Proj. ₹${monthlySaving.toLocaleString("en-IN")}/mo`
                  : "Pending"
                : idx === 3
                ? isExec
                  ? "Approved"
                  : draftReady
                  ? "Action Needed"
                  : "After Approval"
                : c.billId
                ? isVendorView ? "Payout Ready" : "Invoice Issued"
                : isExec && isApproved
                ? monthlySaving > 0
                  ? isVendorView ? "Ready (3×m)" : "Ready (6×m)"
                  : c.renewalChargeApplicable
                  ? "Renewal Billing"
                  : "No Savings Fee"
                : "After Agreement";

            return (
              <div key={step.key} className="relative flex flex-col items-center text-center">
                {/* Connecting line behind icon */}
                {idx > 0 && (
                  <div
                    className={`hidden sm:block absolute top-3 -left-1/2 w-full h-0.5 ${barCls}`}
                    style={{ zIndex: 0 }}
                  />
                )}
                <div
                  className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-extrabold transition ${circleCls}`}
                >
                  {stoppedRejected ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    idx + 1
                  )}
                </div>
                <div
                  className={`mt-1.5 text-[10px] font-bold leading-tight ${
                    stoppedRejected
                      ? "text-red-700"
                      : completed || current
                      ? "text-[#121214]"
                      : "text-gray-400"
                  }`}
                >
                  {stoppedRejected ? "Rejected" : step.title}
                </div>
                <div className="text-[9px] font-medium text-[#52525B] mt-0.5 leading-tight">
                  {subLabel}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function shortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function fullLeaseDate(iso?: string): string {
  if (!iso) return "";
  const trimmed = iso.trim();
  if (!trimmed) return "";
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getLeaseDateRangeLabel(c: NegotiationCase): string {
  const fromNotes = extractLeaseDatesFromNotes(c.notes);
  const startRaw = fromNotes.start || c.liveDate;
  const endRaw = c.leaseEndDate || fromNotes.end;
  const startStr = fullLeaseDate(startRaw);
  const endStr = fullLeaseDate(endRaw);
  if (startStr && endStr) return `Lease: ${startStr} → ${endStr}`;
  if (startStr) return `Lease Start: ${startStr}`;
  if (endStr) return `Lease End: ${endStr}`;
  return `${c.leaseTermMonths || 24} mo lease`;
}

export function ClientStatusTimelineChart({
  cases,
  onSelectAgreement,
}: {
  cases: NegotiationCase[];
  onSelectAgreement?: (c: NegotiationCase) => void;
}) {
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  const allEvents = cases
    .flatMap((c) =>
      (c.auditTrail || []).map((a) => ({
        id: a.id,
        timestamp: a.timestamp,
        propertyCode: c.propertyCode,
        clientName: c.clientName,
        caseTrack: c.caseTrack,
        action: a.action,
        detail: a.detail,
      }))
    )
    .sort(
      (a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

  // Build daily timeline buckets sorted ascending for SVG time graph
  const dayBucketsMap = new Map<
    string,
    { label: string; negCount: number; renCount: number; total: number }
  >();
  [...allEvents]
    .sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    )
    .forEach((ev) => {
      const lbl = shortDate(ev.timestamp) || "Recent";
      const cur = dayBucketsMap.get(lbl) || {
        label: lbl,
        negCount: 0,
        renCount: 0,
        total: 0,
      };
      if (ev.caseTrack === "LEASE_RENEWAL") cur.renCount += 1;
      else cur.negCount += 1;
      cur.total += 1;
      dayBucketsMap.set(lbl, cur);
    });

  const dayBuckets = Array.from(dayBucketsMap.values()).slice(-7);
  const maxDayTotal = Math.max(1, ...dayBuckets.map((d) => d.total));

  return (
    <div className="rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-[#121214]">
            Live Status &amp; Time Progression Graph
          </h3>
          <p className="text-[11px] text-[#424242] mt-0.5">
            Track real-time milestones across Rent Negotiation and Lease Renewal stores
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF3ED] border border-[#FFAC80] text-[#C2410C] px-2.5 py-1">
            <span className="w-2 h-2 rounded-full bg-[#FF5800]" />
            Rent Negotiation
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF6FF] border border-[#93C5FD] text-[#1D4ED8] px-2.5 py-1">
            <span className="w-2 h-2 rounded-full bg-[#2563EB]" />
            Lease Renewal
          </span>
        </div>
      </div>

      {cases.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8F9FA] p-6 text-center text-xs text-[#424242]">
          Submit a store to see live milestone dates and time progression here.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* Left 7 Cols: Per-Store 5-Step Time Progression Bars */}
          <div className="xl:col-span-7 space-y-2.5 max-h-[430px] overflow-y-auto pr-1">
            {cases.map((c) => {
              const isRenewal = c.caseTrack === "LEASE_RENEWAL";
              const accentHex = isRenewal ? "#2563EB" : "#FF5800";
              const softBg = isRenewal ? "bg-[#EFF6FF]" : "bg-[#FFF3ED]";
              const textColor = isRenewal ? "text-[#1D4ED8]" : "text-[#C2410C]";
              const borderAccent = isRenewal
                ? "border-l-[#2563EB]"
                : "border-l-[#FF5800]";
              const activeStep = getMilestoneIndex(c);
              const isRejected = c.stage === "REJECTED";
              const leaseRange = getLeaseDateRangeLabel(c);

              return (
                <div
                  key={c.id}
                  className={`rounded-xl bg-white border border-[#E5E7EB] border-l-4 ${borderAccent} p-3.5 space-y-2.5`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-mono text-[10px] font-extrabold px-2 py-0.5 rounded ${softBg} ${textColor}`}
                      >
                        {c.propertyCode}
                      </span>
                      <span className="text-xs font-bold text-[#121214] truncate">
                        {c.clientName}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${softBg} ${textColor}`}
                      >
                        {isRenewal ? "Lease Renewal" : "Rent Negotiation"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[10px] font-semibold text-[#424242]">
                      <span
                        className="inline-flex items-center gap-1"
                        title={`Last portal update: ${shortDate(
                          c.auditTrail?.[0]?.timestamp || c.updatedAt || c.createdAt
                        )}`}
                      >
                        <Calendar className="w-3 h-3" />
                        {leaseRange}
                      </span>
                      {c.billId && (
                        <a
                          href={`/api/bills/${c.billId}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-md bg-emerald-600 text-white px-2 py-0.5 font-bold hover:bg-emerald-700 transition"
                        >
                          Invoice PDF
                        </a>
                      )}
                    </div>
                  </div>

                  <ZomatoSiteTracker
                    siteCase={c}
                    onReviewAgreement={onSelectAgreement}
                    compact
                  />
                </div>
              );
            })}
          </div>

          {/* Right 5 Cols: Daily Timeline Bar Chart + Chronological Feed */}
          <div className="xl:col-span-5 flex flex-col justify-between gap-3">
            {/* Time Activity Mini Graph */}
            <div className="rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-[#121214]">
                  Updates Over Time
                </span>
                <span className="text-[10px] font-semibold text-[#424242]">
                  {allEvents.length} recorded events
                </span>
              </div>

              {dayBuckets.length === 0 ? (
                <div className="h-[88px] flex items-center justify-center text-[11px] text-[#424242]">
                  No timestamped updates yet.
                </div>
              ) : (
                <div className="h-[96px] flex items-end justify-around gap-2 pt-4">
                  {dayBuckets.map((d) => {
                    const negH = Math.round((d.negCount / maxDayTotal) * 62);
                    const renH = Math.round((d.renCount / maxDayTotal) * 62);
                    return (
                      <div
                        key={d.label}
                        onMouseEnter={() => setHoveredDay(d.label)}
                        onMouseLeave={() => setHoveredDay(null)}
                        className="relative flex-1 flex flex-col items-center gap-1"
                      >
                        {hoveredDay === d.label && (
                          <div className="absolute -top-6 z-10 rounded bg-[#121214] text-white px-2 py-0.5 text-[9px] font-bold whitespace-nowrap shadow">
                            {d.label}: {d.negCount} Neg / {d.renCount} Ren
                          </div>
                        )}
                        <div className="w-full max-w-[26px] flex flex-col justify-end h-[64px] gap-0.5">
                          {d.renCount > 0 && (
                            <div
                              style={{ height: `${Math.max(6, renH)}px` }}
                              className="w-full rounded-t bg-[#2563EB]"
                            />
                          )}
                          {d.negCount > 0 && (
                            <div
                              style={{ height: `${Math.max(6, negH)}px` }}
                              className={`w-full bg-[#FF5800] ${
                                d.renCount === 0 ? "rounded-t" : "rounded-b"
                              }`}
                            />
                          )}
                        </div>
                        <span className="text-[9px] font-mono font-semibold text-[#424242]">
                          {d.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Status History Feed */}
            <div className="flex-1 rounded-xl bg-white border border-[#E5E7EB] p-3.5 space-y-2 max-h-[250px] overflow-y-auto">
              <div className="text-[11px] font-extrabold text-[#121214] flex items-center justify-between">
                <span>Recent Status Log Feed</span>
                <FileCheck2 className="w-3.5 h-3.5 text-[#FF5800]" />
              </div>
              {allEvents.slice(0, 6).map((ev) => {
                const isRen = ev.caseTrack === "LEASE_RENEWAL";
                return (
                  <div
                    key={ev.id}
                    className="flex items-start gap-2.5 text-[11px] border-t border-[#F4F5F7] pt-2"
                  >
                    <span
                      className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                      style={{ backgroundColor: isRen ? "#2563EB" : "#FF5800" }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#121214]">
                          {ev.propertyCode} • {ev.action.replace(/_/g, " ")}
                        </span>
                        <span className="text-[9.5px] font-mono text-gray-400 shrink-0">
                          {shortDate(ev.timestamp)}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-[#424242] line-clamp-2 mt-0.5">
                        {ev.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* Monthly Total Sites vs Completed Sites Chart (Highlights This Month) */
export function MonthlySitesCompletionChart({
  title = "This Month & Monthly Total vs Completed Sites",
  cohorts,
}: {
  title?: string;
  cohorts: MonthlyCohortPoint[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const current = cohorts[cohorts.length - 1] || {
    label: "This Month",
    totalSites: 0,
    completedSites: 0,
    inProgressSites: 0,
  };
  const maxCount = Math.max(2, ...cohorts.map((c) => c.totalSites));
  const curPct =
    current.totalSites > 0
      ? Math.round((current.completedSites / current.totalSites) * 100)
      : 0;

  return (
    <div className="h-full rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between space-y-4 portal-card-hover">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#121214]">{title}</h3>
          <p className="text-[11px] text-[#424242] mt-0.5">
            This Month:{" "}
            <strong className="text-[#121214]">
              {current.totalSites} Total
            </strong>{" "}
            •{" "}
            <strong className="text-[#FF5800]">
              {current.completedSites} Completed ({curPct}%)
            </strong>
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-semibold text-[#424242]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#121214]" />
            Total Sites
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF5800]" />
            Completed
          </span>
        </div>
      </div>

      <div className="relative flex-1 min-h-[180px] flex items-end justify-around gap-3 pt-6 pb-2 border-b border-[#E5E7EB]">
        {cohorts.map((m, idx) => {
          const totalH =
            m.totalSites > 0
              ? Math.max(12, Math.round((m.totalSites / maxCount) * 135))
              : 4;
          const doneH =
            m.completedSites > 0
              ? Math.max(10, Math.round((m.completedSites / maxCount) * 135))
              : 4;
          return (
            <div
              key={m.monthKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`relative flex-1 max-w-[74px] flex flex-col items-center gap-1.5 rounded-xl p-1.5 transition ${
                m.isCurrentMonth ? "bg-[#FFF3ED]/70 ring-1 ring-[#FFAC80]" : ""
              }`}
            >
              {hoveredIdx === idx && (
                <div className="absolute -top-2 z-20 -translate-y-full rounded-lg bg-[#121214] text-white px-2.5 py-1.5 text-[10px] shadow-lg whitespace-nowrap pointer-events-none">
                  <div className="font-bold text-[#FFAC80]">{m.label}</div>
                  <div>Total Sites: {m.totalSites}</div>
                  <div>Completed: {m.completedSites}</div>
                  <div>In Progress: {m.inProgressSites}</div>
                </div>
              )}

              <div className="h-[138px] flex items-end justify-center gap-1.5 w-full">
                <div
                  style={{
                    height: `${totalH}px`,
                    animationDelay: `${idx * 65}ms`,
                  }}
                  className="w-3 sm:w-4 rounded-t-md bg-[#121214] transition-all duration-300 animate-bar-rise"
                />
                <div
                  style={{
                    height: `${doneH}px`,
                    animationDelay: `${idx * 65 + 85}ms`,
                  }}
                  className="w-3 sm:w-4 rounded-t-md bg-[#FF5800] transition-all duration-300 animate-bar-rise"
                />
              </div>
              <span className="text-[10px] font-mono font-bold text-[#121214] truncate">
                {m.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* Per-Vendor Assigned vs In Progress vs Completed Grouped Columns */
export function VendorWorkloadChart({
  title = "Per-Vendor Workload & Completion",
  vendorRows,
}: {
  title?: string;
  vendorRows: VendorSummaryRow[];
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const display = vendorRows.slice(0, 6);
  const maxVal = Math.max(2, ...display.map((v) => v.totalAssigned));

  return (
    <div className="h-full rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between space-y-4 portal-card-hover">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-[#121214]">{title}</h3>
        <div className="flex items-center gap-3 text-[11px] font-semibold text-[#424242]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#121214]" />
            Assigned
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFAC80]" />
            In Progress
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF5800]" />
            Completed
          </span>
        </div>
      </div>

      {display.length === 0 ? (
        <div className="min-h-[175px] rounded-xl bg-[#F8F9FA] border border-dashed border-[#E5E7EB] flex items-center justify-center text-xs text-[#424242]">
          Assign vendors to compare store load &amp; completions.
        </div>
      ) : (
        <div className="relative flex-1 min-h-[180px] flex items-end justify-around gap-3 pt-6 pb-2 border-b border-[#E5E7EB]">
          {display.map((v, idx) => {
            const assignedH = Math.max(
              8,
              Math.round((v.totalAssigned / maxVal) * 135)
            );
            const progH =
              v.inProgress > 0
                ? Math.max(8, Math.round((v.inProgress / maxVal) * 135))
                : 4;
            const doneH =
              v.completed > 0
                ? Math.max(8, Math.round((v.completed / maxVal) * 135))
                : 4;
            return (
              <div
                key={v.vendorId}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="relative flex-1 max-w-[88px] flex flex-col items-center gap-1.5"
              >
                {hoveredIdx === idx && (
                  <div className="absolute -top-2 z-20 -translate-y-full rounded-lg bg-[#121214] text-white px-2.5 py-1.5 text-[10px] shadow-lg whitespace-nowrap pointer-events-none">
                    <div className="font-bold text-[#FFAC80]">
                      {v.vendorName}
                    </div>
                    <div>Assigned: {v.totalAssigned}</div>
                    <div>In Progress: {v.inProgress}</div>
                    <div>Completed: {v.completed}</div>
                    <div>Monthly Saved: ₹{v.monthlySaved.toLocaleString("en-IN")}</div>
                  </div>
                )}

                <div className="h-[138px] flex items-end justify-center gap-1 w-full">
                  <div
                    style={{
                      height: `${assignedH}px`,
                      animationDelay: `${idx * 60}ms`,
                    }}
                    className="w-2.5 sm:w-3 rounded-t-md bg-[#121214] animate-bar-rise"
                  />
                  <div
                    style={{
                      height: `${progH}px`,
                      animationDelay: `${idx * 60 + 60}ms`,
                    }}
                    className="w-2.5 sm:w-3 rounded-t-md bg-[#FFAC80] animate-bar-rise"
                  />
                  <div
                    style={{
                      height: `${doneH}px`,
                      animationDelay: `${idx * 60 + 120}ms`,
                    }}
                    className="w-2.5 sm:w-3 rounded-t-md bg-[#FF5800] animate-bar-rise"
                  />
                </div>
                <span className="text-[10px] font-bold text-[#121214] truncate max-w-full">
                  {v.vendorName.split(" ")[0]}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Admin SLA Heat Map Matrix (48h -> In Discussion | 7-8d -> Approve/Reject) */
const HEAT_STYLE_MAP: Record<
  HeatTier,
  { card: string; badge: string; dot: string; label: string }
> = {
  CRITICAL: {
    card: "bg-red-50/90 border-red-300 hover:border-red-500",
    badge: "bg-red-600 text-white",
    dot: "bg-red-600",
    label: "Critical Breach",
  },
  HOT: {
    card: "bg-[#FFF3ED] border-[#FF5800]/60 hover:border-[#FF5800]",
    badge: "bg-[#FF5800] text-white",
    dot: "bg-[#FF5800]",
    label: "Hot / Due Window",
  },
  WARM: {
    card: "bg-amber-50/85 border-amber-300 hover:border-amber-500",
    badge: "bg-amber-500 text-white",
    dot: "bg-amber-500",
    label: "Warm (Watch)",
  },
  COOL: {
    card: "bg-emerald-50/80 border-emerald-200 hover:border-emerald-400",
    badge: "bg-emerald-600 text-white",
    dot: "bg-emerald-600",
    label: "Cool (On Track)",
  },
  CLOSED: {
    card: "bg-[#F8F9FA] border-[#E5E7EB] hover:border-[#121214]",
    badge: "bg-[#121214] text-white",
    dot: "bg-[#121214]",
    label: "Closed",
  },
};

export function AdminSlaHeatmap({
  slaItems,
  onInspectSite,
  onSendSlaEmails,
  sendingSlaEmails,
  slaEmailStatus,
}: {
  slaItems: CaseSlaStatus[];
  onInspectSite?: (caseId: string) => void;
  onSendSlaEmails?: () => Promise<void>;
  sendingSlaEmails?: boolean;
  slaEmailStatus?: string | null;
}) {
  const [tierFilter, setTierFilter] = useState<"ALL" | HeatTier>("ALL");

  const sorted = [...slaItems].sort((a, b) => b.heatScore - a.heatScore);
  const filtered =
    tierFilter === "ALL"
      ? sorted
      : sorted.filter((s) => s.heatTier === tierFilter);

  const counts = {
    CRITICAL: slaItems.filter((s) => s.heatTier === "CRITICAL").length,
    HOT: slaItems.filter((s) => s.heatTier === "HOT").length,
    WARM: slaItems.filter((s) => s.heatTier === "WARM").length,
    COOL: slaItems.filter((s) => s.heatTier === "COOL").length,
    CLOSED: slaItems.filter((s) => s.heatTier === "CLOSED").length,
  };

  return (
    <div className="rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FF5800]">
            <Flame className="w-3.5 h-3.5" />
            Live Vendor SLA Heat Map
          </div>
          <h3 className="text-sm font-extrabold text-[#121214] mt-0.5">
            48h Move-to-Discussion &amp; 7–8 Day Closure Heat Monitor
          </h3>
          <p className="text-[11px] text-[#424242]">
            Vendors must mark sites In Discussion within 48 hrs of assignment,
            and close (Approved / Rejected) within 7–8 days.
          </p>
        </div>

        {/* Heat Tier Filter Chips + Email Dispatch CTA */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          {onSendSlaEmails && (
            <button
              type="button"
              disabled={sendingSlaEmails}
              onClick={onSendSlaEmails}
              className="px-3 py-1.5 rounded-lg bg-[#FF5800] hover:bg-[#E04E00] text-white inline-flex items-center gap-1.5 shadow-sm transition disabled:opacity-60 mr-1"
            >
              <MailCheck className="w-3.5 h-3.5" />
              {sendingSlaEmails ? "Sending Alerts..." : "Email SLA Alerts"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setTierFilter("ALL")}
            className={`px-2.5 py-1 rounded-lg border transition ${
              tierFilter === "ALL"
                ? "bg-[#121214] text-white border-[#121214]"
                : "bg-[#F8F9FA] text-[#424242] border-[#E5E7EB]"
            }`}
          >
            All ({slaItems.length})
          </button>
          {(["CRITICAL", "HOT", "WARM", "COOL", "CLOSED"] as const).map(
            (tier) => {
              const cfg = HEAT_STYLE_MAP[tier];
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`px-2.5 py-1 rounded-lg border inline-flex items-center gap-1.5 transition ${
                    tierFilter === tier
                      ? `${cfg.badge} border-transparent`
                      : "bg-white text-[#424242] border-[#E5E7EB] hover:border-[#121214]"
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                  {cfg.label} ({counts[tier]})
                </button>
              );
            }
          )}
        </div>
      </div>

      {slaEmailStatus && (
        <div className="rounded-xl bg-[#121214] text-white px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
          <MailCheck className="w-4 h-4 text-[#FF5800] shrink-0" />
          <span>{slaEmailStatus}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl bg-[#F8F9FA] border border-dashed border-[#E5E7EB] p-6 text-center text-xs text-[#424242]">
          No sites in this heat tier.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filtered.map((item) => {
            const st = HEAT_STYLE_MAP[item.heatTier];
            return (
              <button
                key={item.caseId}
                type="button"
                onClick={() => onInspectSite?.(item.caseId)}
                className={`text-left rounded-xl border p-3.5 transition space-y-2 ${st.card}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-extrabold text-[#121214]">
                    {item.propertyCode}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase ${st.badge}`}
                  >
                    {item.heatLabel}
                  </span>
                </div>

                <div className="text-xs font-bold text-[#121214] truncate">
                  {item.clientName}
                </div>

                <div className="flex items-center justify-between text-[10.5px] text-[#424242]">
                  <span className="truncate font-semibold">
                    {item.assignedNegotiator}
                  </span>
                  <span className="font-mono font-bold text-[#121214] shrink-0">
                    {item.stage.replace(/_/g, " ")}
                  </span>
                </div>

                <div className="pt-1.5 border-t border-black/10 flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#424242]">{item.slaWindowLabel}</span>
                  <span
                    className={`font-extrabold ${
                      item.isBreached ? "text-red-700" : "text-[#121214]"
                    }`}
                  >
                    {item.remainingLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Alias preserved if any view imports BeforeAfterRentChart */
export const BeforeAfterRentChart = VerticalRentColumnChart;

export interface PipelineStepItem {
  key: string;
  label: string;
  sublabel: string;
  count: number;
  pctOfTotal: number;
  monthlyValue: number;
  colorHex: string;
  onClick?: () => void;
}

export function AdminDealPipelineFunnel({
  title = "End-to-End Portfolio Deal Funnel",
  subtitle = "Click any stage to drill into filtered stores immediately",
  steps,
}: {
  title?: string;
  subtitle?: string;
  steps: PipelineStepItem[];
}) {
  return (
    <div className="rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 space-y-4 portal-card-hover">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#121214]">{title}</h3>
          <p className="text-[11px] text-[#424242] mt-0.5">{subtitle}</p>
        </div>
        <span className="rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] px-2.5 py-1 text-[10.5px] font-bold text-[#121214]">
          One-Sight Stage Progression
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {steps.map((step, idx) => (
          <button
            key={step.key}
            type="button"
            onClick={step.onClick}
            className="text-left rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] hover:border-[#FF5800] p-3.5 space-y-2.5 transition group"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#424242]">
                {idx + 1}. {step.label}
              </span>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: step.colorHex }}
              />
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-extrabold text-[#121214] tabular-nums group-hover:text-[#FF5800] transition-colors">
                {step.count}
              </span>
              <span className="text-[11px] font-mono font-bold text-[#424242] tabular-nums">
                {step.pctOfTotal}%
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-[#E5E7EB] overflow-hidden">
              <div
                style={{
                  width: `${Math.max(step.count > 0 ? 6 : 0, step.pctOfTotal)}%`,
                  backgroundColor: step.colorHex,
                  animationDelay: `${idx * 90}ms`,
                }}
                className="h-full rounded-full animate-bar-x"
              />
            </div>

            <div className="flex items-center justify-between text-[10px] font-semibold text-[#424242]">
              <span className="truncate">{step.sublabel}</span>
              <span className="font-mono font-bold text-[#121214] shrink-0">
                ₹{Math.round(step.monthlyValue / 1000).toLocaleString("en-IN")}k
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function TrackComparisonCard({
  negotiation,
  renewal,
  onFilterTrack,
}: {
  negotiation: {
    count: number;
    approved: number;
    beforeRent: number;
    savedMonthly: number;
  };
  renewal: {
    count: number;
    approved: number;
    beforeRent: number;
    savedMonthly: number;
  };
  onFilterTrack?: (track: "RENT_NEGOTIATION" | "LEASE_RENEWAL") => void;
}) {
  const totalCount = Math.max(1, negotiation.count + renewal.count);
  const negShare = Math.round((negotiation.count / totalCount) * 100);
  const renShare = Math.max(0, 100 - negShare);

  return (
    <div className="h-full rounded-xl bg-white border border-[#E5E7EB] shadow-[0_1px_3px_rgba(18,18,20,0.04)] p-5 flex flex-col justify-between space-y-4 portal-card-hover">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#121214]">
            Auto-Classified Track Split
          </h3>
          <p className="text-[11px] text-[#424242] mt-0.5">
            Mid-term TPA Sec. 105 Negotiations vs &le;180d Lease Renewals
          </p>
        </div>
        <span className="rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] px-2.5 py-1 text-[10.5px] font-bold text-[#121214]">
          {negotiation.count + renewal.count} Total
        </span>
      </div>

      {/* Dual Ratio Bar */}
      <div className="space-y-1.5">
        <div className="h-3 w-full rounded-full bg-[#F4F5F7] overflow-hidden flex">
          {negotiation.count > 0 && (
            <div
              style={{ width: `${negShare}%` }}
              className="h-full bg-[#FF5800] animate-bar-x"
              title={`Rent Negotiation: ${negotiation.count} (${negShare}%)`}
            />
          )}
          {renewal.count > 0 && (
            <div
              style={{ width: `${renShare}%` }}
              className="h-full bg-[#2563EB] animate-bar-x"
              title={`Lease Renewal: ${renewal.count} (${renShare}%)`}
            />
          )}
        </div>
        <div className="flex items-center justify-between text-[10px] font-bold">
          <span className="text-[#C2410C]">
            Rent Negotiation: {negShare}% ({negotiation.count})
          </span>
          <span className="text-[#1D4ED8]">
            Lease Renewal: {renShare}% ({renewal.count})
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onFilterTrack?.("RENT_NEGOTIATION")}
          className="text-left rounded-xl bg-[#FFF3ED] border border-[#FFAC80] hover:border-[#FF5800] p-3.5 space-y-1.5 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#C2410C]">
              Rent Negotiation
            </span>
            <span className="text-xs font-extrabold text-[#121214] tabular-nums">
              {negotiation.approved}/{negotiation.count} Done
            </span>
          </div>
          <div className="text-lg font-extrabold text-[#121214] tabular-nums">
            ₹{negotiation.beforeRent.toLocaleString("en-IN")}
            <span className="text-[10px] font-semibold text-[#424242]">/mo base</span>
          </div>
          <div className="text-[11px] font-bold text-[#FF5800]">
            Saved: ₹{negotiation.savedMonthly.toLocaleString("en-IN")}/mo
          </div>
        </button>

        <button
          type="button"
          onClick={() => onFilterTrack?.("LEASE_RENEWAL")}
          className="text-left rounded-xl bg-[#EFF6FF] border border-[#93C5FD] hover:border-[#2563EB] p-3.5 space-y-1.5 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
              Lease Renewal (&le;180d)
            </span>
            <span className="text-xs font-extrabold text-[#121214] tabular-nums">
              {renewal.approved}/{renewal.count} Done
            </span>
          </div>
          <div className="text-lg font-extrabold text-[#121214] tabular-nums">
            ₹{renewal.beforeRent.toLocaleString("en-IN")}
            <span className="text-[10px] font-semibold text-[#424242]">/mo base</span>
          </div>
          <div className="text-[11px] font-bold text-[#1D4ED8]">
            Saved: ₹{renewal.savedMonthly.toLocaleString("en-IN")}/mo
          </div>
        </button>
      </div>
    </div>
  );
}
