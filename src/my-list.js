import {
  READING_STATUSES,
  getBookRatingScore,
  getMyList,
  saveMyList,
  updateListCounter,
  updateMyListStatus
} from "./app.js";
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
function renderStatusOptions(selectedValue = "planned") {
  return READING_STATUSES.map(
    (s) => `<option value="${s.value}" ${s.value === selectedValue ? "selected" : ""}>${s.label}</option>`
  ).join("");
}
function renderMyList() {
  const listContainer = document.getElementById("myListContainer");
  if (!listContainer) return;
  const items = getMyList();
  updateListCounter();
  if (!items.length) {
    listContainer.innerHTML = `<p class="empty-message">Ваш список поки порожній. Додайте книги на сторінці пошуку.</p>`;
    return;
  }
  listContainer.innerHTML = items
    .map((book, index) => {
      const rating = getBookRatingScore(book).toFixed(1);
      return `
        <article class="book-card" data-book-id="${escapeAttr(book.id)}">
          <img src="${escapeAttr(book.cover || "./logo.webp")}" alt="${escapeAttr(book.title)}" class="book-cover" />
          <a href="./book.html?id=${encodeURIComponent(book.id)}" class="book-title-link">
            <h3>${escapeHtml(book.title)}</h3>
          </a>
          <p class="book-meta">${escapeHtml((book.authors || []).join(", "))} · ${escapeHtml(book.year || "—")}</p>
          <div class="book-badges">
            <span class="book-rating">★ ${rating}</span>
            <span class="book-tag">${escapeHtml(book.originLabel || "Каталог")}</span>
          </div>
          <div class="status-row">
            <label for="list-status-${escapeAttr(book.id)}">Статус:</label>
            <select id="list-status-${escapeAttr(book.id)}" class="status-select" data-list-status-id="${escapeAttr(book.id)}">
              ${renderStatusOptions(book.status || "planned")}
            </select>
          </div>
          <button type="button" class="btn-secondary" data-remove-index="${index}">Видалити</button>
        </article>
      `;
    })
    .join("");
  listContainer.querySelectorAll("select[data-list-status-id]").forEach((select) => {
    select.addEventListener("change", () => {
      const id = select.getAttribute("data-list-status-id");
      updateMyListStatus(id, select.value);
    });
  });
  listContainer.querySelectorAll("[data-remove-index]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const index = Number(btn.getAttribute("data-remove-index"));
      const next = getMyList().filter((_, i) => i !== index);
      saveMyList(next);
      renderMyList();
    });
  });
}
document.addEventListener("DOMContentLoaded", renderMyList);
