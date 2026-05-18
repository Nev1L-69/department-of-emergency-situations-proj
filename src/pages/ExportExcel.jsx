import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { DB_PAGE_SIZE, normalizeInspection } from "./Inspections";

const EXPORT_COLUMNS = [
  { key: "excelGlobalNumber", label: "Сквозная №", width: 80 },
  { key: "excelCategoryNumber", label: "№ п/п", width: 65 },
  { key: "subjectName", label: "Субъект проверки", width: 260 },
  { key: "bin", label: "БИН/ИИН", width: 130 },
  { key: "riskLevel", label: "Степень риска", width: 115 },
  { key: "district", label: "Район", width: 110 },
  { key: "objectName", label: "Объект", width: 230 },
  { key: "address", label: "Адрес", width: 280 },
  { key: "businessType", label: "Субъект предпринимательства", width: 190 },
  { key: "registrationDate", label: "Дата регистрации", width: 120 },
  { key: "inspector", label: "Инспектор", width: 240 },
  { key: "includedInSchedule", label: "Включен в график", width: 120 },
  { key: "categoryNo", label: "№ категории", width: 95 },
  { key: "categoryName", label: "Название категории", width: 420 },
  { key: "reasonSmallBusiness", label: "Малое предприятие до 3 лет", width: 170 },
  { key: "reasonAudit", label: "Положительное заключение аудита", width: 190 },
  { key: "reasonMediumRisk", label: "Средний риск не чаще 2 лет", width: 190 },
  { key: "reasonNewPolicy", label: "Новая регуляторная политика", width: 190 },
  { key: "note", label: "Примечание", width: 320 },
  { key: "createdByEmail", label: "Добавил", width: 210 },
  { key: "createdAt", label: "Дата добавления", width: 170, format: "datetime" },
];

function roleScopeText(profile) {
  if (profile?.role === "super_admin") return "Будет выгружена вся база данных объектов.";
  if (profile?.role === "district_admin") return `Будут выгружены записи района: ${profile.district || "—"}.`;
  return "Будут выгружены только записи, добавленные вашим пользователем.";
}

export default function ExportExcel() {
  const { profile } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [lastExport, setLastExport] = useState(null);

  const progressPercent = useMemo(() => {
    if (!progress.total) return 0;
    return Math.min(100, Math.round((progress.loaded / progress.total) * 100));
  }, [progress.loaded, progress.total]);

  async function exportFullDatabase() {
    if (!profile?.id) return;

    setExporting(true);
    setProgress({ loaded: 0, total: 0 });

    try {
      const rows = await fetchAllInspectionRows(profile, setProgress);

      if (rows.length === 0) {
        alert("Нет данных для экспорта.");
        return;
      }

      const fileName = buildExportFileName(profile);
      downloadXlsx(rows, fileName, profile);
      setLastExport({ fileName, count: rows.length, date: new Date() });
    } catch (error) {
      console.error("Excel export error:", error);
      alert(error.message || String(error));
    } finally {
      setExporting(false);
    }
  }

  if (!profile) return <div>Загрузка...</div>;

  return (
    <div className="exportPage officialPage">
      <div className="sectionHeader exportHero">
        <div>
          <h1>Экспорт Excel</h1>
          <p>Скачивание полной базы данных в Excel-файл с оформлением колонок, шапки и удобной шириной таблицы.</p>
        </div>
        <Link className="primaryLinkButton" to="/inspections">Открыть таблицу</Link>
      </div>

      <div className="exportGrid">
        <div className="card officialCard exportActionCard">
          <div className="exportIconBox">XLS</div>
          <div className="cardTitleBlock">
            <h2>Скачать полную базу</h2>
            <p>{roleScopeText(profile)}</p>
          </div>

          <div className="exportDetails">
            <div>
              <span>Формат</span>
              <b>Excel .xlsx</b>
            </div>
            <div>
              <span>Строки</span>
              <b>{progress.total ? `${progress.loaded} / ${progress.total}` : "полная выгрузка"}</b>
            </div>
            <div>
              <span>Колонки</span>
              <b>{EXPORT_COLUMNS.length}</b>
            </div>
          </div>

          {exporting && (
            <div className="exportProgressBlock">
              <div className="exportProgressHeader">
                <span>Подготовка файла...</span>
                <b>{progressPercent}%</b>
              </div>
              <div className="exportProgressTrack">
                <div className="exportProgressBar" style={{ width: `${progressPercent}%` }} />
              </div>
            </div>
          )}

          <button className="primaryButton exportMainButton" onClick={exportFullDatabase} disabled={exporting}>
            {exporting ? "Формируется Excel..." : "Скачать Excel-файл"}
          </button>

          {lastExport && (
            <div className="exportSuccessBox">
              <b>Файл сформирован</b>
              <span>{lastExport.fileName}</span>
              <span>Выгружено строк: {lastExport.count}</span>
              <span>{lastExport.date.toLocaleString()}</span>
            </div>
          )}
        </div>

        <div className="card officialCard exportInfoCard">
          <h2>Что будет в файле</h2>
          <p>
            Файл повторяет структуру основной таблицы и дополнительно включает служебные поля, которые помогают проверить основания невключения в график и примечания.
          </p>

          <div className="exportColumnPreview">
            {EXPORT_COLUMNS.map((column) => (
              <span key={column.key}>{column.label}</span>
            ))}
          </div>

          <div className="exportHintBox">
            <b>Примечание</b>
            <p>
              Экспорт идёт частями по 1000 строк, поэтому браузер не зависает при базе около 27 000 записей. Для главного администратора выгружается вся база, для остальных ролей — только доступные им записи.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

async function fetchAllInspectionRows(profile, onProgress) {
  let allRows = [];
  let from = 0;
  let total = null;
  let hasMore = true;

  while (hasMore) {
    let query = supabase
      .from("inspections")
      .select("*", total === null ? { count: "exact" } : undefined)
      .order("id", { ascending: true })
      .range(from, from + DB_PAGE_SIZE - 1);

    if (profile.role === "district_admin") query = query.eq("district", profile.district);
    if (profile.role === "junior_admin") query = query.eq("created_by", profile.id);

    const { data, error, count } = await query;
    if (error) throw error;

    if (total === null) total = count ?? 0;

    const normalized = (data || []).map(normalizeInspection);
    allRows = allRows.concat(normalized);
    onProgress({ loaded: allRows.length, total });

    hasMore = data && data.length === DB_PAGE_SIZE;
    from += DB_PAGE_SIZE;
  }

  return allRows;
}

function buildExportFileName(profile) {
  const date = new Date().toISOString().slice(0, 10);
  const scope = profile.role === "super_admin" ? "full" : profile.role === "district_admin" ? `district_${safeFilePart(profile.district)}` : "my_records";
  return `dchs_database_${scope}_${date}.xlsx`;
}

function downloadXlsx(rows, fileName, profile) {
  const files = buildXlsxFiles(rows, profile);
  const blob = new Blob([createZip(files)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function buildXlsxFiles(rows, profile) {
  const sheetName = "База ДЧС";
  return {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`,
    "docProps/app.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>ДЧС Admin</Application>
  <DocSecurity>0</DocSecurity>
  <ScaleCrop>false</ScaleCrop>
  <HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>1</vt:i4></vt:variant></vt:vector></HeadingPairs>
  <TitlesOfParts><vt:vector size="1" baseType="lpstr"><vt:lpstr>${escapeXml(sheetName)}</vt:lpstr></vt:vector></TitlesOfParts>
</Properties>`,
    "docProps/core.xml": buildCoreXml(),
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    "xl/styles.xml": buildStylesXml(),
    "xl/worksheets/sheet1.xml": buildWorksheetXml(rows, profile),
  };
}

function buildCoreXml() {
  const now = new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>Экспорт базы данных ДЧС</dc:title>
  <dc:creator>ДЧС Admin</dc:creator>
  <cp:lastModifiedBy>ДЧС Admin</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>
</cp:coreProperties>`;
}

function buildStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Arial"/></font>
    <font><b/><sz val="16"/><color rgb="FF0F172A"/><name val="Arial"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><sz val="11"/><color rgb="FF334155"/><name val="Arial"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF2FF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFC8D7EC"/></left><right style="thin"><color rgb="FFC8D7EC"/></right><top style="thin"><color rgb="FFC8D7EC"/></top><bottom style="thin"><color rgb="FFC8D7EC"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="49" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

function buildWorksheetXml(rows, profile) {
  const generatedAt = new Date().toLocaleString();
  const scope = profile.role === "super_admin" ? "Вся база" : profile.role === "district_admin" ? `Район: ${profile.district || "—"}` : `Пользователь: ${profile.email || "—"}`;
  const lastColumn = columnName(EXPORT_COLUMNS.length);
  const lines = [];

  lines.push(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`);
  lines.push(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`);
  lines.push(`<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`);
  lines.push(`<cols>${EXPORT_COLUMNS.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${Math.max(8, Math.round(column.width / 7))}" customWidth="1"/>`).join("")}</cols>`);
  lines.push(`<sheetData>`);
  lines.push(`<row r="1" ht="28">${cell("A1", "Экспорт базы данных ДЧС", 1)}</row>`);
  lines.push(`<row r="2" ht="24">${cell("A2", `Сформировано: ${generatedAt} | Область выгрузки: ${scope} | Количество строк: ${rows.length}`, 2)}</row>`);
  lines.push(`<row r="3" ht="32">${EXPORT_COLUMNS.map((column, index) => cell(`${columnName(index + 1)}3`, column.label, 3)).join("")}</row>`);

  rows.forEach((row, rowIndex) => {
    const excelRowNumber = rowIndex + 4;
    const styleId = rowIndex % 2 === 0 ? 4 : 5;
    const cells = EXPORT_COLUMNS.map((column, columnIndex) => {
      const rawValue = column.format === "datetime" ? formatDateTime(row[column.key]) : row[column.key];
      return cell(`${columnName(columnIndex + 1)}${excelRowNumber}`, rawValue, styleId);
    }).join("");
    lines.push(`<row r="${excelRowNumber}">${cells}</row>`);
  });

  lines.push(`</sheetData>`);
  lines.push(`<autoFilter ref="A3:${lastColumn}${rows.length + 3}"/>`);
  lines.push(`<mergeCells count="2"><mergeCell ref="A1:${lastColumn}1"/><mergeCell ref="A2:${lastColumn}2"/></mergeCells>`);
  lines.push(`<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>`);
  lines.push(`</worksheet>`);
  return lines.join("");
}

function cell(ref, value, styleId) {
  return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t>${escapeXml(value)}</t></is></c>`;
}

function columnName(index) {
  let name = "";
  let number = index;
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function escapeXml(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function safeFilePart(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-zа-яё0-9_-]/gi, "") || "scope";
}

function createZip(files) {
  const encoder = new TextEncoder();
  const fileEntries = Object.entries(files).map(([name, content]) => ({ name, data: encoder.encode(content) }));
  const chunks = [];
  const centralDirectory = [];
  let offset = 0;

  fileEntries.forEach((entry) => {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const localHeader = createLocalHeader(nameBytes, entry.data.length, crc);
    chunks.push(localHeader, nameBytes, entry.data);
    centralDirectory.push({ entry, nameBytes, crc, offset });
    offset += localHeader.length + nameBytes.length + entry.data.length;
  });

  const centralStart = offset;
  centralDirectory.forEach((item) => {
    const header = createCentralDirectoryHeader(item.nameBytes, item.entry.data.length, item.crc, item.offset);
    chunks.push(header, item.nameBytes);
    offset += header.length + item.nameBytes.length;
  });

  const centralSize = offset - centralStart;
  chunks.push(createEndOfCentralDirectory(fileEntries.length, centralSize, centralStart));

  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(totalLength);
  let position = 0;
  chunks.forEach((chunk) => {
    output.set(chunk, position);
    position += chunk.length;
  });
  return output;
}

function createLocalHeader(nameBytes, size, crc) {
  const header = new Uint8Array(30);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, 0, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);
  return header;
}

function createCentralDirectoryHeader(nameBytes, size, crc, localOffset) {
  const header = new Uint8Array(46);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x02014b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 20, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, 0, true);
  view.setUint16(14, 0, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, nameBytes.length, true);
  view.setUint16(30, 0, true);
  view.setUint16(32, 0, true);
  view.setUint16(34, 0, true);
  view.setUint16(36, 0, true);
  view.setUint32(38, 0, true);
  view.setUint32(42, localOffset, true);
  return header;
}

function createEndOfCentralDirectory(fileCount, centralSize, centralOffset) {
  const header = new Uint8Array(22);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x06054b50, true);
  view.setUint16(4, 0, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, fileCount, true);
  view.setUint16(10, fileCount, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, centralOffset, true);
  view.setUint16(20, 0, true);
  return header;
}

const CRC_TABLE = makeCrcTable();

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

function crc32(data) {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
