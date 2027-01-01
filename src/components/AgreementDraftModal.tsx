"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileCheck2,
  FileText,
  IndianRupee,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import {
  AgreementStatus,
  AgreementStructuredData,
  AgreementType,
  CoLandlordEntry,
  DocumentType,
  NegotiationCase,
  SiteDocumentItem,
  UserRole,
} from "@/types/portal";
import { DOCUMENT_STATUS_LABELS, DOCUMENT_TYPES } from "@/lib/constants";
import {
  buildLegalAgreementDraft,
  buildYearlyRentSchedule,
  calculateAutoStampDuty,
  computeAgreementExpiryDate,
  formatLegalOrdinalDate,
  parseEscalationPercent,
} from "@/lib/leaseClassifier";
import { getEffectiveSavingsBaseline } from "@/lib/savingsEngine";
import PdfPreviewModal from "./PdfPreviewModal";

interface AgreementDraftModalProps {
  siteCase: NegotiationCase;
  role: UserRole;
  onClose: () => void;
  onSaved: (updated: NegotiationCase) => Promise<void>;
}

type ModalTab = "commercials" | "landlord" | "company" | "documents" | "preview";

function readAndShrinkImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 220;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Invalid image file"));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function getWorkflowStepIndex(status: AgreementStatus): number {
  switch (status) {
    case "NONE":
    case "DRAFT_PENDING":
      return 0;
    case "DRAFT_CREATED":
    case "PENDING_ADMIN":
      return 1;
    case "SENT_TO_CLIENT":
    case "UNDER_CLIENT_REVIEW":
    case "REVISION_REQUESTED":
      return 2;
    case "CLIENT_APPROVED":
    case "FINAL_DOCUMENT_CREATED":
    case "PENDING_EXECUTION":
      return 3;
    case "EXECUTED":
      return 4;
    default:
      return 0;
  }
}

const INPUT_CLS =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F15A24] focus:ring-2 focus:ring-[#F15A24]/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-600";

const LABEL_CLS = "block text-sm font-semibold text-slate-700 mb-1.5";

export function AgreementDraftModal({
  siteCase,
  role,
  onClose,
  onSaved,
}: AgreementDraftModalProps) {
  const maskClient = role === "VENDOR";
  const initialTemplate = buildLegalAgreementDraft(siteCase, {
    maskClientIdentity: maskClient,
  });

  const [activeTab, setActiveTab] = useState<ModalTab>("commercials");
  const [agreementType, setAgreementType] = useState<AgreementType>(
    siteCase.agreementType || initialTemplate.agreementType
  );
  const [agreementTitle, setAgreementTitle] = useState(
    siteCase.agreementTitle || initialTemplate.agreementTitle
  );
  const [effectiveDate, setEffectiveDate] = useState(
    siteCase.agreementEffectiveDate || initialTemplate.agreementEffectiveDate
  );
  const [renewalMonths, setRenewalMonths] = useState(
    String(
      siteCase.agreementRenewalMonths ?? initialTemplate.agreementRenewalMonths
    )
  );
  const [noticeDays, setNoticeDays] = useState(
    String(siteCase.agreementNoticeDays ?? initialTemplate.agreementNoticeDays)
  );
  const [lockInMonths, setLockInMonths] = useState(
    String(
      siteCase.agreementLockInMonths ?? initialTemplate.agreementLockInMonths
    )
  );
  const [securityDepositNote, setSecurityDepositNote] = useState(
    siteCase.agreementSecurityDepositNote ||
      initialTemplate.agreementSecurityDepositNote
  );
  const [specialClauses, setSpecialClauses] = useState(
    siteCase.agreementSpecialClauses || ""
  );
  const [escalationClause, setEscalationClause] = useState(
    siteCase.escalationRule || ""
  );
  const [agreementBody, setAgreementBody] = useState(
    siteCase.agreementBody || initialTemplate.agreementBody
  );
  const [meta, setMeta] = useState<AgreementStructuredData>(() => ({
    ...initialTemplate.agreementMeta,
    ...(siteCase.agreementMeta || {}),
  }));

  const [showStampDuty, setShowStampDuty] = useState(true);
  const [autoStampEnabled, setAutoStampEnabled] = useState<boolean>(
    siteCase.agreementMeta?.stampDutyAutoCalculated ??
      !siteCase.agreementMeta?.stampDutyPaidInAgreement
  );
  const [showWitnesses, setShowWitnesses] = useState(
    Boolean(
      siteCase.agreementMeta?.witness1Name ||
        siteCase.agreementMeta?.witness2Name
    )
  );

  const [submitting, setSubmitting] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const isReadOnlyClient = role === "CLIENT" || role === "ACCOUNTS";
  const isCompanyReadOnly = role === "ACCOUNTS" || role === "VENDOR";
  const clientCanDecide =
    role === "CLIENT" &&
    (siteCase.agreementStatus === "SENT_TO_CLIENT" ||
      siteCase.agreementStatus === "UNDER_CLIENT_REVIEW" ||
      siteCase.agreementStatus === "REVISION_REQUESTED");

  const monthsCount = Math.max(1, Number(renewalMonths) || 60);
  const computedExpiryDate = useMemo(
    () =>
      meta.expiryDate ||
      computeAgreementExpiryDate(effectiveDate, monthsCount),
    [meta.expiryDate, effectiveDate, monthsCount]
  );

  const escalationPct =
    meta.escalationPercent ?? parseEscalationPercent(escalationClause || "5%");
  const negotiatedMonthlyRent =
    meta.negotiatedMonthlyRent ?? siteCase.agreedRent ?? siteCase.targetRent;

  const computedSchedule = useMemo(
    () =>
      buildYearlyRentSchedule({
        baseRent: negotiatedMonthlyRent,
        months: monthsCount,
        escalationPct,
        effectiveDate,
        maintenance: meta.maintenancePerMonth || "Zero",
      }),
    [
      negotiatedMonthlyRent,
      monthsCount,
      escalationPct,
      effectiveDate,
      meta.maintenancePerMonth,
    ]
  );

  const updateMeta = <K extends keyof AgreementStructuredData>(
    key: K,
    value: AgreementStructuredData[K]
  ) => {
    setMeta((prev) => ({ ...prev, [key]: value }));
  };

  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  // Attach vs Reference Documents state inside Agreement Modal
  const [modalDocs, setModalDocs] = useState<SiteDocumentItem[]>(
    () => siteCase.documents || []
  );
  const attachFileRef = useRef<HTMLInputElement>(null);
  const refFileRef = useRef<HTMLInputElement>(null);
  const [attachDocType, setAttachDocType] =
    useState<DocumentType>("EXECUTED_AGREEMENT");
  const [attachTitle, setAttachTitle] = useState("");
  const [attachRemarks, setAttachRemarks] = useState("");
  const [attachClientVisible, setAttachClientVisible] = useState(true);
  const [refTitle, setRefTitle] = useState("");
  const [refDocType, setRefDocType] =
    useState<DocumentType>("EXISTING_LEASE");
  const [refRemarks, setRefRemarks] = useState("");
  const [uploadingSection, setUploadingSection] = useState<
    "ATTACH" | "REFERENCE" | null
  >(null);
  const [refNoteTitle, setRefNoteTitle] = useState("");
  const [refNoteNo, setRefNoteNo] = useState("");
  const [refNoteDate, setRefNoteDate] = useState("");
  const [refNoteNotes, setRefNoteNotes] = useState("");
  const [docStatusMsg, setDocStatusMsg] = useState<string | null>(null);
  const draftUploadRef = useRef<HTMLInputElement>(null);
  const [uploadingDraft, setUploadingDraft] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");

  const handleUploadEditableDraft = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setDocStatusMsg(null);
    setUploadingDraft(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);

      const parseRes = await fetch(
        `/api/cases/${siteCase.id}/agreement/parse-draft`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: file.name, dataBase64: base64 }),
        }
      );
      const parseData = await parseRes.json();
      if (!parseRes.ok) {
        setError(parseData.error || "Could not read draft file.");
        return;
      }

      setAgreementBody(parseData.text);
      setMeta((prev) => ({
        ...prev,
        useCustomDraftBody: true,
        uploadedDraftFileName: file.name,
      }));
      setActiveTab("preview");

      // Also attach uploaded source draft into Site Documents cleanly
      try {
        const docRes = await fetch(`/api/cases/${siteCase.id}/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            docType: "DRAFT_AGREEMENT",
            title: `Uploaded Editable Draft — ${file.name}`,
            fileName: file.name,
            mimeType:
              file.type ||
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            dataBase64: base64,
            isClientVisible: role === "CLIENT" ? true : false,
            remarks: "Imported into Draft Editor",
          }),
        });
        if (docRes.ok) {
          const docJson = await docRes.json();
          if (docJson.document) {
            setModalDocs((prev) => [docJson.document, ...prev]);
          }
        }
      } catch {
        // Non-fatal if binary archival fails while text import succeeded
      }

      setDocStatusMsg(
        `Loaded "${file.name}" (${parseData.paragraphCount} paragraphs) into Draft Editor. Edit below and click Save Draft to update PDF & Word (.docx).`
      );
    } catch {
      setError("Failed to upload and read draft file.");
    } finally {
      setUploadingDraft(false);
      if (draftUploadRef.current) draftUploadRef.current.value = "";
    }
  };

  const handleFindReplaceDraft = () => {
    if (!findText) return;
    setAgreementBody((prev) => prev.split(findText).join(replaceText));
  };

  const stampRateNum = useMemo(() => {
    const raw = Number.parseFloat(String(meta.stampDutyPercent || "1.50"));
    return Number.isFinite(raw) && raw >= 0 ? raw : 1.5;
  }, [meta.stampDutyPercent]);

  const autoStampCalc = useMemo(
    () => calculateAutoStampDuty(computedSchedule, stampRateNum),
    [computedSchedule, stampRateNum]
  );

  useEffect(() => {
    if (!autoStampEnabled || isReadOnlyClient) return;
    const formatted = `Rs. ${autoStampCalc.roundedStampDuty.toLocaleString("en-IN")}/-`;
    setMeta((prev) => {
      if (
        prev.stampDutyPaidInAgreement === formatted &&
        prev.actualStampDutyPaid === formatted &&
        prev.stampDutyAutoCalculated === true &&
        (prev.stampDutyPercent || "1.50") === stampRateNum.toFixed(2)
      ) {
        return prev;
      }
      return {
        ...prev,
        stampDutyPercent: prev.stampDutyPercent || stampRateNum.toFixed(2),
        stampDutyPaidInAgreement: formatted,
        actualStampDutyPaid: formatted,
        stampDutyAutoCalculated: true,
      };
    });
  }, [autoStampEnabled, autoStampCalc.roundedStampDuty, stampRateNum, isReadOnlyClient]);

  const handleModalDocUpload = async (
    section: "ATTACH" | "REFERENCE",
    file: File | undefined
  ) => {
    if (!file) return;
    setError(null);
    setDocStatusMsg(null);
    setUploadingSection(section);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      const isRef = section === "REFERENCE";
      const chosenType = isRef ? refDocType : attachDocType;
      const chosenTitle = (isRef ? refTitle : attachTitle).trim() || file.name;
      const rawRem = (isRef ? refRemarks : attachRemarks).trim();
      const taggedRemarks = isRef
        ? `[REF]${rawRem ? " " + rawRem : ""}`
        : rawRem;

      const res = await fetch(`/api/cases/${siteCase.id}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType: chosenType,
          title: chosenTitle,
          fileName: file.name,
          mimeType: file.type || "application/pdf",
          dataBase64: base64,
          isClientVisible: isRef ? true : attachClientVisible,
          remarks: taggedRemarks,
          markExecuted:
            role === "ADMIN" &&
            !isRef &&
            (chosenType === "EXECUTED_AGREEMENT" ||
              chosenType === "EXECUTED_ADDENDUM"),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not upload document.");
        return;
      }
      if (data.document) {
        setModalDocs((prev) => [data.document, ...prev]);
      }
      if (isRef) {
        setRefTitle("");
        setRefRemarks("");
      } else {
        setAttachTitle("");
        setAttachRemarks("");
      }
      setDocStatusMsg(
        isRef
          ? `Reference file "${chosenTitle}" uploaded cleanly.`
          : `Document "${chosenTitle}" attached cleanly.`
      );
    } catch {
      setError("Failed to upload file. Please keep size under 6 MB.");
    } finally {
      setUploadingSection(null);
      if (attachFileRef.current) attachFileRef.current.value = "";
      if (refFileRef.current) refFileRef.current.value = "";
    }
  };

  const handleDeleteModalDoc = async (docId: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/cases/${siteCase.id}/documents/${docId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Could not delete document.");
        return;
      }
      setModalDocs((prev) => prev.filter((d) => d.id !== docId));
      setDocStatusMsg("Document removed.");
    } catch {
      setError("Network error deleting document.");
    }
  };

  const handleAddReferenceCitation = () => {
    if (!refNoteTitle.trim()) return;
    const entry = {
      id: `ref-${Date.now()}`,
      title: refNoteTitle.trim(),
      refNo: refNoteNo.trim() || undefined,
      refDate: refNoteDate.trim() || undefined,
      notes: refNoteNotes.trim() || undefined,
      addedBy: role,
      addedAt: new Date().toISOString(),
    };
    setMeta((prev) => ({
      ...prev,
      referenceItems: [entry, ...(prev.referenceItems || [])],
    }));
    setRefNoteTitle("");
    setRefNoteNo("");
    setRefNoteDate("");
    setRefNoteNotes("");
    setDocStatusMsg("Reference note added (click Save Draft to persist with agreement).");
  };

  const handleRemoveReferenceCitation = (refId: string) => {
    setMeta((prev) => ({
      ...prev,
      referenceItems: (prev.referenceItems || []).filter((r) => r.id !== refId),
    }));
  };

  const attachedDocsList = useMemo(
    () =>
      modalDocs.filter(
        (d) =>
          d.docType !== "EXISTING_LEASE" &&
          !(d.remarks || "").trim().startsWith("[REF]")
      ),
    [modalDocs]
  );
  const referenceDocsList = useMemo(
    () =>
      modalDocs.filter(
        (d) =>
          d.docType === "EXISTING_LEASE" ||
          (d.remarks || "").trim().startsWith("[REF]")
      ),
    [modalDocs]
  );

  const landlordsList: CoLandlordEntry[] = useMemo(() => {
    if (meta.landlords && meta.landlords.length > 0) {
      return meta.landlords;
    }
    return [
      {
        name: meta.landlordName ?? siteCase.landlordName ?? "",
        sharePercent: 100,
        aadhaar: meta.landlordAadhaar ?? "",
        pan: meta.landlordPan ?? siteCase.landlordPan ?? "",
        gstin: meta.landlordGstin ?? siteCase.landlordGstin ?? "",
        age: meta.landlordAge ?? "",
        relation: meta.landlordRelation ?? "",
        address: meta.landlordAddress ?? "",
        photoBase64: meta.landlordPhotoBase64 ?? "",
        signatureBase64: meta.landlordSignatureBase64 ?? "",
      },
    ];
  }, [meta, siteCase]);

  const totalSharePercent = useMemo(
    () =>
      Number(
        landlordsList
          .reduce((acc, ll) => acc + (Number(ll.sharePercent) || 0), 0)
          .toFixed(2)
      ),
    [landlordsList]
  );

  const applyLandlordsList = (nextList: CoLandlordEntry[]) => {
    const first = nextList[0];
    setMeta((prev) => ({
      ...prev,
      landlords: nextList,
      landlordName: first?.name ?? prev.landlordName,
      landlordAadhaar: first?.aadhaar ?? prev.landlordAadhaar,
      landlordPan: first?.pan ?? prev.landlordPan,
      landlordGstin: first?.gstin ?? prev.landlordGstin,
      landlordAge: first?.age ?? prev.landlordAge,
      landlordRelation: first?.relation ?? prev.landlordRelation,
      landlordAddress: first?.address ?? prev.landlordAddress,
      landlordPhotoBase64: first?.photoBase64 ?? prev.landlordPhotoBase64,
      landlordSignatureBase64: first?.signatureBase64 ?? prev.landlordSignatureBase64,
    }));
  };

  const handleLandlordCountChange = (count: number) => {
    const clamped = Math.max(1, Math.min(6, count));
    const evenShare = Number((100 / clamped).toFixed(2));
    const nextList: CoLandlordEntry[] = [];
    for (let i = 0; i < clamped; i++) {
      const existing = landlordsList[i];
      const lastRemainder =
        i === clamped - 1
          ? Number((100 - evenShare * (clamped - 1)).toFixed(2))
          : evenShare;
      nextList.push(
        existing
          ? { ...existing, sharePercent: lastRemainder }
          : {
              name: "",
              sharePercent: lastRemainder,
              aadhaar: "",
              pan: "",
              gstin: "",
              age: "",
              relation: "",
              address: "",
              photoBase64: "",
              signatureBase64: "",
            }
      );
    }
    applyLandlordsList(nextList);
  };

  const handleSplitEqually = () => {
    const count = landlordsList.length;
    const even = Number((100 / count).toFixed(2));
    const nextList = landlordsList.map((ll, i) => ({
      ...ll,
      sharePercent:
        i === count - 1
          ? Number((100 - even * (count - 1)).toFixed(2))
          : even,
    }));
    applyLandlordsList(nextList);
  };

  const updateCoLandlord = (index: number, patch: Partial<CoLandlordEntry>) => {
    const nextList = landlordsList.map((ll, i) =>
      i === index ? { ...ll, ...patch } : ll
    );
    applyLandlordsList(nextList);
  };

  const handleCoLandlordImage = async (
    index: number,
    field: "photoBase64" | "signatureBase64",
    file: File | undefined
  ) => {
    if (!file) return;
    try {
      const dataUrl = await readAndShrinkImageToDataUrl(file);
      updateCoLandlord(index, { [field]: dataUrl });
    } catch {
      setError("Could not process image. Please choose a valid PNG or JPG.");
    }
  };

  const handlePhotoUpload = async (
    field:
      | "landlordPhotoBase64"
      | "landlordSignatureBase64"
      | "authorizedSignatoryPhotoBase64"
      | "authorizedSignatorySignatureBase64",
    file: File | undefined
  ) => {
    if (!file) return;
    try {
      const dataUrl = await readAndShrinkImageToDataUrl(file);
      updateMeta(field, dataUrl);
    } catch {
      setError("Could not process image. Please choose a valid PNG or JPG.");
    }
  };

  const handleAutoFillFromSite = () => {
    const fresh = buildLegalAgreementDraft(siteCase, {
      agreementType,
      maskClientIdentity: maskClient,
    });
    setEffectiveDate(fresh.agreementEffectiveDate);
    setRenewalMonths(String(fresh.agreementRenewalMonths));
    setNoticeDays(String(fresh.agreementNoticeDays));
    setLockInMonths(String(fresh.agreementLockInMonths));
    setSecurityDepositNote(fresh.agreementSecurityDepositNote);
    setMeta((prev) => ({
      ...fresh.agreementMeta,
      landlordPhotoBase64: prev.landlordPhotoBase64 || fresh.agreementMeta.landlordPhotoBase64,
      landlordSignatureBase64:
        prev.landlordSignatureBase64 || fresh.agreementMeta.landlordSignatureBase64,
      authorizedSignatoryPhotoBase64:
        prev.authorizedSignatoryPhotoBase64 ||
        fresh.agreementMeta.authorizedSignatoryPhotoBase64,
      authorizedSignatorySignatureBase64:
        prev.authorizedSignatorySignatureBase64 ||
        fresh.agreementMeta.authorizedSignatorySignatureBase64,
    }));
    setAgreementTitle(fresh.agreementTitle);
    setAgreementBody(fresh.agreementBody);
  };

  const handleRegenerate = (nextType: AgreementType = agreementType) => {
    const nextMeta: AgreementStructuredData = {
      ...meta,
      effectiveDate,
      expiryDate: computeAgreementExpiryDate(effectiveDate, monthsCount),
      negotiatedMonthlyRent,
      escalationPercent: escalationPct,
      yearlyRents: computedSchedule,
      terminationNoticeMonths: Math.max(
        1,
        Math.round((Number(noticeDays) || 60) / 30)
      ),
    };
    const regenerated = buildLegalAgreementDraft(
      {
        ...siteCase,
        caseTrack:
          nextType === "LEASE_RENEWAL_AGREEMENT" ||
          nextType === "SUPPLEMENTAL_LEASE_AMENDMENT" ||
          nextType === "LEAVE_AND_LICENSE_AGREEMENT"
            ? "LEASE_RENEWAL"
            : siteCase.caseTrack,
        agreedRent: negotiatedMonthlyRent,
        escalationRule: escalationClause || `${escalationPct}% p.a.`,
        agreementMeta: nextMeta,
      },
      {
        agreementType: nextType,
        effectiveDate,
        renewalMonths: monthsCount,
        noticeDays: Number(noticeDays) || undefined,
        lockInMonths: Number(lockInMonths) || undefined,
        securityDepositNote,
        specialClauses,
        maskClientIdentity: maskClient,
        agreementMeta: nextMeta,
      }
    );
    setMeta(regenerated.agreementMeta);
    setAgreementTitle(regenerated.agreementTitle);
    setAgreementBody(regenerated.agreementBody);
  };

  const submitAgreement = async (
    mode:
      | "DRAFT"
      | "SEND_TO_CLIENT"
      | "FINAL_DOCUMENT_CREATED"
      | "PENDING_EXECUTION"
      | "EXECUTE"
  ) => {
    setError(null);
    setSubmitting(true);
    try {
      const nextStatus: AgreementStatus | undefined =
        mode === "FINAL_DOCUMENT_CREATED"
          ? "FINAL_DOCUMENT_CREATED"
          : mode === "PENDING_EXECUTION"
          ? "PENDING_EXECUTION"
          : mode === "EXECUTE"
          ? "EXECUTED"
          : undefined;

      const syncedMeta: AgreementStructuredData = {
        ...meta,
        effectiveDate,
        expiryDate: computeAgreementExpiryDate(effectiveDate, monthsCount),
        negotiatedMonthlyRent,
        escalationPercent: escalationPct,
        yearlyRents: computedSchedule,
        terminationNoticeMonths: Math.max(
          1,
          Math.round((Number(noticeDays) || 60) / 30)
        ),
      };

      const res = await fetch(`/api/cases/${siteCase.id}/agreement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agreementType,
          agreementTitle,
          agreementEffectiveDate: effectiveDate,
          agreementRenewalMonths: monthsCount,
          agreementNoticeDays: Number(noticeDays) || 30,
          agreementLockInMonths: Number(lockInMonths) || 0,
          agreementSecurityDepositNote: securityDepositNote,
          agreementSpecialClauses: specialClauses,
          escalationClause: escalationClause || `${escalationPct}% p.a.`,
          agreementBody,
          agreementMeta: syncedMeta,
          nextStatus,
          sendToClient: mode === "SEND_TO_CLIENT",
          markExecuted: mode === "EXECUTE",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not process agreement.");
        return;
      }
      await onSaved(data.case);
      onClose();
    } catch {
      setError("Network error while saving agreement.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveClientCompanyDetails = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/cases/${siteCase.id}/agreement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientSaveCompanyDetails: true,
          agreementMeta: meta,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save company & signatory details.");
        return;
      }
      await onSaved(data.case);
      onClose();
    } catch {
      setError("Network error while saving company details.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientDecision = async (approve: boolean) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/cases/${siteCase.id}/agreement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientApprove: approve,
          clientRequestRevision: !approve,
          revisionNotes: revisionNote.trim() || undefined,
          agreementMeta: meta,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not submit decision.");
        return;
      }
      await onSaved(data.case);
      onClose();
    } catch {
      setError("Network error while submitting decision.");
    } finally {
      setSubmitting(false);
    }
  };

  const modalSavingsBaseline = getEffectiveSavingsBaseline(siteCase);
  const monthlySaving = modalSavingsBaseline - negotiatedMonthlyRent;
  const currentStepIdx = getWorkflowStepIndex(siteCase.agreementStatus);
  const workflowSteps = [
    "Draft",
    "Admin Review",
    "Client Review",
    "Approved",
    "Executed",
  ];

  const tabOrder: ModalTab[] = maskClient
    ? ["commercials", "landlord", "documents", "preview"]
    : ["commercials", "landlord", "company", "documents", "preview"];

  const currentTabIdx = tabOrder.indexOf(activeTab);

  const tabs: { id: ModalTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "commercials",
      label: "1. Dates & Rent",
      icon: <IndianRupee className="w-4 h-4" />,
    },
    {
      id: "landlord",
      label: "2. Landlord & Shop",
      icon: <Building2 className="w-4 h-4" />,
    },
    ...(!maskClient
      ? [
          {
            id: "company" as ModalTab,
            label: "3. Company & Signatory",
            icon: <UserCheck className="w-4 h-4" />,
          },
        ]
      : []),
    {
      id: "documents",
      label: maskClient
        ? `3. Attach & Reference (${modalDocs.length})`
        : `4. Attach & Reference (${modalDocs.length + (meta.referenceItems?.length || 0)})`,
      icon: <Paperclip className="w-4 h-4" />,
    },
    {
      id: "preview",
      label: maskClient ? "4. Preview & Submit" : "5. Preview & Send",
      icon: <FileCheck2 className="w-4 h-4" />,
    },
  ];

  const isExactFormat =
    agreementType === "LEAVE_AND_LICENSE_AGREEMENT" ||
    agreementType === "LEASE_RENEWAL_AGREEMENT";

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white text-slate-900 max-w-4xl w-full max-h-[94vh] flex flex-col rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        {/* Clean Light Header */}
        <div className="bg-white px-6 py-4 flex items-start justify-between border-b border-slate-200 shrink-0">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#FFF4EE] text-[#C2410C] border border-[#FED7C3] px-2.5 py-0.5 font-mono text-xs font-bold">
                {siteCase.propertyCode}
              </span>
              <span className="rounded-md bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-semibold">
                {DOCUMENT_STATUS_LABELS[siteCase.agreementStatus] ||
                  siteCase.agreementStatus.replace(/_/g, " ")}
              </span>
              <span className="text-xs text-slate-500 font-medium">
                Version {siteCase.currentAgreementVersion || 1}
              </span>
              <span className="rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold">
                Auto-filled from Site Records
              </span>
              {!isReadOnlyClient && (
                <button
                  type="button"
                  onClick={handleAutoFillFromSite}
                  className="rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <RefreshCw className="w-3 h-3 text-[#F15A24]" />
                  Re-sync Site &amp; Client Data
                </button>
              )}
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              {agreementTitle || `${siteCase.city} — ${siteCase.landlordName}`}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600">
              Current Rent:{" "}
              <span className="font-semibold text-slate-800">
                ₹{siteCase.currentRent.toLocaleString("en-IN")}/mo
              </span>
              {"  →  "}
              New Year-1 Rent:{" "}
              <span className="font-semibold text-slate-900">
                ₹{negotiatedMonthlyRent.toLocaleString("en-IN")}/mo
              </span>
              {monthlySaving > 0 && (
                <span className="ml-2 text-emerald-700 font-semibold">
                  (Saving ₹{monthlySaving.toLocaleString("en-IN")}/mo)
                </span>
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            type="button"
            aria-label="Close modal"
            className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Calm Release Progress Strip */}
        <div className="bg-slate-50/70 border-b border-slate-200 px-6 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            {workflowSteps.map((stepLabel, idx) => {
              const done =
                idx < currentStepIdx ||
                siteCase.agreementStatus === "EXECUTED";
              const active =
                idx === currentStepIdx &&
                siteCase.agreementStatus !== "EXECUTED";
              return (
                <div key={stepLabel} className="flex items-center gap-2">
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${
                      done
                        ? "bg-emerald-600 text-white"
                        : active
                        ? "bg-[#F15A24] text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {done ? "✓" : idx + 1}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      done
                        ? "text-emerald-700"
                        : active
                        ? "text-slate-900 font-semibold"
                        : "text-slate-500"
                    }`}
                  >
                    {stepLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Simple Tab Bar */}
        <div className="bg-white border-b border-slate-200 px-6 flex flex-wrap gap-2 shrink-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-3 text-sm font-semibold border-b-2 inline-flex items-center gap-2 transition-colors ${
                activeTab === t.id
                  ? "border-[#F15A24] text-[#F15A24]"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Spacious Scrollable Form Canvas */}
        <div className="p-6 sm:p-7 space-y-6 bg-slate-50 overflow-y-auto flex-1">
          {/* TAB 1: DATES & RENT */}
          {activeTab === "commercials" && (
            <div className="space-y-6">
              {/* Card 1: Format & Key Dates */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm">
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    Agreement Type &amp; Dates
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Choose the document type and enter the signing, start, and prior lease dates.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>Document Format</label>
                    <select
                      disabled={isReadOnlyClient}
                      value={agreementType}
                      onChange={(e) => {
                        const next = e.target.value as AgreementType;
                        setAgreementType(next);
                        handleRegenerate(next);
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="LEAVE_AND_LICENSE_AGREEMENT">
                        Leave &amp; License Renewal Agreement (Standard Format)
                      </option>
                      <option value="LEASE_RENEWAL_AGREEMENT">
                        Lease Renewal Agreement
                      </option>
                      <option value="RENT_REDUCTION_ADDENDUM">
                        Rent Reduction Addendum
                      </option>
                      <option value="SUPPLEMENTAL_LEASE_AMENDMENT">
                        Supplemental Lease Amendment
                      </option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-sm font-semibold text-slate-700">
                        Agreement Signing Date (Optional Skeleton)
                      </label>
                      {!isReadOnlyClient && meta.executionDate && (
                        <button
                          type="button"
                          onClick={() => updateMeta("executionDate", "")}
                          className="text-xs font-semibold text-[#F15A24] hover:underline"
                        >
                          Keep Empty
                        </button>
                      )}
                    </div>
                    <input
                      disabled={isReadOnlyClient}
                      type="date"
                      value={meta.executionDate || ""}
                      onChange={(e) =>
                        updateMeta("executionDate", e.target.value)
                      }
                      className={INPUT_CLS}
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Leave empty to print blank signing skeleton line in PDF.
                    </p>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Signing City / Place</label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.executionPlace || ""}
                      onChange={(e) =>
                        updateMeta("executionPlace", e.target.value)
                      }
                      placeholder="e.g. Faridabad"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      <Calendar className="w-3.5 h-3.5 inline mr-1.5 text-[#F15A24]" />
                      New Rent / Renewal Start Date
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="date"
                      value={effectiveDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEffectiveDate(val);
                        updateMeta(
                          "expiryDate",
                          computeAgreementExpiryDate(val, monthsCount)
                        );
                      }}
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Duration (Months)</label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      min={1}
                      value={renewalMonths}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRenewalMonths(val);
                        updateMeta(
                          "expiryDate",
                          computeAgreementExpiryDate(
                            effectiveDate,
                            Math.max(1, Number(val) || 60)
                          )
                        );
                      }}
                      placeholder="e.g. 60"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      End Date (Auto-calculated)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="date"
                      value={computedExpiryDate}
                      onChange={(e) => updateMeta("expiryDate", e.target.value)}
                      className={`${INPUT_CLS} bg-slate-50`}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Notice Period for Exit (Days)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      min={15}
                      value={noticeDays}
                      onChange={(e) => setNoticeDays(e.target.value)}
                      placeholder="e.g. 60"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Principal / Previous Agreement Date
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="date"
                      value={meta.previousAgreementDate || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateMeta("previousAgreementDate", val);
                        const sd = meta.securityDeposit ?? siteCase.securityDeposit ?? 0;
                        if (
                          !securityDepositNote ||
                          securityDepositNote.includes("Principal Agreement") ||
                          securityDepositNote.includes("carried forward")
                        ) {
                          const dateLbl = val
                            ? formatLegalOrdinalDate(val)
                            : "________________";
                          setSecurityDepositNote(
                            `Rs. ${sd.toLocaleString("en-IN")}/- as per Principal Agreement dated ${dateLbl} (interest-free & refundable, carried forward)`
                          );
                        }
                      }}
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Lock-In Period (Months)</label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      min={0}
                      value={lockInMonths}
                      onChange={(e) => setLockInMonths(e.target.value)}
                      placeholder="0 if none"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Previous Lease From</label>
                    <input
                      disabled={isReadOnlyClient}
                      type="date"
                      value={meta.previousTermStart || ""}
                      onChange={(e) =>
                        updateMeta("previousTermStart", e.target.value)
                      }
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Previous Lease To</label>
                    <input
                      disabled={isReadOnlyClient}
                      type="date"
                      value={meta.previousTermEnd || ""}
                      onChange={(e) =>
                        updateMeta("previousTermEnd", e.target.value)
                      }
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: New Rent & Year-wise Table */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      Negotiated Rent &amp; Yearly Increase
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enter the agreed monthly rent and annual escalation %. The table updates automatically.
                    </p>
                  </div>
                  {monthlySaving > 0 ? (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-1 text-xs font-semibold">
                      Saving ₹{monthlySaving.toLocaleString("en-IN")} / month
                    </span>
                  ) : monthlySaving < 0 ? (
                    siteCase.caseTrack === "LEASE_RENEWAL" ? (
                      <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1 text-xs font-semibold">
                        Renewal Escalation: +₹{Math.abs(monthlySaving).toLocaleString("en-IN")} / month (+
                        {((Math.abs(monthlySaving) / Math.max(siteCase.currentRent, 1)) * 100).toFixed(1)}%) • ₹0 rent-cut savings
                      </span>
                    ) : (
                      <span className="rounded-full bg-red-50 border border-red-200 text-red-700 px-3 py-1 text-xs font-semibold">
                        ⚠ Exceeds Existing Rent (₹{siteCase.currentRent.toLocaleString("en-IN")}) by ₹{Math.abs(monthlySaving).toLocaleString("en-IN")}/mo
                      </span>
                    )
                  ) : null}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className={LABEL_CLS}>
                      Year-1 Monthly Rent (₹)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      min={1}
                      value={negotiatedMonthlyRent}
                      onChange={(e) =>
                        updateMeta(
                          "negotiatedMonthlyRent",
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className={`${INPUT_CLS} font-semibold`}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>GST Option</label>
                    <select
                      disabled={isReadOnlyClient}
                      value={
                        meta.rentIncludesGst === false
                          ? "extra"
                          : "including"
                      }
                      onChange={(e) =>
                        updateMeta(
                          "rentIncludesGst",
                          e.target.value === "including"
                        )
                      }
                      className={INPUT_CLS}
                    >
                      <option value="including">Including GST</option>
                      <option value="extra">Plus Applicable GST (18%)</option>
                    </select>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Annual Escalation (%)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      step="0.5"
                      min={0}
                      max={30}
                      value={escalationPct}
                      onChange={(e) => {
                        const pct = Number(e.target.value) || 0;
                        updateMeta("escalationPercent", pct);
                        setEscalationClause(`${pct}% p.a.`);
                      }}
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Security Deposit Amount (₹)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      min={0}
                      value={
                        meta.securityDeposit ?? siteCase.securityDeposit ?? 0
                      }
                      onChange={(e) =>
                        updateMeta(
                          "securityDeposit",
                          Number(e.target.value) || 0
                        )
                      }
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Monthly Maintenance Charge
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.maintenancePerMonth || "Zero"}
                      onChange={(e) =>
                        updateMeta("maintenancePerMonth", e.target.value)
                      }
                      placeholder="e.g. Zero or Rs. 2,000/-"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Security Deposit Note (Per Principal Agreement)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={securityDepositNote}
                      onChange={(e) => setSecurityDepositNote(e.target.value)}
                      placeholder="e.g. As per Principal Agreement dated 18th November, 2021"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>
                      Any Extra Terms / Notes (Optional)
                    </label>
                    <textarea
                      disabled={isReadOnlyClient}
                      rows={2}
                      value={specialClauses}
                      onChange={(e) => setSpecialClauses(e.target.value)}
                      placeholder="e.g. Signage rights, DG/AC installation, parking, or any special agreed point..."
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                {/* Clean Yearly Rent Preview */}
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 text-left text-xs uppercase tracking-wide">
                        <th className="px-4 py-2.5 font-semibold border-b border-slate-200">
                          Year
                        </th>
                        <th className="px-4 py-2.5 font-semibold border-b border-slate-200">
                          Period
                        </th>
                        <th className="px-4 py-2.5 font-semibold border-b border-slate-200">
                          Monthly Rent (
                          {meta.rentIncludesGst === false ? "+ GST" : "Incl. GST"}
                          )
                        </th>
                        <th className="px-4 py-2.5 font-semibold border-b border-slate-200">
                          Maintenance
                        </th>
                        <th className="px-4 py-2.5 font-semibold border-b border-slate-200">
                          Increase
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {computedSchedule.map((row) => (
                        <tr
                          key={row.yearIndex}
                          className="border-b border-slate-100 last:border-b-0"
                        >
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {row.yearLabel}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 text-xs sm:text-sm">
                            {row.period}
                          </td>
                          <td className="px-4 py-2.5 font-bold text-slate-900">
                            Rs. {row.monthlyRent.toLocaleString("en-IN")}/-
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {row.maintenance}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {row.yearIndex === 1
                              ? "Base Rent"
                              : `${row.escalationPct}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Auto-Calculated Stamp Duty Calculator */}
                <div className="pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowStampDuty((v) => !v)}
                      className="text-xs font-bold text-slate-800 hover:text-[#F15A24] inline-flex items-center gap-1.5"
                    >
                      {showStampDuty ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                      <Calculator className="w-3.5 h-3.5 text-[#F15A24]" />
                      Stamp Duty Calculator ({autoStampCalc.yearsCount} Yrs × 12m Avg ×{" "}
                      {autoStampCalc.ratePercent}% = Rs.{" "}
                      {autoStampCalc.roundedStampDuty.toLocaleString("en-IN")}/-)
                    </button>

                    {!isReadOnlyClient && (
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoStampEnabled}
                            onChange={(e) => setAutoStampEnabled(e.target.checked)}
                            className="accent-[#F15A24]"
                          />
                          Auto-Calculate &amp; Round
                        </label>
                        {!autoStampEnabled && (
                          <button
                            type="button"
                            onClick={() => setAutoStampEnabled(true)}
                            className="rounded-lg bg-[#FFF4EE] border border-[#FED7C3] text-[#C2410C] px-2.5 py-1 text-[11px] font-bold hover:bg-[#F15A24] hover:text-white transition"
                          >
                            Apply Auto (₹
                            {autoStampCalc.roundedStampDuty.toLocaleString("en-IN")})
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {showStampDuty && (
                    <div className="mt-3 space-y-4 rounded-2xl bg-slate-50 border border-slate-200 p-4">
                      {/* Step-by-step live formula ribbon */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl bg-white border border-slate-200 p-3 text-xs">
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Total Rent ({autoStampCalc.yearsCount} Yrs × 12m)
                          </div>
                          <div className="font-bold text-slate-900 mt-0.5">
                            ₹{autoStampCalc.totalLeaseRent.toLocaleString("en-IN")}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Avg Annual Rent (÷ {autoStampCalc.yearsCount})
                          </div>
                          <div className="font-bold text-slate-900 mt-0.5">
                            ₹{Math.round(autoStampCalc.avgAnnualRent).toLocaleString("en-IN")}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">
                            Exact ({autoStampCalc.ratePercent}%)
                          </div>
                          <div className="font-bold text-slate-700 mt-0.5">
                            ₹
                            {autoStampCalc.rawStampDuty.toLocaleString("en-IN", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </div>
                        </div>
                        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1">
                          <div className="text-[10px] font-semibold text-emerald-700 uppercase">
                            Round Figure (±100)
                          </div>
                          <div className="font-extrabold text-emerald-800 text-sm">
                            ₹{autoStampCalc.roundedStampDuty.toLocaleString("en-IN")}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className={LABEL_CLS}>
                            Stamp Duty Rate (%) — Default 1.5%
                          </label>
                          <input
                            disabled={isReadOnlyClient}
                            type="number"
                            step="0.01"
                            min={0}
                            value={meta.stampDutyPercent ?? "1.50"}
                            onChange={(e) =>
                              updateMeta("stampDutyPercent", e.target.value)
                            }
                            placeholder="1.50"
                            className={INPUT_CLS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>
                            Stamp Duty on Security Deposit
                          </label>
                          <input
                            disabled={isReadOnlyClient}
                            value={meta.stampDutyOnDeposit || ""}
                            onChange={(e) =>
                              updateMeta("stampDutyOnDeposit", e.target.value)
                            }
                            placeholder="e.g. As Applicable"
                            className={INPUT_CLS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>
                            Stamp Duty in Agreement
                          </label>
                          <input
                            disabled={isReadOnlyClient}
                            value={meta.stampDutyPaidInAgreement || ""}
                            onChange={(e) => {
                              setAutoStampEnabled(false);
                              setMeta((prev) => ({
                                ...prev,
                                stampDutyPaidInAgreement: e.target.value,
                                stampDutyAutoCalculated: false,
                              }));
                            }}
                            placeholder={`Rs. ${autoStampCalc.roundedStampDuty.toLocaleString("en-IN")}/-`}
                            className={INPUT_CLS}
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>
                            Actual Stamp Duty Paid
                          </label>
                          <input
                            disabled={isReadOnlyClient}
                            value={meta.actualStampDutyPaid || ""}
                            onChange={(e) => {
                              setAutoStampEnabled(false);
                              setMeta((prev) => ({
                                ...prev,
                                actualStampDutyPaid: e.target.value,
                                stampDutyAutoCalculated: false,
                              }));
                            }}
                            placeholder={`Rs. ${autoStampCalc.roundedStampDuty.toLocaleString("en-IN")}/-`}
                            className={INPUT_CLS}
                          />
                        </div>
                        <div className="md:col-span-2 space-y-2 pt-1 border-t border-slate-200">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className={LABEL_CLS}>
                              Clause 5.3 — Stamp Duty &amp; Registration Cost Bearing (Licensor / Licensee)
                            </label>
                            {!isReadOnlyClient && (
                              <select
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) {
                                    updateMeta("stampDutyCostSharing", e.target.value);
                                  }
                                }}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                              >
                                <option value="">Quick Preset...</option>
                                <option value="Stamp Duty & Registration Costs to be borne equally by the Parties (Licensor and Licensee).">
                                  Equally by Both Parties (Licensor &amp; Licensee)
                                </option>
                                <option value="Stamp Duty & Registration Costs to be borne solely by the Licensee.">
                                  Solely by Licensee (Company)
                                </option>
                                <option value="Stamp Duty & Registration Costs to be borne solely by the Licensor.">
                                  Solely by Licensor (Landlord)
                                </option>
                                <option value="Stamp Duty & Registration Costs shall be shared 50% by the Licensor and 50% by the Licensee.">
                                  50% Licensor / 50% Licensee Split
                                </option>
                              </select>
                            )}
                          </div>
                          <input
                            disabled={isReadOnlyClient}
                            value={
                              meta.stampDutyCostSharing ??
                              "Stamp Duty & Registration Costs to be borne equally by the Parties (Licensor and Licensee)."
                            }
                            onChange={(e) =>
                              updateMeta("stampDutyCostSharing", e.target.value)
                            }
                            placeholder="e.g. Stamp Duty & Registration Costs to be borne equally by the Parties (Licensor and Licensee)."
                            className={INPUT_CLS}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LANDLORD & SHOP */}
          {activeTab === "landlord" && (
            <div className="space-y-6">
              {/* Co-Landlord Count & Rent Sharing Control */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      Landlords &amp; Rent Sharing Setup
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Choose how many owners/landlords are on this property and set each landlord&apos;s rent sharing percentage.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                        Number of Landlords:
                      </label>
                      <select
                        disabled={isReadOnlyClient}
                        value={landlordsList.length}
                        onChange={(e) =>
                          handleLandlordCountChange(Number(e.target.value) || 1)
                        }
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[#F15A24] focus:outline-none disabled:bg-slate-50"
                      >
                        {[1, 2, 3, 4, 5, 6].map((cnt) => (
                          <option key={cnt} value={cnt}>
                            {cnt} {cnt === 1 ? "Landlord (100%)" : "Co-Landlords"}
                          </option>
                        ))}
                      </select>
                    </div>

                    {landlordsList.length > 1 && !isReadOnlyClient && (
                      <button
                        type="button"
                        onClick={handleSplitEqually}
                        className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-2 text-xs font-semibold transition-colors"
                      >
                        Split Equally
                      </button>
                    )}

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold border ${
                        Math.abs(totalSharePercent - 100) < 0.05
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                          : "bg-amber-50 border-amber-300 text-amber-800"
                      }`}
                    >
                      Total Share: {totalSharePercent}%
                      {Math.abs(totalSharePercent - 100) >= 0.05 ? " (Should be 100%)" : ""}
                    </span>
                  </div>
                </div>
              </div>

              {/* Individual Landlord Cards */}
              {landlordsList.map((ll, llIdx) => {
                const llShareAmount = Math.round(
                  (negotiatedMonthlyRent * (Number(ll.sharePercent) || 0)) / 100
                );
                return (
                  <div
                    key={llIdx}
                    className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <h4 className="text-base font-bold text-slate-900">
                            {landlordsList.length === 1
                              ? "Landlord (LL) Details"
                              : `Landlord ${llIdx + 1} of ${landlordsList.length}`}
                          </h4>
                          <span className="rounded-full bg-[#FFF4EE] border border-[#FED7C3] text-[#C2410C] px-2.5 py-0.5 text-xs font-bold">
                            {ll.sharePercent}% Share · ₹{llShareAmount.toLocaleString("en-IN")}/mo
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Printed with Photo &amp; Signature on Page 1 and the Execution Page.
                        </p>
                      </div>
                    </div>

                    {/* Dedicated Framed Photo & Signature Space for this Landlord */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 flex flex-col items-center justify-center text-center min-h-[140px]">
                        {ll.photoBase64 ? (
                          <>
                            <img
                              src={ll.photoBase64}
                              alt={`Landlord ${llIdx + 1} Photograph`}
                              className="w-20 h-24 object-cover rounded-lg border border-slate-300 mb-2"
                            />
                            {!isReadOnlyClient && (
                              <div className="flex items-center gap-3">
                                <label className="cursor-pointer text-xs font-semibold text-[#F15A24] hover:underline">
                                  Change Photo
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg"
                                    className="hidden"
                                    onChange={(e) =>
                                      handleCoLandlordImage(
                                        llIdx,
                                        "photoBase64",
                                        e.target.files?.[0]
                                      )
                                    }
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCoLandlord(llIdx, { photoBase64: "" })
                                  }
                                  className="text-xs font-semibold text-red-600 hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="text-xs font-bold text-slate-700">
                              {landlordsList.length > 1
                                ? `Landlord ${llIdx + 1} Passport Photo Space`
                                : "Landlord Passport Photo Space"}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 mb-2">
                              Printed on PDF Page 1 &amp; Execution Page
                            </div>
                            {!isReadOnlyClient && (
                              <label className="cursor-pointer rounded-xl bg-white border border-slate-300 hover:border-[#F15A24] text-slate-800 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors">
                                <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                                Upload LL {landlordsList.length > 1 ? llIdx + 1 : ""} Photo
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg"
                                  className="hidden"
                                  onChange={(e) =>
                                    handleCoLandlordImage(
                                      llIdx,
                                      "photoBase64",
                                      e.target.files?.[0]
                                    )
                                  }
                                />
                              </label>
                            )}
                          </>
                        )}
                      </div>

                      <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 flex flex-col items-center justify-center text-center min-h-[140px]">
                        {ll.signatureBase64 ? (
                          <>
                            <img
                              src={ll.signatureBase64}
                              alt={`Landlord ${llIdx + 1} Signature`}
                              className="h-16 max-w-[180px] object-contain rounded-lg border border-slate-300 bg-white p-1.5 mb-2"
                            />
                            {!isReadOnlyClient && (
                              <div className="flex items-center gap-3">
                                <label className="cursor-pointer text-xs font-semibold text-[#F15A24] hover:underline">
                                  Change Signature
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg"
                                    className="hidden"
                                    onChange={(e) =>
                                      handleCoLandlordImage(
                                        llIdx,
                                        "signatureBase64",
                                        e.target.files?.[0]
                                      )
                                    }
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCoLandlord(llIdx, { signatureBase64: "" })
                                  }
                                  className="text-xs font-semibold text-red-600 hover:underline"
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="text-xs font-bold text-slate-700">
                              {landlordsList.length > 1
                                ? `Landlord ${llIdx + 1} Signature Space`
                                : "Landlord Signature Space"}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 mb-2">
                              Printed on Page 1 &amp; Execution Page
                            </div>
                            {!isReadOnlyClient && (
                              <label className="cursor-pointer rounded-xl bg-white border border-slate-300 hover:border-[#F15A24] text-slate-800 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors">
                                <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                                Upload LL {landlordsList.length > 1 ? llIdx + 1 : ""} Signature
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg"
                                  className="hidden"
                                  onChange={(e) =>
                                    handleCoLandlordImage(
                                      llIdx,
                                      "signatureBase64",
                                      e.target.files?.[0]
                                    )
                                  }
                                />
                              </label>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div>
                        <label className={LABEL_CLS}>Landlord Full Name *</label>
                        <input
                          disabled={isReadOnlyClient}
                          value={ll.name || ""}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, { name: e.target.value })
                          }
                          placeholder="e.g. Mrs. Parveen Miglani"
                          className={INPUT_CLS}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLS}>
                          Rent Sharing Percentage (%)
                        </label>
                        <input
                          disabled={isReadOnlyClient || landlordsList.length === 1}
                          type="number"
                          step="0.01"
                          min={0}
                          max={100}
                          value={ll.sharePercent}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, {
                              sharePercent: Math.max(
                                0,
                                Math.min(100, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className={`${INPUT_CLS} font-semibold`}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLS}>
                          Relation (W/o, S/o, D/o)
                        </label>
                        <input
                          disabled={isReadOnlyClient}
                          value={ll.relation || ""}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, { relation: e.target.value })
                          }
                          placeholder="e.g. W/o Late Sh. Kishan Lal"
                          className={INPUT_CLS}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLS}>
                          Landlord Aadhaar / UID Number
                        </label>
                        <input
                          disabled={isReadOnlyClient}
                          value={ll.aadhaar || ""}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, { aadhaar: e.target.value })
                          }
                          placeholder="e.g. 5859 3853 6968"
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLS}>Landlord PAN Number</label>
                        <input
                          disabled={isReadOnlyClient}
                          value={ll.pan || ""}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, {
                              pan: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="e.g. BJGPM3009F"
                          className={`${INPUT_CLS} font-mono uppercase`}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLS}>Age (Years)</label>
                        <input
                          disabled={isReadOnlyClient}
                          value={ll.age || ""}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, { age: e.target.value })
                          }
                          placeholder="e.g. 59"
                          className={INPUT_CLS}
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLS}>
                          Landlord GSTIN (if applicable)
                        </label>
                        <input
                          disabled={isReadOnlyClient}
                          value={ll.gstin || ""}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, {
                              gstin: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="Optional"
                          className={`${INPUT_CLS} font-mono uppercase`}
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className={LABEL_CLS}>
                          Landlord Complete Residential Address *
                        </label>
                        <textarea
                          disabled={isReadOnlyClient}
                          rows={3}
                          value={ll.address || ""}
                          onChange={(e) =>
                            updateCoLandlord(llIdx, { address: e.target.value })
                          }
                          placeholder="Enter complete residential address (House No., Sector/Street, City, State, Pincode)"
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Ownership Title Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-3 shadow-sm">
                <label className={LABEL_CLS}>
                  Ownership / Title Details (Optional — Recital A)
                </label>
                <textarea
                  disabled={isReadOnlyClient}
                  rows={2}
                  value={meta.titleRecital || ""}
                  onChange={(e) => updateMeta("titleRecital", e.target.value)}
                  placeholder="e.g. is/are the absolute owner(s) by virtue of Sale Deed / Registered WILL dated ..."
                  className={INPUT_CLS}
                />
              </div>

              {/* Shop / Premises Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm">
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    Shop / Premises Address &amp; Area
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Details of the shop/store being renewed or negotiated.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>
                      Full Premises Address (Shop No., Building, Market, City, Pincode) *
                    </label>
                    <textarea
                      disabled={isReadOnlyClient}
                      rows={3}
                      value={meta.premisesAddress || ""}
                      onChange={(e) =>
                        updateMeta("premisesAddress", e.target.value)
                      }
                      placeholder="Enter full address of the rented store/shop..."
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Floor</label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.premisesFloor || ""}
                      onChange={(e) =>
                        updateMeta("premisesFloor", e.target.value)
                      }
                      placeholder="e.g. Ground Floor"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Carpet Area (Sq. Ft.)</label>
                    <input
                      disabled={isReadOnlyClient}
                      type="number"
                      value={meta.carpetAreaSqFt || ""}
                      onChange={(e) =>
                        updateMeta(
                          "carpetAreaSqFt",
                          Number(e.target.value) || undefined
                        )
                      }
                      placeholder="e.g. 1500"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Area Text (Sq. Yards / Description)
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.premisesAreaSqYards || ""}
                      onChange={(e) =>
                        updateMeta("premisesAreaSqYards", e.target.value)
                      }
                      placeholder="e.g. 166.66 sq. yds."
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Court Jurisdiction City
                    </label>
                    <input
                      disabled={isReadOnlyClient}
                      value={meta.jurisdictionCity || ""}
                      onChange={(e) =>
                        updateMeta("jurisdictionCity", e.target.value)
                      }
                      placeholder="e.g. Faridabad"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>
                      Property Boundaries (Schedule I — East, West, North, South)
                    </label>
                    <textarea
                      disabled={isReadOnlyClient}
                      rows={2}
                      value={meta.propertyBoundaries || ""}
                      onChange={(e) =>
                        updateMeta("propertyBoundaries", e.target.value)
                      }
                      placeholder="e.g. East: Main Road; West: Shop No. 2; North: Service Lane; South: Plot 4"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>Business Use</label>
                    <textarea
                      disabled={isReadOnlyClient}
                      rows={2}
                      value={meta.businessPurpose || ""}
                      onChange={(e) =>
                        updateMeta("businessPurpose", e.target.value)
                      }
                      placeholder="e.g. Retail Pharmacy / Healthcare Outlet"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: COMPANY GST & AUTHORIZED SIGNATORY (Hidden from VENDOR) */}
          {activeTab === "company" && !maskClient && (
            <div className="space-y-6">
              {/* Company Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm">
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    Company Registered Office &amp; GST Details
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Client company details appearing in the agreement header and Licensee section.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className={LABEL_CLS}>Company Legal Name *</label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.companyName || ""}
                      onChange={(e) =>
                        updateMeta("companyName", e.target.value)
                      }
                      placeholder="e.g. DAVAINDIA HEALTH MART LIMITED"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Companies Act Year</label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.companyActYear || "2013"}
                      onChange={(e) =>
                        updateMeta("companyActYear", e.target.value)
                      }
                      placeholder="e.g. 2013"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Company GSTIN *</label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.companyGstin || ""}
                      onChange={(e) =>
                        updateMeta("companyGstin", e.target.value.toUpperCase())
                      }
                      placeholder="e.g. 24AABCD1234E1Z5"
                      className={`${INPUT_CLS} font-mono uppercase`}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Company PAN</label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.companyPan || ""}
                      onChange={(e) =>
                        updateMeta("companyPan", e.target.value.toUpperCase())
                      }
                      placeholder="e.g. AABCD1234E"
                      className={`${INPUT_CLS} font-mono uppercase`}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>
                      Registered Office Address (GST Registered Address) *
                    </label>
                    <textarea
                      disabled={isCompanyReadOnly}
                      rows={3}
                      value={meta.companyRegisteredAddress || ""}
                      onChange={(e) =>
                        updateMeta("companyRegisteredAddress", e.target.value)
                      }
                      placeholder="Enter complete registered office address as on GST certificate..."
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              </div>

              {/* Authorized Signatory Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      Authorized Signatory Details
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Person signing on behalf of the company (with Board Resolution date).
                    </p>
                  </div>
                  {!isCompanyReadOnly && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="cursor-pointer rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors">
                        <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                        {meta.authorizedSignatoryPhotoBase64
                          ? "Change Signatory Photo"
                          : "Add Signatory Photo"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          className="hidden"
                          onChange={(e) =>
                            handlePhotoUpload(
                              "authorizedSignatoryPhotoBase64",
                              e.target.files?.[0]
                            )
                          }
                        />
                      </label>
                      <label className="cursor-pointer rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors">
                        <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                        {meta.authorizedSignatorySignatureBase64
                          ? "Change Signature & Seal"
                          : "Add Signature & Seal"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          className="hidden"
                          onChange={(e) =>
                            handlePhotoUpload(
                              "authorizedSignatorySignatureBase64",
                              e.target.files?.[0]
                            )
                          }
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Dedicated Framed Signatory Photo & Seal/Signature Space */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 flex flex-col items-center justify-center text-center min-h-[140px]">
                    {meta.authorizedSignatoryPhotoBase64 ? (
                      <>
                        <img
                          src={meta.authorizedSignatoryPhotoBase64}
                          alt="Authorized Signatory"
                          className="w-20 h-24 object-cover rounded-lg border border-slate-300 mb-2"
                        />
                        {!isCompanyReadOnly && (
                          <div className="flex items-center gap-3">
                            <label className="cursor-pointer text-xs font-semibold text-[#F15A24] hover:underline">
                              Change Photo
                              <input
                                type="file"
                                accept="image/png,image/jpeg"
                                className="hidden"
                                onChange={(e) =>
                                  handlePhotoUpload(
                                    "authorizedSignatoryPhotoBase64",
                                    e.target.files?.[0]
                                  )
                                }
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateMeta("authorizedSignatoryPhotoBase64", undefined)
                              }
                              className="text-xs font-semibold text-red-600 hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="text-xs font-bold text-slate-700">
                          Signatory Passport Photo Space
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 mb-2">
                          Printed on PDF Page 1 &amp; Execution Page (or left framed to affix physically)
                        </div>
                        {!isCompanyReadOnly && (
                          <label className="cursor-pointer rounded-xl bg-white border border-slate-300 hover:border-[#F15A24] text-slate-800 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors">
                            <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                            Upload Signatory Photo
                            <input
                              type="file"
                              accept="image/png,image/jpeg"
                              className="hidden"
                              onChange={(e) =>
                                handlePhotoUpload(
                                  "authorizedSignatoryPhotoBase64",
                                  e.target.files?.[0]
                                )
                              }
                            />
                          </label>
                        )}
                      </>
                    )}
                  </div>

                  <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 flex flex-col items-center justify-center text-center min-h-[140px]">
                    {meta.authorizedSignatorySignatureBase64 ? (
                      <>
                        <img
                          src={meta.authorizedSignatorySignatureBase64}
                          alt="Signatory Signature & Seal"
                          className="h-16 max-w-[180px] object-contain rounded-lg border border-slate-300 bg-white p-1.5 mb-2"
                        />
                        {!isCompanyReadOnly && (
                          <div className="flex items-center gap-3">
                            <label className="cursor-pointer text-xs font-semibold text-[#F15A24] hover:underline">
                              Change Signature &amp; Seal
                              <input
                                type="file"
                                accept="image/png,image/jpeg"
                                className="hidden"
                                onChange={(e) =>
                                  handlePhotoUpload(
                                    "authorizedSignatorySignatureBase64",
                                    e.target.files?.[0]
                                  )
                                }
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateMeta("authorizedSignatorySignatureBase64", undefined)
                              }
                              className="text-xs font-semibold text-red-600 hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="text-xs font-bold text-slate-700">
                          Signature &amp; Company Seal Space
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 mb-2">
                          Printed on Page 1 &amp; Execution Page (or left open as physical sign &amp; stamp box)
                        </div>
                        {!isCompanyReadOnly && (
                          <label className="cursor-pointer rounded-xl bg-white border border-slate-300 hover:border-[#F15A24] text-slate-800 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors">
                            <Upload className="w-3.5 h-3.5 text-[#F15A24]" />
                            Upload Signature &amp; Seal
                            <input
                              type="file"
                              accept="image/png,image/jpeg"
                              className="hidden"
                              onChange={(e) =>
                                handlePhotoUpload(
                                  "authorizedSignatorySignatureBase64",
                                  e.target.files?.[0]
                                )
                              }
                            />
                          </label>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className={LABEL_CLS}>
                      Authorized Signatory Full Name *
                    </label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.authorizedSignatoryName || ""}
                      onChange={(e) =>
                        updateMeta("authorizedSignatoryName", e.target.value)
                      }
                      placeholder="e.g. Mr. Ashwani Kumar Shukla"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Board Resolution Date</label>
                    <input
                      disabled={isCompanyReadOnly}
                      type="date"
                      value={meta.boardResolutionDate || ""}
                      onChange={(e) =>
                        updateMeta("boardResolutionDate", e.target.value)
                      }
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      Signatory Aadhaar / UID Number
                    </label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.authorizedSignatoryAadhaar || ""}
                      onChange={(e) =>
                        updateMeta(
                          "authorizedSignatoryAadhaar",
                          e.target.value
                        )
                      }
                      placeholder="e.g. 6763 9058 8808"
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Signatory PAN Number</label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.authorizedSignatoryPan || ""}
                      onChange={(e) =>
                        updateMeta(
                          "authorizedSignatoryPan",
                          e.target.value.toUpperCase()
                        )
                      }
                      placeholder="Optional"
                      className={`${INPUT_CLS} font-mono uppercase`}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>
                      Signatory Parentage / Relation (S/o, D/o, W/o)
                    </label>
                    <input
                      disabled={isCompanyReadOnly}
                      value={meta.authorizedSignatoryRelation || ""}
                      onChange={(e) =>
                        updateMeta(
                          "authorizedSignatoryRelation",
                          e.target.value
                        )
                      }
                      placeholder="e.g. S/o Sh. R. P. Shukla"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className={LABEL_CLS}>
                      Signatory Residential Address
                    </label>
                    <textarea
                      disabled={isCompanyReadOnly}
                      rows={3}
                      value={meta.authorizedSignatoryAddress || ""}
                      onChange={(e) =>
                        updateMeta(
                          "authorizedSignatoryAddress",
                          e.target.value
                        )
                      }
                      placeholder="Enter signatory's residential address..."
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                {/* Optional Witnesses Drawer */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowWitnesses((v) => !v)}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5"
                  >
                    {showWitnesses ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                    Witness Names &amp; Addresses (Optional)
                  </button>

                  {showWitnesses && (
                    <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-5 rounded-xl bg-slate-50 border border-slate-200 p-4">
                      <div className="space-y-3">
                        <div className="text-sm font-bold text-slate-800">
                          Witness 1
                        </div>
                        <input
                          disabled={isCompanyReadOnly}
                          value={meta.witness1Name || ""}
                          onChange={(e) =>
                            updateMeta("witness1Name", e.target.value)
                          }
                          placeholder="Full Name"
                          className={INPUT_CLS}
                        />
                        <textarea
                          disabled={isCompanyReadOnly}
                          rows={2}
                          value={meta.witness1Address || ""}
                          onChange={(e) =>
                            updateMeta("witness1Address", e.target.value)
                          }
                          placeholder="Parentage & Address"
                          className={INPUT_CLS}
                        />
                      </div>
                      <div className="space-y-3">
                        <div className="text-sm font-bold text-slate-800">
                          Witness 2
                        </div>
                        <input
                          disabled={isCompanyReadOnly}
                          value={meta.witness2Name || ""}
                          onChange={(e) =>
                            updateMeta("witness2Name", e.target.value)
                          }
                          placeholder="Full Name"
                          className={INPUT_CLS}
                        />
                        <textarea
                          disabled={isCompanyReadOnly}
                          rows={2}
                          value={meta.witness2Address || ""}
                          onChange={(e) =>
                            updateMeta("witness2Address", e.target.value)
                          }
                          placeholder="Parentage & Address"
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: ATTACH & REFERENCE DOCUMENTS */}
          {activeTab === "documents" && (
            <div className="space-y-5">
              <input
                ref={attachFileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                onChange={(e) =>
                  handleModalDocUpload("ATTACH", e.target.files?.[0])
                }
                className="hidden"
              />
              <input
                ref={refFileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                onChange={(e) =>
                  handleModalDocUpload("REFERENCE", e.target.files?.[0])
                }
                className="hidden"
              />

              {docStatusMsg && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-800">
                  {docStatusMsg}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* CARD A: ATTACH DOCUMENT */}
                <div className="bg-white rounded-2xl border-2 border-[#FED7C3] p-5 space-y-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF4EE] text-[#C2410C] px-2.5 py-0.5 text-[11px] font-bold">
                        <Paperclip className="w-3 h-3" />
                        SECTION 1 — ATTACH
                      </span>
                      <h4 className="text-base font-bold text-slate-900 mt-1.5">
                        Attach Site Document
                      </h4>
                      <p className="text-xs text-slate-500">
                        Upload e-Stamp Certificate, Signed/Executed Deed, Addendum, KYC, or Supporting Proof (max 6 MB).
                      </p>
                    </div>
                  </div>

                  {role !== "ACCOUNTS" && (
                    <div className="space-y-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Document Category
                        </label>
                        <select
                          value={attachDocType}
                          onChange={(e) =>
                            setAttachDocType(e.target.value as DocumentType)
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                        >
                          {DOCUMENT_TYPES.filter(
                            (dt) => dt.value !== "EXISTING_LEASE"
                          ).map((dt) => (
                            <option key={dt.value} value={dt.value}>
                              {dt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <input
                        value={attachTitle}
                        onChange={(e) => setAttachTitle(e.target.value)}
                        placeholder="Title (e.g. Stamp Paper / Executed Renewal PDF)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        value={attachRemarks}
                        onChange={(e) => setAttachRemarks(e.target.value)}
                        placeholder="Remarks (optional)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      {role === "ADMIN" && (
                        <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={attachClientVisible}
                            onChange={(e) =>
                              setAttachClientVisible(e.target.checked)
                            }
                            className="accent-[#F15A24]"
                          />
                          Visible to Client Portal
                        </label>
                      )}
                      <button
                        type="button"
                        disabled={uploadingSection !== null}
                        onClick={() => attachFileRef.current?.click()}
                        className="w-full rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white py-2.5 px-4 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingSection === "ATTACH"
                          ? "Attaching file..."
                          : "Choose File & Attach Document"}
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-800">
                      Attached Documents ({attachedDocsList.length})
                    </div>
                    {attachedDocsList.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                        No attached files yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 max-h-56 overflow-y-auto">
                        {attachedDocsList.map((d) => (
                          <div
                            key={d.id}
                            className="p-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {d.title}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {d.docType.replace(/_/g, " ")} v{d.version} •{" "}
                                {Math.max(1, Math.round(d.fileSize / 1024))} KB
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setPdfPreviewUrl(
                                    `/api/cases/${siteCase.id}/documents/${d.id}`
                                  )
                                }
                                className="rounded-lg bg-slate-900 text-white px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" /> Preview
                              </button>
                              <a
                                href={`/api/cases/${siteCase.id}/documents/${d.id}?download=1`}
                                className="rounded-lg bg-slate-100 border border-slate-200 text-slate-800 px-2 py-1 text-[11px] font-semibold inline-flex items-center"
                                title="Download"
                              >
                                <Download className="w-3 h-3" />
                              </a>
                              {role === "ADMIN" && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteModalDoc(d.id)}
                                  className="rounded-lg bg-red-50 text-red-600 p-1 hover:bg-red-100"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* CARD B: REFERENCE DOCUMENT & CITATION */}
                <div className="bg-white rounded-2xl border-2 border-indigo-200 p-5 space-y-4 shadow-sm">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 text-indigo-700 px-2.5 py-0.5 text-[11px] font-bold">
                      <BookOpen className="w-3 h-3" />
                      SECTION 2 — REFERENCE
                    </span>
                    <h4 className="text-base font-bold text-slate-900 mt-1.5">
                      Reference Documents &amp; Precedents
                    </h4>
                    <p className="text-xs text-slate-500">
                      Upload Principal Agreement / Prior Deed scans or record reference deed numbers for legal verification.
                    </p>
                  </div>

                  {role !== "ACCOUNTS" && (
                    <div className="space-y-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={refDocType}
                          onChange={(e) =>
                            setRefDocType(e.target.value as DocumentType)
                          }
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                        >
                          <option value="EXISTING_LEASE">
                            Principal / Existing Agreement
                          </option>
                          <option value="SUPPORTING_DOC">
                            Title / Reference Document
                          </option>
                        </select>
                        <input
                          value={refTitle}
                          onChange={(e) => setRefTitle(e.target.value)}
                          placeholder="Reference Title (e.g. 2021 Deed)"
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <input
                        value={refRemarks}
                        onChange={(e) => setRefRemarks(e.target.value)}
                        placeholder="Reference details / clause note (optional)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={uploadingSection !== null}
                        onClick={() => refFileRef.current?.click()}
                        className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 px-4 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingSection === "REFERENCE"
                          ? "Uploading reference..."
                          : "Upload Reference File"}
                      </button>

                      {/* Lightweight Reference Note / Citation */}
                      {!isReadOnlyClient && (
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          <div className="text-[11px] font-bold text-slate-700">
                            Or Add Reference Deed / Citation Note:
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              value={refNoteTitle}
                              onChange={(e) => setRefNoteTitle(e.target.value)}
                              placeholder="Reference Name (e.g. Reg. Deed 2021)"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <input
                              value={refNoteNo}
                              onChange={(e) => setRefNoteNo(e.target.value)}
                              placeholder="Doc / Reg No. or URL"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="date"
                              value={refNoteDate}
                              onChange={(e) => setRefNoteDate(e.target.value)}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <input
                              value={refNoteNotes}
                              onChange={(e) => setRefNoteNotes(e.target.value)}
                              placeholder="Reference remark..."
                              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={handleAddReferenceCitation}
                              className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                            >
                              <Plus className="w-3 h-3" /> Add
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-800">
                      Reference Files &amp; Citations (
                      {referenceDocsList.length +
                        (meta.referenceItems?.length || 0)}
                      )
                    </div>
                    {referenceDocsList.length === 0 &&
                    (!meta.referenceItems || meta.referenceItems.length === 0) ? (
                      <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                        No reference documents or citations added yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 max-h-56 overflow-y-auto">
                        {referenceDocsList.map((d) => (
                          <div
                            key={d.id}
                            className="p-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {d.title}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {d.remarks?.replace(/^\[REF\]\s*/i, "") ||
                                  d.fileName}{" "}
                                • {Math.max(1, Math.round(d.fileSize / 1024))} KB
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setPdfPreviewUrl(
                                    `/api/cases/${siteCase.id}/documents/${d.id}`
                                  )
                                }
                                className="rounded-lg bg-indigo-600 text-white px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Eye className="w-3 h-3" /> Preview
                              </button>
                              <a
                                href={`/api/cases/${siteCase.id}/documents/${d.id}?download=1`}
                                className="rounded-lg bg-slate-100 border border-slate-200 text-slate-800 px-2 py-1 text-[11px] font-semibold inline-flex items-center"
                                title="Download"
                              >
                                <Download className="w-3 h-3" />
                              </a>
                              {role === "ADMIN" && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteModalDoc(d.id)}
                                  className="rounded-lg bg-red-50 text-red-600 p-1 hover:bg-red-100"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {(meta.referenceItems || []).map((ref) => (
                          <div
                            key={ref.id}
                            className="p-2.5 flex items-center justify-between gap-2 text-xs bg-indigo-50/40"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-indigo-950 truncate">
                                {ref.title}
                                {ref.refNo ? ` (${ref.refNo})` : ""}
                              </div>
                              <div className="text-[10px] text-slate-600 truncate">
                                {ref.refDate ? `Date: ${ref.refDate} • ` : ""}
                                {ref.notes || "Saved Citation"}
                              </div>
                            </div>
                            {!isReadOnlyClient && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveReferenceCitation(ref.id)
                                }
                                className="rounded-lg bg-red-50 text-red-600 p-1 hover:bg-red-100 shrink-0"
                                title="Remove Citation"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: PREVIEW & SEND */}
          {activeTab === "preview" && (
            <div className="space-y-5">
              {/* Calm Summary Box */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      Ready to Review &amp; Release
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Save your draft first to refresh the downloadable PDF with your latest entries.
                    </p>
                  </div>
                  {!isReadOnlyClient && (
                    <button
                      type="button"
                      onClick={() => handleRegenerate()}
                      className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#F15A24]" />
                      Refresh Text from Fields
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
                  <div>
                    <div className="text-slate-500">
                      {landlordsList.length > 1
                        ? `Landlords (${landlordsList.length})`
                        : "Landlord"}
                    </div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {landlordsList.length > 1
                        ? landlordsList
                            .map((ll, i) => `${ll.name || `LL ${i + 1}`} (${ll.sharePercent}%)`)
                            .join(", ")
                        : meta.landlordName || siteCase.landlordName}
                    </div>
                  </div>
                  {!maskClient && (
                    <div>
                      <div className="text-slate-500">Company / GST</div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {meta.companyName || "Client Company"}
                        {meta.companyGstin ? ` (${meta.companyGstin})` : ""}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-slate-500">Year-1 Rent</div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      ₹{negotiatedMonthlyRent.toLocaleString("en-IN")}/mo
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Period</div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      {effectiveDate} → {computedExpiryDate} ({monthsCount} mos)
                    </div>
                  </div>
                </div>

                {/* Photo & Signature Checklist */}
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-slate-700 mr-1">
                    PDF Photo &amp; Signature Boxes:
                  </span>
                  {landlordsList.map((ll, llIdx) => (
                    <React.Fragment key={llIdx}>
                      <button
                        type="button"
                        onClick={() => setActiveTab("landlord")}
                        className={`rounded-lg px-2.5 py-1 font-medium border ${
                          ll.photoBase64
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-white border-slate-200 text-slate-600 hover:border-[#F15A24]"
                        }`}
                      >
                        {ll.photoBase64
                          ? `✓ LL ${landlordsList.length > 1 ? llIdx + 1 : ""} Photo Uploaded`
                          : `LL ${landlordsList.length > 1 ? llIdx + 1 : ""} Photo Box Ready`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("landlord")}
                        className={`rounded-lg px-2.5 py-1 font-medium border ${
                          ll.signatureBase64
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-white border-slate-200 text-slate-600 hover:border-[#F15A24]"
                        }`}
                      >
                        {ll.signatureBase64
                          ? `✓ LL ${landlordsList.length > 1 ? llIdx + 1 : ""} Sign Uploaded`
                          : `LL ${landlordsList.length > 1 ? llIdx + 1 : ""} Sign Box Ready`}
                      </button>
                    </React.Fragment>
                  ))}
                  {!maskClient && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveTab("company")}
                        className={`rounded-lg px-2.5 py-1 font-medium border ${
                          meta.authorizedSignatoryPhotoBase64
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-white border-slate-200 text-slate-600 hover:border-[#F15A24]"
                        }`}
                      >
                        {meta.authorizedSignatoryPhotoBase64
                          ? "✓ Signatory Photo Uploaded"
                          : "Signatory Photo Box Ready"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab("company")}
                        className={`rounded-lg px-2.5 py-1 font-medium border ${
                          meta.authorizedSignatorySignatureBase64
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-white border-slate-200 text-slate-600 hover:border-[#F15A24]"
                        }`}
                      >
                        {meta.authorizedSignatorySignatureBase64
                          ? "✓ Company Seal & Sign Uploaded"
                          : "Company Seal & Sign Box Ready"}
                      </button>
                    </>
                  )}
                </div>

                <div>
                  <input
                    ref={draftUploadRef}
                    type="file"
                    accept=".docx,.txt,.md"
                    onChange={(e) =>
                      handleUploadEditableDraft(e.target.files?.[0])
                    }
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-sm font-semibold text-slate-700">
                        Draft Text Studio &amp; Upload Editor
                      </label>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                          meta.useCustomDraftBody
                            ? "bg-amber-50 border-amber-300 text-amber-800"
                            : "bg-emerald-50 border-emerald-200 text-emerald-700"
                        }`}
                      >
                        {meta.useCustomDraftBody
                          ? `Custom / Uploaded Draft Active${
                              meta.uploadedDraftFileName
                                ? ` (${meta.uploadedDraftFileName})`
                                : ""
                            }`
                          : "Standard 16-Page Auto Format"}
                      </span>
                    </div>

                    {!isReadOnlyClient && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingDraft}
                          onClick={() => draftUploadRef.current?.click()}
                          className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingDraft
                            ? "Importing Draft..."
                            : "Upload Draft (.docx / .txt) & Edit"}
                        </button>
                        {meta.useCustomDraftBody ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateMeta("useCustomDraftBody", false)
                            }
                            className="rounded-xl bg-white border border-slate-300 hover:border-slate-500 text-slate-700 px-3 py-1.5 text-xs font-semibold"
                          >
                            Switch Back to 16-Page Auto Format
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              updateMeta("useCustomDraftBody", true)
                            }
                            className="rounded-xl bg-slate-900 hover:bg-black text-white px-3 py-1.5 text-xs font-semibold"
                          >
                            Enable Custom Text in PDF &amp; Word
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {!isReadOnlyClient && (
                    <div className="mb-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs">
                      <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 mr-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(meta.useCustomDraftBody)}
                          onChange={(e) =>
                            updateMeta("useCustomDraftBody", e.target.checked)
                          }
                          className="accent-[#F15A24]"
                        />
                        Use edited text below in PDF &amp; Word (.docx)
                      </label>
                      <input
                        value={findText}
                        onChange={(e) => setFindText(e.target.value)}
                        placeholder="Find text..."
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <input
                        value={replaceText}
                        onChange={(e) => setReplaceText(e.target.value)}
                        placeholder="Replace with..."
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleFindReplaceDraft}
                        className="rounded-lg bg-slate-800 hover:bg-black text-white px-3 py-1 text-xs font-bold"
                      >
                        Replace All
                      </button>
                    </div>
                  )}

                  {docStatusMsg && (
                    <div className="mb-2.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-800">
                      {docStatusMsg}
                    </div>
                  )}

                  <textarea
                    readOnly={isReadOnlyClient}
                    rows={15}
                    value={agreementBody}
                    onChange={(e) => setAgreementBody(e.target.value)}
                    placeholder="Upload a Word (.docx) or .txt draft above, or edit the generated clauses here..."
                    className={`w-full rounded-xl border border-slate-300 p-4 font-mono text-xs leading-relaxed text-slate-800 focus:outline-none ${
                      isReadOnlyClient
                        ? "bg-slate-50"
                        : "bg-white focus:border-[#F15A24] focus:ring-2 focus:ring-[#F15A24]/15"
                    }`}
                  />
                </div>
              </div>
            </div>
          )}

          {siteCase.agreementVersions?.[0]?.clientRemarks && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-medium text-amber-900">
              <strong>Client Revision Note:</strong>{" "}
              {siteCase.agreementVersions[0].clientRemarks}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
        </div>

        {/* Clean Sticky Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {(siteCase.agreementStatus !== "NONE" || role === "ADMIN") && (
              <>
                <button
                  type="button"
                  onClick={() => setPdfPreviewUrl(`/api/cases/${siteCase.id}/agreement/pdf`)}
                  className="rounded-xl bg-[#FF5800] hover:bg-[#E04E00] text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Eye className="w-4 h-4" />
                  Preview PDF
                </button>
                <a
                  href={`/api/cases/${siteCase.id}/agreement/pdf?download=1`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl bg-slate-900 hover:bg-black text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-2"
                >
                  <FileText className="w-4 h-4 text-[#FFAC80]" />
                  {isExactFormat
                    ? "Download Legal Agreement PDF"
                    : "Download Agreement PDF"}
                </a>
                <a
                  href={`/api/cases/${siteCase.id}/agreement/docx`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-2"
                >
                  <FileText className="w-4 h-4 text-blue-100" />
                  Download Word (.docx)
                </a>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentTabIdx > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab(tabOrder[currentTabIdx - 1])}
                className="rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 px-3.5 py-2 text-xs font-semibold"
              >
                ← Back
              </button>
            )}

            {currentTabIdx < tabOrder.length - 1 && (
              <button
                type="button"
                onClick={() => setActiveTab(tabOrder[currentTabIdx + 1])}
                className="rounded-xl bg-white border border-slate-300 hover:border-[#F15A24] text-slate-900 px-4 py-2 text-xs font-semibold"
              >
                Next Step →
              </button>
            )}

            {clientCanDecide && (
              <div className="w-full rounded-xl bg-blue-50 border border-blue-200 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 mt-1">
                <input
                  value={revisionNote}
                  onChange={(e) => setRevisionNote(e.target.value)}
                  placeholder="Write a note if requesting changes (optional if approving)..."
                  className="flex-1 rounded-xl bg-white border border-blue-200 px-3.5 py-2 text-xs text-slate-900"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    disabled={submitting}
                    type="button"
                    onClick={() => handleClientDecision(false)}
                    className="rounded-xl bg-white border border-blue-300 hover:bg-blue-100 text-blue-800 px-3.5 py-2 text-xs font-semibold"
                  >
                    Request Changes
                  </button>
                  <button
                    disabled={submitting}
                    type="button"
                    onClick={() => handleClientDecision(true)}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submitting ? "Approving..." : "Approve Agreement"}
                  </button>
                </div>
              </div>
            )}

            {role === "CLIENT" && (
              <button
                disabled={submitting}
                type="button"
                onClick={handleSaveClientCompanyDetails}
                className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {submitting ? "Saving..." : "Save Company & Signatory"}
              </button>
            )}

            {role === "VENDOR" && (
              <button
                disabled={submitting}
                type="button"
                onClick={() => submitAgreement("DRAFT")}
                className="rounded-xl bg-[#F15A24] hover:bg-[#DC4B17] text-white px-4 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting
                  ? "Submitting..."
                  : siteCase.agreementStatus === "PENDING_ADMIN" ||
                    siteCase.agreementStatus === "DRAFT_CREATED"
                  ? "Update Draft for Admin"
                  : "Submit Draft for Admin"}
              </button>
            )}

            {role === "ADMIN" && (
              <>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("DRAFT")}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 px-3.5 py-2 text-xs font-semibold"
                >
                  Save Draft
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("SEND_TO_CLIENT")}
                  className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send to Client
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("FINAL_DOCUMENT_CREATED")}
                  className="rounded-xl bg-white border border-slate-300 hover:border-slate-500 text-slate-800 px-3.5 py-2 text-xs font-semibold"
                >
                  Final Doc Ready
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("PENDING_EXECUTION")}
                  className="rounded-xl bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100 px-3.5 py-2 text-xs font-semibold"
                >
                  Pending Execution
                </button>
                <button
                  disabled={submitting}
                  type="button"
                  onClick={() => submitAgreement("EXECUTE")}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {submitting ? "Executing..." : "Mark Executed"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <PdfPreviewModal
        url={pdfPreviewUrl}
        title={`${siteCase.propertyCode} — Legal Agreement PDF Preview`}
        onClose={() => setPdfPreviewUrl(null)}
      />
    </div>
  );
}
