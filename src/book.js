import {
  READING_STATUSES,
  cacheBooks,
  getBookRatingScore,
  getCachedBookById,
  getCurrentUser,
  getListItemById,
  upsertMyListBook
} from "./app.js";
import { FALLBACK_BOOKS, SELECTED_BOOK_KEY, fetchGoogleBookById } from "./search.js";

const detailsEl = document.getElementById("bookDetails");
const statusEl = document.getElementById("bookStatus");

function loadBookFromCache(id) {
  try {
    const raw = sessionStorage.getItem(SELECTED_BOOK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!id || parsed?.id === id) return parsed;
    }
  } catch {}

  const inList = getListItemById(id);
  if (inList) return inList;

  const inCache = getCachedBookById(id);
  if (inCache) return inCache;

  return FALLBACK_BOOKS.find((b) => b.id === id) || null;
}

function renderStatusOptions(selectedValue = "planned") {
  return READING_STATUSES.map(
    (s) => `<option value="${s.value}" ${s.value === selectedValue ? "selected" : ""}>${s.label}</option>`
  ).join("");
}

function renderBookDetails(book) {
  if (!detailsEl) return;
  cacheBooks([book]);
  document.title = `${book.title} — Book Library`;

  const saved = getListItemById(book.id);
  const currentStatus = saved?.status || "planned";
  const categories = book.categories?.length ? book.categories.join(", ") : book.genre || "Без жанру";
  const pages = book.pageCount ? `${book.pageCount} стор.` : "Не вказано";
  const rating = getBookRatingScore(book).toFixed(1);
  const ratingBadge = `<span class="book-rating">★ ${rating}</span>`;

  detailsEl.innerHTML = `
    <div class="book-details-grid">
      <img src="${book.cover || "./logo.webp"}" alt="${book.title}" class="book-details-cover" />
      <div class="book-details-info">
        <h1>${book.title}</h1>
        ${book.subtitle ? `<p class="book-subtitle">${book.subtitle}</p>` : ""}
        <div class="book-badges">
          ${ratingBadge}
          <span class="book-tag">Походження: ${book.originLabel || (book.language === "uk" ? "Українська" : "Англійська")}</span>
          <span class="book-tag">Жанр: ${categories}</span>
        </div>
        <p class="book-meta"><strong>Автори:</strong> ${(book.authors || []).join(", ")}</p>
        <p class="book-meta"><strong>Рік:</strong> ${book.year || "—"} · <strong>Видавництво:</strong> ${book.publisher || "Не вказано"}</p>
        <p class="book-meta"><strong>Обсяг:</strong> ${pages} · <strong>Категорії:</strong> ${categories}</p>
        <h2>Детальний опис</h2>
        <p class="book-description">${book.description || "Опис відсутній."}</p>

        <div class="status-row details-status-row">
          <label for="detailsStatusSelect"><strong>Статус:</strong></label>
          <select id="detailsStatusSelect" class="status-select">
            ${renderStatusOptions(currentStatus)}
          </select>
          <button type="button" id="saveBookBtn">
            ${saved ? "Зберегти статус" : "Додати в мій список"}
          </button>
          ${
            book.infoLink
              ? `<a href="${book.infoLink}" target="_blank" rel="noopener noreferrer" class="external-link">Відкрити на Google Books</a>`
              : ""
          }
        </div>
      </div>
    </div>
  `;

  document.getElementById("saveBookBtn")?.addEventListener("click", async () => {
    const user = await getCurrentUser();
    if (!user) {
      if (statusEl) {
        statusEl.innerHTML =
          'Помилка: увійдіть у кабінет, щоб додавати книги до списку. <a href="./profile.html" class="inline-auth-link">Увійти</a>';
      }
      return;
    }

    const selectedStatus =
      document.getElementById("detailsStatusSelect")?.value || "planned";
    upsertMyListBook(book, selectedStatus);
    if (statusEl) statusEl.textContent = "Статус книги збережено у вашому списку.";
    renderBookDetails(book);
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id") || "";

  let book = loadBookFromCache(id);
  if (book) {
    renderBookDetails(book);
    return;
  }

  if (!id) {
    if (statusEl) statusEl.textContent = "Книгу не вибрано.";
    return;
  }

  if (statusEl) statusEl.textContent = "Завантаження опису книги...";
  try {
    book = await fetchGoogleBookById(id);
    if (statusEl) statusEl.textContent = "";
    renderBookDetails(book);
  } catch {
    if (statusEl) statusEl.textContent = "Не вдалося завантажити деталі книги.";
  }
});
