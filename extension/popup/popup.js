const DEFAULT_SERVER_URL = "http://localhost:3000";

const els = {
  status: document.querySelector("#status"),
  empty: document.querySelector("#empty"),
  form: document.querySelector("#form"),
  preview: document.querySelector("#preview"),
  name: document.querySelector("#name"),
  category: document.querySelector("#category"),
  notes: document.querySelector("#notes"),
  newCategory: document.querySelector("#newCategory"),
  cancel: document.querySelector("#cancel"),
  save: document.querySelector("#save")
};

let pendingImage = null;
let apiBase = DEFAULT_SERVER_URL;

async function api(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    headers: { "content-type": "application/json" },
    ...options
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `请求失败：${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

function closeWindow() {
  window.close();
}

async function loadPendingImage() {
  const { pendingImage: stored } = await chrome.storage.local.get("pendingImage");
  pendingImage = stored;

  if (!pendingImage?.sourceUrl) {
    els.empty.hidden = false;
    els.form.hidden = true;
    return;
  }

  els.preview.src = pendingImage.sourceUrl;
  if (!els.name.value && pendingImage.alt) {
    els.name.value = pendingImage.alt.slice(0, 80);
  }
  els.form.hidden = false;
  els.empty.hidden = true;
}

async function loadCategories() {
  const { categories } = await api("/api/categories");
  els.category.replaceChildren();

  const auto = document.createElement("option");
  auto.value = "";
  auto.textContent = "自动分类";
  els.category.append(auto);

  categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.id;
    option.textContent = category.name;
    els.category.append(option);
  });
}

async function init() {
  try {
    const { serverUrl } = await chrome.runtime.sendMessage({ type: "GET_SERVER_URL" });
    apiBase = serverUrl || DEFAULT_SERVER_URL;
    document.querySelector("#openVault").href = apiBase;
    await api("/api/health");
    els.status.textContent = "本地服务已连接";
    await Promise.all([loadPendingImage(), loadCategories()]);
  } catch (error) {
    els.status.textContent = "请先启动 localhost:3000";
    els.empty.hidden = false;
    els.empty.textContent = error.message;
  }
}

els.newCategory.addEventListener("click", async () => {
  const name = window.prompt("新分类名称");
  if (!name) return;
  const { category } = await api("/api/categories", {
    method: "POST",
    body: JSON.stringify({ name })
  });
  await loadCategories();
  chrome.runtime.sendMessage({ type: "REFRESH_CONTEXT_MENU" }).catch(() => {});
  els.category.value = category.id;
});

els.cancel.addEventListener("click", closeWindow);

els.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!pendingImage?.sourceUrl) return;

  els.save.disabled = true;
  els.save.textContent = "保存中";

  try {
    await api("/api/save", {
      method: "POST",
      body: JSON.stringify({
        sourceUrl: pendingImage.sourceUrl,
        pageUrl: pendingImage.pageUrl,
        name: els.name.value,
        categoryId: els.category.value ? Number(els.category.value) : undefined,
        notes: els.notes.value
      })
    });
    await chrome.storage.local.remove("pendingImage");
    els.status.textContent = "已保存";
    els.save.textContent = "已保存";
    setTimeout(closeWindow, 650);
  } catch (error) {
    els.status.textContent = error.message;
    els.save.disabled = false;
    els.save.textContent = "保存";
  }
});

init();
