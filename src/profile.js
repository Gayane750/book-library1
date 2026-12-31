import { supabase } from "./supabaseClient.js";
import { syncHeaderUser } from "./app.js";
const registerForm = document.getElementById("registerForm");
const loginForm = document.getElementById("loginForm");
const authFormsSection = document.getElementById("authFormsSection");
const logoutBtn = document.getElementById("logoutBtn");
const authMessage = document.getElementById("authMessage");
const profileEmailEl = document.getElementById("profileEmail");
const profileNameEl = document.getElementById("profileName");
function showMessage(text, type = "error") {
  if (!authMessage) return;
  authMessage.textContent = text;
  authMessage.className = `auth-message ${type}`;
}
async function ensureProfileRow(user, fallbackName = "") {
  if (!user) return;
  const name = fallbackName.trim() || user.user_metadata?.name || user.email || "Читач";
  await supabase.from("profiles").upsert(
    {
      id: user.id,
      email: user.email,
      name
    },
    { onConflict: "id" }
  );
}
registerForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("regName")?.value.trim() || "";
  const email = document.getElementById("regEmail")?.value.trim() || "";
  const password = document.getElementById("regPassword")?.value || "";
  if (!name || !email || password.length < 6) {
    showMessage("Заповніть усі поля. Пароль має бути не менше 6 символів.", "error");
    return;
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } }
  });
  if (error) {
    showMessage(`Помилка реєстрації: ${error.message}`, "error");
    return;
  }
  if (data.session && data.user) {
    await ensureProfileRow(data.user, name);
    showMessage("Реєстрація успішна! Ви увійшли в кабінет.", "success");
    await renderProfileState();
  } else {
    showMessage("Акаунт створено.", "success");
  }
});
loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("loginEmail")?.value.trim() || "";
  const password = document.getElementById("loginPassword")?.value || "";
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    showMessage(`Помилка входу: ${error.message}`, "error");
    return;
  }
  await ensureProfileRow(data.user);
  showMessage("Вхід виконано успішно.", "success");
  await renderProfileState();
});
logoutBtn?.addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    showMessage(`Помилка виходу: ${error.message}`, "error");
    return;
  }
  showMessage("Ви вийшли з акаунту.", "success");
  await renderProfileState();
});
async function renderProfileState() {
  await syncHeaderUser();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    if (profileNameEl) profileNameEl.textContent = "Гість";
    if (profileEmailEl) profileEmailEl.textContent = "Не авторизовано";
    if (logoutBtn) logoutBtn.hidden = true;
    if (authFormsSection) authFormsSection.hidden = false;
    return;
  }
  if (authFormsSection) authFormsSection.hidden = true;
  const { data: profile } = await supabase
    .from("profiles")
    .select("name, email")
    .eq("id", user.id)
    .maybeSingle();
  if (profileNameEl) {
    profileNameEl.textContent = profile?.name || user.user_metadata?.name || "Читач";
  }
  if (profileEmailEl) {
    profileEmailEl.textContent = profile?.email || user.email || "";
  }
  if (logoutBtn) logoutBtn.hidden = false;
}
supabase.auth.onAuthStateChange(() => {
  renderProfileState();
});
document.addEventListener("DOMContentLoaded", () => {
  renderProfileState();
});
