import { NextRequest, NextResponse } from "next/server";
import zlib from "zlib";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const ParseDraftSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  dataBase64: z.string().min(4).max(8_500_000, "File exceeds 6 MB limit."),
});

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
}

function extractZipEntryBuffer(buf: Buffer, entryName: string): Buffer | null {
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const eocdIdx = buf.lastIndexOf(eocdSig);
  if (eocdIdx !== -1 && eocdIdx + 22 <= buf.length) {
    const cdOffset = buf.readUInt32LE(eocdIdx + 16);
    const totalEntries = buf.readUInt16LE(eocdIdx + 10);
    let offset = cdOffset;
    for (let i = 0; i < totalEntries && offset + 46 <= buf.length; i++) {
      if (buf.readUInt32LE(offset) !== 0x02014b50) break;
      const compMethod = buf.readUInt16LE(offset + 10);
      const compSize = buf.readUInt32LE(offset + 20);
      const nameLen = buf.readUInt16LE(offset + 28);
      const extraLen = buf.readUInt16LE(offset + 30);
      const commentLen = buf.readUInt16LE(offset + 32);
      const localHdrOff = buf.readUInt32LE(offset + 42);
      const name = buf
        .slice(offset + 46, offset + 46 + nameLen)
        .toString("utf8");
      if (name === entryName && localHdrOff + 30 <= buf.length) {
        const lNameLen = buf.readUInt16LE(localHdrOff + 26);
        const lExtraLen = buf.readUInt16LE(localHdrOff + 28);
        const dataStart = localHdrOff + 30 + lNameLen + lExtraLen;
        const compressed = buf.slice(dataStart, dataStart + compSize);
        if (compMethod === 0) return compressed;
        if (compMethod === 8) return zlib.inflateRawSync(compressed);
        return null;
      }
      offset += 46 + nameLen + extraLen + commentLen;
    }
  }
  return null;
}

function extractParagraphsFromDocxXml(xml: string): string[] {
  const paras: string[] = [];
  const pMatches = xml.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];
  for (const pXml of pMatches) {
    const withBreaks = pXml
      .replace(/<w:tab\b[^>]*\/>/g, "    ")
      .replace(/<w:br\b[^>]*\/>/g, "\n");
    const texts: string[] = [];
    const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
    let m: RegExpExecArray | null;
    while ((m = tRegex.exec(withBreaks)) !== null) {
      texts.push(decodeXmlEntities(m[1]));
    }
    const line = texts.join("").replace(/[ \t]+/g, " ").trim();
    if (line) paras.push(line);
  }
  return paras;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role === "ACCOUNTS") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const target = await prisma.negotiationCase.findUnique({
    where: { id },
    select: {
      id: true,
      clientUserId: true,
      assignedVendorId: true,
      vendorAccessStatus: true,
    },
  });
  if (!target) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }
  if (user.role === "CLIENT" && target.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (
    user.role === "VENDOR" &&
    (target.assignedVendorId !== user.id ||
      target.vendorAccessStatus !== "ACTIVE")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = ParseDraftSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid draft file." },
      { status: 400 }
    );
  }

  const { fileName, dataBase64 } = parsed.data;
  const cleanB64 = dataBase64.includes(",")
    ? dataBase64.split(",")[1]
    : dataBase64;
  const buf = Buffer.from(cleanB64, "base64");
  const lower = fileName.toLowerCase();

  let paragraphs: string[] = [];
  if (lower.endsWith(".docx")) {
    try {
      const docXmlBuf = extractZipEntryBuffer(buf, "word/document.xml");
      if (!docXmlBuf) {
        return NextResponse.json(
          { error: "Could not read word/document.xml inside uploaded .docx file." },
          { status: 400 }
        );
      }
      paragraphs = extractParagraphsFromDocxXml(docXmlBuf.toString("utf8"));
    } catch {
      return NextResponse.json(
        { error: "Invalid or corrupted .docx file." },
        { status: 400 }
      );
    }
  } else if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    paragraphs = buf
      .toString("utf8")
      .split(/\r?\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
  } else {
    return NextResponse.json(
      {
        error:
          "Please upload a Microsoft Word (.docx) or Plain Text (.txt) draft to import and edit directly in the editor.",
      },
      { status: 400 }
    );
  }

  if (paragraphs.length === 0) {
    return NextResponse.json(
      { error: "No editable text found inside the uploaded draft." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    fileName,
    paragraphCount: paragraphs.length,
    text: paragraphs.join("\n\n"),
  });
}
