"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  Check,
  FileCheck2,
  KeyRound,
  Lock,
  Mail,
  MailCheck,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from "lucide-react";
import { RentalPortalLogo } from "./DroxcareLogo";
import { AuthPageShell } from "./AuthPageShell";
import { CaptchaBox } from "./CaptchaBox";
import { ShutterOverlay, ShutterPhase } from "./ShutterOverlay";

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

export function ClientSignUpScreen() {
  const router = useRouter();

  // Corporate & Government Statutory Fields (CIN removed)
  const [name, setName] = useState("");
  const [authorizedPerson, setAuthorizedPerson] = useState("");
  const [gstin, setGstin] = useState("");
  const [pan, setPan] = useState("");
  const [phone, setPhone] = useState("");

  // Addresses + Same-as-Registered Checkbox
  const [registeredAddress, setRegisteredAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("Maharashtra");
  const [pincode, setPincode] = useState("");
  const [sameAsRegistered, setSameAsRegistered] = useState(true);
  const [correspondingAddress, setCorrespondingAddress] = useState("");

  // Single Email + OTP
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSentMsg, setOtpSentMsg] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);

  // Password + Retype
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // CAPTCHA
  const [captchaSvg, setCaptchaSvg] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");

  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [shutterPhase, setShutterPhase] = useState<ShutterPhase>("idle");
  const [shutterText, setShutterText] = useState("Registering Corporate Account...");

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

  const formattedRegistered = useMemo(() => {
    if (!registeredAddress.trim() && !city.trim() && !pincode.trim()) return "";
    return [registeredAddress.trim(), city.trim(), stateName, pincode.trim()]
      .filter(Boolean)
      .join(", ");
  }, [registeredAddress, city, stateName, pincode]);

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
      setError("Solve the Security CAPTCHA before requesting an Email OTP.");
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

    if (!acceptedTerms) {
      setError("Please accept the portal confidentiality terms.");
      return;
    }
    if (!sameAsRegistered && correspondingAddress.trim().length < 5) {
      setError("Please enter your Corresponding Address.");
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

    setLoading(true);
    setShutterText("Creating your Rental Portal account...");
    setShutterPhase("closing");

    try {
      await new Promise((r) => setTimeout(r, 180));
      setShutterPhase("loading");

      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          authorizedPerson,
          email: email.trim(),
          phone,
          gstin,
          pan,
          registeredAddress,
          sameAsRegistered,
          correspondingAddress: sameAsRegistered
            ? formattedRegistered
            : correspondingAddress.trim(),
          city,
          state: stateName,
          pincode,
          password,
          confirmPassword,
          otp,
          captchaToken,
          captchaAnswer: captchaAnswer.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setShutterPhase("opening");
        await new Promise((r) => setTimeout(r, 240));
        setShutterPhase("idle");
        setError(data.error || "Could not complete registration.");
        await refreshCaptcha();
        return;
      }

      setShutterText("Account Verified! Opening Rental Portal...");
      await new Promise((r) => setTimeout(r, 220));
      router.push("/");
    } catch {
      setShutterPhase("opening");
      await new Promise((r) => setTimeout(r, 240));
      setShutterPhase("idle");
      setError("Unable to reach server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AuthPageShell>
        <div className="w-full max-w-[1060px] rounded-[24px] bg-white border border-[#E5E7EB] shadow-[0_20px_60px_rgba(15,23,42,0.08)] overflow-hidden grid grid-cols-1 lg:grid-cols-12 animate-fade-up">
          {/* Left Light Sidebar Info */}
          <div className="lg:col-span-4 bg-[#FAFAFB] border-b lg:border-b-0 lg:border-r border-[#E5E7EB] p-7 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <RentalPortalLogo variant="light" size="md" />

              <div className="pt-2 space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4EE] border border-[#FED7C3] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#C2410C]">
                  Client Onboarding
                </span>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#18181B] leading-tight">
                  Register Your Corporate Lease Desk
                </h1>
                <p className="text-xs leading-relaxed text-[#52525B]">
                  Onboard once with verified GSTIN, PAN, office addresses, and
                  Email OTP to submit stores for rent reduction.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-[11px] text-[#52525B]">
              <div className="rounded-xl bg-white border border-[#E5E7EB] p-3 flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#F15A24] shrink-0" />
                <span className="font-semibold text-[#18181B]">
                  Blind Client–Vendor Privacy
                </span>
              </div>
              <div className="rounded-xl bg-white border border-[#E5E7EB] p-3 flex items-center gap-2.5">
                <FileCheck2 className="w-4 h-4 text-[#F15A24] shrink-0" />
                <span className="font-semibold text-[#18181B]">
                  GSTIN, PAN &amp; Address Compliance
                </span>
              </div>
              <div className="rounded-xl bg-white border border-[#E5E7EB] p-3 flex items-center gap-2.5">
                <MailCheck className="w-4 h-4 text-[#F15A24] shrink-0" />
                <span className="font-semibold text-[#18181B]">
                  6-Digit SMTP Email OTP Security
                </span>
              </div>
            </div>

            <Link
              href="/"
              className="inline-flex items-center gap-2 text-xs font-bold text-[#F15A24] hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Already registered? Back to Sign In</span>
            </Link>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-8 p-6 sm:p-9 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[#E5E7EB]">
              <div>
                <h2 className="text-xl font-extrabold text-[#18181B]">
                  Client Company Sign Up
                </h2>
                <p className="text-xs text-[#52525B] mt-0.5">
                  All statutory and correspondence fields are verified before login creation.
                </p>
              </div>
              <Link
                href="/"
                className="rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] px-3 py-1.5 text-xs font-bold text-[#18181B] inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#F15A24]" />
                <span>Sign In</span>
              </Link>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Company & Statutory Tax IDs (No CIN) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      placeholder="Davaindia / Metro Retail Pvt Ltd"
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

                <div className="sm:col-span-2">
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
              </div>

              {/* Registered Address */}
              <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-3.5 space-y-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#18181B]">
                  Registered Office Address
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                    Street / Building / Complex *
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      value={registeredAddress}
                      onChange={(e) => setRegisteredAddress(e.target.value)}
                      placeholder="Plot 14, BKC Commercial Complex"
                      className="w-full rounded-xl bg-white border border-[#E5E7EB] focus:border-[#F15A24] pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      City *
                    </label>
                    <input
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Mumbai"
                      className="w-full rounded-xl bg-white border border-[#E5E7EB] focus:border-[#F15A24] px-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B] mb-1">
                      State / UT *
                    </label>
                    <select
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full rounded-xl bg-white border border-[#E5E7EB] focus:border-[#F15A24] px-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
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
                      className="w-full rounded-xl bg-white border border-[#E5E7EB] focus:border-[#F15A24] px-3 py-2 text-xs font-mono font-semibold text-[#18181B] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Corresponding Address + Same-as-Registered Checkbox */}
              <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#18181B]">
                    Corresponding Address
                  </span>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#18181B] select-none">
                    <input
                      type="checkbox"
                      checked={sameAsRegistered}
                      onChange={(e) => setSameAsRegistered(e.target.checked)}
                      className="h-4 w-4 rounded border-[#D1D5DB] text-[#F15A24] accent-[#F15A24] cursor-pointer"
                    />
                    <span>Same as Registered Address</span>
                  </label>
                </div>

                {sameAsRegistered ? (
                  <div className="rounded-xl bg-white border border-dashed border-[#D1D5DB] px-3.5 py-2.5 text-xs text-[#52525B]">
                    {formattedRegistered ? (
                      <span>
                        Synced with Registered Address:{" "}
                        <strong className="text-[#18181B]">{formattedRegistered}</strong>
                      </span>
                    ) : (
                      <span>
                        Will automatically match your Registered Office Address above.
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-gray-400 absolute left-3.5 top-2.5" />
                    <textarea
                      required
                      rows={2}
                      value={correspondingAddress}
                      onChange={(e) => setCorrespondingAddress(e.target.value)}
                      placeholder="Enter full corresponding / communication address with city, state & PIN code"
                      className="w-full rounded-xl bg-white border border-[#E5E7EB] focus:border-[#F15A24] pl-10 pr-3 py-2 text-xs font-semibold text-[#18181B] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Single Company Email + Email OTP */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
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

              {/* Password + Strength Meter + Retype Password */}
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
                      {passwordsMatch ? "Passwords match" : "Passwords do not match"}
                    </div>
                  )}
                </div>
              </div>

              <CaptchaBox
                svgDataUrl={captchaSvg}
                answer={captchaAnswer}
                onChange={setCaptchaAnswer}
                onRefresh={refreshCaptcha}
              />

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[11px] font-semibold text-red-700">
                  {error}
                </div>
              )}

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
                  I verify these company details and agree to portal confidentiality.
                </span>
              </button>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white py-3 text-xs font-bold tracking-wide transition disabled:opacity-60"
              >
                {loading
                  ? "Creating Account..."
                  : "Verify OTP & Create Client Account"}
              </button>
            </form>
          </div>
        </div>
      </AuthPageShell>

      <ShutterOverlay phase={shutterPhase} statusText={shutterText} />
    </>
  );
}
