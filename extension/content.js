let lastContextImage = null;
let lastContextTarget = null;
let vaultMenu = null;

function bestFromSrcset(srcset) {
  if (!srcset) return "";
  const candidates = srcset
    .split(",")
    .map((entry) => {
      const [url, descriptor] = entry.trim().split(/\s+/);
      const width = descriptor?.endsWith("w") ? Number.parseInt(descriptor, 10) : 0;
      const scale = descriptor?.endsWith("x") ? Number.parseFloat(descriptor) * 1000 : 0;
      return { url, score: width || scale || 1 };
    })
    .filter((candidate) => candidate.url)
    .sort((a, b) => b.score - a.score);
  return candidates[0]?.url || "";
}

function absoluteUrl(url) {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url || "";
  }
}

function cleanBackgroundUrl(value) {
  const match = String(value || "").match(/url\((['"]?)(.*?)\1\)/);
  return match?.[2] || "";
}

function sourceFromImage(image) {
  if (!image) return "";
  return (
    image.currentSrc ||
    bestFromSrcset(image.getAttribute("srcset")) ||
    bestFromSrcset(image.getAttribute("data-srcset")) ||
    image.src ||
    image.getAttribute("data-src") ||
    image.getAttribute("data-original") ||
    image.getAttribute("data-lazy-src") ||
    image.getAttribute("data-large-image") ||
    image.getAttribute("data-image") ||
    ""
  );
}

function findNearbyImage(target) {
  const direct = target?.closest?.("img, picture img");
  if (direct) return { element: direct, sourceUrl: sourceFromImage(direct), kind: "img" };

  let node = target;
  for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
    const nested = node.querySelector?.("img, picture img");
    if (nested) return { element: nested, sourceUrl: sourceFromImage(nested), kind: "nested-img" };

    const background = cleanBackgroundUrl(getComputedStyle(node).backgroundImage);
    if (background && background !== "none") {
      return { element: node, sourceUrl: background, kind: "background" };
    }
  }

  return null;
}

function imageFromEventTarget(target) {
  const found = findNearbyImage(target);
  if (!found?.sourceUrl) return null;

  const link = found.element.closest?.("a[href]") || target.closest?.("a[href]");
  const alt =
    found.element.alt ||
    found.element.getAttribute?.("aria-label") ||
    target.getAttribute?.("aria-label") ||
    document.title ||
    "";

  return {
    sourceUrl: absoluteUrl(found.sourceUrl),
    pageUrl: absoluteUrl(link?.href || window.location.href),
    pageTitle: document.title,
    alt,
    kind: found.kind
  };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function imageElementToDataUrl(element) {
  if (!element) return null;

  const sourceUrl = sourceFromImage(element);
  if (sourceUrl?.startsWith("data:image/")) return sourceUrl;

  try {
    if (sourceUrl) {
      const response = await fetch(sourceUrl, { credentials: "include", cache: "force-cache" });
      if (response.ok) {
        const blob = await response.blob();
        if (blob.type.startsWith("image/")) return blobToDataUrl(blob);
      }
    }
  } catch {
    // Fall through to canvas capture.
  }

  try {
    const canvas = document.createElement("canvas");
    const width = element.naturalWidth || element.clientWidth;
    const height = element.naturalHeight || element.clientHeight;
    if (!width || !height) return null;
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(element, 0, 0, width, height);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

async function captureLastImageData() {
  const image = lastContextTarget?.closest?.("img, picture img") || lastContextTarget?.querySelector?.("img, picture img");
  const dataFromElement = await imageElementToDataUrl(image);
  if (dataFromElement) return dataFromElement;

  if (lastContextImage?.sourceUrl?.startsWith("data:image/")) return lastContextImage.sourceUrl;

  try {
    const response = await fetch(lastContextImage.sourceUrl, { credentials: "include", cache: "force-cache" });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return null;
    return blobToDataUrl(blob);
  } catch {
    return null;
  }
}

function hideVaultMenu() {
  vaultMenu?.remove();
  vaultMenu = null;
}

function setVaultMenuStatus(text) {
  if (!vaultMenu) return;
  const status = vaultMenu.querySelector("[data-vault-status]");
  if (status) status.textContent = text;
}

async function saveFromInlineMenu(categoryId) {
  if (!lastContextImage?.sourceUrl) {
    setVaultMenuStatus("没有识别到图片");
    return;
  }

  setVaultMenuStatus("保存中...");
  try {
    const imageData = await captureLastImageData();
    const response = await chrome.runtime.sendMessage({
      type: "INLINE_SAVE_IMAGE",
      image: lastContextImage,
      imageData,
      categoryId
    });
    if (!response?.ok) throw new Error(response?.error || "保存失败");
    setVaultMenuStatus("已保存");
    setTimeout(hideVaultMenu, 700);
  } catch (error) {
    setVaultMenuStatus(error.message || "保存失败");
  }
}

function showVaultMenu(x, y) {
  hideVaultMenu();

  vaultMenu = document.createElement("div");
  vaultMenu.style.cssText = [
    "position: fixed",
    `left: ${Math.min(x + 10, window.innerWidth - 230)}px`,
    `top: ${Math.min(y + 10, window.innerHeight - 170)}px`,
    "z-index: 2147483647",
    "width: 214px",
    "padding: 10px",
    "border-radius: 14px",
    "background: rgba(17,17,17,.94)",
    "box-shadow: 0 18px 48px rgba(0,0,0,.28)",
    "color: #fff",
    "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    "font-size: 14px",
    "line-height: 1.3"
  ].join(";");

  vaultMenu.innerHTML = `
    <button data-vault-save style="display:block;width:100%;border:0;border-radius:10px;background:#fff;color:#111;padding:10px 12px;text-align:left;font:inherit;cursor:pointer;">保存到灵感库</button>
    <button data-vault-edit style="display:block;width:100%;border:0;background:transparent;color:#ddd;padding:10px 12px;text-align:left;font:inherit;cursor:pointer;">编辑后保存...</button>
    <div data-vault-status style="padding:6px 12px 2px;color:#aaa;font-size:12px;">AI 自动分类</div>
  `;

  vaultMenu.querySelector("[data-vault-save]").addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    saveFromInlineMenu(undefined);
  });

  vaultMenu.querySelector("[data-vault-edit]").addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await chrome.runtime.sendMessage({
      type: "INLINE_EDIT_IMAGE",
      image: lastContextImage
    }).catch(() => null);
    hideVaultMenu();
  });

  document.documentElement.append(vaultMenu);
}

document.addEventListener(
  "contextmenu",
  (event) => {
    lastContextTarget = event.target;
    const image = imageFromEventTarget(event.target);
    if (image?.sourceUrl) {
      lastContextImage = image;
      try {
        Promise.resolve(chrome.storage.local.set({ pendingContextImage: image })).catch(() => {});
      } catch {
        // Storage can fail on restricted pages.
      }
      showVaultMenu(event.clientX, event.clientY);
    }
  },
  true
);

document.addEventListener("click", hideVaultMenu, true);
document.addEventListener("scroll", hideVaultMenu, true);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") hideVaultMenu();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_CONTEXT_IMAGE") {
    if (lastContextImage?.sourceUrl) {
      sendResponse(lastContextImage);
      return false;
    }

    chrome.storage.local.get("pendingContextImage").then(({ pendingContextImage }) => {
      sendResponse(pendingContextImage || null);
    });
    return true;
  }

  if (message?.type === "GET_CONTEXT_IMAGE_DATA") {
    captureLastImageData().then((imageData) => {
      sendResponse({ imageData });
    });
    return true;
  }

  return false;
});
