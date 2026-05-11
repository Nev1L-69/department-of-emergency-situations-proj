import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return json({ ok: true });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return json({
        success: false,
        error: "Missing SUPABASE_URL or SERVICE_ROLE_KEY",
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return json({
        success: false,
        error: "No Authorization header",
      });
    }

    const token = authHeader.replace("Bearer ", "");

    const {
      data: { user: currentUser },
      error: authError,
    } = await adminClient.auth.getUser(token);

    if (authError || !currentUser) {
      return json({
        success: false,
        error: authError?.message || "Unauthorized",
      });
    }

    const { data: currentProfile, error: profileError } = await adminClient
      .from("users")
      .select("*")
      .eq("id", currentUser.id)
      .single();

    if (profileError || !currentProfile) {
      return json({
        success: false,
        error: profileError?.message || "Current profile not found",
      });
    }

    const body = await req.json();

    const {
      email,
      password,
      first_name,
      last_name,
      role,
      district,
    } = body;

    if (!email || !password || !role) {
      return json({
        success: false,
        error: "Email, password and role are required",
      });
    }

    if (password.length < 6) {
      return json({
        success: false,
        error: "Пароль должен быть минимум 6 символов",
      });
    }

    if (!["super_admin", "district_admin", "junior_admin"].includes(role)) {
      return json({
        success: false,
        error: "Invalid role",
      });
    }

    if (currentProfile.role === "junior_admin") {
      return json({
        success: false,
        error: "Junior admin cannot create users",
      });
    }

    if (currentProfile.role === "district_admin" && role !== "junior_admin") {
      return json({
        success: false,
        error: "Районный админ может создавать только младших админов",
      });
    }

    const finalDistrict =
      currentProfile.role === "district_admin"
        ? currentProfile.district
        : role === "super_admin"
        ? null
        : district;

    const { data: newAuthUser, error: createAuthError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (createAuthError || !newAuthUser.user) {
      return json({
        success: false,
        error: createAuthError?.message || "Auth user creation failed",
      });
    }

    const newUserId = newAuthUser.user.id;

    const { error: insertError } = await adminClient.from("users").insert({
      id: newUserId,
      email,
      first_name,
      last_name,
      role,
      district: finalDistrict,
      created_by: currentProfile.id,
    });

    if (insertError) {
      await adminClient.auth.admin.deleteUser(newUserId);

      return json({
        success: false,
        error: insertError.message,
      });
    }

    return json({
      success: true,
      user_id: newUserId,
    });
  } catch (error) {
    return json({
      success: false,
      error: String(error),
    });
  }
});

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers":
        "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}