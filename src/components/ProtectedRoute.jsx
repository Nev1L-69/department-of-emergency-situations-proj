import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ allowedRoles }) {
  const { loading, isAuth, profile } = useAuth();

  console.log("ProtectedRoute:", {
    loading,
    isAuth,
    profile,
  });

  if (loading) {
    return (
      <div
        style={{
          padding: 30,
          fontSize: 18,
        }}
      >
        Проверка доступа...
      </div>
    );
  }

  if (!isAuth) {
    return <Navigate to="/login" replace />;
  }

  if (
    allowedRoles &&
    profile &&
    !allowedRoles.includes(profile.role)
  ) {
    return <Navigate to="/forbidden" replace />;
  }

  return <Outlet />;
}