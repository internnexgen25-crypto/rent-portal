import { classifySiteLease } from "@/lib/leaseClassifier";
import { CaseTrack } from "@/types/portal";

export interface ParsedExcelSiteRow {
  propertyCode: string;
  clientName: string;
  premisesType: string;
  carpetAreaSqFt?: number;
  clientCompany: string;
  clientEmail: string;
  landlordName: string;
  landlordPan?: string;
  landlordGstin?: string;
  agreementRegNo?: string;
  area: string;
  propertyAddress: string;
  city: string;
  state: string;
  pincode?: string;
  wardZone?: string;
  storePhone: string;
  landlordPhone: string;
  currentRent: number;
  securityDeposit?: number;
  targetRent: number;
  liveDate: string;
  leaseEndDate?: string;
  leaseTermMonths?: number;
  notes?: string;
  assignedNegotiator: string;
  predictedTrack: CaseTrack;
}

function pickRaw(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const candidate of candidates) {
    const match = keys.find(
      (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === candidate
    );
    if (match && row[match] !== undefined && row[match] !== null) {
      return row[match];
    }
  }
  return "";
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const val = pickRaw(row, candidates);
  return val === undefined || val === null ? "" : String(val).trim();
}

function parseExcelDate(val: unknown): string {
  if (typeof val === "number" && val > 20000) {
    const utcDate = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!Number.isNaN(utcDate.getTime())) {
      return utcDate.toISOString().slice(0, 10);
    }
  }
  return val ? String(val).trim() : "";
}

export async function parseSiteExcelBuffer(
  buffer: ArrayBuffer
): Promise<ParsedExcelSiteRow[]> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);

  return rawRows.map((r, idx) => {
    const existing =
      Number(
        pickField(r, [
          "runningrental",
          "existingrent",
          "currentrent",
          "rent",
          "monthlyrent",
        ]).replace(/[^\d.]/g, "")
      ) || 50000;

    const district = pickField(r, ["district", "city", "region"]);
    const stateVal = pickField(r, ["state"]);
    const combinedArea =
      district && stateVal ? `${district}, ${stateVal}` : district || stateVal;
    const shortAddr =
      pickField(r, ["shortaddress", "area", "locality", "shortaddr"]) ||
      combinedArea ||
      "Short Address";
    const fullAddr =
      pickField(r, [
        "fullcompleteaddress",
        "fulladdress",
        "completeaddress",
        "propertyaddress",
        "address",
        "registeredaddress",
      ]) || (district && stateVal ? `District ${district}, ${stateVal}` : shortAddr);

    const rawLive = pickRaw(r, [
      "openingdate",
      "livedate",
      "livedatestorestart",
      "storestart",
      "storestartdate",
      "startdate",
    ]);
    const liveDate = parseExcelDate(rawLive);
    const startDt = parseExcelDate(pickRaw(r, ["startdate"]));
    const endDt = parseExcelDate(
      pickRaw(r, ["leaseenddate", "enddate", "expirydate"])
    );

    const storeCode =
      pickField(r, ["storecode", "storeid", "propertycode", "code", "id"]) ||
      `STR-${100 + idx + 1}`;
    const carpetArea =
      Number(
        pickField(r, ["areasqft", "carpetareasqft", "sqft", "carpetarea"]).replace(
          /[^\d]/g,
          ""
        )
      ) || undefined;
    const securityDeposit =
      Number(
        pickField(r, ["securitydeposit", "deposit"]).replace(/[^\d]/g, "")
      ) || undefined;
    const leaseTermMonths =
      Number(
        pickField(r, ["leasetermmonths", "leaseterm", "tenure", "termmonths"]).replace(
          /[^\d]/g,
          ""
        )
      ) || 24;

    const asm = pickField(r, ["asm"]);
    const opsExec = pickField(r, ["opsexecasm", "opsexec"]);
    const rawNotes = pickField(r, ["notes", "description", "remarks"]);
    const metaNotes = [
      startDt && endDt ? `Lease: ${startDt} to ${endDt}` : "",
      asm ? `ASM: ${asm}` : "",
      opsExec ? `Ops Exec/ASM: ${opsExec}` : "",
      rawNotes,
    ]
      .filter(Boolean)
      .join(" | ");

    const classified = classifySiteLease({
      liveDate,
      leaseTermMonths,
      leaseEndDate: endDt,
      notes: metaNotes,
    });

    return {
      propertyCode: storeCode,
      clientName:
        pickField(r, ["storename", "clientname", "premisesname", "name", "store"]) ||
        (district ? `${district} (${storeCode})` : `Store #${idx + 1}`),
      premisesType:
        pickField(r, ["premisestype", "propertycategory", "type"]) ||
        "Commercial Retail",
      carpetAreaSqFt: carpetArea,
      clientCompany:
        pickField(r, ["client", "clientcompany", "company", "organization"]) || "",
      clientEmail: pickField(r, ["clientemail", "companyemail"]) || "",
      landlordName:
        pickField(r, ["landlordname", "landlord", "ownername", "owner"]) || "",
      landlordPan:
        pickField(r, ["landlordpan", "pan"]).toUpperCase() || undefined,
      landlordGstin:
        pickField(r, ["landlordgstin", "gstin"]).toUpperCase() || undefined,
      agreementRegNo:
        pickField(r, ["agreementregno", "regno", "registrationno"]) || undefined,
      area: shortAddr,
      propertyAddress: fullAddr,
      city: district || "",
      state: stateVal || "",
      pincode: pickField(r, ["pincode", "pin", "zip"]) || undefined,
      wardZone: pickField(r, ["wardzone", "ward", "zone"]) || undefined,
      storePhone:
        pickField(r, [
          "contactnoofstore",
          "storecontactno",
          "storecontact",
          "storephone",
        ]) || "",
      landlordPhone:
        pickField(r, [
          "contactnumberofthelandlord",
          "landlordcontactno",
          "landlordcontact",
          "landlordphone",
          "ownerphone",
          "contact",
          "phone",
        ]) || "",
      currentRent: existing,
      securityDeposit,
      targetRent:
        Number(
          pickField(r, ["targetrent", "expectedrent", "proposedrent"]).replace(
            /[^\d.]/g,
            ""
          )
        ) || Math.round(existing * 0.85),
      liveDate,
      leaseEndDate: classified.leaseEndDate || endDt || undefined,
      leaseTermMonths,
      notes: metaNotes || undefined,
      assignedNegotiator:
        pickField(r, ["assignedvendor", "vendor", "assignednegotiator"]) || "",
      predictedTrack: classified.track,
    };
  });
}

export async function downloadSampleSitesExcel(includeClientCols = false) {
  const XLSX = await import("xlsx");
  const sample = [
    {
      "Store ID": "STR-201",
      "Store Name": "Andheri East Retail Hub",
      ...(includeClientCols ? { Client: "Metro Retail Pvt Ltd" } : {}),
      "Property Category": "Commercial Retail",
      "Carpet Area Sq Ft": 1450,
      "Landlord Name": "Ramesh Kulkarni",
      "Landlord Contact No": "+91 98201 55410",
      "Store Contact No": "+91 22 4012 9001",
      "Short Address": "Andheri East, Mumbai",
      "Full Complete Address":
        "Shop 4 & 5, Ground Floor, Commercial Plaza, Saki Vihar Road, Andheri East",
      City: "Mumbai",
      State: "Maharashtra",
      PIN: "400072",
      "Existing Rent": 145000,
      "Target Rent": 115000,
      "Security Deposit": 600000,
      "Live Date": "2024-06-01",
      "Lease End Date": "2027-06-01",
      "Lease Term Months": 36,
      "Reg No": "MH-MUM-2024-8821",
      "Landlord PAN": "ABCDE1234F",
      Notes: "Mid-term rent reduction requested based on nearby comps",
    },
    {
      "Store ID": "STR-202",
      "Store Name": "Indiranagar Corner Outlet",
      ...(includeClientCols ? { Client: "Metro Retail Pvt Ltd" } : {}),
      "Property Category": "High Street Showroom",
      "Carpet Area Sq Ft": 1800,
      "Landlord Name": "Suresh Gowda",
      "Landlord Contact No": "+91 99002 78123",
      "Store Contact No": "+91 80 4120 3310",
      "Short Address": "Indiranagar 100ft Rd, Bengaluru",
      "Full Complete Address":
        "Plot 22, 100 Feet Road, HAL 2nd Stage, Indiranagar",
      City: "Bengaluru",
      State: "Karnataka",
      PIN: "560038",
      "Existing Rent": 190000,
      "Target Rent": 165000,
      "Security Deposit": 800000,
      "Live Date": "2024-01-10",
      "Lease End Date": "2027-02-15",
      "Lease Term Months": 36,
      "Reg No": "KA-BLR-2024-4410",
      "Landlord PAN": "FGHIJ5678K",
      Notes: "Approaching expiry window — lease renewal terms needed",
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Stores");
  XLSX.writeFile(wb, "rental-portal-sites-template.xlsx");
}
