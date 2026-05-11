import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

const DISTRICTS = ["Алматы", "Байконур", "Есиль", "Нура", "Сарыарка", "Сарайшык"];

export default function Users() {
  const { profile } = useAuth();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    email: "",
    password: "",
    first_name: "",
    last_name: "",
    role: "junior_admin",
    district: profile?.district || "Алматы",
  });

  useEffect(() => {
    loadUsers();
  }, []);

  async function loadUsers() {
    let query = supabase
      .from("users")
      .select("*")
      .order("created_at", { ascending: false });

    if (profile.role === "district_admin") {
      query = query.eq("district", profile.district);
    }

    const { data, error } = await query;

    if (error) {
      alert(error.message);
      return;
    }

    setUsers(data || []);
  }

  async function addUser(e) {
  e.preventDefault();
  setLoading(true);

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      alert("Вы не авторизованы");
      return;
    }

    const { data, error } = await supabase.functions.invoke("create-user", {
      body: {
        email: form.email,
        password: form.password,
        first_name: form.first_name,
        last_name: form.last_name,
        role: form.role,
        district: form.district,
      },
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    });

    console.log("FUNCTION DATA:", data);
    console.log("FUNCTION ERROR:", error);

    if (error) {
  alert("Ошибка Edge Function: " + error.message);
  return;
}

if (!data?.success) {
  alert("Ошибка создания пользователя: " + (data?.error || "Unknown error"));
  return;
}

    if (data?.error) {
      alert("Ошибка создания пользователя: " + data.error);
      return;
    }

    alert("Пользователь успешно создан");

    setForm({
      email: "",
      password: "",
      first_name: "",
      last_name: "",
      role: "junior_admin",
      district: profile?.district || "Алматы",
    });

    loadUsers();
  } finally {
    setLoading(false);
  }
}

  async function deleteUser(id) {
    if (!confirm("Удалить профиль пользователя?")) return;

    const { error } = await supabase.from("users").delete().eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }

    loadUsers();
  }

  return (
    <div className="usersPage">
      <div className="card">
        <h2>Добавить пользователя</h2>

        <form className="userForm" onSubmit={addUser}>
          <input
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />

          <input
            type="password"
            placeholder="Пароль"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />

          <input
            placeholder="Имя"
            value={form.first_name}
            onChange={(e) => setForm({ ...form, first_name: e.target.value })}
          />

          <input
            placeholder="Фамилия"
            value={form.last_name}
            onChange={(e) => setForm({ ...form, last_name: e.target.value })}
          />

          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          >
            {profile.role === "super_admin" && (
              <>
                <option value="super_admin">Главный админ</option>
                <option value="district_admin">Районный админ</option>
              </>
            )}

            <option value="junior_admin">Младший админ</option>
          </select>

          <select
            value={form.district}
            disabled={form.role === "super_admin" || profile.role === "district_admin"}
            onChange={(e) => setForm({ ...form, district: e.target.value })}
          >
            {DISTRICTS.map((district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ))}
          </select>

          <button type="submit" disabled={loading}>
            {loading ? "Создание..." : "Создать пользователя"}
          </button>
        </form>
      </div>

      <div className="card">
        <h2>Пользователи</h2>

        <div className="adminTableWrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Email</th>
                <th>Имя</th>
                <th>Фамилия</th>
                <th>Роль</th>
                <th>Район</th>
                <th>Профиль</th>
                <th>Удалить</th>
              </tr>
            </thead>

            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="smallText">{u.id}</td>
                  <td>{u.email}</td>
                  <td>{u.first_name}</td>
                  <td>{u.last_name}</td>
                  <td>{u.role}</td>
                  <td>{u.district || "Все районы"}</td>
                  <td>
                    <Link to={`/user/${u.id}`}>Открыть</Link>
                  </td>
                  <td>
                    {u.id !== profile.id && (
                      <button onClick={() => deleteUser(u.id)}>Удалить</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}