"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ShieldCheck,
  FileCheck2,
  MailCheck,
  Lock,
  Mail,
  User,
  RefreshCw,
  Phone,
  Building2,
  MapPin,
  KeyRound,
} from "lucide-react";
import { PublicUser } from "@/types/portal";
import { RentalPortalLogo } from "./DroxcareLogo";

interface LoginScreenProps {
  onSuccess: (user: PublicUser) => void;
}

const INDIAN_STATES = [
  "Maharashtra",
  "Karnataka",
  "Delhi (NCT)",
  "Gujarat",
  "Tamil Nadu",
  "Telangana",
  "Uttar Pradesh",
  "West Bengal",
  "Rajasthan",
  "Haryana",
  "Kerala",
  "Madhya Pradesh",
  "Punjab",
  "Bihar",
  "Odisha",
  "Andhra Pradesh",
  "Other State / UT",
];

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: "Weak" | "Fair" | "Good" | "Strong";
  color: string;
  checks: { len: boolean; letter: boolean; num: boolean; special: boolean };
} {
  const checks = {
    len: pw.length >= 8,
    letter: /[A-Za-z]/.test(pw),
    num: /\d/.test(pw),
    special: /[^A-Za-z0-9]/.test(pw),
  };
  const score =
    (checks.len ? 1 : 0) +
    (checks.letter ? 1 : 0) +
    (checks.num ? 1 : 0) +
    (checks.special ? 1 : 0);

  if (score <= 1) return { score, label: "Weak", color: "#EF4444", checks };
  if (score === 2) return { score, label: "Fair", color: "#F59E0B", checks };
  if (score === 3) return { score, label: "Good", color: "#3B82F6", checks };
  return { score, label: "Strong", color: "#10B981", checks };
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");

  // Login / Common
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Client Sign-Up Government + Auth fields
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [authorizedPerson, setAuthorizedPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [cin, setCin] = useState("");

  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [registeredAddress, setRegisteredAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("Maharashtra");
  const [pincode, setPincode] = useState("");

  // Email OTP state
  const [otp, setOtp] = useState("");
  const [otpSentMsg, setOtpSentMsg] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);

  // Server-Signed SVG CAPTCHA
  const [captchaSvg, setCaptchaSvg] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");

  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshCaptcha = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/captcha", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      setCaptchaSvg(d.svgDataUrl || "");
      setCaptchaToken(d.captchaToken || "");
      setCaptchaAnswer("");
    } catch {
      // ignore transient
    }
  }, []);

  useEffect(() => {
    refreshCaptcha();
  }, [refreshCaptcha]);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const handleSendOtp = async () => {
    setError(null);
    setOtpSentMsg(null);
    if (!email.trim()) {
      setError("Enter your Company Email first.");
      return;
    }
    if (!captchaAnswer.trim()) {
      setError("Solve the CAPTCHA before requesting an Email OTP.");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          companyName: name.trim() || authorizedPerson.trim(),
          captchaToken,
          captchaAnswer: captchaAnswer.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to send OTP.");
        await refreshCaptcha();
        return;
      }
      setOtpSentMsg(data.message);
      // Refresh CAPTCHA for final registration submit
      await refreshCaptcha();
    } catch {
      setError("Unable to reach server.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "signup") {
      if (!acceptedTerms) {
        setError("Please accept the portal terms & confidentiality policy.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Password and Retype Password must match.");
        return;
      }
      if (!strength.checks.len || !strength.checks.letter || !strength.checks.num) {
        setError(
          "Password must be at least 8 characters and include letters and numbers."
        );
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint =
        mode === "signup" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "signup"
          ? {
              name,
              authorizedPerson,
              email,
              phone,
              cin,
              gstin,
              pan,
              registeredAddress,
              city,
              state: stateName,
              pincode,
              password,
              confirmPassword,
              otp,
              captchaToken,
              captchaAnswer,
            }
          : {
              email,
              password,
              captchaToken,
              captchaAnswer,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        await refreshCaptcha();
        return;
      }
      onSuccess(data.user);
    } catch {
      setError("Unable to reach server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden flex items-center justify-center px-4 py-8"
      style={{
        background:
          "linear-gradient(135deg, #111216 0%, #1C1917 48%, #26160E 100%)",
      }}
    >
      {/* Rich Animated Atmospheric Backdrop */}
      <div
        className="fixed inset-0 pointer-events-none opacity-25"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div
        className="fixed -top-40 -left-32 w-[560px] h-[560px] rounded-full pointer-events-none animate-bg-drift"
        style={{
          background:
            "radial-gradient(circle, rgba(241,90,36,0.34) 0%, rgba(241,90,36,0.08) 50%, transparent 72%)",
        }}
      />
      <div
        className="fixed -bottom-44 -right-32 w-[620px] h-[620px] rounded-full pointer-events-none animate-bg-drift-reverse"
        style={{
          background:
            "radial-gradient(circle, rgba(255,140,82,0.24) 0%, rgba(241,90,36,0.08) 48%, transparent 74%)",
        }}
      />

      {/* Executive Split Card */}
      <div
        className={`relative z-10 w-full rounded-[24px] bg-white border border-white/15 shadow-[0_30px_90px_rgba(0,0,0,0.45)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 animate-fade-up ${
          mode === "signup" ? "max-w-[1060px]" : "max-w-[900px]"
        }`}
      >
        {/* Left Brand Showcase Panel */}
        <div className="lg:col-span-4 relative overflow-hidden bg-[#18181B] text-white p-7 sm:p-8 flex flex-col justify-between min-h-[220px]">
          <div
            className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full pointer-events-none animate-bg-drift"
            style={{
              background:
                "radial-gradient(circle, rgba(241,90,36,0.48) 0%, rgba(241,90,36,0.10) 58%, transparent 76%)",
            }}
          />
          <div className="absolute -right-20 -bottom-20 w-72 h-72 rounded-full border border-white/10 pointer-events-none animate-spin-slow" />
          <div className="absolute -right-10 -bottom-10 w-48 h-48 rounded-full border border-[#F15A24]/30 pointer-events-none" />

          <div className="relative z-10">
            <RentalPortalLogo variant="dark" size="md" />
          </div>

          <div className="relative z-10 my-6 lg:my-0 space-y-3">
            <span className="inline-block text-[10px] font-bold uppercase tracking-[0.2em] text-[#FFD8C7]">
              {mode === "signup"
                ? "Verified Corporate Onboarding"
                : "Enterprise Access"}
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              {mode === "signup"
                ? "Register Your Company Lease Desk"
                : "Commercial Rent Reduction Portal"}
            </h1>
            <p className="text-xs leading-relaxed text-white/75">
              Verified CIN, GSTIN, Email OTP onboarding and blind Client–Vendor
              lease management with automated SMTP notifications.
            </p>
          </div>

          <div className="relative z-10 hidden lg:flex flex-col gap-2.5 pt-4 border-t border-white/10 text-[11px] text-white/85">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#F15A24] shrink-0" />
              <span>Strict Blind Client–Vendor Isolation</span>
            </div>
            <div className="flex items-center gap-2.5">
              <FileCheck2 className="w-4 h-4 text-[#F15A24] shrink-0" />
              <span>Live MCA Govt CIN, GSTIN &amp; PAN Registry</span>
            </div>
            <div className="flex items-center gap-2.5">
              <MailCheck className="w-4 h-4 text-[#F15A24] shrink-0" />
              <span>Real SMTP Email OTP &amp; Status Alerts</span>
            </div>
          </div>
        </div>

        {/* Right Matte White Form Panel */}
        <div className="lg:col-span-8 p-6 sm:p-9 flex flex-col justify-center bg-white">
          <div className="grid grid-cols-2 border-b border-[#E5E7EB] mb-6 max-w-[340px] mx-auto w-full">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                refreshCaptcha();
              }}
              className={`pb-3 text-sm font-bold transition relative ${
                mode === "login"
                  ? "text-[#F15A24]"
                  : "text-[#71717A] hover:text-[#18181B]"
              }`}
            >
              Login
              {mode === "login" && (
                <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-[#F15A24] rounded-full" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
                refreshCaptcha();
              }}
              className={`pb-3 text-sm font-bold transition relative ${
                mode === "signup"
                  ? "text-[#F15A24]"
                  : "text-[#71717A] hover:text-[#18181B]"
              }`}
            >
              Client Sign Up
              {mode === "signup" && (
                <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-[#F15A24] rounded-full" />
              )}
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className={`mx-auto w-full space-y-4 ${
              mode === "signup" ? "max-w-[640px]" : "max-w-[380px]"
            }`}
          >
            {mode === "login" ? (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.in"
                      className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-4 py-2.5 text-xs font-semibold text-[#18181B] placeholder-gray-400 focus:outline-none transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-4 py-2.5 text-xs font-semibold text-[#18181B] placeholder-gray-400 focus:outline-none transition"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Government & Corporate Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      MCA CIN (21-Char) *
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        maxLength={21}
                        value={cin}
                        onChange={(e) => setCin(e.target.value.toUpperCase())}
                        placeholder="U52100MH2018PTC309123"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-mono font-bold uppercase text-[#18181B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Company Legal Name *
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Metro Retail Pvt Ltd"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Authorized Signatory Name *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        value={authorizedPerson}
                        onChange={(e) => setAuthorizedPerson(e.target.value)}
                        placeholder="Rajesh Mehta"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      GSTIN (15-Char) *
                    </label>
                    <input
                      required
                      maxLength={15}
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="27AABCM1234A1Z5"
                      className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white px-3.5 py-2 text-xs font-mono font-bold uppercase text-[#18181B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Company PAN (10-Char) *
                    </label>
                    <input
                      required
                      maxLength={10}
                      value={pan}
                      onChange={(e) => setPan(e.target.value.toUpperCase())}
                      placeholder="AABCM1234A"
                      className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white px-3.5 py-2 text-xs font-mono font-bold uppercase text-[#18181B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Corporate Contact Phone *
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98200 00000"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-mono font-semibold text-[#18181B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Registered Office Address *
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        value={registeredAddress}
                        onChange={(e) => setRegisteredAddress(e.target.value)}
                        placeholder="Plot 14, BKC Commercial Complex"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      City *
                    </label>
                    <input
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Mumbai"
                      className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white px-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      State / UT *
                    </label>
                    <select
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white px-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                    >
                      {INDIAN_STATES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      PIN Code *
                    </label>
                    <input
                      required
                      maxLength={6}
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))}
                      placeholder="400051"
                      className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white px-3 py-2 text-xs font-mono font-semibold text-[#18181B] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Single Email + Email OTP */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1 border-t border-[#F3F4F6]">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Company Email (Login &amp; Notifications) *
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          required
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="legal@company.in"
                          className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={sendingOtp}
                        onClick={handleSendOtp}
                        className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-3.5 py-2 text-xs font-bold shrink-0 disabled:opacity-60"
                      >
                        {sendingOtp ? "Sending..." : "Send OTP"}
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Email OTP (6-Digit) *
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        maxLength={6}
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                        placeholder="123456"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-9 pr-3 py-2 text-xs font-mono font-bold tracking-widest text-[#18181B] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {otpSentMsg && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-semibold text-emerald-800">
                    {otpSentMsg} (Solve new CAPTCHA below before final submit)
                  </div>
                )}

                {/* Password + Retype Password + Strength Meter */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Password *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 8 chars + number"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                      />
                    </div>

                    {password.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold">
                          <span className="text-[#52525B]">Password Strength</span>
                          <span style={{ color: strength.color }}>
                            {strength.label}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F3F4F6] overflow-hidden">
                          <div
                            style={{
                              width: `${(strength.score / 4) * 100}%`,
                              backgroundColor: strength.color,
                            }}
                            className="h-full transition-all duration-300"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2 text-[10px] text-[#52525B]">
                          <span className={strength.checks.len ? "text-emerald-700 font-bold" : ""}>
                            8+ chars
                          </span>
                          <span className={strength.checks.letter ? "text-emerald-700 font-bold" : ""}>
                            Letter
                          </span>
                          <span className={strength.checks.num ? "text-emerald-700 font-bold" : ""}>
                            Number
                          </span>
                          <span className={strength.checks.special ? "text-emerald-700 font-bold" : ""}>
                            Symbol
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      Retype Password *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full rounded-xl bg-[#F3F4F6] border border-transparent focus:border-[#F15A24] focus:bg-white pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                      />
                    </div>
                    {confirmPassword.length > 0 && (
                      <div
                        className={`mt-1.5 text-[11px] font-semibold ${
                          passwordsMatch ? "text-emerald-700" : "text-red-600"
                        }`}
                      >
                        {passwordsMatch
                          ? "Passwords match"
                          : "Passwords do not match"}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* Visual CAPTCHA Verification (Both Login & Sign Up) */}
            <div className="rounded-xl bg-[#F8F9FB] border border-[#E5E7EB] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#18181B]">
                  Security CAPTCHA *
                </span>
                <button
                  type="button"
                  onClick={refreshCaptcha}
                  className="text-[11px] font-semibold text-[#F15A24] hover:underline inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {captchaSvg ? (
                  <img
                    src={captchaSvg}
                    alt="Security CAPTCHA"
                    className="h-11 w-[150px] rounded-lg border border-[#E5E7EB] object-contain bg-[#F3F4F6] shrink-0"
                  />
                ) : (
                  <div className="h-11 w-[150px] rounded-lg bg-[#F3F4F6] animate-pulse shrink-0" />
                )}
                <input
                  required
                  value={captchaAnswer}
                  onChange={(e) => setCaptchaAnswer(e.target.value.toUpperCase())}
                  placeholder="Enter CAPTCHA code"
                  className="flex-1 rounded-xl bg-white border border-[#D1D5DB] focus:border-[#F15A24] px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-widest text-[#18181B] focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[11px] font-semibold text-red-700">
                {error}
              </div>
            )}

            {mode === "signup" && (
              <button
                type="button"
                onClick={() => setAcceptedTerms((v) => !v)}
                className="inline-flex items-center gap-2 text-[11px] text-[#52525B]"
              >
                <span
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${
                    acceptedTerms
                      ? "border-[#F15A24] bg-[#F15A24] text-white"
                      : "border-[#D1D5DB] text-transparent"
                  }`}
                >
                  <Check className="w-3 h-3" />
                </span>
                <span>
                  I verify these statutory company details and agree to portal confidentiality.
                </span>
              </button>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white py-2.5 text-xs font-bold tracking-wide transition disabled:opacity-60"
            >
              {loading
                ? "Please wait..."
                : mode === "signup"
                ? "Verify OTP & Create Client Account"
                : "Sign In to Portal"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
