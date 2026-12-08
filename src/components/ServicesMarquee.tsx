"use client";

import React from "react";
import {
  Building2,
  TrendingDown,
  ShieldCheck,
  PhoneCall,
  ReceiptIndianRupee,
  FileCheck2,
  MapPin,
  MailCheck,
} from "lucide-react";

const TOP_SERVICES = [
  { icon: TrendingDown, label: "Commercial Rent Renegotiation" },
  { icon: Building2, label: "Multi-Site Portfolio Benchmarking" },
  { icon: PhoneCall, label: "Landlord Outreach & Audit" },
  { icon: ShieldCheck, label: "Blind Client–Vendor Isolation" },
  { icon: FileCheck2, label: "GSTIN & PAN Lease Compliance" },
  { icon: ReceiptIndianRupee, label: "Automated Savings Settlements" },
  { icon: MapPin, label: "Pan-India Retail Store Desk" },
  { icon: MailCheck, label: "Live SMTP Status Alerts" },
];

const BOTTOM_SERVICES = [
  "Store Cost Optimization",
  "15%–30% Target Rent Reduction",
  "Dedicated Negotiation Vendors",
  "Call Sheet & Talk-Time Audit",
  "Stage-by-Stage Site Tracking",
  "Contract & Invoice PDFs",
  "Excel Bulk Store Onboarding",
  "Role-Based Finance Approval",
];

function MarqueePill({
  icon: Icon,
  label,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-white/95 border border-[#E5E7EB] px-4 py-1.5 text-xs font-semibold text-[#18181B] shadow-sm shrink-0">
      <Icon className="w-3.5 h-3.5 text-[#F15A24]" />
      <span>{label}</span>
    </div>
  );
}

export function TopServicesStripe() {
  return (
    <div className="w-full overflow-hidden border-b border-[#E5E7EB] bg-white/80 backdrop-blur-sm py-2.5">
      <div className="animate-marquee-left gap-3 pr-3">
        {[...TOP_SERVICES, ...TOP_SERVICES].map((item, idx) => (
          <MarqueePill key={idx} icon={item.icon} label={item.label} />
        ))}
      </div>
    </div>
  );
}

export function BottomServicesStripe() {
  return (
    <div className="w-full overflow-hidden border-t border-[#E5E7EB] bg-[#F15A24] text-white py-2.5">
      <div className="animate-marquee-right gap-6 pr-6 items-center">
        {[...BOTTOM_SERVICES, ...BOTTOM_SERVICES].map((label, idx) => (
          <div
            key={idx}
            className="inline-flex items-center gap-6 text-[11px] font-bold uppercase tracking-wider shrink-0"
          >
            <span>{label}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-white/75" />
          </div>
        ))}
      </div>
    </div>
  );
}
