import { useAuth } from "../context/AuthContext";

function roleName(role) {
  if (role === "super_admin") return "Главный администратор";
  if (role === "district_admin") return "Районный администратор";
  if (role === "junior_admin") return "Младший администратор";
  return role;
}

export default function Profile() {
  const { profile } = useAuth();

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
    </div>
  );
}