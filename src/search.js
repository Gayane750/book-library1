import {
  READING_STATUSES,
  cacheBooks,
  cacheGenres,
  getBookRatingScore,
  getCachedGenres,
  getCurrentUser,
  getListItemById,
  upsertMyListBook
} from "./app.js";
const GOOGLE_BOOKS_API_KEY = String(import.meta.env.VITE_GOOGLE_BOOKS_API_KEY || "")
  .trim()
  .replace(/^["']|["';]+$/g, "");
export const SELECTED_BOOK_KEY = "book_library_selected_book_v1";
const ALLOWED_LANGS = new Set(["uk", "en"]);
const DEFAULT_QUERY_BY_LANG = {
  uk: "українська література",
  en: "classic literature"
};
export const FALLBACK_BOOKS = [
  {
    id: "fallback-uk-1",
    title: "Кобзар",
    subtitle: "Вибрані твори",
    authors: ["Тарас Шевченко"],
    year: "2020",
    language: "uk",
    originLabel: "Українська",
    genre: "Poetry",
    categories: ["Poetry"],
    publisher: "А-БА-БА-ГА-ЛА-МА-ГА",
    pageCount: 416,
    description: "Збірка ключових поезій Тараса Шевченка з коментарями та примітками.",
    cover: "./logo.webp",
    infoLink: ""
  },
  {
    id: "fallback-en-1",
    title: "Clean Code",
    subtitle: "A Handbook of Agile Software Craftsmanship",
    authors: ["Robert C. Martin"],
    year: "2008",
    language: "en",
    originLabel: "Англійська",
    genre: "Computers",
    categories: ["Computers"],
    publisher: "Prentice Hall",
    pageCount: 464,
    description: "Практичний посібник із написання чистого, зрозумілого та підтримуваного коду.",
    cover: "./logo.webp",
    infoLink: ""
  }
];
function escapeHtml(text = "") {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function escapeAttr(text = "") {
  return escapeHtml(text).replace(/'/g, "&#39;");
}
function stripHtml(text = "") {
  return String(text).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function truncateText(text, max = 110) {
  if (!text) return "Опис відсутній.";
  return text.length > max ? `${text.slice(0, max).trim()}...` : text;
}
function mapOriginLabel(lang) {
  return lang === "uk" ? "Українська" : "Англійська";
}
function formatRatingBadge(book) {
  const rating = getBookRatingScore(book).toFixed(1);
  return `<span class="book-rating">★ ${rating}</span>`;
}
function showAuthError(message = "Помилка: увійдіть у кабінет, щоб додавати книги до списку.") {
  const statusEl = document.getElementById("statusMessage");
  if (statusEl) {
    statusEl.innerHTML = `${escapeHtml(message)} <a href="./profile.html" class="inline-auth-link">Увійти</a>`;
  }
}
function buildQuery(query, genre, lang = "") {
  const parts = [];
  const trimmed = String(query || "").trim();
  if (trimmed) parts.push(trimmed);
  if (genre) parts.push(`subject:"${genre}"`);
  if (parts.length) return parts.join(" ");
  return DEFAULT_QUERY_BY_LANG[lang] || "українська література";
}
function matchesLanguage(itemLang, safeLang) {
  const normalized = String(itemLang || "").trim().toLowerCase();
  if (safeLang) {
    if (!normalized) return true;
    return normalized === safeLang || normalized.startsWith(`${safeLang}-`);
  }
  if (!normalized) return true;
  return Array.from(ALLOWED_LANGS).some(
    (code) => normalized === code || normalized.startsWith(`${code}-`)
  );
}
export async function queryGoogleBooks(query, lang = "", genre = "", maxResults = 20) {
  const safeLang = ALLOWED_LANGS.has(lang) ? lang : "";
  const safeMax = Math.min(Math.max(Number(maxResults) || 20, 1), 40);
  const params = new URLSearchParams({
    q: buildQuery(query, genre, safeLang),
    maxResults: String(safeMax),
    printType: "books"
  });
  if (safeLang) params.set("langRestrict", safeLang);
  if (GOOGLE_BOOKS_API_KEY) params.set("key", GOOGLE_BOOKS_API_KEY);
  const res = await fetch(`https://www.googleapis.com/books/v1/volumes?${params.toString()}`);
  if (!res.ok) {
    let details = "";
    try {
      const errData = await res.json();
      details = errData?.error?.message || "";
    } catch {}
    throw new Error(`HTTP ${res.status}${details ? `: ${details}` : ""}`);
  }
  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  return items.filter((item) => matchesLanguage(item.volumeInfo?.language, safeLang));
}
export async function fetchGoogleBookById(volumeId) {
  const params = new URLSearchParams();
  if (GOOGLE_BOOKS_API_KEY) params.set("key", GOOGLE_BOOKS_API_KEY);
  const suffix = params.toString() ? `?${params.toString()}` : "";
  const res = await fetch(
    `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(volumeId)}${suffix}`
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const item = await res.json();
  return normalizeGoogleItem(item, 0);
}
export function normalizeGoogleItem(item, index = 0, fallbackLang = "") {
  const info = item.volumeInfo || {};
  const links = info.imageLinks || {};
  const rawCover =
    links.extraLarge ||
    links.large ||
    links.medium ||
    links.thumbnail ||
    links.smallThumbnail ||
    "./logo.webp";
  const rawLang = (info.language || fallbackLang || "").toLowerCase();
  const baseLang = rawLang.split("-")[0];
  const language = ALLOWED_LANGS.has(baseLang) ? baseLang : "en";
  const categories = Array.isArray(info.categories)
    ? info.categories.map((c) => String(c).trim()).filter(Boolean)
    : [];
  const id = item.id || `gb-${index}`;
  return {
    id,
    title: info.title || "Без назви",
    subtitle: info.subtitle || "",
    authors: Array.isArray(info.authors) ? info.authors : ["Автор не вказано"],
    year: info.publishedDate ? String(info.publishedDate).slice(0, 4) : "—",
    language,
    originLabel: mapOriginLabel(language),
    genre: categories[0] || "Без жанру",
    categories,
    publisher: info.publisher || "Не вказано",
    pageCount: info.pageCount || null,
    description: stripHtml(info.description) || "Детальний опис для цього видання відсутній.",
    cover: String(rawCover).replace(/^http:\/\//i, "https://"),
    infoLink: info.infoLink || ""
  };
}
function syncGenreSelect(books = []) {
  const select = document.getElementById("genreSelect");
  if (!select) return;
  const currentValue = select.value;
  cacheGenres(books);
  const genres = getCachedGenres();
  select.innerHTML = [
    `<option value="">Усі жанри</option>`,
    ...genres.map((g) => `<option value="${escapeAttr(g)}">${escapeHtml(g)}</option>`)
  ].join("");
  if (currentValue && genres.some((g) => g.toLowerCase() === currentValue.toLowerCase())) {
    select.value = currentValue;
  } else {
    select.value = "";
  }
}
function matchesGenre(book, selectedGenre) {
  if (!selectedGenre) return true;
  const target = selectedGenre.trim().toLowerCase();
  const all = [book.genre, ...(book.categories || [])]
    .filter(Boolean)
    .map((x) => String(x).toLowerCase());
  return all.some((g) => g === target || g.includes(target));
}
export function openBookDetails(book) {
  cacheBooks([book]);
  try {
    sessionStorage.setItem(SELECTED_BOOK_KEY, JSON.stringify(book));
  } catch {}
  const targetUrl = new URL(`./book.html?id=${encodeURIComponent(book.id)}`, window.location.href);
  window.location.assign(targetUrl.toString());
}
function renderStatusOptions(selectedValue = "planned") {
  return READING_STATUSES.map(
    (s) => `<option value="${s.value}" ${s.value === selectedValue ? "selected" : ""}>${s.label}</option>`
  ).join("");
}
function renderSuggestions(books) {
  const list = document.getElementById("searchSuggestions");
  if (!list) return;
  if (!books.length) {
    list.hidden = true;
    list.innerHTML = "";
    return;
  }
  list.innerHTML = books
    .slice(0, 6)
    .map((b) => {
      const rating = getBookRatingScore(b).toFixed(1);
      return `
        <li class="suggestion-item" data-suggest-id="${escapeAttr(b.id)}">
          <strong>${escapeHtml(b.title)}</strong>
          <small>${escapeHtml(b.originLabel)} · ${escapeHtml(b.genre)} · ★ ${rating}</small>
        </li>
      `;
    })
    .join("");
  list.hidden = false;
  list.querySelectorAll("[data-suggest-id]").forEach((item) => {
    item.addEventListener("mousedown", (e) => {
      e.preventDefault();
      const id = item.getAttribute("data-suggest-id");
      const book = books.find((b) => b.id === id);
      if (book) openBookDetails(book);
    });
  });
}
function renderBooks(books) {
  const grid = document.getElementById("booksGrid");
  if (!grid) return;
  cacheBooks(books);
  grid.innerHTML = books
    .map((book) => {
      const saved = getListItemById(book.id);
      const currentStatus = saved?.status || "planned";
      const tagsHtml = (book.categories?.length ? book.categories.slice(0, 2) : [book.genre])
        .map((tag) => `<span class="book-tag">${escapeHtml(tag)}</span>`)
        .join("");
      return `
        <article class="book-card" data-open-id="${escapeAttr(book.id)}">
          <img src="${escapeAttr(book.cover)}" alt="${escapeAttr(book.title)}" class="book-cover" />
          <h3 class="book-title-link">${escapeHtml(book.title)}</h3>
          <p class="book-meta">${escapeHtml(book.authors.join(", "))} · ${escapeHtml(book.year)}</p>
          <div class="book-badges">
            ${formatRatingBadge(book)}
            <span class="book-tag">${escapeHtml(book.originLabel)}</span>
            ${tagsHtml}
          </div>
          <p class="book-snippet">${escapeHtml(truncateText(book.description, 110))}</p>
          <div class="status-row" data-stop-nav="true">
            <label class="sr-only" for="status-${escapeAttr(book.id)}">Статус книги</label>
            <select id="status-${escapeAttr(book.id)}" class="status-select" data-status-id="${escapeAttr(book.id)}">
              ${renderStatusOptions(currentStatus)}
            </select>
          </div>
          <div class="card-actions" data-stop-nav="true">
            <button type="button" data-details-id="${escapeAttr(book.id)}" class="btn-secondary">Детальніше</button>
            <button type="button" data-book-id="${escapeAttr(book.id)}">
              ${saved ? "Оновити статус" : "Додати в список"}
            </button>
          </div>
        </article>
      `;
    })
    .join("");
  grid.querySelectorAll("[data-stop-nav='true']").forEach((el) => {
    el.addEventListener("click", (e) => e.stopPropagation());
  });
  grid.querySelectorAll("button[data-book-id]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-book-id");
      const book = books.find((b) => b.id === id);
      if (!book) return;
      const user = await getCurrentUser();
      if (!user) {
        showAuthError();
        return;
      }
      const select = grid.querySelector(`select[data-status-id="${id}"]`);
      upsertMyListBook(book, select?.value || "planned");
      renderBooks(books);
    });
  });
  grid.querySelectorAll("[data-details-id]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-details-id");
      const book = books.find((b) => b.id === id);
      if (book) openBookDetails(book);
    });
  });
  grid.querySelectorAll("article.book-card[data-open-id]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = card.getAttribute("data-open-id");
      const book = books.find((b) => b.id === id);
      if (book) openBookDetails(book);
    });
  });
}
async function performSearch() {
  const input = document.getElementById("searchInput");
  const langSelect = document.getElementById("langSelect");
  const genreSelect = document.getElementById("genreSelect");
  const statusEl = document.getElementById("statusMessage");
  const list = document.getElementById("searchSuggestions");
  if (!input) return;
  if (list) list.hidden = true;
  const query = input.value.trim();
  const lang = ALLOWED_LANGS.has(langSelect?.value || "") ? langSelect.value : "";
  const selectedGenre = genreSelect?.value || "";
  if (statusEl) statusEl.textContent = "Пошук книг (UK / EN)...";
  try {
    let items = [];
    if (lang) {
      items = await queryGoogleBooks(query, lang, "", 20);
    } else {
      const [ukItems, enItems] = await Promise.all([
        queryGoogleBooks(query || DEFAULT_QUERY_BY_LANG.uk, "uk", "", 12).catch(() => []),
        queryGoogleBooks(query || DEFAULT_QUERY_BY_LANG.en, "en", "", 12).catch(() => [])
      ]);
      const map = new Map();
      for (const it of [...ukItems, ...enItems]) {
        const key = it?.id || `${it?.volumeInfo?.title || ""}-${it?.volumeInfo?.authors?.[0] || ""}`;
        if (key && !map.has(key)) map.set(key, it);
      }
      items = Array.from(map.values());
    }
    const allBooks = items.map((item, idx) => normalizeGoogleItem(item, idx, lang));
    syncGenreSelect(allBooks);
    const activeGenre = genreSelect?.value || selectedGenre;
    const books = activeGenre
      ? allBooks.filter((b) => matchesGenre(b, activeGenre))
      : allBooks;
    if (books.length === 0) {
      const filteredFallback = FALLBACK_BOOKS.filter((b) => !lang || b.language === lang);
      renderBooks(filteredFallback.length ? filteredFallback : FALLBACK_BOOKS);
      if (statusEl) statusEl.textContent = "Збігів за фільтром немає — показано резервний список.";
      return;
    }
    renderBooks(books);
    if (statusEl) statusEl.textContent = `Знайдено книг (UK/EN): ${books.length}`;
  } catch (err) {
    syncGenreSelect(FALLBACK_BOOKS);
    renderBooks(FALLBACK_BOOKS);
    if (statusEl) {
      statusEl.textContent = `Google Books API недоступне (${err.message}) — показано локальний резерв.`;
    }
  }
}
let suggestTimer = null;
document.addEventListener("DOMContentLoaded", () => {
  const searchBtn = document.getElementById("searchBtn");
  const searchInput = document.getElementById("searchInput");
  const langSelect = document.getElementById("langSelect");
  const genreSelect = document.getElementById("genreSelect");
  const list = document.getElementById("searchSuggestions");
  syncGenreSelect(FALLBACK_BOOKS);
  searchBtn?.addEventListener("click", performSearch);
  langSelect?.addEventListener("change", performSearch);
  genreSelect?.addEventListener("change", performSearch);
  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") performSearch();
  });
  searchInput?.addEventListener("input", () => {
    clearTimeout(suggestTimer);
    const val = searchInput.value.trim();
    if (val.length < 2) {
      renderSuggestions([]);
      return;
    }
    suggestTimer = setTimeout(async () => {
      try {
        const lang = ALLOWED_LANGS.has(langSelect?.value || "") ? langSelect.value : "";
        const items = await queryGoogleBooks(val, lang, "", 8);
        const books = items.map((item, idx) => normalizeGoogleItem(item, idx, lang));
        cacheBooks(books);
        renderSuggestions(books);
      } catch {
        renderSuggestions([]);
      }
    }, 300);
  });
  searchInput?.addEventListener("blur", () => {
    setTimeout(() => {
      if (list) list.hidden = true;
    }, 150);
  });
  if (document.getElementById("booksGrid")) {
    performSearch();
  }
});
