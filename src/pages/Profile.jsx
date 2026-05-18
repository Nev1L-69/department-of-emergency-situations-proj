import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

const DISTRICTS = ["Алматы", "Байконур", "Есиль", "Нура", "Сарыарка", "Сарайшык"];

function roleName(role) {
  if (role === "super_admin") return "Главный администратор";
  if (role === "district_admin") return "Районный администратор";
  if (role === "junior_admin") return "Младший администратор";
  return role;
}

export default function Profile() {
  const { profile } = useAuth();
  const [profileForm, setProfileForm] = useState({
    first_name: "",
    last_name: "",
    district: "",
  });
  const [profileComment, setProfileComment] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!profile?.id) return;

    setProfileForm({
      first_name: profile.first_name || "",
      last_name: profile.last_name || "",
      district: profile.district || "",
    });
  }, [profile?.id, profile?.first_name, profile?.last_name, profile?.district]);

  async function sendProfileRequest(e) {
    e.preventDefault();
    if (!profile?.id) return;

    const oldData = {
      first_name: profile.first_name || "",
      last_name: profile.last_name || "",
      district: profile.district || "",
      email: profile.email || "",
    };

    const newData = {
      first_name: profileForm.first_name.trim(),
      last_name: profileForm.last_name.trim(),
      district: profileForm.district,
      email: profile.email || "",
    };

    const hasChanges =
      oldData.first_name !== newData.first_name ||
      oldData.last_name !== newData.last_name ||
      oldData.district !== newData.district;

    if (!hasChanges) {
      alert("Изменений нет. Измените хотя бы одно поле перед отправкой запроса.");
      return;
    }

    setSending(true);
    try {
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

      if (error) throw error;

      alert("Запрос на изменение профиля отправлен. Данные изменятся только после подтверждения главным администратором.");
      setProfileComment("");
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setSending(false);
    }
  }

  if (!profile) return <div>Загрузка...</div>;

  return (
    <div className="profilePage">
      <div className="profileHero">
        <div className="avatar">
          {profile.first_name?.[0] || "A"}
          {profile.last_name?.[0] || ""}
        </div>

        <div>
          <h1>
            {profile.first_name} {profile.last_name}
          </h1>
          <p>{roleName(profile.role)}</p>
        </div>
      </div>

      <div className="profileCards">
        <div className="profileCard">
          <span>Email</span>
          <b>{profile.email}</b>
        </div>

        <div className="profileCard">
          <span>Роль</span>
          <b>{roleName(profile.role)}</b>
        </div>

        <div className="profileCard">
          <span>Район</span>
          <b>{profile.district || "Все районы"}</b>
        </div>

        <div className="profileCard">
          <span>ID пользователя</span>
          <b className="smallText">{profile.id}</b>
        </div>
      </div>

      {profile.role !== "super_admin" && (
        <div className="card officialCard profileRequestCard">
          <div className="cardTitleBlock">
            <h2>Запросить изменение профиля</h2>
            <p>Изменения попадут на рассмотрение главному администратору и применятся только после подтверждения.</p>
          </div>

          <form className="profileRequestForm improvedProfileRequestForm" onSubmit={sendProfileRequest}>
            <label className="formField">
              <span>Имя</span>
              <input
                value={profileForm.first_name}
                onChange={(e) => setProfileForm({ ...profileForm, first_name: e.target.value })}
                required
              />
            </label>

            <label className="formField">
              <span>Фамилия</span>
              <input
                value={profileForm.last_name}
                onChange={(e) => setProfileForm({ ...profileForm, last_name: e.target.value })}
                required
              />
            </label>

            <label className="formField">
              <span>Район</span>
              <select
                value={profileForm.district}
                onChange={(e) => setProfileForm({ ...profileForm, district: e.target.value })}
                required
              >
                <option value="">Выберите район</option>
                {DISTRICTS.map((district) => (
                  <option key={district} value={district}>{district}</option>
                ))}
              </select>
            </label>

            <label className="formField full">
              <span>Комментарий</span>
              <textarea
                value={profileComment}
                onChange={(e) => setProfileComment(e.target.value)}
                placeholder="Напишите причину изменения"
              />
            </label>

            <div className="formSubmitRow">
              <button className="primaryButton" type="submit" disabled={sending}>
                {sending ? "Отправка..." : "Отправить запрос"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
