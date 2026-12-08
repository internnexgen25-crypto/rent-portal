import nodemailer from "nodemailer";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/types/portal";

export type PortalEmailEvent =
  | "OTP_VERIFICATION"
  | "WELCOME_SIGNUP"
  | "CLIENT_SUBMITTED"
  | "SITE_UPLOADED"
  | "SITE_ASSIGNED"
  | "STAGE_IN_DISCUSSION"
  | "STAGE_APPROVED"
  | "STAGE_REJECTED"
  | "INVOICE_GENERATED"
  | "INVOICE_APPROVED"
  | "INVOICE_PAID";

interface EmailDetailRow {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

interface BuildEmailInput {
  badgeText: string;
  badgeTone: "orange" | "blue" | "green" | "red" | "dark";
  headline: string;
  recipientName: string;
  intro: string;
  rows: EmailDetailRow[];
  noteTitle?: string;
  noteBody?: string;
  footerText?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function createSmtpTransporter() {
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true" || port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER?.trim(),
      pass: process.env.SMTP_PASS?.replace(/\s+/g, ""),
    },
  });
}

export function buildRentalEmailHtml(input: BuildEmailInput): {
  html: string;
  text: string;
} {
  const badgeBg =
    input.badgeTone === "green"
      ? "#059669"
      : input.badgeTone === "blue"
      ? "#2563EB"
      : input.badgeTone === "red"
      ? "#DC2626"
      : input.badgeTone === "dark"
      ? "#121214"
      : "#FF5800";

  const rowsHtml = input.rows
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #F3F4F6;font-size:12px;font-weight:600;color:#52525B;width:40%;">${escapeHtml(
          r.label
        )}</td>
        <td style="padding:10px 14px;border-bottom:1px solid #F3F4F6;font-size:13px;font-weight:${
          r.highlight ? "700" : "600"
        };color:${r.highlight ? "#F15A24" : "#18181B"};text-align:right;">${escapeHtml(
        r.value
      )}</td>
      </tr>`
    )
    .join("");

  const noteHtml = input.noteBody
    ? `
      <div style="margin-top:18px;padding:14px 16px;border-radius:12px;background-color:#F8F9FB;border:1px solid #E5E7EB;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#52525B;margin-bottom:4px;">${escapeHtml(
          input.noteTitle || "Summary Notes"
        )}</div>
        <div style="font-size:13px;line-height:1.5;color:#18181B;">${escapeHtml(
          input.noteBody
        )}</div>
      </div>`
    : "";

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px 12px;background-color:#F5F6F8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181B;">
  <div style="max-width:580px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:18px;overflow:hidden;">
    <div style="background-color:#18181B;padding:22px 26px;">
      <span style="display:inline-block;background-color:#F15A24;color:#FFFFFF;font-size:11px;font-weight:800;letter-spacing:0.12em;padding:5px 10px;border-radius:8px;">RENTAL PORTAL</span>
      <div style="margin-top:10px;font-size:18px;font-weight:800;color:#FFFFFF;line-height:1.3;">${escapeHtml(
        input.headline
      )}</div>
    </div>
    <div style="height:4px;background-color:#F15A24;"></div>
    <div style="padding:24px 26px;">
      <div style="margin-bottom:14px;">
        <span style="display:inline-block;background-color:${badgeBg};color:#FFFFFF;font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;padding:4px 10px;border-radius:999px;">${escapeHtml(
          input.badgeText
        )}</span>
      </div>
      <p style="margin:0 0 10px;font-size:14px;font-weight:700;color:#18181B;">Hi ${escapeHtml(
        input.recipientName
      )},</p>
      <p style="margin:0 0 18px;font-size:13.5px;line-height:1.6;color:#52525B;">${escapeHtml(
        input.intro
      )}</p>

      <table style="width:100%;border-collapse:collapse;border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;background-color:#FFFFFF;">
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      ${noteHtml}

      <div style="margin-top:22px;padding-top:16px;border-top:1px solid #E5E7EB;font-size:11.5px;color:#71717A;line-height:1.5;">
        ${escapeHtml(
          input.footerText ||
            "This automated notification was sent by Rental Portal via verified SMTP."
        )}
      </div>
    </div>
  </div>
</body>
</html>`;

  const textLines = [
    `RENTAL PORTAL - ${input.badgeText}`,
    input.headline,
    "",
    `Hi ${input.recipientName},`,
    input.intro,
    "",
    ...input.rows.map((r) => `- ${r.label}: ${r.value}`),
    ...(input.noteBody
      ? ["", `${input.noteTitle || "Notes"}: ${input.noteBody}`]
      : []),
  ];

  return { html, text: textLines.join("\n") };
}

export async function sendPortalEmail(params: {
  recipientEmail: string;
  subject: string;
  template: BuildEmailInput;
  attachments?: EmailAttachment[];
  strict?: boolean;
}): Promise<boolean> {
  if (!isSmtpConfigured()) {
    if (params.strict) {
      throw new Error(
        "Email SMTP is not configured. Set SMTP_USER and SMTP_PASS (Gmail App Password) in .env."
      );
    }
    return false;
  }

  const { html, text } = buildRentalEmailHtml(params.template);
  const transporter = createSmtpTransporter();
  await transporter.sendMail({
    from:
      process.env.SMTP_FROM?.trim() ||
      `Rental Portal <${process.env.SMTP_USER}>`,
    to: params.recipientEmail,
    subject: params.subject,
    text,
    html,
    ...(params.attachments?.length
      ? {
          attachments: params.attachments.map((att) => ({
            filename: att.filename,
            content: att.content,
            contentType: att.contentType || "application/pdf",
          })),
        }
      : {}),
  });
  return true;
}

export async function getActiveUsersByRole(role: UserRole) {
  return prisma.user.findMany({
    where: { role, active: true },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });
}
