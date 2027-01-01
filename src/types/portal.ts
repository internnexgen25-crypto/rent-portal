export type NegotiationStage =
  | "NOT_ASSIGNED"
  | "ASSIGNED"
  | "IN_DISCUSSION"
  | "REJECTED"
  | "APPROVED";

export type VendorAccessStatus = "LOCKED" | "ACTIVE" | "PAUSED";

export type CaseTrack = "RENT_NEGOTIATION" | "LEASE_RENEWAL";

export type AgreementStatus =
  | "NONE"
  | "DRAFT_PENDING"
  | "DRAFT_CREATED"
  | "PENDING_ADMIN"
  | "SENT_TO_CLIENT"
  | "UNDER_CLIENT_REVIEW"
  | "REVISION_REQUESTED"
  | "CLIENT_APPROVED"
  | "FINAL_DOCUMENT_CREATED"
  | "PENDING_EXECUTION"
  | "APPROVED_SENT"
  | "EXECUTED";

export type AgreementType =
  | "RENT_REDUCTION_ADDENDUM"
  | "LEASE_RENEWAL_AGREEMENT"
  | "LEAVE_AND_LICENSE_AGREEMENT"
  | "SUPPLEMENTAL_LEASE_AMENDMENT";

export type DocumentType =
  | "EXISTING_LEASE"
  | "LEASE_RENEWAL"
  | "DRAFT_AGREEMENT"
  | "FINAL_AGREEMENT"
  | "DRAFT_ADDENDUM"
  | "FINAL_ADDENDUM"
  | "EXECUTED_AGREEMENT"
  | "EXECUTED_ADDENDUM"
  | "SUPPORTING_DOC";

export type UserRole = "ADMIN" | "CLIENT" | "VENDOR" | "ACCOUNTS";

export type CallDirection = "INCOMING" | "OUTGOING";

export type CallOutcome = "ATTENDED" | "NOT_ATTENDED";

export type InvoiceRateType =
  | "SIX_MONTH_SAVINGS_FEE"
  | "THREE_MONTH_SAVINGS_FEE"
  | "ONE_MONTH_RENEWAL_FEE"
  | "ANNUAL_SAVINGS_PCT"
  | "MONTHLY_SAVINGS_PCT"
  | "FIXED_FEE";

export type BillStatus =
  | "NOT_ELIGIBLE"
  | "READY_FOR_BILLING"
  | "DRAFT"
  | "AUTO_SUBMITTED"
  | "SENT"
  | "PARTIALLY_PAID"
  | "APPROVED"
  | "PAID"
  | "OVERDUE"
  | "CANCELLED";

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

export interface PaymentRecordItem {
  id: string;
  billId: string;
  amount: number;
  paymentDate: string;
  method: string;
  referenceNo: string;
  notes: string;
  recordedBy: string;
}

export interface BillingAdjustmentItem {
  id: string;
  billId: string;
  adjustmentType: "CREDIT_NOTE" | "ADJUSTMENT";
  amount: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface AutoBill {
  id: string;
  billNumber: string;
  caseId: string;
  propertyCode: string;
  clientName: string;
  clientUserId?: string;
  vendorId: string;
  negotiatorName: string;
  monthlySavings: number;
  annualSavings: number;
  sixMonthSavings: number;
  rateType: InvoiceRateType;
  rateValue: number;
  commissionAmount: number;
  vendorFeeMonths?: number;
  vendorFeeAmount?: number;
  conveyanceFee: number;
  legalCharges: number;
  otherCharges: number;
  discountAmount: number;
  revisedRentFrom?: string;
  serviceEventType?: string;
  isConsolidated?: boolean;
  consolidatedCaseIds?: string[];
  gstPercent: number;
  gstAmount: number;
  totalBillAmount: number;
  paidAmount: number;
  dueDate?: string;
  sentAt?: string;
  invoiceNotes?: string;
  status: BillStatus;
  submittedAt: string;
  approvedAt?: string;
  paidAt?: string;
  payments?: PaymentRecordItem[];
  adjustments?: BillingAdjustmentItem[];
}

export interface LegalInvoiceItem {
  id: string;
  invoiceNumber: string;
  caseId: string;
  propertyCode: string;
  clientName: string;
  clientUserId?: string;
  stampDutyFee: number;
  registrationFee: number;
  redCrossFee: number;
  otherReceiptedFee: number;
  legalFee: number;
  otherNonReceiptedFee: number;
  receiptedTotal: number;
  nonReceiptedTotal: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  dueDate?: string;
  notes: string;
  status: "DRAFT" | "GENERATED" | "SENT" | "PAID" | "CANCELLED";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole?: string;
  action: string;
  detail: string;
}

export interface VendorAssignmentItem {
  id: string;
  caseId: string;
  vendorId: string;
  vendorName: string;
  assignedBy: string;
  assignedAt: string;
  unassignedAt?: string;
  reason: string;
  isOriginal: boolean;
}

export interface SiteDocumentItem {
  id: string;
  caseId: string;
  docType: DocumentType;
  title: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  version: number;
  uploadedBy: string;
  uploadedByRole: string;
  status: string;
  isClientVisible: boolean;
  remarks: string;
  createdAt: string;
}

export interface AgreementYearRentRow {
  yearIndex: number;
  yearLabel: string;
  period: string;
  monthlyRent: number;
  maintenance: string;
  escalationPct: number;
}

export interface CoLandlordEntry {
  name: string;
  sharePercent: number;
  aadhaar?: string;
  pan?: string;
  gstin?: string;
  age?: string;
  relation?: string;
  address?: string;
  photoBase64?: string;
  signatureBase64?: string;
}

export interface AgreementStructuredData {
  executionDate?: string;
  executionPlace?: string;
  effectiveDate?: string;
  expiryDate?: string;
  previousAgreementDate?: string;
  previousTermStart?: string;
  previousTermEnd?: string;
  // Multi-Landlord / Joint Co-Owners (with Rent Sharing % + Photo & Signature each)
  landlords?: CoLandlordEntry[];
  // Licensor (Primary Landlord / LL) Actual Details
  landlordName?: string;
  landlordAadhaar?: string;
  landlordPan?: string;
  landlordGstin?: string;
  landlordAge?: string;
  landlordRelation?: string;
  landlordAddress?: string;
  landlordPhotoBase64?: string;
  landlordSignatureBase64?: string;
  titleRecital?: string;
  // Licensee (Company & Authorized Signatory) Actual Details
  companyName?: string;
  companyActYear?: string;
  companyGstin?: string;
  companyPan?: string;
  companyRegisteredAddress?: string;
  authorizedSignatoryName?: string;
  authorizedSignatoryAadhaar?: string;
  authorizedSignatoryPan?: string;
  authorizedSignatoryRelation?: string;
  authorizedSignatoryAddress?: string;
  authorizedSignatoryPhotoBase64?: string;
  authorizedSignatorySignatureBase64?: string;
  boardResolutionDate?: string;
  // Premises & Schedule I
  premisesAddress?: string;
  premisesFloor?: string;
  premisesAreaSqYards?: string;
  carpetAreaSqFt?: number;
  businessPurpose?: string;
  jurisdictionCity?: string;
  propertyBoundaries?: string;
  // Negotiated Commercials & Stamp Duty
  negotiatedMonthlyRent?: number;
  rentIncludesGst?: boolean;
  escalationPercent?: number;
  maintenancePerMonth?: string;
  yearlyRents?: AgreementYearRentRow[];
  securityDeposit?: number;
  sdRefundNoticeDays?: number;
  terminationNoticeMonths?: number;
  stampDutyPercent?: string;
  stampDutyOnDeposit?: string;
  gstOnStampDutyPercent?: string;
  stampDutyPaidInAgreement?: string;
  actualStampDutyPaid?: string;
  stampDutyAutoCalculated?: boolean;
  stampDutyCostSharing?: string;
  useCustomDraftBody?: boolean;
  uploadedDraftFileName?: string;
  referenceItems?: {
    id: string;
    title: string;
    refNo?: string;
    refDate?: string;
    notes?: string;
    addedBy?: string;
    addedAt?: string;
  }[];
  // Witnesses
  witness1Name?: string;
  witness1Parentage?: string;
  witness1Address?: string;
  witness2Name?: string;
  witness2Parentage?: string;
  witness2Address?: string;
}

export interface AgreementVersionItem {
  id: string;
  caseId: string;
  versionNumber: number;
  agreementType: AgreementType;
  docStatus: AgreementStatus;
  title: string;
  effectiveDate: string;
  expiryDate: string;
  currentRent: number;
  proposedRent?: number;
  revisedRent: number;
  securityDepositNote: string;
  escalationClause: string;
  specialClauses: string;
  bodyText: string;
  agreementMeta?: AgreementStructuredData;
  clientRemarks: string;
  createdBy: string;
  createdByRole: string;
  approvedBy?: string;
  approvedAt?: string;
  executedAt?: string;
  createdAt: string;
}

export interface LeaseRenewalRecordItem {
  id: string;
  caseId: string;
  renewalCycle: number;
  previousStartDate: string;
  previousEndDate: string;
  newStartDate: string;
  newEndDate: string;
  termMonths: number;
  previousRent: number;
  renewedRent: number;
  rentUnchanged: boolean;
  status: string;
  billingApplicable: boolean;
  notes: string;
  completedAt?: string;
  createdAt: string;
}

export interface SavingsBreakdown {
  oneMonthExistingRent: number;
  oneMonthProposedRent: number;
  oneMonthRevisedRent: number;
  monthlySavings: number;
  projectedMonthlySavings: number;
  annualSavings: number;
  projectedAnnualSavings: number;
  leaseDurationMonths: number;
  remainingLeaseMonths: number;
  thirtySixMonthExistingRent: number;
  thirtySixMonthRevisedRent: number;
  thirtySixMonthSavings: number;
  projectedThirtySixMonthSavings: number;
  remainingLeaseSavings: number;
  projectedRemainingLeaseSavings: number;
  approvedSavingsTotal: number;
  realizedSavingsToDate: number;
  billedSavingsBasis: number;
  daysSincePortalAssignment: number;
  isEffectiveNow: boolean;
}

export interface AppSettingsData {
  id: string;
  defaultLegalCharges: number;
  defaultServiceMonths: number;
  defaultVendorFeeMonths?: number;
  defaultLeaseDurationMonths: number;
  defaultGstPercent: number;
  optionalRenewalOneMonthFee: boolean;
  followUpReminderDays: number;
  slaDiscussionHours: number;
  slaCloseDays: number;
  companyName: string;
  companyGstin: string;
  companyAddress: string;
  bankDetails: string;
  updatedBy: string;
  updatedAt: string;
}

export interface InAppNotificationItem {
  id: string;
  targetRole?: string;
  targetUserId?: string;
  caseId?: string;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  linkTab?: string;
  createdAt: string;
}

export interface NegotiationCase {
  id: string;
  propertyCode: string;
  clientUserId?: string;
  clientAccount?: ClientSummary;
  clientName: string;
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
  proposedRent?: number;
  agreedRent?: number;
  approvedPercent?: number;
  revisedRentEffectiveDate?: string;
  description?: string;
  leaseTermMonths: number;
  leaseEndDate?: string;
  escalationRule?: string;
  partialMonthProration: boolean;
  leaseRenewalEnabled: boolean;
  billingEligible: boolean;
  renewalChargeApplicable: boolean;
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
  agreementMeta?: AgreementStructuredData;
  agreementDraftedBy?: string;
  agreementDraftedAt?: string;
  agreementApprovedBy?: string;
  agreementApprovedAt?: string;
  agreementExecutedAt?: string;
  currentAgreementVersion: number;
  assignedVendorId: string;
  assignedNegotiator: string;
  vendorAccessStatus: VendorAccessStatus;
  scheduledWorkWindow?: string;
  stage: NegotiationStage;
  negotiationProgress: number;
  rejectionFeedbackPending: boolean;
  declineReason?: string;
  reopenCount: number;
  reopenReason?: string;
  notes?: string;
  portalAssignedAt: string;
  originalVendorAssignedAt?: string;
  vendorAssignedAt?: string;
  firstLandlordContactAt?: string;
  lastFollowUpAt?: string;
  nextFollowUpAt?: string;
  expectedCompletionDate?: string;
  negotiationCompletedAt?: string;
  landlordAcceptedAt?: string;
  clientApprovedAt?: string;
  landlordResponseAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
  thirtySixMonthSavings?: number;
  savings?: SavingsBreakdown;
  callLogs: CallLog[];
  vendorHistory?: VendorAssignmentItem[];
  documents?: SiteDocumentItem[];
  agreementVersions?: AgreementVersionItem[];
  renewals?: LeaseRenewalRecordItem[];
  billId?: string;
  createdAt: string;
  updatedAt: string;
  auditTrail: AuditEntry[];
}

export interface PortalDatabase {
  users: UserAccount[];
  cases: NegotiationCase[];
  bills: AutoBill[];
}
