import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

const STATUS_LABELS = {
  pending: "На рассмотрении",
  approved: "Принято",
  rejected: "Отклонено",
};

const FIELD_ORDER = [
  "excelGlobalNumber",
  "excelCategoryNumber",
  "subjectName",
  "bin",
  "riskLevel",
  "district",
  "objectName",
  "address",
  "businessType",
  "registrationDate",
  "inspector",
  "includedInSchedule",
  "categoryNo",
  "categoryName",
  "reasonSmallBusiness",
  "reasonAudit",
  "reasonMediumRisk",
  "reasonNewPolicy",
  "note",
  "first_name",
  "last_name",
  "email",
];

export default function EditRequests() {
  const { profile } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [adminComment, setAdminComment] = useState("");

  useEffect(() => {
    if (!profile?.id) return;
    loadRequests();
  }, [profile?.id, profile?.role]);

  useEffect(() => {
    if (!profile?.id) return;

    const channel = supabase
      .channel("edit-requests-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "edit_requests" },
        () => loadRequests()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id, profile?.role]);

  async function loadRequests() {
    if (!profile?.id) return;

    setLoading(true);
    try {
      let query = supabase
        .from("edit_requests")
        .select("*")
        .order("created_at", { ascending: false });

      if (profile.role !== "super_admin") {
        query = query.eq("created_by", profile.id);
      }

      const { data, error } = await query;
      if (error) throw error;
      setRequests(data || []);
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  async function approveRequest(request) {
    if (profile?.role !== "super_admin") return;
    if (request.status !== "pending") {
      alert("Этот запрос уже обработан");
      return;
    }
    if (!confirm("Принять изменения?")) return;

    try {
      if (request.request_type === "inspection_update") {
        const payload = inspectionJsonToDb(request.new_data || {});
        const { error } = await supabase
          .from("inspections")
          .update(payload)
          .eq("id", request.target_id);
        if (error) throw error;
      }

      if (request.request_type === "profile_update") {
        const payload = {
          first_name: request.new_data?.first_name || null,
          last_name: request.new_data?.last_name || null,
          district: request.new_data?.district || null,
        };
        const { error } = await supabase
          .from("users")
          .update(payload)
          .eq("id", request.target_id);
        if (error) throw error;
      }

      const updatedRequest = await markRequestReviewed(request, "approved");
      alert("Запрос принят. Изменения отправлены в базу данных.");
      setSelected(null);
      setAdminComment("");
      setRequests((prev) => prev.map((item) => (item.id === updatedRequest.id ? updatedRequest : item)));
    } catch (error) {
      alert(error.message || String(error));
    }
  }

  async function rejectRequest(request) {
    if (profile?.role !== "super_admin") return;
    if (request.status !== "pending") {
      alert("Этот запрос уже обработан");
      return;
    }
    if (!confirm("Отклонить запрос?")) return;

    try {
      const updatedRequest = await markRequestReviewed(request, "rejected");
      alert("Запрос отклонён");
      setSelected(null);
      setAdminComment("");
      setRequests((prev) => prev.map((item) => (item.id === updatedRequest.id ? updatedRequest : item)));
    } catch (error) {
      alert(error.message || String(error));
    }
  }

  async function markRequestReviewed(request, status) {
    const { data, error } = await supabase
      .from("edit_requests")
      .update({
        status,
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
        admin_comment: adminComment,
      })
      .eq("id", request.id)
      .eq("status", "pending")
      .select("*")
      .single();

    if (error) throw error;
    if (!data) throw new Error("Запрос не найден или уже был обработан");
    return data;
  }

  const statusCounts = useMemo(
    () => ({
      all: requests.length,
      pending: requests.filter((r) => r.status === "pending").length,
      approved: requests.filter((r) => r.status === "approved").length,
      rejected: requests.filter((r) => r.status === "rejected").length,
    }),
    [requests]
  );

  if (!profile) return <div>Загрузка...</div>;

  return (
    <div className="officialPage requestsPage">
      <div className="sectionHeader">
        <div>
          <h1>Запросы на изменение</h1>
          <p>
            {profile.role === "super_admin"
              ? "Проверка изменений перед отправкой в базу данных"
              : "Здесь отображаются отправленные вами запросы и их статус"}
          </p>
        </div>
        <button className="secondaryButton" onClick={loadRequests} disabled={loading}>
          {loading ? "Загрузка..." : "Обновить"}
        </button>
      </div>

      <div className="requestStatsGrid">
        <StatCard label="Всего" value={statusCounts.all} />
        <StatCard label="На рассмотрении" value={statusCounts.pending} tone="warning" />
        <StatCard label="Принято" value={statusCounts.approved} tone="success" />
        <StatCard label="Отклонено" value={statusCounts.rejected} tone="danger" />
      </div>

      <div className="card officialCard requestsCard">
        <div className="tableTools requestsTools">
          <div>
            <h2>{profile.role === "super_admin" ? "Все запросы" : "Мои запросы"}</h2>
            <p>Открывайте карточку запроса, чтобы увидеть только старые и новые значения по полям.</p>
          </div>
        </div>

        <div className="wideTableWrap requestsTableWrap">
          <table className="officialTable requestsTable">
            <thead>
              <tr>
                <th>№</th>
                <th>Тип</th>
                <th>Статус</th>
                <th>Отправил</th>
                <th>Комментарий</th>
                <th>Дата</th>
                <th>Действие</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id} className={r.status === "pending" ? "pendingRequestRow" : ""}>
                  <td><b>#{r.id}</b></td>
                  <td>{requestTypeName(r.request_type)}</td>
                  <td><span className={`statusBadge ${r.status}`}>{STATUS_LABELS[r.status] || r.status}</span></td>
                  <td>{r.created_by_email || "—"}</td>
                  <td className="requestCommentCell">{r.comment || "—"}</td>
                  <td>{r.created_at ? new Date(r.created_at).toLocaleString() : "—"}</td>
                  <td>
                    <button className="secondaryButton" onClick={() => { setSelected(r); setAdminComment(r.admin_comment || ""); }}>
                      Открыть
                    </button>
                  </td>
                </tr>
              ))}

              {!loading && requests.length === 0 && (
                <tr>
                  <td colSpan="7" style={{ textAlign: "center", padding: 18 }}>Запросы не найдены</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="modalBackdrop">
          <div className="modalCard requestModal improvedRequestModal">
            <div className="modalHeader requestModalHeader">
              <div>
                <h2>Запрос №{selected.id}</h2>
                <p>{requestTypeName(selected.request_type)}</p>
              </div>
              <button onClick={() => setSelected(null)}>×</button>
            </div>

            <div className="requestMeta improvedRequestMeta">
              <span className={`statusBadge ${selected.status}`}>{STATUS_LABELS[selected.status]}</span>
              <span>Отправил: <b>{selected.created_by_email || "—"}</b></span>
              <span>Дата: <b>{selected.created_at ? new Date(selected.created_at).toLocaleString() : "—"}</b></span>
            </div>

            <ChangePreview oldData={selected.old_data} newData={selected.new_data} />

            <div className="commentPanel improvedCommentPanel">
              <b>Комментарий отправителя</b>
              <p>{selected.comment || "Комментарий не указан"}</p>
            </div>

            {profile.role === "super_admin" && selected.status === "pending" && (
              <>
                <label className="adminCommentField">
                  <span>Комментарий главного администратора</span>
                  <textarea
                    className="commentBox"
                    placeholder="Можно оставить пустым"
                    value={adminComment}
                    onChange={(e) => setAdminComment(e.target.value)}
                  />
                </label>
                <div className="modalActions improvedModalActions">
                  <button className="primaryButton" onClick={() => approveRequest(selected)}>Принять изменения</button>
                  <button className="dangerButton" onClick={() => rejectRequest(selected)}>Отклонить</button>
                </div>
              </>
            )}

            {selected.admin_comment && (
              <div className="commentPanel improvedCommentPanel">
                <b>Комментарий главного администратора</b>
                <p>{selected.admin_comment}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, tone = "default" }) {
  return (
    <div className={`requestStatCard ${tone}`}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function ChangePreview({ oldData, newData }) {
  const rows = buildChangeRows(oldData, newData);
  const changedCount = rows.filter((row) => row.changed).length;

  if (!rows.length) return <p>Нет данных для сравнения</p>;

  return (
    <div className="changePreview">
      <div className="changeSummary">
        <div>
          <h3>Сравнение изменений</h3>
          <p>Изменённые поля подняты наверх и подсвечены.</p>
        </div>
        <span className="changedCountBadge">Изменено полей: {changedCount}</span>
      </div>

      <div className="changeTableWrap">
        <table className="changeTable">
          <thead>
            <tr>
              <th>Поле</th>
              <th>Было</th>
              <th>Станет</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className={row.changed ? "changedRow" : "unchangedRow"}>
                <td className="fieldNameCell">
                  {row.changed && <span className="fieldChangedDot" />}
                  <span className={row.changed ? "highlightFieldName" : ""}>{fieldName(row.key)}</span>
                </td>
                <td className={row.changed ? "oldValueCell changedValueCell" : "valueCell"}>{formatValue(row.oldValue)}</td>
                <td className={row.changed ? "newValueCell changedValueCell" : "valueCell"}>{formatValue(row.newValue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function buildChangeRows(oldData = {}, newData = {}) {
  const ordered = FIELD_ORDER.filter((key) => key in oldData || key in newData);
  const extra = [...Object.keys(oldData), ...Object.keys(newData)].filter((key) => !FIELD_ORDER.includes(key));
  const keys = Array.from(new Set([...ordered, ...extra]));

  return keys
    .map((key) => {
      const oldValue = oldData?.[key];
      const newValue = newData?.[key];
      return {
        key,
        oldValue,
        newValue,
        changed: normalizeCompareValue(oldValue) !== normalizeCompareValue(newValue),
      };
    })
    .sort((a, b) => Number(b.changed) - Number(a.changed));
}

function normalizeCompareValue(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim().replace(/\s+/g, " ");
}

function formatValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function inspectionJsonToDb(row) {
  return {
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
}

function requestTypeName(type) {
  if (type === "inspection_update") return "Изменение строки";
  if (type === "profile_update") return "Изменение профиля";
  return type;
}

function fieldName(key) {
  const names = {
    excelGlobalNumber: "Сквозная нумерация",
    excelCategoryNumber: "№ п/п",
    subjectName: "Субъект проверки",
    bin: "БИН/ИИН",
    riskLevel: "Степень риска",
    district: "Район",
    objectName: "Объект",
    address: "Адрес",
    businessType: "Субъект предпринимательства",
    registrationDate: "Дата регистрации",
    inspector: "Инспектор",
    includedInSchedule: "Включен в график",
    reasonSmallBusiness: "Малое предприятие до 3 лет",
    reasonAudit: "Положительное заключение аудита",
    reasonMediumRisk: "Средний риск не чаще 2 лет",
    reasonNewPolicy: "Новая регуляторная политика",
    note: "Примечание",
    categoryNo: "№ категории",
    categoryName: "Категория",
    first_name: "Имя",
    last_name: "Фамилия",
    email: "Email",
  };
  return names[key] || key;
}
