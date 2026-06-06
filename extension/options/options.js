const DEFAULT_SERVER_URL = "http://localhost:3000";

const form = document.querySelector("#form");
const input = document.querySelector("#serverUrl");
const statusEl = document.querySelector("#status");
const testButton = document.querySelector("#test");

function cleanUrl(value) {
  return (value || DEFAULT_SERVER_URL).trim().replace(/\/$/, "");
}

async function load() {
  const { serverUrl } = await chrome.storage.local.get("serverUrl");
  input.value = serverUrl || DEFAULT_SERVER_URL;
}

async function testConnection() {
  const serverUrl = cleanUrl(input.value);
  statusEl.textContent = "正在测试连接...";
  try {
    const response = await fetch(`${serverUrl}/api/health`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    statusEl.textContent = "连接成功。";
  } catch (error) {
    statusEl.textContent = `连接失败：${error.message}`;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const serverUrl = cleanUrl(input.value);
  await chrome.storage.local.set({ serverUrl });
  chrome.runtime.sendMessage({ type: "REFRESH_CONTEXT_MENU" }).catch(() => {});
  statusEl.textContent = "已保存。";
});

testButton.addEventListener("click", testConnection);

load();
