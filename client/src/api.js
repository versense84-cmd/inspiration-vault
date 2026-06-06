const API_BASE = "";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "content-type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `请求失败：${response.status}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

export function fetchItems(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "" && value !== "all") {
      search.set(key, value);
    }
  });
  return request(`/api/items?${search.toString()}`);
}

export function fetchCategories() {
  return request("/api/categories");
}

export function fetchAiUsage() {
  return request("/api/ai-usage");
}

export function createCategory(name) {
  return request("/api/categories", {
    method: "POST",
    body: JSON.stringify({ name })
  });
}

export function updateItem(id, payload) {
  return request(`/api/items/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export function deleteItem(id) {
  return request(`/api/items/${id}`, { method: "DELETE" });
}

export function reclassifyItem(id) {
  return request(`/api/items/${id}/reclassify`, { method: "POST" });
}

export function saveItem(payload) {
  return request("/api/save", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}
