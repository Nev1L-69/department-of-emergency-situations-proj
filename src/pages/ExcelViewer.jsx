import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import "./ExcelViewer.css";

const RISK_LEVELS = ["Высокая", "Средняя", "Низкая"];

const DISTRICT_BY_CODE = {
  А: "Алматы",
  Б: "Байконур",
  Е: "Есиль",
  Н: "Нура",
  С: "Сарыарка",
  Сарайшык: "Сарайшык",
  Сарайшық: "Сарайшык",
};

const DISTRICTS = ["Алматы", "Байконур", "Есиль", "Нура", "Сарыарка", "Сарайшык"];

const PAGE_SIZE = 100;

export default function ExcelViewer() {
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);

  const [filters, setFilters] = useState({
    riskLevel: "",
    categoryKey: "",
    district: "",
    search: "",
  });

  const [sortConfig, setSortConfig] = useState({
    key: "excelGlobalNumber",
    direction: "asc",
  });

  async function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const buffer = await file.arrayBuffer();

    const workbook = XLSX.read(buffer, {
      type: "array",
      cellDates: false,
    });

    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });

    const parsedRecords = parseMainRows(rows);

    setRecords(parsedRecords);
    setPage(1);
  }

  const categories = useMemo(() => {
    const map = new Map();

    records.forEach((item) => {
      if (!item.categoryNo || !item.riskLevel) return;

      map.set(item.categoryKey, {
        categoryKey: item.categoryKey,
        riskLevel: item.riskLevel,
        categoryNo: item.categoryNo,
        categoryName: item.categoryName,
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      const riskDiff =
        RISK_LEVELS.indexOf(a.riskLevel) - RISK_LEVELS.indexOf(b.riskLevel);

      if (riskDiff !== 0) return riskDiff;

      return Number(a.categoryNo) - Number(b.categoryNo);
    });
  }, [records]);

  const filteredRecords = useMemo(() => {
    let result = records.filter((record) => {
      if (filters.riskLevel && record.riskLevel !== filters.riskLevel) {
        return false;
      }

      if (filters.categoryKey && record.categoryKey !== filters.categoryKey) {
        return false;
      }

      if (filters.district && record.district !== filters.district) {
        return false;
      }

      if (filters.search) {
        const q = filters.search.toLowerCase();

        const text = [
          record.excelGlobalNumber,
          record.excelCategoryNumber,
          record.subjectName,
          record.bin,
          record.riskLevel,
          record.district,
          record.objectName,
          record.address,
          record.businessType,
          record.registrationDate,
          record.inspector,
          record.includedInSchedule,
          record.note,
          record.categoryName,
        ]
          .join(" ")
          .toLowerCase();

        if (!text.includes(q)) return false;
      }

      return true;
    });

    result = [...result].sort((a, b) => {
      const aValue = String(a[sortConfig.key] ?? "").toLowerCase();
      const bValue = String(b[sortConfig.key] ?? "").toLowerCase();

      const aNumber = Number(aValue);
      const bNumber = Number(bValue);

      let compare;

      if (!Number.isNaN(aNumber) && !Number.isNaN(bNumber)) {
        compare = aNumber - bNumber;
      } else {
        compare = aValue.localeCompare(bValue, "ru");
      }

      return sortConfig.direction === "asc" ? compare : -compare;
    });

    return result;
  }, [records, filters, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));

  const visibleRecords = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRecords.slice(start, start + PAGE_SIZE);
  }, [filteredRecords, page]);

  function updateFilter(name, value) {
    setFilters((prev) => ({
      ...prev,
      [name]: value,
    }));
    setPage(1);
  }

  function handleSort(key) {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return {
          key,
          direction: prev.direction === "asc" ? "desc" : "asc",
        };
      }

      return {
        key,
        direction: "asc",
      };
    });
  }

  function sortIcon(key) {
    if (sortConfig.key !== key) return "↕";
    return sortConfig.direction === "asc" ? "↑" : "↓";
  }

  return (
    <div className="page">
      <div className="topPanel">
        <div className="titleRow">
          <h2>Просмотр Excel-файла ДЧС</h2>
          <input type="file" accept=".xlsx,.xls" onChange={handleFileUpload} />
        </div>

        <div className="filters">
          <select
            value={filters.riskLevel}
            onChange={(e) => updateFilter("riskLevel", e.target.value)}
          >
            <option value="">Все степени риска</option>
            {RISK_LEVELS.map((risk) => (
              <option key={risk} value={risk}>
                {risk}
              </option>
            ))}
          </select>

          <select
            value={filters.categoryKey}
            onChange={(e) => updateFilter("categoryKey", e.target.value)}
          >
            <option value="">Все категории</option>
            {categories.map((cat) => (
              <option key={cat.categoryKey} value={cat.categoryKey}>
                {cat.riskLevel} — {cat.categoryNo}) {cat.categoryName}
              </option>
            ))}
          </select>

          <select
            value={filters.district}
            onChange={(e) => updateFilter("district", e.target.value)}
          >
            <option value="">Все районы</option>
            {DISTRICTS.map((district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ))}
          </select>

          <input
            type="text"
            placeholder="Поиск по №, БИН, адресу, объекту..."
            value={filters.search}
            onChange={(e) => updateFilter("search", e.target.value)}
          />

          <button
            onClick={() => {
              setFilters({
                riskLevel: "",
                categoryKey: "",
                district: "",
                search: "",
              });
              setPage(1);
            }}
          >
            Сбросить
          </button>

          <button onClick={() => exportFilteredExcel(filteredRecords)}>
            Скачать Excel
          </button>
        </div>

        <div className="infoRow">
          <span>
            Найдено: <b>{filteredRecords.length}</b> из <b>{records.length}</b>
          </span>

          <span>
            Страница {page} из {totalPages}
          </span>

          <button disabled={page === 1} onClick={() => setPage(1)}>
            Первая
          </button>

          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Назад
          </button>

          <button
            disabled={page === totalPages}
            onClick={() => setPage(page + 1)}
          >
            Далее
          </button>

          <button disabled={page === totalPages} onClick={() => setPage(totalPages)}>
            Последняя
          </button>
        </div>
      </div>

      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              <Th onClick={() => handleSort("excelGlobalNumber")}>
                Сквозная нумерация {sortIcon("excelGlobalNumber")}
              </Th>
              <Th onClick={() => handleSort("excelCategoryNumber")}>
                № п/п {sortIcon("excelCategoryNumber")}
              </Th>
              <Th onClick={() => handleSort("subjectName")}>
                Наименование субъекта проверки {sortIcon("subjectName")}
              </Th>
              <Th onClick={() => handleSort("bin")}>
                БИН/ИИН {sortIcon("bin")}
              </Th>
              <Th onClick={() => handleSort("riskLevel")}>
                Степень риска {sortIcon("riskLevel")}
              </Th>
              <Th onClick={() => handleSort("district")}>
                Район {sortIcon("district")}
              </Th>
              <Th onClick={() => handleSort("objectName")}>
                Наименование объекта и его назначение {sortIcon("objectName")}
              </Th>
              <Th onClick={() => handleSort("address")}>
                Адрес объекта {sortIcon("address")}
              </Th>
              <Th onClick={() => handleSort("businessType")}>
                Субъект предпринимательства {sortIcon("businessType")}
              </Th>
              <Th onClick={() => handleSort("registrationDate")}>
                Дата регистрации {sortIcon("registrationDate")}
              </Th>
              <Th onClick={() => handleSort("inspector")}>
                Закрепленный инспектор {sortIcon("inspector")}
              </Th>
              <Th onClick={() => handleSort("includedInSchedule")}>
                Включен в график {sortIcon("includedInSchedule")}
              </Th>
              <Th>Не подлежит включению / примечание</Th>
              <Th onClick={() => handleSort("categoryNo")}>
                Категория {sortIcon("categoryNo")}
              </Th>
            </tr>
          </thead>

          <tbody>
            {visibleRecords.map((record) => (
              <tr key={record.id}>
                <td>{record.excelGlobalNumber}</td>
                <td>{record.excelCategoryNumber}</td>
                <td>{record.subjectName}</td>
                <td>{record.bin}</td>
                <td>{record.riskLevel}</td>
                <td>{record.district}</td>
                <td>{record.objectName}</td>
                <td>{record.address}</td>
                <td>{record.businessType}</td>
                <td>{record.registrationDate}</td>
                <td>{record.inspector}</td>
                <td>{record.includedInSchedule}</td>
                <td>
                  {[
                    record.reasonSmallBusiness,
                    record.reasonAudit,
                    record.reasonMediumRisk,
                    record.reasonNewPolicy,
                    record.note,
                  ]
                    .filter(Boolean)
                    .join(" | ")}
                </td>
                <td title={record.categoryName}>
                  {record.categoryNo}) {record.categoryName}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function parseMainRows(rows) {
  const records = [];

  let currentRisk = "Высокая";
  let currentCategory = null;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    const text = row.join(" ").replace(/\s+/g, " ").trim();
    if (!text) continue;

    const risk = detectRisk(text);
    if (risk) {
      currentRisk = risk;
      currentCategory = null;
      continue;
    }

    const category = detectCategory(text);
    if (category) {
      currentCategory = {
        riskLevel: currentRisk,
        categoryNo: category.categoryNo,
        categoryName: category.categoryName,
        categoryKey: makeCategoryKey(currentRisk, category.categoryNo),
      };
      continue;
    }

    const subjectName = getCell(row, 2);
    const bin = normalizeExcelNumber(getCell(row, 3));
    const objectName = getCell(row, 4);
    const address = getCell(row, 5);

    const isObjectRow =
      subjectName &&
      bin &&
      !subjectName.toLowerCase().includes("наименование субъекта") &&
      !bin.toLowerCase().includes("бин");

    if (!isObjectRow) continue;

    const districtCode = getCell(row, 15);
    const district = DISTRICT_BY_CODE[districtCode] || "Не определено";

    records.push({
      id: `row_${i + 1}`,

      sourceRow: i + 1,

      riskLevel: currentRisk,

      categoryNo: currentCategory?.categoryNo ?? null,
      categoryName: currentCategory?.categoryName ?? "",
      categoryKey: currentCategory?.categoryKey ?? "",

      district,

      excelGlobalNumber: getCell(row, 0),
      excelCategoryNumber: getCell(row, 1),

      subjectName,
      bin,
      objectName,
      address,

      businessType: getCell(row, 6),
      registrationDate: getCell(row, 7),
      inspector: getCell(row, 8),

      includedInSchedule: getCell(row, 9),

      reasonSmallBusiness: getCell(row, 10),
      reasonAudit: getCell(row, 11),
      reasonMediumRisk: getCell(row, 12),
      reasonNewPolicy: getCell(row, 13),

      note: getCell(row, 14),
    });
  }

  return records;
}

function detectRisk(text) {
  const lower = text.toLowerCase();

  if (lower.includes("высокая степень риска")) return "Высокая";
  if (lower.includes("средняя степень риска")) return "Средняя";
  if (lower.includes("низкая степень риска")) return "Низкая";

  return null;
}

function detectCategory(text) {
  const clean = String(text).replace(/\s+/g, " ").trim();

  const match = clean.match(/^(\d+)[\).]\s*(.+)/);
  if (!match) return null;

  return {
    categoryNo: Number(match[1]),
    categoryName: match[2].trim(),
  };
}

function makeCategoryKey(riskLevel, categoryNo) {
  return `${riskLevel}_${categoryNo}`;
}

function normalizeExcelNumber(value) {
  const text = String(value ?? "").trim();

  if (!text.includes("E+")) return text;

  const number = Number(text);
  if (Number.isNaN(number)) return text;

  return number.toLocaleString("fullwide", {
    useGrouping: false,
    maximumFractionDigits: 0,
  });
}

function getCell(row, index) {
  return String(row[index] ?? "").trim();
}

function exportFilteredExcel(records) {
  if (!records.length) {
    alert("Нет данных для экспорта");
    return;
  }

  const exportRows = records.map((r) => ({
    "Сквозная нумерация": r.excelGlobalNumber,
    "№ п/п": r.excelCategoryNumber,
    "Наименование субъекта проверки": r.subjectName,
    "БИН/ИИН": r.bin,
    "Степень риска": r.riskLevel,
    Район: r.district,
    "Наименование объекта и его назначение": r.objectName,
    "Адрес объекта": r.address,
    "Субъект предпринимательства": r.businessType,
    "Дата государственной регистрации": r.registrationDate,
    "Закрепленный инспектор": r.inspector,
    "Включен в график проверок": r.includedInSchedule,
    "Субъект малого предпринимательства со дня регистрации менее 3 лет": r.reasonSmallBusiness,
    "Имеется положительное заключение аудита": r.reasonAudit,
    "Средний риск не чаще 2 лет": r.reasonMediumRisk,
    "Новая регуляторная политика": r.reasonNewPolicy,
    Примечание: r.note,
    "№ категории": r.categoryNo,
    Категория: r.categoryName,
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportRows);
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(workbook, worksheet, "Отфильтрованные данные");
  XLSX.writeFile(workbook, "filtered_inspection_table.xlsx");
}

function Th({ children, onClick }) {
  return (
    <th onClick={onClick} title="Нажмите для сортировки">
      {children}
    </th>
  );
}