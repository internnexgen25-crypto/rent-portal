import React from "react";
import { Building2 } from "lucide-react";

interface RentalLogoProps {
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
}

export function DroxcareLogo({
  variant = "light",
  size = "md",
}: RentalLogoProps) {
  const iconDim =
    size === "sm" ? "w-8 h-8" : size === "lg" ? "w-10 h-10" : "w-9 h-9";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconDim} rounded-xl bg-[#F15A24] text-white flex items-center justify-center shrink-0`}
      >
        <Building2 className="w-4 h-4" />
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={`font-extrabold tracking-tight ${
            size === "sm"
              ? "text-base"
              : size === "lg"
              ? "text-xl"
              : "text-lg"
          } ${variant === "dark" ? "text-white" : "text-[#18181B]"}`}
        >
          Rental Portal
        </span>
        <span
          className={`text-[10px] font-semibold uppercase tracking-[0.14em] mt-0.5 ${
            variant === "dark" ? "text-[#FFD8C7]" : "text-[#F15A24]"
          }`}
        >
          Lease Management
        </span>
      </div>
    </div>
  );
}

export const RentalPortalLogo = DroxcareLogo;

export function TriangleCluster({
  className = "",
}: {
  tone?: "orange" | "light" | "dark";
  className?: string;
}) {
  // Subtle clean minimal accent kept empty/clean for pure matte aesthetic
  return <span className={`hidden ${className}`} aria-hidden="true" />;
}
