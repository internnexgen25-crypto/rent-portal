export type NegotiationStage =
  | "NOT_ASSIGNED"
  | "ASSIGNED"
  | "IN_DISCUSSION"
  | "REJECTED"
  | "APPROVED";

export type VendorAccessStatus = "LOCKED" | "ACTIVE" | "PAUSED";

export type CaseTrack = "RENT_NEGOTIATION" | "LEASE_RENEWAL";

export type AgreementStatus = "NONE" | "PENDING_ADMIN" | "APPROVED_SENT";

export type AgreementType =
  | "RENT_REDUCTION_ADDENDUM"
  | "LEASE_RENEWAL_AGREEMENT"
  | "LEAVE_AND_LICENSE_AGREEMENT"
  | "SUPPLEMENTAL_LEASE_AMENDMENT";

export type UserRole = "ADMIN" | "CLIENT" | "VENDOR" | "ACCOUNTS";

export type CallDirection = "INCOMING" | "OUTGOING";

export type CallOutcome = "ATTENDED" | "NOT_ATTENDED";

export type InvoiceRateType =
  | "ANNUAL_SAVINGS_PCT"
  | "MONTHLY_SAVINGS_PCT"
  | "FIXED_FEE";

export interface UserAccount {
  id: string;
  name: string;
  authorizedPerson?: string;
  email: string;
  phone: string;
  role: UserRole;
  passwordHash: string;
  cin?: string;
  cinVerified?: boolean;
  cinCompanyName?: string;
  gstin?: string;
  pan?: string;
  registeredAddress?: string;
  correspondingAddress?: string;
  city?: string;
  state?: string;
  pincode?: string;
  emailVerified?: boolean;
  active: boolean;
  createdAt: string;
}

export type PublicUser = Omit<UserAccount, "passwordHash">;

export interface ClientSummary {
  id: string;
  name: string;
  authorizedPerson?: string;
  email: string;
  phone: string;
  cin?: string;
  cinVerified?: boolean;
  gstin?: string;
  pan?: string;
  registeredAddress?: string;
  correspondingAddress?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export interface CallLog {
  id: string;
  caseId: string;
  vendorId: string;
  vendorName: string;
  phoneNumber: string;
  direction: CallDirection;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  outcome: CallOutcome;
  resultingStage?: NegotiationStage;
  discussedRent?: number;
  notes: string;
}

export interface AutoBill {
  id: string;
  billNumber: string;
  caseId: string;
  propertyCode: string;
  clientName: string;
  vendorId: string;
  negotiatorName: string;
  monthlySavings: number;
  annualSavings: number;
  rateType: InvoiceRateType;
  rateValue: number;
  commissionAmount: number;
  conveyanceFee: number;
  gstPercent: number;
  gstAmount: number;
  totalBillAmount: number;
  invoiceNotes?: string;
  status: "AUTO_SUBMITTED" | "APPROVED" | "PAID";
  submittedAt: string;
  approvedAt?: string;
  paidAt?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole?: string;
  action: string;
  detail: string;
}

export interface NegotiationCase {
  id: string;
  propertyCode: string;
  clientUserId?: string; // Redacted for VENDOR
  clientAccount?: ClientSummary; // Visible ONLY to ADMIN / ACCOUNTS; redacted for VENDOR
  clientName: string; // Store / Premises Name
  premisesType: string;
  carpetAreaSqFt?: number;
  landlordName: string;
  storePhone: string;
  landlordPhone: string;
  landlordPan?: string;
  landlordGstin?: string;
  agreementRegNo?: string;
  area: string;
  propertyAddress: string;
  city: string;
  state: string;
  pincode: string;
  wardZone?: string;
  liveDate: string;
  currentRent: number;
  securityDeposit?: number;
  targetRent: number;
  agreedRent?: number;
  approvedPercent?: number;
  description?: string;
  leaseTermMonths: number;
  leaseEndDate?: string;
  caseTrack: CaseTrack;
  trackReason?: string;
  daysToExpiry?: number | null;
  agreementStatus: AgreementStatus;
  agreementType?: AgreementType;
  agreementTitle?: string;
  agreementEffectiveDate?: string;
  agreementRenewalMonths?: number;
  agreementNoticeDays?: number;
  agreementLockInMonths?: number;
  agreementSecurityDepositNote?: string;
  agreementGstMode?: "FCM" | "RCM";
  agreementSpecialClauses?: string;
  agreementBody?: string;
  agreementDraftedBy?: string;
  agreementDraftedAt?: string;
  agreementApprovedBy?: string;
  agreementApprovedAt?: string;
  assignedVendorId: string; // Redacted ("") for CLIENT
  assignedNegotiator: string; // Redacted for CLIENT
  vendorAccessStatus: VendorAccessStatus;
  scheduledWorkWindow?: string;
  stage: NegotiationStage;
  declineReason?: string;
  notes?: string;
  callLogs: CallLog[]; // Empty ([]) for CLIENT
  billId?: string;
  createdAt: string;
  updatedAt: string;
  auditTrail: AuditEntry[];
}

export interface BenchmarkCaseSample {
  id: string;
  region: string;
  category: string;
  track: CaseTrack;
  beforeRent: number;
  afterRent: number;
  monthlySaved: number;
  reductionPct: number;
}

export interface PortalTrackRecord {
  totalSitesManaged: number;
  totalApprovedDeals: number;
  totalMonthlySaved: number;
  totalAnnualSaved: number;
  avgReductionPct: number;
  bestReductionPct: number;
  recentBenchmarks: BenchmarkCaseSample[];
}

export interface PortalDatabase {
  users: UserAccount[];
  cases: NegotiationCase[];
  bills: AutoBill[];
}
