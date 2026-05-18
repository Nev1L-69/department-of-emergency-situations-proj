import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Sidebar() {
  const location = useLocation();
  const { profile } = useAuth();

  function itemClass(path) {
    return location.pathname === path ? "sidebarItem active" : "sidebarItem";
  }

  return (
    <div className="sidebar">
      <div className="logo">ДЧС Admin</div>

      <Link className={itemClass("/profile")} to="/profile">
        Профиль
      </Link>

      <Link className={itemClass("/inspections")} to="/inspections">
        Объекты
      </Link>

      <Link className={itemClass("/add")} to="/add">
        Добавление
      </Link>

      <Link className={itemClass("/export-excel")} to="/export-excel">
        Экспорт Excel
      </Link>

      <Link className={itemClass("/requests")} to="/requests">
        Запросы на изменение
      </Link>

      {(profile?.role === "super_admin" || profile?.role === "district_admin") && (
        <Link className={itemClass("/users")} to="/users">
          Пользователи
        </Link>
      )}
    </div>
  );
}
