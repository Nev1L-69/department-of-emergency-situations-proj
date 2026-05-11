import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

export default function UserProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [user, setUser] = useState(null);
  const [rows, setRows] = useState([]);

  useEffect(() => {
    loadData();
  }, [id]);

  async function loadData() {
    if (profile.role === "junior_admin" && profile.id !== id) {
      navigate("/forbidden");
      return;
    }

    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", id)
      .single();

    if (userError || !userData) {
      navigate("/forbidden");
      return;
    }

    if (
      profile.role === "district_admin" &&
      userData.district !== profile.district
    ) {
      navigate("/forbidden");
      return;
    }

    setUser(userData);

    const { data: inspections } = await supabase
      .from("inspections")
      .select("*")
      .eq("created_by", id)
      .order("created_at", { ascending: false });

    setRows(inspections || []);
  }

  if (!user) {
    return <div>Загрузка...</div>;
  }

  return (
    <div className="card">
      <h2>
        Профиль: {user.first_name} {user.last_name}
      </h2>

      <p>Email: {user.email}</p>
      <p>Роль: {user.role}</p>
      <p>Район: {user.district || "Все районы"}</p>

      <h3>Добавленные объекты</h3>

      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              <th>ID записи</th>
              <th>БИН</th>
              <th>Риск</th>
              <th>Район</th>
              <th>Объект</th>
              <th>Дата добавления</th>
            </tr>
          </thead>

          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.id}</td>
                <td>{row.bin}</td>
                <td>{row.risk_level}</td>
                <td>{row.district}</td>
                <td>{row.object_name}</td>
                <td>{new Date(row.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}