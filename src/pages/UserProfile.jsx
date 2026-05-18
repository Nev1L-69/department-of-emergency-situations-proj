import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

const PROFILE_PAGE_SIZE = 80;

export default function UserProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [user, setUser] = useState(null);
  const [rows, setRows] = useState([]);
  const [rowsCount, setRowsCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(rowsCount / PROFILE_PAGE_SIZE)), [rowsCount]);
  const pageStart = rowsCount === 0 ? 0 : (page - 1) * PROFILE_PAGE_SIZE + 1;
  const pageEnd = Math.min(page * PROFILE_PAGE_SIZE, rowsCount);

  useEffect(() => {
    setPage(1);
  }, [id]);

  useEffect(() => {
    if (!profile?.id || !id) return;
    loadData();
  }, [id, profile?.id, profile?.role, profile?.district, page]);

  async function loadData() {
    if (!profile?.id) return;

    if (profile.role === "junior_admin" && profile.id !== id) {
      navigate("/forbidden");
      return;
    }

    setLoading(true);
    try {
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

      const from = (page - 1) * PROFILE_PAGE_SIZE;
      const to = from + PROFILE_PAGE_SIZE - 1;

      const { data: inspections, error: rowsError, count } = await supabase
        .from("inspections")
        .select("*", { count: "exact" })
        .eq("created_by", id)
        .order("created_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(from, to);

      if (rowsError) throw rowsError;

      const nextCount = count || 0;
      const nextTotalPages = Math.max(1, Math.ceil(nextCount / PROFILE_PAGE_SIZE));
      if (page > nextTotalPages) {
        setRowsCount(nextCount);
        setPage(nextTotalPages);
        return;
      }

      setRows(inspections || []);
      setRowsCount(nextCount);
    } catch (error) {
      alert(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  function goToPage(nextPage) {
    const safePage = Math.min(Math.max(1, nextPage), totalPages);
    if (safePage !== page) setPage(safePage);
  }

  if (!user) {
    return <div>Загрузка...</div>;
  }

  return (
    <div className="card userProfileCard">
      <div className="userProfileHeader">
        <div>
          <h2>
            Профиль: {user.first_name} {user.last_name}
          </h2>
          <p>Email: {user.email}</p>
          <p>Роль: {user.role}</p>
          <p>Район: {user.district || "Все районы"}</p>
        </div>
      </div>

      <div className="tableTools profileTableTools">
        <div>
          <h3>Добавленные объекты</h3>
          <p>
            Всего: <b>{rowsCount}</b>. Показано: <b>{pageStart}</b>–<b>{pageEnd}</b>. Страница {page} из {totalPages}
          </p>
        </div>
        <div className="pagerControls">
          <button disabled={page === 1 || loading} onClick={() => goToPage(1)}>Первая</button>
          <button disabled={page === 1 || loading} onClick={() => goToPage(page - 1)}>Назад</button>
          <button disabled={page === totalPages || loading} onClick={() => goToPage(page + 1)}>Далее</button>
          <button disabled={page === totalPages || loading} onClick={() => goToPage(totalPages)}>Последняя</button>
        </div>
      </div>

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
                <td>{row.created_at ? new Date(row.created_at).toLocaleString() : "-"}</td>
              </tr>
            ))}

            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan="6" style={{ textAlign: "center", padding: 18 }}>
                  У пользователя пока нет добавленных объектов
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
