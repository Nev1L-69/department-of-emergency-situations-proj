import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";

import Login from "./pages/Login";
import Profile from "./pages/Profile";
import Inspections from "./pages/Inspections";
import AddInspection from "./pages/AddInspection";
import UserProfile from "./pages/UserProfile";
import Users from "./pages/Users";
import EditRequests from "./pages/EditRequests";
import ExportExcel from "./pages/ExportExcel";

import DashboardLayout from "./layouts/DashboardLayout";

function Forbidden() {
  return (
    <div className="card">
      <h2>Доступ запрещён</h2>
      <p>У вашей роли нет доступа к этой странице.</p>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route
            element={
              <ProtectedRoute
                allowedRoles={["super_admin", "district_admin", "junior_admin"]}
              />
            }
          >
            <Route element={<DashboardLayout />}>
              <Route path="/" element={<Navigate to="/profile" replace />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/inspections" element={<Inspections />} />
              <Route path="/add" element={<AddInspection />} />
              <Route path="/export-excel" element={<ExportExcel />} />
              <Route path="/requests" element={<EditRequests />} />
              <Route path="/user/:id" element={<UserProfile />} />
            </Route>
          </Route>

          <Route
            element={
              <ProtectedRoute allowedRoles={["super_admin", "district_admin"]} />
            }
          >
            <Route element={<DashboardLayout />}>
              <Route path="/users" element={<Users />} />
            </Route>
          </Route>

          <Route path="/forbidden" element={<Forbidden />} />
          <Route path="*" element={<Navigate to="/profile" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
