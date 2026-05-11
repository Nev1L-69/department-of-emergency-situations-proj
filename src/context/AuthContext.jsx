import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  async function loadUserProfile(currentSession) {
    try {
      if (!currentSession?.user) {
        setSession(null);
        setProfile(null);
        return;
      }

      setSession(currentSession);

      console.log("Loading profile for:", currentSession.user.id);

      const { data, error } = await supabase
        .from("users")
        .select("*")
        .eq("id", currentSession.user.id)
        .maybeSingle();

      if (error) {
        console.error("Profile loading error:", error);
        setProfile(null);
        return;
      }

      if (!data) {
        console.error("Profile not found in public.users");
        alert("Профиль пользователя не найден в таблице users");
        setProfile(null);
        return;
      }
      console.log("PROFILE FOUND:", data);
      setProfile(data);
    } catch (err) {
      console.error("AuthContext error:", err);
      setSession(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;

    async function initAuth() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) {
          console.error("Get session error:", error);
        }

        if (mounted) {
          await loadUserProfile(data.session);
        }
      } catch (err) {
        console.error("Init auth error:", err);
        if (mounted) {
          setLoading(false);
        }
      }
    }

    initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!mounted) return;

      

      setTimeout(() => {
        loadUserProfile(newSession);
      }, 0);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function logout() {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setLoading(false);
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        logout,
        isAuth: Boolean(session && profile),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}