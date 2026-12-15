export const REJECTION_REASONS = [
  "Landlord Not Ready",
  "Landlord Not Responding",
  "Landlord Feedback Pending",
  "Rent Negotiation Unsuccessful",
  "Proposed Rent Rejected",
  "Client Rejected",
  "Lease Renewal Declined",
  "Site Closure",
  "Other",
] as const;

export type RejectionReasonOption = (typeof REJECTION_REASONS)[number];

export const DOCUMENT_TYPES = [
  { value: "EXISTING_LEASE", label: "Existing Lease Agreement" },
  { value: "LEASE_RENEWAL", label: "Lease Renewal Agreement" },
  { value: "DRAFT_AGREEMENT", label: "Draft Agreement" },
  { value: "FINAL_AGREEMENT", label: "Final Agreement" },
  { value: "DRAFT_ADDENDUM", label: "Draft Addendum" },
  { value: "FINAL_ADDENDUM", label: "Final Addendum" },
  { value: "EXECUTED_AGREEMENT", label: "Executed Agreement" },
  { value: "EXECUTED_ADDENDUM", label: "Executed Addendum" },
  { value: "SUPPORTING_DOC", label: "Supporting Legal Document" },
] as const;

export const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  NONE: "Not Drafted",
  DRAFT_PENDING: "Draft Pending",
  DRAFT_CREATED: "Draft Created",
  PENDING_ADMIN: "Draft Created (Admin Review)",
  SENT_TO_CLIENT: "Sent to Client",
  UNDER_CLIENT_REVIEW: "Under Client Review",
  REVISION_REQUESTED: "Revision Requested",
  CLIENT_APPROVED: "Client Approved",
  FINAL_DOCUMENT_CREATED: "Final Document Created",
  PENDING_EXECUTION: "Pending Execution",
  APPROVED_SENT: "Executed",
  EXECUTED: "Executed",
};

export const BILLING_STATUS_LABELS: Record<string, string> = {
  NOT_ELIGIBLE: "Not Eligible",
  READY_FOR_BILLING: "Ready for Billing",
  DRAFT: "Draft Invoice",
  AUTO_SUBMITTED: "Invoice Generated",
  SENT: "Invoice Sent",
  PARTIALLY_PAID: "Partially Paid",
  APPROVED: "Approved for Settlement",
  PAID: "Paid",
  OVERDUE: "Overdue",
  CANCELLED: "Cancelled",
};

export const LEASE_RENEWAL_STEPS = [
  "Site Assigned to Rental Portal",
  "Vendor Assigned",
  "Landlord Contacted",
  "Lease Renewal Discussion",
  "Renewal Terms Finalized",
  "Complete Agreement Draft Created",
  "Agreement Draft Sent to Client Portal",
  "Client Review",
  "Client Approval",
  "Final Agreement Created",
  "Agreement Executed",
  "Lease Renewal Completed",
  "Billing Processed",
] as const;

export const RENT_NEGOTIATION_STEPS = [
  "Site Assigned to Rental Portal",
  "Vendor Assigned",
  "Landlord Discussion",
  "Rent Negotiation Initiated",
  "Revised Rent Proposed",
  "Landlord Acceptance",
  "Negotiated Rent Finalized",
  "Addendum Draft Prepared",
  "Addendum Sent to Client Portal",
  "Client Approval",
  "Final Addendum Created",
  "Addendum Executed",
  "Revised Rent Effective",
  "Savings Realization",
  "Billing",
] as const;

export function formatDateIN(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export const REPORT_PRESETS = [
  { id: "ALL_SITES", title: "All Sites Portfolio", description: "Complete multi-sheet portfolio report for all assigned sites.", adminOnly: false },
  { id: "UNDER_DISCUSSION", title: "Under Discussion Sites", description: "Live negotiations, pending landlord feedback & next follow-ups.", adminOnly: false },
  { id: "APPROVED", title: "Approved Sites", description: "Negotiated rent reductions, effective dates & realized savings.", adminOnly: false },
  { id: "REJECTED", title: "Rejected Sites", description: "Declined/closed negotiations with standardized landlord feedback.", adminOnly: false },
  { id: "LEASE_RENEWAL", title: "Lease Renewal Report", description: "Expiring & renewed leases (including 0% rent-unchanged renewals).", adminOnly: false },
  { id: "RENT_NEGOTIATION", title: "Rent Negotiation Report", description: "Rent cut negotiations & addendum progression.", adminOnly: false },
  { id: "PROJECTED_SAVINGS", title: "Projected Savings Report", description: "Expected monthly, annual & lease-left projected savings.", adminOnly: false },
  { id: "ACTUAL_SAVINGS", title: "Actual & Realized Savings", description: "Confirmed effective-date savings realized to date.", adminOnly: false },
  { id: "AGREEMENTS", title: "Agreement & Addendum Report", description: "Version history, client approval & execution statuses.", adminOnly: false },
  { id: "BILLING", title: "Billing & Invoice Report", description: "6-month fee, ₹1,800 legal charges, GST & payment balances.", adminOnly: false },
  { id: "UPCOMING_EXPIRY", title: "Upcoming Lease Expiry", description: "Stores approaching expiry window requiring renewal.", adminOnly: false },
  { id: "CLIENT_EXECUTIVE", title: "Client Executive Summary", description: "Board-ready executive portfolio metrics workbook.", adminOnly: false },
  { id: "VENDOR_PERFORMANCE", title: "Vendor Performance (Admin)", description: "Vendor assignment, completion rates & avg TAT.", adminOnly: true },
] as const;
