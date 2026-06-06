const MENU_ROOT = "inspiration-vault-root";
const MENU_AUTO_TOP = "inspiration-vault-auto-top";
const MENU_AUTO = "inspiration-vault-auto";
const MENU_EDIT = "inspiration-vault-edit";
const MENU_REFRESH = "inspiration-vault-refresh";
const MENU_CATEGORY_PREFIX = "inspiration-vault-category-";
const DEFAULT_SERVER_URL = "http://localhost:3000";

async function getServerUrl() {
  const { serverUrl } = await chrome.storage.local.get("serverUrl");
  return (serverUrl || DEFAULT_SERVER_URL).replace(/\/$/, "");
}

async function api(path, options = {}) {
  const serverUrl = await getServerUrl();
  const response = await fetch(`${serverUrl}${path}`, {
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `请求失败：${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

async function getCategories() {
  try {
    const { categories } = await api("/api/categories");
    return categories || [];
  } catch {
    return [];
  }
}

function createMenu(options) {
  try {
    chrome.contextMenus.create(options, () => {
      void chrome.runtime.lastError;
    });
  } catch (error) {
    void error;
  }
}

async function registerMenu() {
  const categories = await getCategories();
  chrome.contextMenus.removeAll(() => {
    createMenu({
      id: MENU_AUTO_TOP,
      title: "一键保存到灵感库",
      contexts: ["all"]
    });
    createMenu({
      id: MENU_ROOT,
      title: "保存到指定文件夹",
      contexts: ["all"]
    });
    createMenu({
      id: MENU_AUTO,
      parentId: MENU_ROOT,
      title: "让 AI 自动选择文件夹",
      contexts: ["all"]
    });

    categories.forEach((category) => {
      createMenu({
        id: `${MENU_CATEGORY_PREFIX}${category.id}`,
        parentId: MENU_ROOT,
        title: `保存到：${category.name}`,
        contexts: ["all"]
      });
    });

    createMenu({
      id: MENU_EDIT,
      parentId: MENU_ROOT,
      title: "编辑后保存...",
      contexts: ["all"]
    });
    createMenu({
      id: MENU_REFRESH,
      parentId: MENU_ROOT,
      title: "刷新文件夹列表",
      contexts: ["all"]
    });
  });
}

function openSaveWindow() {
  chrome.windows.create({
    url: chrome.runtime.getURL("popup/popup.html?mode=context"),
    type: "popup",
    width: 390,
    height: 590,
    focused: true
  });
}

function notify(title, message) {
  try {
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title,
      message
    }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Notification support can vary by Chrome policy/profile.
  }
}

async function imageBlobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return `data:${blob.type || "image/png"};base64,${btoa(binary)}`;
}

async function captureImageData(sourceUrl) {
  const response = await fetch(sourceUrl, {
    credentials: "include",
    cache: "force-cache"
  });
  if (!response.ok) {
    throw new Error(`图片读取失败：${response.status}`);
  }
  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) {
    throw new Error("当前资源不是图片");
  }
  return imageBlobToDataUrl(blob);
}

async function captureImageDataFromPage(tab) {
  if (!tab?.id) return null;
  try {
    const result = await chrome.tabs.sendMessage(tab.id, { type: "GET_CONTEXT_IMAGE_DATA" });
    return result?.imageData || null;
  } catch {
    return null;
  }
}

async function getPageImage(info, tab) {
  let pageImage = null;
  if (tab?.id) {
    try {
      pageImage = await chrome.tabs.sendMessage(tab.id, { type: "GET_CONTEXT_IMAGE" });
    } catch {
      pageImage = null;
    }
  }

  const sourceUrl = pageImage?.sourceUrl || info.srcUrl;
  if (!sourceUrl) throw new Error("没有识别到图片");

  return {
    sourceUrl,
    pageUrl: pageImage?.pageUrl || info.pageUrl || tab?.url || "",
    pageTitle: pageImage?.pageTitle || tab?.title || "",
    alt: pageImage?.alt || ""
  };
}

async function setPendingImage(image) {
  await chrome.storage.local.set({
    pendingImage: {
      ...image,
      createdAt: Date.now()
    }
  });
}

async function quickSave(info, tab, categoryId) {
  const image = await getPageImage(info, tab);
  let imageData = await captureImageDataFromPage(tab);
  if (!imageData) {
    imageData = await captureImageData(image.sourceUrl);
  }

  await api("/api/save", {
    method: "POST",
    body: JSON.stringify({
      sourceUrl: image.sourceUrl,
      pageUrl: image.pageUrl,
      name: image.alt || "",
      categoryId,
      imageData
    })
  });
}

async function saveImagePayload({ image, imageData, categoryId }) {
  if (!image?.sourceUrl) throw new Error("没有识别到图片");
  let finalImageData = imageData;
  if (!finalImageData) {
    finalImageData = await captureImageData(image.sourceUrl);
  }

  await api("/api/save", {
    method: "POST",
    body: JSON.stringify({
      sourceUrl: image.sourceUrl,
      pageUrl: image.pageUrl,
      name: image.alt || "",
      categoryId,
      imageData: finalImageData
    })
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerMenu().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  registerMenu().catch(() => {});
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === MENU_REFRESH) {
      await registerMenu();
      notify("灵感收藏夹", "文件夹列表已刷新。");
      return;
    }

    if (info.menuItemId === MENU_EDIT) {
      const image = await getPageImage(info, tab);
      await setPendingImage(image);
      openSaveWindow();
      return;
    }

    if (info.menuItemId === MENU_AUTO || info.menuItemId === MENU_AUTO_TOP) {
      await quickSave(info, tab, undefined);
      notify("已保存到灵感库", "图片已保存，AI 会自动分类。");
      return;
    }

    if (String(info.menuItemId).startsWith(MENU_CATEGORY_PREFIX)) {
      const categoryId = Number(String(info.menuItemId).replace(MENU_CATEGORY_PREFIX, ""));
      await quickSave(info, tab, categoryId);
      notify("已保存到灵感库", "图片已保存到指定文件夹。");
    }
  } catch (error) {
    notify("保存失败", error.message || "图片没有保存成功。");
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_SERVER_URL") {
    getServerUrl()
      .then((serverUrl) => sendResponse({ serverUrl }))
      .catch((error) => sendResponse({ error: error.message }));
    return true;
  }

  if (message?.type === "OPEN_SAVE_WINDOW") {
    openSaveWindow();
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "REFRESH_CONTEXT_MENU") {
    registerMenu()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "INLINE_SAVE_IMAGE") {
    saveImagePayload({
      image: message.image,
      imageData: message.imageData,
      categoryId: message.categoryId
    })
      .then(() => {
        notify("已保存到灵感库", "图片已保存。");
        sendResponse({ ok: true });
      })
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "INLINE_EDIT_IMAGE") {
    setPendingImage(message.image)
      .then(() => {
        openSaveWindow();
        sendResponse({ ok: true });
      })
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});
