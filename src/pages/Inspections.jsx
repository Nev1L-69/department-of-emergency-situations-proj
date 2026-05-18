import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

const RISK_LEVELS = ["Высокая", "Средняя", "Низкая"];
export const DISTRICTS = ["Алматы", "Байконур", "Есиль", "Нура", "Сарыарка", "Сарайшык"];
const BUSINESS_TYPES = ["крупный", "средний", "малый", "не является субъектом предпринимательства"];
const YES_NO = ["Да", "Нет"];
const SCHEDULE_OPTIONS = ["Да", "Нет", "1 полугодие", "2 полугодие"];
const PAGE_SIZE = 80;
export const DB_PAGE_SIZE = 1000;

const SORT_COLUMN_MAP = {
  // Сортируем первые числовые колонки по id, чтобы не было 400 Bad Request,
  // если SQL-скрипт с generated columns ещё не был выполнен в Supabase.
  // Для импортированных строк id совпадает с порядком сквозной нумерации,
  // а новые строки получают следующий id и следующий сквозной номер.
  excelGlobalNumber: "id",
  excelCategoryNumber: "id",
  subjectName: "subject_name",
  bin: "bin",
  riskLevel: "risk_level",
  district: "district",
  objectName: "object_name",
  address: "address",
  businessType: "business_type",
  registrationDate: "registration_date",
  inspector: "inspector",
  includedInSchedule: "included_in_schedule",
  categoryNo: "category_no",
  createdByEmail: "created_by_email",
  createdAt: "created_at",
};

const SEARCH_COLUMNS = [
  "excel_global_number",
  "excel_category_number",
  "subject_name",
  "bin",
  "risk_level",
  "district",
  "object_name",
  "address",
  "business_type",
  "registration_date",
  "inspector",
  "included_in_schedule",
  "note",
  "category_name",
  "created_by_email",
];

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
  categoryKey: "",
};

export default function Inspections() {
  const { profile } = useAuth();
  const [tab, setTab] = useState("all");
  const [records, setRecords] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [form, setForm] = useState(() => buildInitialForm(profile));
  const [editRow, setEditRow] = useState(null);
  const [requestRow, setRequestRow] = useState(null);
  const [requestForm, setRequestForm] = useState(null);
  const [requestComment, setRequestComment] = useState("");
  const [filters, setFilters] = useState({ riskLevel: "", categoryKey: "", district: "", search: "" });
  const [sortConfig, setSortConfig] = useState({ key: "excelGlobalNumber", direction: "asc" });

  useEffect(() => {
    if (!profile?.id) return;
    setForm(buildInitialForm(profile));
    loadCategories();
  }, [profile?.id, profile?.role, profile?.district]);

  useEffect(() => {
    if (!profile?.id) return;
    loadFromDatabase();
  }, [profile?.id, profile?.role, profile?.district, tab, page, filters, sortConfig, refreshKey]);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(totalCount / PAGE_SIZE)), [totalCount]);
  const pageStart = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const pageEnd = Math.min(page * PAGE_SIZE, totalCount);

  function applyAccessScope(query) {
    if (profile.role === "district_admin") return query.eq("district", profile.district);
    if (profile.role === "junior_admin") return query.eq("created_by", profile.id);
    return query;
  }

  function applyFilters(query) {
    let nextQuery = query;

    if (filters.riskLevel) nextQuery = nextQuery.eq("risk_level", filters.riskLevel);
    if (filters.categoryKey) nextQuery = nextQuery.eq("category_key", filters.categoryKey);
    if (filters.district) nextQuery = nextQuery.eq("district", filters.district);

    const search = sanitizeSearchTerm(filters.search);
    if (search) {
      const pattern = `%${search}%`;
      nextQuery = nextQuery.or(SEARCH_COLUMNS.map((column) => `${column}.ilike.${pattern}`).join(","));
    }

    return nextQuery;
  }

  async function loadFromDatabase() {
    setLoading(true);
    try {
      const from = (page - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const sortColumn = SORT_COLUMN_MAP[sortConfig.key] || "id";

      async function fetchPage(orderColumn) {
        let query = supabase
          .from("inspections")
          .select("*", { count: "exact" });

        query = applyAccessScope(query);
        if (tab === "mine") query = query.eq("created_by", profile.id);
        query = applyFilters(query);
        query = query
          .order(orderColumn, { ascending: sortConfig.direction === "asc", nullsFirst: false });

        // Стабильный второй порядок нужен, чтобы при одинаковых/пустых значениях строки не прыгали между страницами.
        if (orderColumn !== "id") {
          query = query.order("id", { ascending: true });
        }

        return query.range(from, to);
      }

      let { data, error, count } = await fetchPage(sortColumn);

      if (error) throw error;

      const nextCount = count || 0;
      const nextTotalPages = Math.max(1, Math.ceil(nextCount / PAGE_SIZE));

      if (page > nextTotalPages) {
        setTotalCount(nextCount);
        setPage(nextTotalPages);
        return;
      }

      setRecords((data || []).map(normalizeInspection));
      setTotalCount(nextCount);
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  async function loadCategories() {
    setLoadingCategories(true);
    try {
      setCategories(await fetchInspectionCategories(profile));
    } catch (error) {
      console.error("Categories loading error:", error);
    } finally {
      setLoadingCategories(false);
    }
  }

  function refreshData() {
    setRefreshKey((value) => value + 1);
    loadCategories();
  }

  function goToPage(nextPage) {
    const safePage = Math.min(Math.max(1, nextPage), totalPages);
    if (safePage !== page) setPage(safePage);
  }

  function updateFilter(name, value) {
    setFilters((prev) => ({ ...prev, [name]: value }));
    setPage(1);
  }

  function handleSort(key) {
    setSortConfig((prev) =>
      prev.key === key ? { key, direction: prev.direction === "asc" ? "desc" : "asc" } : { key, direction: "asc" }
    );
    setPage(1);
  }

  function sortIcon(key) {
    if (sortConfig.key !== key) return "↕";
    return sortConfig.direction === "asc" ? "↑" : "↓";
  }

  function handleFormChange(name, value) {
    updateFormByField(setForm, categories, name, value);
  }

  function handleEditRowChange(name, value) {
    updateFormByField(setEditRow, categories, name, value);
  }

  function handleRequestFormChange(name, value) {
    updateFormByField(setRequestForm, categories, name, value);
  }

  async function addInspection(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const normalized = prepareFormForRole(form, profile);
      if (!normalized.categoryKey || !normalized.categoryNo) {
        throw new Error("Выберите категорию из выпадающего списка.");
      }
      const nextNumbers = await getNextInspectionNumbers(normalized);
      normalized.excelGlobalNumber = String(nextNumbers.excelGlobalNumber);
      normalized.excelCategoryNumber = String(nextNumbers.excelCategoryNumber);

      const payload = toDbPayload(normalized, profile);
      const { data, error } = await supabase.from("inspections").insert(payload).select("*").single();
      if (error) throw error;

      alert(`Строка добавлена. Сквозной №: ${normalized.excelGlobalNumber}, № п/п: ${normalized.excelCategoryNumber}`);
      setForm(buildInitialForm(profile));
      await loadCategories();

      if (tab !== "mine") {
        setTab("mine");
        setPage(1);
      } else {
        setRecords((prev) => [normalizeInspection(data), ...prev].slice(0, PAGE_SIZE));
        setTotalCount((prev) => prev + 1);
      }
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setSaving(false);
    }
  }

  async function updateInspection() {
    if (profile.role !== "super_admin" || !editRow) return;
    setSaving(true);
    try {
      const payload = toDbPayload(editRow, profile, false);
      const { data, error } = await supabase
        .from("inspections")
        .update(payload)
        .eq("id", editRow.id)
        .select("*")
        .single();

      if (error) throw error;

      const updated = normalizeInspection(data);
      setRecords((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setEditRow(null);
      setRefreshKey((value) => value + 1);
      await loadCategories();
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

    setRecords((prev) => prev.filter((item) => item.id !== row.id));
    setTotalCount((prev) => Math.max(0, prev - 1));
    setRefreshKey((value) => value + 1);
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

      alert("Запрос отправлен главному администратору. Данные в базе изменятся только после подтверждения.");
      setRequestRow(null);
      setRequestForm(null);
      setRequestComment("");
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setSaving(false);
    }
  }

  if (!profile) return <div>Загрузка...</div>;

  return (
    <div className="inspectionPage officialPage">
      <div className="sectionHeader compactHeader">
        <div>
          <h1>Реестр объектов контроля</h1>
          <p>Просмотр, фильтрация и редактирование записей в базе данных</p>
        </div>
        <button className="secondaryButton" onClick={refreshData} disabled={loading}>
          {loading ? "Загрузка..." : "Обновить данные"}
        </button>
      </div>

      <div className="tabsBar">
        <button className={tab === "all" ? "tabButton activeTab" : "tabButton"} onClick={() => { setTab("all"); setPage(1); }}>
          Вся доступная таблица
        </button>
        <button className={tab === "mine" ? "tabButton activeTab" : "tabButton"} onClick={() => { setTab("mine"); setPage(1); }}>
          Мои записи
        </button>
      </div>


      <div className="card officialCard tableCard">
        <div className="tableTools">
          <div>
            <h2>{tab === "all" ? "Таблица объектов" : "Добавленные записи"}</h2>
            <p>
              Найдено: <b>{totalCount}</b>. Показано: <b>{pageStart}</b>–<b>{pageEnd}</b>. Страница {page} из {totalPages}
            </p>
          </div>
          <div className="pagerControls">
            <button disabled={page === 1 || loading} onClick={() => goToPage(1)}>Первая</button>
            <button disabled={page === 1 || loading} onClick={() => goToPage(page - 1)}>Назад</button>
            <button disabled={page === totalPages || loading} onClick={() => goToPage(page + 1)}>Далее</button>
            <button disabled={page === totalPages || loading} onClick={() => goToPage(totalPages)}>Последняя</button>
          </div>
        </div>

        <div className="filtersPro">
          <select value={filters.riskLevel} onChange={(e) => updateFilter("riskLevel", e.target.value)}>
            <option value="">Все степени риска</option>
            {RISK_LEVELS.map((risk) => <option key={risk} value={risk}>{risk}</option>)}
          </select>
          <CategorySearchSelect
            value={filters.categoryKey}
            categories={categories}
            onChange={(value) => updateFilter("categoryKey", value)}
            placeholder="Все категории — нажмите для поиска"
            emptyLabel="Все категории"
            allowEmpty
            loading={loadingCategories}
            className="categoryFilterSelect"
          />
          <select value={filters.district} onChange={(e) => updateFilter("district", e.target.value)}>
            <option value="">Все районы</option>
            {DISTRICTS.map((district) => <option key={district} value={district}>{district}</option>)}
          </select>
          <input placeholder="Поиск по БИН, адресу, объекту, инспектору..." value={filters.search} onChange={(e) => updateFilter("search", e.target.value)} />
          <button className="secondaryButton" onClick={() => { setFilters({ riskLevel: "", categoryKey: "", district: "", search: "" }); setPage(1); }}>Сбросить</button>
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
              {records.map((r, index) => (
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

              {!loading && records.length === 0 && (
                <tr>
                  <td colSpan="16" style={{ textAlign: "center", padding: 18 }}>Данные не найдены</td>
                </tr>
              )}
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
            onChange={handleEditRowChange}
            onSubmit={(e) => { e.preventDefault(); updateInspection(); }}
            saving={saving}
            submitText="Сохранить изменения"
            loadingCategories={loadingCategories}
            showAutoNumbers
          />
        </Modal>
      )}

      {requestRow && requestForm && (
        <Modal title={`Запрос на изменение записи №${requestRow.id}`} onClose={() => setRequestRow(null)}>
          <div className="compareNotice">Измените нужные поля и добавьте комментарий для главного администратора. Исходная запись в базе не изменится до подтверждения.</div>
          <InspectionForm
            form={requestForm}
            profile={{ ...profile, role: "super_admin" }}
            categories={categories}
            onChange={handleRequestFormChange}
            onSubmit={(e) => { e.preventDefault(); submitEditRequest(); }}
            saving={saving}
            submitText="Отправить запрос"
            loadingCategories={loadingCategories}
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

export function InspectionForm({ form, profile, categories, onChange, onSubmit, saving, submitText = "Добавить строку", showAutoNumbers = false, loadingCategories = false }) {
  const districtDisabled = profile.role === "junior_admin" || profile.role === "district_admin";
  const selectedCategoryKey = form.categoryKey || (form.riskLevel && form.categoryNo ? `${form.riskLevel}_${form.categoryNo}` : "");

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
      <Field label="Выбрать категорию" className="full">
        <CategorySearchSelect
          value={selectedCategoryKey}
          categories={categories}
          onChange={(value) => onChange("categoryKey", value)}
          placeholder="Нажмите и начните вводить номер или название категории"
          emptyLabel="Выберите категорию"
          loading={loadingCategories}
        />
      </Field>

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


function CategorySearchSelect({
  value,
  categories,
  onChange,
  placeholder = "Выберите категорию",
  emptyLabel = "Не выбрано",
  allowEmpty = false,
  className = "",
  loading = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = categories.find((cat) => cat.categoryKey === value);
  const search = normalizeCategorySearch(query);
  const filteredCategories = search
    ? categories.filter((cat) => normalizeCategorySearch(categorySearchText(cat)).includes(search))
    : categories;
  const shownCategories = filteredCategories.slice(0, 80);

  function choose(nextValue) {
    onChange(nextValue);
    setQuery("");
    setOpen(false);
  }

  return (
    <div
      className={`categorySearchSelect ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      <div className={open ? "categorySearchControl active" : "categorySearchControl"} onClick={() => setOpen(true)}>
        {open ? (
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={loading && categories.length === 0 ? "Загрузка категорий..." : "Введите номер, риск или название категории..."}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setOpen(false);
                setQuery("");
              }
            }}
          />
        ) : (
          <span className={selected ? "categorySelectedText" : "categoryPlaceholder"}>
            {selected ? categoryLabel(selected) : loading && categories.length === 0 ? "Загрузка категорий..." : placeholder}
          </span>
        )}
        <button
          type="button"
          className="categorySearchArrow"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            setOpen((state) => !state);
          }}
        >
          ▾
        </button>
      </div>

      {open && (
        <div className="categorySearchMenu" tabIndex={-1}>
          {allowEmpty && (
            <button type="button" className={!value ? "categoryOption selected" : "categoryOption"} onMouseDown={(event) => event.preventDefault()} onClick={() => choose("")}>
              {emptyLabel}
            </button>
          )}

          {shownCategories.map((cat) => (
            <button
              type="button"
              key={cat.categoryKey}
              className={cat.categoryKey === value ? "categoryOption selected" : "categoryOption"}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(cat.categoryKey)}
            >
              <b>{cat.riskLevel} — {cat.categoryNo}</b>
              <span>{cat.categoryName}</span>
            </button>
          ))}

          {filteredCategories.length === 0 && (
            <div className="categoryNoResults">
              {loading || categories.length === 0 ? "Загрузка категорий..." : "Категория не найдена"}
            </div>
          )}
          {filteredCategories.length > shownCategories.length && (
            <div className="categoryNoResults">Показано первые {shownCategories.length}. Уточните поиск.</div>
          )}
        </div>
      )}
    </div>
  );
}

function categoryLabel(cat) {
  return cat ? `${cat.riskLevel} — ${cat.categoryNo}) ${cat.categoryName || ""}` : "";
}

function categorySearchText(cat) {
  return `${cat?.riskLevel || ""} ${cat?.categoryNo || ""} ${cat?.categoryName || ""}`;
}

function normalizeCategorySearch(value) {
  return String(value || "").toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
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

export async function fetchInspectionCategories(profile) {
  let allRows = [];
  let from = 0;
  let hasMore = true;

  while (hasMore) {
    let query = supabase
      .from("inspections")
      .select("risk_level, category_no, category_name, category_key")
      .not("category_no", "is", null)
      .order("risk_level", { ascending: true })
      .order("category_no", { ascending: true })
      .range(from, from + DB_PAGE_SIZE - 1);

    if (profile?.role === "district_admin") query = query.eq("district", profile.district);
    // Для junior_admin не ограничиваем список категорий его собственными строками:
    // иначе новый пользователь без записей не сможет выбрать категорию при добавлении.

    const { data, error } = await query;
    if (error) throw error;

    allRows = allRows.concat(data || []);
    hasMore = data && data.length === DB_PAGE_SIZE;
    from += DB_PAGE_SIZE;
  }

  return buildCategories(allRows.map(normalizeInspection));
}

export function buildInitialForm(profile) {
  return {
    ...EMPTY_FORM,
    district: profile?.role === "super_admin" ? "Алматы" : profile?.district || "Алматы",
  };
}

export function buildCategories(rows) {
  const map = new Map();
  rows.forEach((r) => {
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
}

export function updateFormByField(setter, categories, name, value) {
  if (name === "categoryKey") {
    const selected = categories.find((c) => c.categoryKey === value);
    setter((prev) => {
      if (!prev) return prev;
      return selected
        ? {
            ...prev,
            categoryNo: selected.categoryNo,
            categoryName: selected.categoryName,
            riskLevel: selected.riskLevel,
            categoryKey: selected.categoryKey,
          }
        : { ...prev, categoryNo: "", categoryName: "", categoryKey: "" };
    });
    return;
  }

  if (name === "riskLevel") {
    setter((prev) => (prev ? { ...prev, riskLevel: value, categoryNo: "", categoryName: "", categoryKey: "" } : prev));
    return;
  }

  setter((prev) => (prev ? { ...prev, [name]: value } : prev));
}

export function prepareFormForRole(form, profile) {
  return {
    ...form,
    district: profile.role === "super_admin" ? form.district : profile.district,
    categoryKey: form.categoryKey || `${form.riskLevel}_${form.categoryNo || ""}`,
  };
}

export function toDbPayload(row, profile, includeAuthor = true) {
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
    category_no: normalizeCategoryNumber(row.categoryNo),
    category_name: row.categoryName || null,
    category_key: row.categoryKey || `${row.riskLevel || ""}_${row.categoryNo || ""}`,
  };
  if (includeAuthor) {
    payload.created_by = profile.id;
    payload.created_by_email = profile.email;
  }
  return payload;
}

export function normalizeInspection(r) {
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

function normalizeCategoryNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(String(value).replace(/\s/g, ""));
  return Number.isFinite(number) ? number : null;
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

export async function getNextInspectionNumbers(row) {
  const categoryNo = normalizeCategoryNumber(row.categoryNo);

  const { data, error } = await supabase.rpc("get_next_inspection_numbers", {
    p_risk_level: row.riskLevel || null,
    p_category_no: categoryNo,
  });

  if (!error && data) {
    const rpcRow = Array.isArray(data) ? data[0] : data;
    const nextGlobal = Number(rpcRow?.next_global_number);
    const nextCategory = Number(rpcRow?.next_category_number);
    if (Number.isFinite(nextGlobal) && Number.isFinite(nextCategory)) {
      return {
        excelGlobalNumber: nextGlobal,
        excelCategoryNumber: nextCategory,
      };
    }
  }

  if (error) {
    console.warn("RPC get_next_inspection_numbers is unavailable, using fallback:", error.message);
  }

  return getNextInspectionNumbersFallback(row, categoryNo);
}

async function getNextInspectionNumbersFallback(row, categoryNo) {
  let allRows = [];
  let from = 0;
  let hasMore = true;

  while (hasMore) {
    const { data, error } = await supabase
      .from("inspections")
      .select("excel_global_number, excel_category_number, risk_level, category_no")
      .range(from, from + DB_PAGE_SIZE - 1);

    if (error) throw error;

    allRows = allRows.concat(data || []);
    hasMore = data && data.length === DB_PAGE_SIZE;
    from += DB_PAGE_SIZE;
  }

  const maxGlobal = allRows.reduce((acc, item) => Math.max(acc, parseStoredNumber(item.excel_global_number)), 0);
  const maxCategory = allRows
    .filter((item) => String(item.risk_level) === String(row.riskLevel) && Number(item.category_no) === Number(categoryNo))
    .reduce((acc, item) => Math.max(acc, parseStoredNumber(item.excel_category_number)), 0);

  return {
    excelGlobalNumber: maxGlobal + 1,
    excelCategoryNumber: maxCategory + 1,
  };
}

function parseStoredNumber(value) {
  const number = Number(String(value || "").replace(/[^0-9]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function sanitizeSearchTerm(value) {
  return String(value || "")
    .trim()
    .replace(/[,%]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 100);
}

function getRowKey(r, index) {
  return [r.id || "row", r.sourceRow || "", r.excelGlobalNumber || "", r.bin || "", r.createdAt || "", index].join("_");
}
