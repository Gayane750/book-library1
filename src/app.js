import { supabase } from "./supabaseClient.js";
const STORAGE_LIST_KEY = "book_library_my_list_v2";
const STORAGE_LISTS_BY_USER_KEY = "book_library_my_lists_by_user_v1";
const STORAGE_CACHE_KEY = "book_library_books_cache_v1";
const STORAGE_GENRES_KEY = "book_library_genres_cache_v1";
export const READING_STATUSES = [
  { value: "planned", label: "Заплановано" },
  { value: "reading", label: "Читаю" },
  { value: "completed", label: "Прочитано" }
];
let cachedUserId = null;
let authListenerAttached = false;
function getUserKey(user) {
  if (!user) return "";
  return String(user.id || user.uid || user.email || "").trim().toLowerCase();
}
function readListsByUser() {
  try {
    const raw = localStorage.getItem(STORAGE_LISTS_BY_USER_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function writeListsByUser(map) {
  try {
    localStorage.setItem(STORAGE_LISTS_BY_USER_KEY, JSON.stringify(map));
  } catch {}
}
function persistCurrentUserList(items, userKey = cachedUserId) {
  if (!userKey) return;
  const map = readListsByUser();
  map[userKey] = Array.isArray(items) ? items : [];
  writeListsByUser(map);
}
export function computeCatalogCompletenessScore(book) {
  let points = 0;
  if (book?.title && String(book.title).trim()) points += 1;
  if (
    Array.isArray(book?.authors) &&
    book.authors.length > 0 &&
    book.authors[0] !== "Автор не вказано"
  ) {
    points += 1;
  }
  if (book?.description && String(book.description).trim().length > 40) points += 1;
  if (book?.cover && !String(book.cover).endsWith("logo.webp")) points += 1;
  if (typeof book?.pageCount === "number" && book.pageCount > 0) points += 1;
  return points;
}
export function getBookRatingScore(book) {
  const basePoints = computeCatalogCompletenessScore(book);
  const titleLen = String(book?.title || "").trim().length;
  const descLen = String(book?.description || "").trim().length;
  const pages = typeof book?.pageCount === "number" && book.pageCount > 0 ? book.pageCount : 0;
  const rawScore =
    1.2 +
    basePoints * 0.72 +
    Math.min(titleLen / 40, 0.5) +
    Math.min(descLen / 600, 0.6) +
    Math.min(pages / 700, 0.4);
  return Number(Math.min(6.0, Math.max(1.0, rawScore)).toFixed(1));
}
export async function getCurrentUser() {
  try {
    const {
      data: { user }
    } = await supabase.auth.getUser();
    cachedUserId = getUserKey(user);
    return user || null;
  } catch {
    return null;
  }
}
export async function requireAuthenticatedUser() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("AUTH_REQUIRED");
  }
  return user;
}
export function getMyList() {
  try {
    const raw = localStorage.getItem(STORAGE_LIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
export function saveMyList(items) {
  const normalized = Array.isArray(items) ? items : [];
  localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(normalized));
  persistCurrentUserList(normalized);
  updateListCounter();
}
export function clearActiveList() {
  try {
    localStorage.removeItem(STORAGE_LIST_KEY);
  } catch {}
  updateListCounter();
}
export function restoreUserList(user) {
  const userKey = getUserKey(user);
  cachedUserId = userKey || null;
  if (!userKey) {
    clearActiveList();
    return [];
  }
  const map = readListsByUser();
  const existing = Array.isArray(map[userKey]) ? map[userKey] : [];
  localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(existing));
  updateListCounter();
  return existing;
}
export async function syncListWithAuth(user = null) {
  const currentUser = user ?? (await getCurrentUser());
  if (!currentUser) {
    cachedUserId = null;
    clearActiveList();
    return [];
  }
  return restoreUserList(currentUser);
}
export async function logoutUser() {
  const currentUser = await getCurrentUser();
  const userKey = getUserKey(currentUser) || cachedUserId;
  if (userKey) {
    persistCurrentUserList(getMyList(), userKey);
  }
  try {
    await supabase.auth.signOut();
  } finally {
    cachedUserId = null;
    clearActiveList();
    await syncHeaderUser();
  }
}
export function getListItemById(id) {
  return getMyList().find((item) => item.id === id) || null;
}
export function upsertMyListBook(book, status = "planned") {
  const validStatus = READING_STATUSES.some((s) => s.value === status) ? status : "planned";
  const current = getMyList();
  const idx = current.findIndex((item) => item.id === book.id);
  const entry = { ...book, status: validStatus };
  if (idx >= 0) {
    current[idx] = { ...current[idx], ...entry };
  } else {
    current.push(entry);
  }
  saveMyList(current);
  return entry;
}
export function updateMyListStatus(bookId, status) {
  const validStatus = READING_STATUSES.some((s) => s.value === status) ? status : "planned";
  const current = getMyList().map((item) =>
    item.id === bookId ? { ...item, status: validStatus } : item
  );
  saveMyList(current);
}
export function cacheBooks(books) {
  try {
    const existing = getCachedBooks();
    const map = new Map(existing.map((b) => [b.id, b]));
    for (const book of books) {
      if (book?.id) map.set(book.id, book);
    }
    const trimmed = Array.from(map.values()).slice(-120);
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(trimmed));
  } catch {}
}
export function getCachedBooks() {
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
export function getCachedBookById(id) {
  return getCachedBooks().find((b) => b.id === id) || null;
}
export function getCachedGenres() {
  try {
    const raw = localStorage.getItem(STORAGE_GENRES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
export function cacheGenres(books) {
  try {
    const set = new Set(getCachedGenres());
    for (const book of books) {
      const cats = Array.isArray(book?.categories) ? book.categories : [];
      for (const c of cats) {
        const clean = String(c || "").trim();
        if (clean) set.add(clean);
      }
      if (book?.genre && String(book.genre).trim()) {
        set.add(String(book.genre).trim());
      }
    }
    const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, "uk"));
    localStorage.setItem(STORAGE_GENRES_KEY, JSON.stringify(sorted.slice(0, 80)));
  } catch {}
}
export function updateListCounter() {
  const badge = document.getElementById("listCount");
  if (badge) {
    badge.textContent = String(getMyList().length);
  }
}
export async function syncHeaderUser() {
  const profileNavLink = document.getElementById("profileNavLink");
  if (!profileNavLink) return;
  try {
    const user = await getCurrentUser();
    if (!user) {
      cachedUserId = null;
      clearActiveList();
      profileNavLink.textContent = "Кабінет";
      return;
    }
    restoreUserList(user);
    const { data: profile } = await supabase
      .from("profiles")
      .select("name")
      .eq("id", user.id)
      .maybeSingle();
    profileNavLink.textContent =
      profile?.name || user.user_metadata?.name || user.email || "Кабінет";
  } catch {
    profileNavLink.textContent = "Кабінет";
  }
}
function attachAuthListener() {
  if (authListenerAttached) return;
  authListenerAttached = true;
  supabase.auth.onAuthStateChange((event, session) => {
    const user = session?.user || null;
    if (event === "SIGNED_OUT" || !user) {
      cachedUserId = null;
      clearActiveList();
      syncHeaderUser();
      return;
    }
    if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
      restoreUserList(user);
      syncHeaderUser();
    }
  });
}
document.addEventListener("DOMContentLoaded", async () => {
  attachAuthListener();
  await syncListWithAuth();
  await syncHeaderUser();
});
