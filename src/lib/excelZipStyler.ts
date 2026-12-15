// Lightweight pure-TypeScript ZIP/OOXML enhancer for .xlsx workbooks.
// Adds rich Enterprise Styles, Status/Track Badges, Borders, Branded Banners,
// and Genuine Native Excel Charts (Doughnut, Clustered Column, Bar) in-browser & Node.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("DecompressionStream('deflate-raw') is required in this runtime");
  }
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  writer.write(copy).catch(() => {});
  writer.close().catch(() => {});
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

export async function unzipEntries(zipBytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= Math.max(0, zipBytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error("Invalid XLSX ZIP: EOCD signature missing");

  const cdCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder("utf-8");
  const files = new Map<string, Uint8Array>();

  let ptr = cdOffset;
  for (let n = 0; n < cdCount; n++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const compMethod = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const lfhOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(zipBytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    const lfhNameLen = view.getUint16(lfhOffset + 26, true);
    const lfhExtraLen = view.getUint16(lfhOffset + 28, true);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const rawSlice = zipBytes.subarray(dataStart, dataStart + compSize);

    if (compMethod === 0) {
      files.set(name, new Uint8Array(rawSlice));
    } else if (compMethod === 8) {
      files.set(name, await inflateRaw(rawSlice));
    }
  }
  return files;
}

export function buildZipArchive(files: Map<string, Uint8Array>): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const cdRecords: Uint8Array[] = [];
  let offset = 0;

  for (const [name, data] of files.entries()) {
    const nameBytes = encoder.encode(name);
    const checksum = crc32(data);
    const size = data.length;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed 2.0
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    chunks.push(lfh, data);
    cdRecords.push(cdh);
    offset += lfh.length + size;
  }

  const cdStart = offset;
  let cdSize = 0;
  for (const r of cdRecords) {
    chunks.push(r);
    cdSize += r.length;
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, cdRecords.length, true);
  ev.setUint16(10, cdRecords.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);
  ev.setUint16(20, 0, true);
  chunks.push(eocd);

  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

export function xmlEsc(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Styled xl/styles.xml with 16 curated cellXfs matching Rental Portal Orange/Ink/Status palette
export function createEnterpriseStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0"/>
  </numFmts>
  <fonts count="8">
    <font><sz val="10"/><color rgb="FF121214"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFC2410C"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF121214"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF047857"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFB45309"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFB91C1C"/><name val="Calibri"/></font>
  </fonts>
  <fills count="12">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF121214"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF3ED"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF18181B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8F9FA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFBEB"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFF5800"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE5E7EB"/></left>
      <right style="thin"><color rgb="FFE5E7EB"/></right>
      <top style="thin"><color rgb="FFE5E7EB"/></top>
      <bottom style="thin"><color rgb="FFE5E7EB"/></bottom>
    </border>
    <border>
      <left style="thin"><color rgb="FF18181B"/></left>
      <right style="thin"><color rgb="FF18181B"/></right>
      <top style="thin"><color rgb="FF18181B"/></top>
      <bottom style="medium"><color rgb="FFFF5800"/></bottom>
    </border>
    <border>
      <left style="thin"><color rgb="FFE5E7EB"/></left>
      <right style="thin"><color rgb="FFE5E7EB"/></right>
      <top style="thin"><color rgb="FF121214"/></top>
      <bottom style="double"><color rgb="FF121214"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="16">
    <!-- 0: Pure Normal Default -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <!-- 1: Title Banner (#121214, White 14pt bold) -->
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <!-- 2: Sub-Banner (#FFF3ED, Orange-Dark 10pt bold) -->
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>
    <!-- 3: Table Header (#18181B, White 10pt bold, orange bottom border) -->
    <xf numFmtId="0" fontId="3" fillId="4" borderId="2" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <!-- 4: Data Row White -->
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <!-- 5: Data Row Zebra (#F8F9FA) -->
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <!-- 6: Currency INR White -->
    <xf numFmtId="164" fontId="4" fillId="5" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 7: Currency INR Zebra -->
    <xf numFmtId="164" fontId="4" fillId="6" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 8: Totals Text (#FFF3ED, Bold) -->
    <xf numFmtId="0" fontId="4" fillId="3" borderId="3" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <!-- 9: Totals Currency INR (#FFF3ED, Bold Orange) -->
    <xf numFmtId="164" fontId="2" fillId="3" borderId="3" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <!-- 10: Status Approved (Green) -->
    <xf numFmtId="0" fontId="5" fillId="7" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 11: Status Under Discussion (Amber) -->
    <xf numFmtId="0" fontId="6" fillId="8" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 12: Status Rejected (Red) -->
    <xf numFmtId="0" fontId="7" fillId="9" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 13: Track Lease Renewal (Blue) -->
    <xf numFmtId="0" fontId="4" fillId="10" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 14: Branded Section Pill (#FF5800 White bold) -->
    <xf numFmtId="0" fontId="3" fillId="11" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <!-- 15: Metric Label Bold (#F8F9FA) -->
    <xf numFmtId="0" fontId="4" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  <dxfs count="0"/>
  <tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>
</styleSheet>`;
}

export function createExecutiveChartsXml(params: {
  statusEndRow: number; // e.g., 23 (rows 21..23)
  siteChartStartRow: number; // e.g., 27
  siteChartEndRow: number; // e.g., 38
}): {
  drawingXml: string;
  drawingRelsXml: string;
  chart1Xml: string;
  chart2Xml: string;
  chart3Xml: string;
} {
  const { statusEndRow, siteChartStartRow, siteChartEndRow } = params;
  const safeSiteEnd = Math.max(siteChartStartRow, siteChartEndRow);

  // Doughnut Chart: Site Status Distribution (ECMA-376 strictly ordered)
  const chart1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:date1904 val="0"/>
  <c:lang val="en-IN"/>
  <c:roundedCorners val="0"/>
  <c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr b="1" sz="1200"><a:solidFill><a:srgbClr val="121214"/></a:solidFill></a:defRPr></a:pPr><a:r><a:t>Portfolio Status Distribution</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:doughnutChart>
        <c:varyColors val="1"/>
        <c:ser>
          <c:idx val="0"/><c:order val="0"/>
          <c:tx><c:v>Sites</c:v></c:tx>
          <c:dPt><c:idx val="0"/><c:spPr><a:solidFill><a:srgbClr val="F59E0B"/></a:solidFill></c:spPr></c:dPt>
          <c:dPt><c:idx val="1"/><c:spPr><a:solidFill><a:srgbClr val="059669"/></a:solidFill></c:spPr></c:dPt>
          <c:dPt><c:idx val="2"/><c:spPr><a:solidFill><a:srgbClr val="DC2626"/></a:solidFill></c:spPr></c:dPt>
          <c:cat><c:strRef><c:f>'Executive Summary'!$A$21:$A$${statusEndRow}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>'Executive Summary'!$B$21:$B$${statusEndRow}</c:f></c:numRef></c:val>
        </c:ser>
        <c:dLbls>
          <c:showLegendKey val="0"/>
          <c:showVal val="1"/>
          <c:showCatName val="0"/>
          <c:showSerName val="0"/>
          <c:showPercent val="1"/>
          <c:showBubbleSize val="0"/>
        </c:dLbls>
        <c:firstSliceAng val="0"/>
        <c:holeSize val="55"/>
      </c:doughnutChart>
    </c:plotArea>
    <c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>
    <c:plotVisOnly val="1"/>
    <c:dispBlanksAs val="gap"/>
  </c:chart>
  <c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr>
</c:chartSpace>`;

  // Clustered Column Chart: Before Rent vs Revised / Target Rent (ECMA-376 strictly ordered)
  const chart2Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:date1904 val="0"/>
  <c:lang val="en-IN"/>
  <c:roundedCorners val="0"/>
  <c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr b="1" sz="1200"><a:solidFill><a:srgbClr val="121214"/></a:solidFill></a:defRPr></a:pPr><a:r><a:t>Existing Rent vs Revised / Target Rent (INR)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:barChart>
        <c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>
        <c:ser>
          <c:idx val="0"/><c:order val="0"/>
          <c:tx><c:v>Existing Monthly Rent</c:v></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="18181B"/></a:solidFill></c:spPr>
          <c:invertIfNegative val="0"/>
          <c:cat><c:strRef><c:f>'Executive Summary'!$A$${siteChartStartRow}:$A$${safeSiteEnd}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>'Executive Summary'!$B$${siteChartStartRow}:$B$${safeSiteEnd}</c:f></c:numRef></c:val>
        </c:ser>
        <c:ser>
          <c:idx val="1"/><c:order val="1"/>
          <c:tx><c:v>Revised / Target Rent</c:v></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="FF5800"/></a:solidFill></c:spPr>
          <c:invertIfNegative val="0"/>
          <c:cat><c:strRef><c:f>'Executive Summary'!$A$${siteChartStartRow}:$A$${safeSiteEnd}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>'Executive Summary'!$C$${siteChartStartRow}:$C$${safeSiteEnd}</c:f></c:numRef></c:val>
        </c:ser>
        <c:gapWidth val="150"/>
        <c:axId val="1001"/><c:axId val="1002"/>
      </c:barChart>
      <c:catAx>
        <c:axId val="1001"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="b"/>
        <c:numFmt formatCode="General" sourceLinked="1"/>
        <c:tickLblPos val="nextTo"/>
        <c:crossAx val="1002"/>
        <c:crosses val="autoZero"/>
        <c:auto val="1"/>
        <c:lblAlgn val="ctr"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="1002"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="l"/>
        <c:majorGridlines/>
        <c:numFmt formatCode="#,##0" sourceLinked="0"/>
        <c:tickLblPos val="nextTo"/>
        <c:crossAx val="1001"/>
        <c:crosses val="autoZero"/>
        <c:crossBetween val="between"/>
      </c:valAx>
    </c:plotArea>
    <c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>
    <c:plotVisOnly val="1"/>
    <c:dispBlanksAs val="gap"/>
  </c:chart>
  <c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr>
</c:chartSpace>`;

  // Bar Chart: Monthly Savings per Store (ECMA-376 strictly ordered)
  const chart3Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:date1904 val="0"/>
  <c:lang val="en-IN"/>
  <c:roundedCorners val="0"/>
  <c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr b="1" sz="1200"><a:solidFill><a:srgbClr val="121214"/></a:solidFill></a:defRPr></a:pPr><a:r><a:t>Monthly Rent Savings by Store (INR)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:barChart>
        <c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>
        <c:ser>
          <c:idx val="0"/><c:order val="0"/>
          <c:tx><c:v>Monthly Saving (INR)</c:v></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="059669"/></a:solidFill></c:spPr>
          <c:invertIfNegative val="0"/>
          <c:cat><c:strRef><c:f>'Executive Summary'!$A$${siteChartStartRow}:$A$${safeSiteEnd}</c:f></c:strRef></c:cat>
          <c:val><c:numRef><c:f>'Executive Summary'!$D$${siteChartStartRow}:$D$${safeSiteEnd}</c:f></c:numRef></c:val>
        </c:ser>
        <c:gapWidth val="150"/>
        <c:axId val="2001"/><c:axId val="2002"/>
      </c:barChart>
      <c:catAx>
        <c:axId val="2001"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="l"/>
        <c:numFmt formatCode="General" sourceLinked="1"/>
        <c:tickLblPos val="nextTo"/>
        <c:crossAx val="2002"/>
        <c:crosses val="autoZero"/>
        <c:auto val="1"/>
        <c:lblAlgn val="ctr"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="2002"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="b"/>
        <c:majorGridlines/>
        <c:numFmt formatCode="#,##0" sourceLinked="0"/>
        <c:tickLblPos val="nextTo"/>
        <c:crossAx val="2001"/>
        <c:crosses val="autoZero"/>
        <c:crossBetween val="between"/>
      </c:valAx>
    </c:plotArea>
    <c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>
    <c:plotVisOnly val="1"/>
    <c:dispBlanksAs val="gap"/>
  </c:chart>
  <c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="E5E7EB"/></a:solidFill></a:ln></c:spPr>
</c:chartSpace>`;

  const drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:twoCellAnchor editAs="oneCell">
    <xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>12</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>18</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="StatusChart"/><xdr:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></xdr:cNvGraphicFramePr></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
  <xdr:twoCellAnchor editAs="oneCell">
    <xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>19</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>13</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>35</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr><xdr:cNvPr id="3" name="RentComparisonChart"/><xdr:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></xdr:cNvGraphicFramePr></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId2"/></a:graphicData></a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
  <xdr:twoCellAnchor editAs="oneCell">
    <xdr:from><xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>36</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>13</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>52</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr><xdr:cNvPr id="4" name="MonthlySavingsChart"/><xdr:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></xdr:cNvGraphicFramePr></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId3"/></a:graphicData></a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
</xdr:wsDr>`;

  const drawingRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart3.xml"/>
</Relationships>`;

  return { drawingXml, drawingRelsXml, chart1Xml, chart2Xml, chart3Xml };
}

export interface SheetStylePlan {
  sheetIndex: number; // 1-based (sheet1, sheet2, ...)
  bannerRows: number[]; // 1-based row numbers (row 1 = title s=1, row 2 = sub s=2)
  headerRows: number[]; // 1-based header rows (s=3)
  totalsRows: number[]; // 1-based totals rows (s=8 / s=9)
  currencyCols: Set<string>; // Column letters like "J", "K"
  cellOverrides: Map<string, number>; // Explicit e.g. "D4" -> styleIdx (10=Green, 11=Amber, 12=Red, 13=Blue, etc.)
  rowHeights?: Map<number, number>;
}

function applyStylesToSheetXml(
  xml: string,
  plan: SheetStylePlan,
  attachDrawingId?: string
): string {
  const bannerSet = new Set(plan.bannerRows);
  const headerSet = new Set(plan.headerRows);
  const totalsSet = new Set(plan.totalsRows);

  // Add style indices cleanly to <c r="COLROW"...> tags
  let styled = xml.replace(
    /<c r="([A-Z]+)(\d+)"([^>]*?)(\/?>)/g,
    (_match, col: string, rowStr: string, attrs: string, close: string) => {
      const rowNum = Number(rowStr);
      const coord = `${col}${rowStr}`;
      const isZebra = rowNum % 2 === 0;
      const isCurCol = plan.currencyCols.has(col);

      const isStringCell = attrs.includes('t="str"') || attrs.includes('t="s"');
      let sIdx = 4;
      const override = plan.cellOverrides.get(coord);
      if (override !== undefined) {
        sIdx = override;
      } else if (rowNum === 1 && bannerSet.has(1)) {
        sIdx = 1;
      } else if (rowNum === 2 && bannerSet.has(2)) {
        sIdx = 2;
      } else if (bannerSet.has(rowNum)) {
        sIdx = 14;
      } else if (headerSet.has(rowNum)) {
        sIdx = 3;
      } else if (totalsSet.has(rowNum)) {
        sIdx = isCurCol && !isStringCell ? 9 : 8;
      } else if (isCurCol && !isStringCell) {
        sIdx = isZebra ? 7 : 6;
      } else {
        sIdx = isZebra ? 5 : 4;
      }

      const cleanAttrs = attrs.replace(/\s+s="\d+"/g, "");
      return `<c r="${coord}" s="${sIdx}"${cleanAttrs}${close}`;
    }
  );

  // Add comfortable row heights to <row r="X" ...>
  styled = styled.replace(
    /<row r="(\d+)"([^>]*)>/g,
    (_m, rowStr: string, attrs: string) => {
      const r = Number(rowStr);
      const customHt = plan.rowHeights?.get(r);
      const ht =
        customHt ??
        (r === 1 && bannerSet.has(1)
          ? 30
          : r === 2 && bannerSet.has(2)
          ? 22
          : headerSet.has(r)
          ? 26
          : totalsSet.has(r)
          ? 23
          : 20);
      const cleanAttrs = attrs
        .replace(/\s+ht="[^"]*"/g, "")
        .replace(/\s+customHeight="[^"]*"/g, "");
      return `<row r="${rowStr}" ht="${ht}" customHeight="1"${cleanAttrs}>`;
    }
  );

  if (attachDrawingId) {
    if (!styled.includes("xmlns:r=")) {
      styled = styled.replace(
        "<worksheet ",
        '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      );
    }
    // ECMA-376 puts <drawing r:id="..."/> right before </worksheet> (after sheetData/mergeCells/pageMargins)
    if (!styled.includes("<drawing ")) {
      styled = styled.replace(
        "</worksheet>",
        `<drawing r:id="${attachDrawingId}"/></worksheet>`
      );
    }
  }

  return styled;
}

export async function enhanceWorkbookWithStylesAndCharts(params: {
  rawXlsxBytes: Uint8Array;
  sheetPlans: SheetStylePlan[];
  statusEndRow: number;
  siteChartStartRow: number;
  siteChartEndRow: number;
}): Promise<Uint8Array> {
  const { rawXlsxBytes, sheetPlans, statusEndRow, siteChartStartRow, siteChartEndRow } =
    params;
  const files = await unzipEntries(rawXlsxBytes);
  const decoder = new TextDecoder("utf-8");
  const encoder = new TextEncoder();

  // 1. Replace xl/styles.xml with enterprise styles
  files.set("xl/styles.xml", encoder.encode(createEnterpriseStylesXml()));

  // 2. Apply cell styles to each worksheet & link drawing1 on sheet1
  for (const plan of sheetPlans) {
    const path = `xl/worksheets/sheet${plan.sheetIndex}.xml`;
    const bytes = files.get(path);
    if (!bytes) continue;
    const rawXml = decoder.decode(bytes);
    const updatedXml = applyStylesToSheetXml(
      rawXml,
      plan,
      plan.sheetIndex === 1 ? "rId1" : undefined
    );
    files.set(path, encoder.encode(updatedXml));
  }

  // 3. Inject 3 Native Charts + Drawing + Relationships on Sheet 1 (Executive Summary)
  const chartBundle = createExecutiveChartsXml({
    statusEndRow,
    siteChartStartRow,
    siteChartEndRow,
  });

  files.set("xl/drawings/drawing1.xml", encoder.encode(chartBundle.drawingXml));
  files.set(
    "xl/drawings/_rels/drawing1.xml.rels",
    encoder.encode(chartBundle.drawingRelsXml)
  );
  files.set("xl/charts/chart1.xml", encoder.encode(chartBundle.chart1Xml));
  files.set("xl/charts/chart2.xml", encoder.encode(chartBundle.chart2Xml));
  files.set("xl/charts/chart3.xml", encoder.encode(chartBundle.chart3Xml));

  files.set(
    "xl/worksheets/_rels/sheet1.xml.rels",
    encoder.encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
    )
  );

  // 4. Register drawing + charts in [Content_Types].xml
  const ctBytes = files.get("[Content_Types].xml");
  if (ctBytes) {
    let ctXml = decoder.decode(ctBytes);
    const extraOverrides = [
      `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`,
      `<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
      `<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
      `<Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
    ].join("");
    ctXml = ctXml.replace("</Types>", `${extraOverrides}</Types>`);
    files.set("[Content_Types].xml", encoder.encode(ctXml));
  }

  return buildZipArchive(files);
}

