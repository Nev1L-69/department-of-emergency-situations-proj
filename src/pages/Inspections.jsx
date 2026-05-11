import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

const RISK_LEVELS = ["Высокая", "Средняя", "Низкая"];
const DISTRICTS = ["Алматы", "Байконур", "Есиль", "Нура", "Сарыарка", "Сарайшык"];
const BUSINESS_TYPES = ["крупный", "средний", "малый", "не является субъектом предпринимательства"];
const YES_NO = ["Да", "Нет"];
const SCHEDULE_OPTIONS = ["Да", "Нет", "1 полугодие", "2 полугодие"];
const PAGE_SIZE = 80;
const DB_PAGE_SIZE = 1000;

const EMPTY_FORM = {
  subjectName: "",
  bin: "",
  riskLevel: "Высокая",
  district: "Алматы",
  objectName: "",
  address: "",
  businessType: "малый",
  registrationDate: "",
  inspector: "",
  includedInSchedule: "",
  reasonSmallBusiness: "Нет",
  reasonAudit: "Нет",
  reasonMediumRisk: "Нет",
  reasonNewPolicy: "Нет",
  note: "",
  categoryNo: "",
  categoryName: "",
};

export default function Inspections() {
  const { profile } = useAuth();
  const [tab, setTab] = useState("all");
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(() => buildInitialForm(profile));
  const [editRow, setEditRow] = useState(null);
  const [requestRow, setRequestRow] = useState(null);
  const [requestForm, setRequestForm] = useState(null);
  const [requestComment, setRequestComment] = useState("");
  const [filters, setFilters] = useState({ riskLevel: "", categoryKey: "", district: "", search: "" });
  const [sortConfig, setSortConfig] = useState({ key: "createdAt", direction: "desc" });

  useEffect(() => {
    if (!profile?.id) return;
    loadFromDatabase();
    setForm(buildInitialForm(profile));
  }, [profile?.id]);

  async function loadFromDatabase() {
    setLoading(true);
    try {
      let allRows = [];
      let from = 0;
      let hasMore = true;

      while (hasMore) {
        let query = supabase
          .from("inspections")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, from + DB_PAGE_SIZE - 1);

        if (profile.role === "district_admin") query = query.eq("district", profile.district);
        if (profile.role === "junior_admin") query = query.eq("created_by", profile.id);

        const { data, error } = await query;
        if (error) throw error;
        allRows = allRows.concat(data || []);
        hasMore = data && data.length === DB_PAGE_SIZE;
        from += DB_PAGE_SIZE;
      }

      setRecords(allRows.map(normalizeInspection));
      setPage(1);
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  const activeRecords = useMemo(() => {
    if (tab !== "mine") return records;
    if (profile.role === "super_admin") return records;
    if (profile.role === "district_admin") return records.filter((r) => r.district === profile.district);
    return records.filter((r) => r.createdBy === profile.id);
  }, [records, tab, profile]);

  const categories = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (!r.categoryNo || !r.riskLevel) return;
      const key = r.categoryKey || `${r.riskLevel}_${r.categoryNo}`;
      map.set(key, {
        categoryKey: key,
        riskLevel: r.riskLevel,
        categoryNo: r.categoryNo,
        categoryName: r.categoryName,
      });
    });
    return Array.from(map.values()).sort((a, b) => {
      const riskDiff = RISK_LEVELS.indexOf(a.riskLevel) - RISK_LEVELS.indexOf(b.riskLevel);
      if (riskDiff !== 0) return riskDiff;
      return String(a.categoryNo).localeCompare(String(b.categoryNo), "ru", { numeric: true });
    });
  }, [records]);

  const filteredRecords = useMemo(() => {
    let result = activeRecords.filter((record) => {
      if (filters.riskLevel && record.riskLevel !== filters.riskLevel) return false;
      if (filters.categoryKey && record.categoryKey !== filters.categoryKey) return false;
      if (filters.district && record.district !== filters.district) return false;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        const text = [
          record.id,
          record.excelGlobalNumber,
          record.excelCategoryNumber,
          record.subjectName,
          record.bin,
          record.riskLevel,
          record.district,
          record.objectName,
          record.address,
          record.inspector,
          record.categoryName,
          record.createdByEmail,
        ]
          .join(" ")
          .toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });

    result = [...result].sort((a, b) => {
      const aValue = String(a[sortConfig.key] ?? "").trim();
      const bValue = String(b[sortConfig.key] ?? "").trim();
      const compare = aValue.localeCompare(bValue, "ru", { numeric: true, sensitivity: "base" });
      return sortConfig.direction === "asc" ? compare : -compare;
    });

    return result;
  }, [activeRecords, filters, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const visibleRecords = filteredRecords.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function updateFilter(name, value) {
    setFilters((prev) => ({ ...prev, [name]: value }));
    setPage(1);
  }

  function handleSort(key) {
    setSortConfig((prev) =>
      prev.key === key ? { key, direction: prev.direction === "asc" ? "desc" : "asc" } : { key, direction: "asc" }
    );
  }

  function sortIcon(key) {
    if (sortConfig.key !== key) return "↕";
    return sortConfig.direction === "asc" ? "↑" : "↓";
  }

  function handleFormChange(name, value) {
    if (name === "categoryKey") {
      const selected = categories.find((c) => c.categoryKey === value);
      if (selected) {
        setForm((prev) => ({
          ...prev,
          categoryNo: selected.categoryNo,
          categoryName: selected.categoryName,
          riskLevel: selected.riskLevel,
        }));
      }
      return;
    }

    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function addInspection(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const normalized = prepareFormForRole(form, profile);
      normalized.excelGlobalNumber = String(getNextGlobalNumber(records));
      normalized.excelCategoryNumber = String(getNextCategoryNumber(records, normalized));

      const payload = toDbPayload(normalized, profile);
      const { error } = await supabase.from("inspections").insert(payload);
      if (error) throw error;

      alert(`Строка добавлена. Сквозной №: ${normalized.excelGlobalNumber}, № п/п: ${normalized.excelCategoryNumber}`);
      setForm(buildInitialForm(profile));
      await loadFromDatabase();
      setTab("mine");
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setSaving(false);
    }
  }

  async function updateInspection() {
    if (profile.role !== "super_admin") return;
    setSaving(true);
    try {
      const payload = toDbPayload(editRow, profile, false);
      delete payload.created_by;
      delete payload.created_by_email;
      const { error } = await supabase.from("inspections").update(payload).eq("id", editRow.id);
      if (error) throw error;
      setEditRow(null);
      await loadFromDatabase();
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setSaving(false);
    }
  }

  async function deleteInspection(row) {
    if (profile.role !== "super_admin") return;
    if (!confirm(`Удалить запись №${row.id}?`)) return;
    const { error } = await supabase.from("inspections").delete().eq("id", row.id);
    if (error) {
      alert(error.message);
      return;
    }
    await loadFromDatabase();
  }

  function openRequest(row) {
    setRequestRow(row);
    setRequestForm({ ...row });
    setRequestComment("");
  }

  async function submitEditRequest() {
    if (!requestRow || !requestForm) return;
    setSaving(true);
    try {
      const oldData = pickInspectionFields(requestRow);
      const newData = pickInspectionFields(requestForm);
      const { error } = await supabase.from("edit_requests").insert({
        request_type: "inspection_update",
        target_table: "inspections",
        target_id: String(requestRow.id),
        old_data: oldData,
        new_data: newData,
        comment: requestComment,
        status: "pending",
        created_by: profile.id,
        created_by_email: profile.email,
      });
      if (error) throw error;
      alert("Запрос отправлен главному администратору");
      setRequestRow(null);
      setRequestForm(null);
      setRequestComment("");
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="inspectionPage officialPage">
      <div className="sectionHeader compactHeader">
        <div>
          <h1>Реестр объектов контроля</h1>
          <p>Просмотр, фильтрация и внесение новых записей в базу данных</p>
        </div>
        <button className="secondaryButton" onClick={loadFromDatabase} disabled={loading}>
          {loading ? "Загрузка..." : "Обновить данные"}
        </button>
      </div>

      <div className="tabsBar">
        <button className={tab === "all" ? "tabButton activeTab" : "tabButton"} onClick={() => setTab("all")}>
          Вся доступная таблица
        </button>
        <button className={tab === "mine" ? "tabButton activeTab" : "tabButton"} onClick={() => setTab("mine")}>
          Добавление и мои записи
        </button>
      </div>

      {tab === "mine" && (
        <div className="card officialCard formCard">
          <div className="cardTitleBlock">
            <h2>Добавить новую строку</h2>
            <p>Сквозная нумерация и № п/п создаются автоматически после сохранения.</p>
          </div>
          <InspectionForm
            form={form}
            profile={profile}
            categories={categories}
            onChange={handleFormChange}
            onSubmit={addInspection}
            saving={saving}
          />
        </div>
      )}

      <div className="card officialCard tableCard">
        <div className="tableTools">
          <div>
            <h2>{tab === "all" ? "Таблица объектов" : "Добавленные записи"}</h2>
            <p>
              Найдено: <b>{filteredRecords.length}</b> из <b>{activeRecords.length}</b>. Страница {page} из {totalPages}
            </p>
          </div>
          <div className="pagerControls">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</button>
            <button disabled={page === totalPages} onClick={() => setPage(page + 1)}>Далее</button>
          </div>
        </div>

        <div className="filtersPro">
          <select value={filters.riskLevel} onChange={(e) => updateFilter("riskLevel", e.target.value)}>
            <option value="">Все степени риска</option>
            {RISK_LEVELS.map((risk) => <option key={risk} value={risk}>{risk}</option>)}
          </select>
          <select value={filters.categoryKey} onChange={(e) => updateFilter("categoryKey", e.target.value)}>
            <option value="">Все категории</option>
            {categories.map((cat) => (
              <option key={cat.categoryKey} value={cat.categoryKey}>{cat.riskLevel} — {cat.categoryNo}) {cat.categoryName}</option>
            ))}
          </select>
          <select value={filters.district} onChange={(e) => updateFilter("district", e.target.value)}>
            <option value="">Все районы</option>
            {DISTRICTS.map((district) => <option key={district} value={district}>{district}</option>)}
          </select>
          <input placeholder="Поиск по БИН, адресу, объекту, инспектору..." value={filters.search} onChange={(e) => updateFilter("search", e.target.value)} />
          <button className="secondaryButton" onClick={() => setFilters({ riskLevel: "", categoryKey: "", district: "", search: "" })}>Сбросить</button>
        </div>

        <div className="wideTableWrap">
          <table className="officialTable compactTable">
            <thead>
              <tr>
                <Th onClick={() => handleSort("excelGlobalNumber")}>Сквозная № {sortIcon("excelGlobalNumber")}</Th>
                <Th onClick={() => handleSort("excelCategoryNumber")}>№ п/п {sortIcon("excelCategoryNumber")}</Th>
                <Th onClick={() => handleSort("subjectName")}>Субъект проверки {sortIcon("subjectName")}</Th>
                <Th onClick={() => handleSort("bin")}>БИН/ИИН {sortIcon("bin")}</Th>
                <Th onClick={() => handleSort("riskLevel")}>Риск {sortIcon("riskLevel")}</Th>
                <Th onClick={() => handleSort("district")}>Район {sortIcon("district")}</Th>
                <Th onClick={() => handleSort("objectName")}>Объект {sortIcon("objectName")}</Th>
                <Th onClick={() => handleSort("address")}>Адрес {sortIcon("address")}</Th>
                <Th onClick={() => handleSort("businessType")}>Тип {sortIcon("businessType")}</Th>
                <Th onClick={() => handleSort("registrationDate")}>Дата рег. {sortIcon("registrationDate")}</Th>
                <Th onClick={() => handleSort("inspector")}>Инспектор {sortIcon("inspector")}</Th>
                <Th onClick={() => handleSort("includedInSchedule")}>График {sortIcon("includedInSchedule")}</Th>
                <Th onClick={() => handleSort("categoryNo")}>Категория {sortIcon("categoryNo")}</Th>
                <Th onClick={() => handleSort("createdByEmail")}>Добавил {sortIcon("createdByEmail")}</Th>
                <Th onClick={() => handleSort("createdAt")}>Дата добавления {sortIcon("createdAt")}</Th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {visibleRecords.map((r, index) => (
                <tr key={getRowKey(r, index)}>
                  <td>{r.excelGlobalNumber}</td>
                  <td>{r.excelCategoryNumber}</td>
                  <td>{r.subjectName}</td>
                  <td>{r.bin}</td>
                  <td><span className="riskBadge">{r.riskLevel}</span></td>
                  <td>{r.district}</td>
                  <td>{r.objectName}</td>
                  <td>{r.address}</td>
                  <td>{r.businessType}</td>
                  <td>{r.registrationDate}</td>
                  <td>{r.inspector}</td>
                  <td>{r.includedInSchedule}</td>
                  <td title={r.categoryName}>{r.categoryNo}) {r.categoryName}</td>
                  <td>{r.createdBy ? <Link to={`/user/${r.createdBy}`}>{r.createdByEmail || r.createdBy}</Link> : "-"}</td>
                  <td>{r.createdAt ? new Date(r.createdAt).toLocaleString() : "-"}</td>
                  <td>
                    <div className="rowActions">
                      {profile.role === "super_admin" ? (
                        <>
                          <button className="secondaryButton" onClick={() => setEditRow({ ...r })}>Редактировать</button>
                          <button className="dangerButton" onClick={() => deleteInspection(r)}>Удалить</button>
                        </>
                      ) : (
                        <button className="secondaryButton" onClick={() => openRequest(r)}>Запросить изменение</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editRow && (
        <Modal title={`Редактирование записи №${editRow.id}`} onClose={() => setEditRow(null)}>
          <InspectionForm
            form={editRow}
            profile={{ ...profile, role: "super_admin" }}
            categories={categories}
            onChange={(name, value) => setEditRow((prev) => ({ ...prev, [name]: value }))}
            onSubmit={(e) => { e.preventDefault(); updateInspection(); }}
            saving={saving}
            submitText="Сохранить изменения"
            showAutoNumbers
          />
        </Modal>
      )}

      {requestRow && requestForm && (
        <Modal title={`Запрос на изменение записи №${requestRow.id}`} onClose={() => setRequestRow(null)}>
          <div className="compareNotice">Измените нужные поля и добавьте комментарий для главного администратора.</div>
          <InspectionForm
            form={requestForm}
            profile={{ ...profile, role: "super_admin" }}
            categories={categories}
            onChange={(name, value) => setRequestForm((prev) => ({ ...prev, [name]: value }))}
            onSubmit={(e) => { e.preventDefault(); submitEditRequest(); }}
            saving={saving}
            submitText="Отправить запрос"
            showAutoNumbers
          />
          <textarea
            className="commentBox"
            placeholder="Комментарий: почему нужно изменить данные?"
            value={requestComment}
            onChange={(e) => setRequestComment(e.target.value)}
          />
        </Modal>
      )}
    </div>
  );
}

function InspectionForm({ form, profile, categories, onChange, onSubmit, saving, submitText = "Добавить строку", showAutoNumbers = false }) {
  const districtDisabled = profile.role === "junior_admin" || profile.role === "district_admin";
  const selectedCategoryKey = form.riskLevel && form.categoryNo ? `${form.riskLevel}_${form.categoryNo}` : "";

  return (
    <form className="inspectionForm improvedInspectionForm" onSubmit={onSubmit}>
      {showAutoNumbers && (
        <div className="autoNumberBox">
          <span>Сквозная нумерация: <b>{form.excelGlobalNumber || "—"}</b></span>
          <span>№ п/п: <b>{form.excelCategoryNumber || "—"}</b></span>
        </div>
      )}

      <div className="formSectionTitle">Основные сведения</div>
      <Field label="Субъект проверки" className="wide2"><input value={form.subjectName || ""} onChange={(e) => onChange("subjectName", e.target.value)} required /></Field>
      <Field label="БИН/ИИН"><input value={form.bin || ""} onChange={(e) => onChange("bin", e.target.value)} required /></Field>
      <Field label="Степень риска"><select value={form.riskLevel || ""} onChange={(e) => onChange("riskLevel", e.target.value)}>{RISK_LEVELS.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <Field label="Район"><select value={form.district || ""} disabled={districtDisabled} onChange={(e) => onChange("district", e.target.value)}>{DISTRICTS.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <Field label="Субъект предпринимательства"><select value={form.businessType || ""} onChange={(e) => onChange("businessType", e.target.value)}><option value="">Не выбрано</option>{BUSINESS_TYPES.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <Field label="Дата регистрации"><input value={form.registrationDate || ""} onChange={(e) => onChange("registrationDate", e.target.value)} placeholder="например 12.11.2009" /></Field>

      <div className="formSectionTitle">Объект контроля</div>
      <Field label="Наименование объекта" className="wide2"><input value={form.objectName || ""} onChange={(e) => onChange("objectName", e.target.value)} required /></Field>
      <Field label="Адрес объекта" className="wide2"><input value={form.address || ""} onChange={(e) => onChange("address", e.target.value)} required /></Field>
      <Field label="Инспектор" className="wide2"><input value={form.inspector || ""} onChange={(e) => onChange("inspector", e.target.value)} /></Field>
      <Field label="Включен в график"><select value={form.includedInSchedule || ""} onChange={(e) => onChange("includedInSchedule", e.target.value)}><option value="">Не выбрано</option>{SCHEDULE_OPTIONS.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>

      <div className="formSectionTitle">Категория</div>
      <Field label="Выбрать категорию" className="wide2">
        <select value={selectedCategoryKey} onChange={(e) => onChange("categoryKey", e.target.value)}>
          <option value="">Выберите из уже существующих</option>
          {categories.map((cat) => (
            <option key={cat.categoryKey} value={cat.categoryKey}>{cat.riskLevel} — {cat.categoryNo}) {cat.categoryName}</option>
          ))}
        </select>
      </Field>
      <Field label="№ категории"><input value={form.categoryNo || ""} onChange={(e) => onChange("categoryNo", e.target.value)} /></Field>
      <Field label="Название категории" className="wide2"><input value={form.categoryName || ""} onChange={(e) => onChange("categoryName", e.target.value)} /></Field>

      <div className="formSectionTitle">Основания невключения в график</div>
      <Field label="Малое предприятие до 3 лет"><select value={form.reasonSmallBusiness || "Нет"} onChange={(e) => onChange("reasonSmallBusiness", e.target.value)}>{YES_NO.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <Field label="Положительное заключение аудита"><select value={form.reasonAudit || "Нет"} onChange={(e) => onChange("reasonAudit", e.target.value)}>{YES_NO.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <Field label="Средний риск не чаще 2 лет"><select value={form.reasonMediumRisk || "Нет"} onChange={(e) => onChange("reasonMediumRisk", e.target.value)}>{YES_NO.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <Field label="Новая регуляторная политика"><select value={form.reasonNewPolicy || "Нет"} onChange={(e) => onChange("reasonNewPolicy", e.target.value)}>{YES_NO.map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
      <Field label="Примечание" className="full"><textarea value={form.note || ""} onChange={(e) => onChange("note", e.target.value)} /></Field>

      <div className="formSubmitRow"><button className="primaryButton" type="submit" disabled={saving}>{saving ? "Сохранение..." : submitText}</button></div>
    </form>
  );
}

function Field({ label, children, className = "" }) {
  return <label className={`formField ${className}`}><span>{label}</span>{children}</label>;
}

function Th({ children, onClick }) {
  return <th onClick={onClick} title="Нажмите для сортировки">{children}</th>;
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modalBackdrop">
      <div className="modalCard largeModal">
        <div className="modalHeader"><h2>{title}</h2><button onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>
  );
}

function buildInitialForm(profile) {
  return {
    ...EMPTY_FORM,
    district: profile?.role === "super_admin" ? "Алматы" : profile?.district || "Алматы",
  };
}

function prepareFormForRole(form, profile) {
  return {
    ...form,
    district: profile.role === "super_admin" ? form.district : profile.district,
    categoryKey: `${form.riskLevel}_${form.categoryNo || ""}`,
  };
}

function toDbPayload(row, profile, includeAuthor = true) {
  const payload = {
    excel_global_number: row.excelGlobalNumber || null,
    excel_category_number: row.excelCategoryNumber || null,
    subject_name: row.subjectName || null,
    bin: row.bin || null,
    risk_level: row.riskLevel || null,
    district: row.district || null,
    object_name: row.objectName || null,
    address: row.address || null,
    business_type: row.businessType || null,
    registration_date: row.registrationDate || null,
    inspector: row.inspector || null,
    included_in_schedule: row.includedInSchedule || null,
    reason_small_business: row.reasonSmallBusiness || null,
    reason_audit: row.reasonAudit || null,
    reason_medium_risk: row.reasonMediumRisk || null,
    reason_new_policy: row.reasonNewPolicy || null,
    note: row.note || null,
    category_no: row.categoryNo ? Number(row.categoryNo) : null,
    category_name: row.categoryName || null,
    category_key: `${row.riskLevel || ""}_${row.categoryNo || ""}`,
  };
  if (includeAuthor) {
    payload.created_by = profile.id;
    payload.created_by_email = profile.email;
  }
  return payload;
}

function normalizeInspection(r) {
  return {
    ...r,
    excelGlobalNumber: r.excel_global_number || "",
    excelCategoryNumber: r.excel_category_number || "",
    subjectName: r.subject_name || "",
    riskLevel: r.risk_level || "",
    objectName: r.object_name || "",
    businessType: r.business_type || "",
    registrationDate: r.registration_date || "",
    includedInSchedule: r.included_in_schedule || "",
    reasonSmallBusiness: normalizeYesNo(r.reason_small_business),
    reasonAudit: normalizeYesNo(r.reason_audit),
    reasonMediumRisk: normalizeYesNo(r.reason_medium_risk),
    reasonNewPolicy: normalizeYesNo(r.reason_new_policy),
    categoryNo: r.category_no || "",
    categoryName: r.category_name || "",
    categoryKey: r.category_key || `${r.risk_level || ""}_${r.category_no || ""}`,
    createdBy: r.created_by,
    createdByEmail: r.created_by_email,
    createdAt: r.created_at,
  };
}

function normalizeYesNo(value) {
  const text = String(value || "").trim().toLowerCase();
  if (!text) return "Нет";
  if (["да", "yes", "true", "1", "+"].includes(text)) return "Да";
  if (["нет", "no", "false", "0", "-"].includes(text)) return "Нет";
  return value;
}

function pickInspectionFields(row) {
  return {
    excelGlobalNumber: row.excelGlobalNumber || "",
    excelCategoryNumber: row.excelCategoryNumber || "",
    subjectName: row.subjectName || "",
    bin: row.bin || "",
    riskLevel: row.riskLevel || "",
    district: row.district || "",
    objectName: row.objectName || "",
    address: row.address || "",
    businessType: row.businessType || "",
    registrationDate: row.registrationDate || "",
    inspector: row.inspector || "",
    includedInSchedule: row.includedInSchedule || "",
    reasonSmallBusiness: row.reasonSmallBusiness || "Нет",
    reasonAudit: row.reasonAudit || "Нет",
    reasonMediumRisk: row.reasonMediumRisk || "Нет",
    reasonNewPolicy: row.reasonNewPolicy || "Нет",
    note: row.note || "",
    categoryNo: row.categoryNo || "",
    categoryName: row.categoryName || "",
  };
}

function getNextGlobalNumber(records) {
  const max = records.reduce((acc, r) => {
    const n = Number(String(r.excelGlobalNumber || "").replace(/\s/g, ""));
    return Number.isFinite(n) ? Math.max(acc, n) : acc;
  }, 0);
  return max + 1;
}

function getNextCategoryNumber(records, row) {
  const max = records
    .filter((r) => String(r.riskLevel) === String(row.riskLevel) && String(r.categoryNo) === String(row.categoryNo))
    .reduce((acc, r) => {
      const n = Number(String(r.excelCategoryNumber || "").replace(/\s/g, ""));
      return Number.isFinite(n) ? Math.max(acc, n) : acc;
    }, 0);
  return max + 1;
}

function getRowKey(r, index) {
  return [r.id || "row", r.sourceRow || "", r.excelGlobalNumber || "", r.bin || "", r.createdAt || "", index].join("_");
}
