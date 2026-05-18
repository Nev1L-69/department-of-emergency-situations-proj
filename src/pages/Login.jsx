import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import "../styles/dashboard.css";


export default function Login() {
  const { isAuth, loading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleLogin(e) {
    e.preventDefault();

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      alert("Ошибка входа: " + error.message);
      return;
    }

    navigate("/profile", { replace: true });
  }

  if (loading) {
    return <div style={{ padding: 30 }}>Загрузка...</div>;
  }

  if (isAuth) {
    return <Navigate to="/profile" replace />;
  }

  return (
    <div className="loginPage">
      <form className="loginCard" onSubmit={handleLogin}>
        <h2>Вход в админку</h2>

        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Пароль"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <button type="submit">Войти</button>
      </form>
    </div>
  );
}