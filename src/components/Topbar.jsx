import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Topbar() {
  const { profile, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="topbar">
      <div>
        <b>Система ДЧС</b>
      </div>

      <div style={{ marginLeft: "auto" }}>
        {profile?.email} — {profile?.role}

        <button
          onClick={handleLogout}
          style={{
            marginLeft: 12,
            padding: "6px 10px",
            cursor: "pointer",
          }}
        >
          Выйти
        </button>
      </div>
    </div>
  );
}