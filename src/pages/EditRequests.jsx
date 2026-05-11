import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

const STATUS_LABELS = {
  pending: "На рассмотрении",
  approved: "Принято",
  rejected: "Отклонено",
};

export default function EditRequests() {
  const { profile } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [adminComment, setAdminComment] = useState("");
  const [profileForm, setProfileForm] = useState({
    first_name: profile?.first_name || "",
    last_name: profile?.last_name || "",
    district: profile?.district || "",
  });
  const [profileComment, setProfileComment] = useState("");

  useEffect(() => {
    loadRequests();
  }, [profile?.id]);

  async function loadRequests() {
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

  async function sendProfileRequest(e) {
    e.preventDefault();

    const oldData = {
      first_name: profile.first_name || "",
      last_name: profile.last_name || "",
      district: profile.district || "",
      email: profile.email || "",
    };

    const newData = {
      first_name: profileForm.first_name,
      last_name: profileForm.last_name,
      district: profileForm.district,
      email: profile.email || "",
    };

    const { error } = await supabase.from("edit_requests").insert({
      request_type: "profile_update",
      target_table: "users",
      target_id: profile.id,
      old_data: oldData,
      new_data: newData,
      comment: profileComment,
      status: "pending",
      created_by: profile.id,
      created_by_email: profile.email,
    });

    if (error) {
      alert(error.message);
      return;
    }

    alert("Запрос на изменение профиля отправлен");
    setProfileComment("");
    loadRequests();
  }

  async function approveRequest(request) {
    if (profile.role !== "super_admin") return;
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

      const { error: updateError } = await supabase
        .from("edit_requests")
        .update({
          status: "approved",
          reviewed_by: profile.id,
          reviewed_at: new Date().toISOString(),
          admin_comment: adminComment,
        })
        .eq("id", request.id);

      if (updateError) throw updateError;
      alert("Запрос принят");
      setSelected(null);
      setAdminComment("");
      loadRequests();
    } catch (error) {
      alert(error.message || String(error));
    }
  }

  async function rejectRequest(request) {
    if (profile.role !== "super_admin") return;
    if (!confirm("Отклонить запрос?")) return;

    const { error } = await supabase
      .from("edit_requests")
      .update({
        status: "rejected",
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
        admin_comment: adminComment,
      })
      .eq("id", request.id);

    if (error) {
      alert(error.message);
      return;
    }

    alert("Запрос отклонён");
    setSelected(null);
    setAdminComment("");
    loadRequests();
  }

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === "pending").length,
    [requests]
  );

  return (
    <div className="officialPage requestsPage">
      <div className="sectionHeader">
        <div>
          <h1>Запросы на изменение</h1>
          <p>
            {profile.role === "super_admin"
              ? "Проверка и подтверждение изменений от администраторов"
              : "Отправка запросов на изменение профиля и просмотр статусов"}
          </p>
        </div>
        <button className="secondaryButton" onClick={loadRequests} disabled={loading}>
          {loading ? "Загрузка..." : "Обновить"}
        </button>
      </div>

      {profile.role !== "super_admin" && (
        <div className="card officialCard">
          <h2>Запросить изменение профиля</h2>
          <form className="profileRequestForm" onSubmit={sendProfileRequest}>
            <label>
              <span>Имя</span>
              <input
                value={profileForm.first_name}
                onChange={(e) => setProfileForm({ ...profileForm, first_name: e.target.value })}
              />
            </label>
            <label>
              <span>Фамилия</span>
              <input
                value={profileForm.last_name}
                onChange={(e) => setProfileForm({ ...profileForm, last_name: e.target.value })}
              />
            </label>
            <label>
              <span>Район</span>
              <input
                value={profileForm.district}
                onChange={(e) => setProfileForm({ ...profileForm, district: e.target.value })}
              />
            </label>
            <label className="wideField">
              <span>Комментарий</span>
              <textarea
                value={profileComment}
                onChange={(e) => setProfileComment(e.target.value)}
                placeholder="Напишите причину изменения"
              />
            </label>
            <button className="primaryButton">Отправить запрос</button>
          </form>
        </div>
      )}

      <div className="card officialCard">
        <div className="tableTools">
          <div>
            <h2>{profile.role === "super_admin" ? "Все запросы" : "Мои запросы"}</h2>
            <p>Ожидают решения: <b>{pendingCount}</b></p>
          </div>
        </div>

        <div className="wideTableWrap">
          <table className="officialTable">
            <thead>
              <tr>
                <th>ID</th>
                <th>Тип</th>
                <th>Статус</th>
                <th>Отправил</th>
                <th>Комментарий</th>
                <th>Дата</th>
                <th>Просмотр</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{requestTypeName(r.request_type)}</td>
                  <td><span className={`statusBadge ${r.status}`}>{STATUS_LABELS[r.status] || r.status}</span></td>
                  <td>{r.created_by_email}</td>
                  <td>{r.comment}</td>
                  <td>{new Date(r.created_at).toLocaleString()}</td>
                  <td><button onClick={() => setSelected(r)}>Открыть</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="modalBackdrop">
          <div className="modalCard requestModal">
            <div className="modalHeader">
              <h2>Запрос №{selected.id}</h2>
              <button onClick={() => setSelected(null)}>×</button>
            </div>

            <div className="requestMeta">
              <span>{requestTypeName(selected.request_type)}</span>
              <span>{STATUS_LABELS[selected.status]}</span>
              <span>{selected.created_by_email}</span>
            </div>

            <div className="compareGrid">
              <div>
                <h3>Было</h3>
                <DataPreview data={selected.old_data} />
              </div>
              <div>
                <h3>Станет</h3>
                <DataPreview data={selected.new_data} />
              </div>
            </div>

            <div className="commentPanel">
              <b>Комментарий отправителя:</b>
              <p>{selected.comment || "Комментарий не указан"}</p>
            </div>

            {profile.role === "super_admin" && selected.status === "pending" && (
              <>
                <textarea
                  className="commentBox"
                  placeholder="Комментарий главного администратора"
                  value={adminComment}
                  onChange={(e) => setAdminComment(e.target.value)}
                />
                <div className="modalActions">
                  <button className="primaryButton" onClick={() => approveRequest(selected)}>Принять изменения</button>
                  <button className="dangerButton" onClick={() => rejectRequest(selected)}>Отклонить</button>
                </div>
              </>
            )}

            {selected.admin_comment && (
              <div className="commentPanel">
                <b>Комментарий главного администратора:</b>
                <p>{selected.admin_comment}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DataPreview({ data }) {
  const entries = Object.entries(data || {});
  if (!entries.length) return <p>Нет данных</p>;
  return (
    <div className="dataPreview">
      {entries.map(([key, value]) => (
        <div key={key}>
          <span>{fieldName(key)}</span>
          <b>{String(value ?? "")}</b>
        </div>
      ))}
    </div>
  );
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
