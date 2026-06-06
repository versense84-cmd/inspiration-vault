import fs from "node:fs/promises";
import path from "node:path";
import { fileTypeFromBuffer } from "file-type";

const extensionByType = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif"
};

function extensionFromUrl(url) {
  try {
    const ext = path.extname(new URL(url).pathname).replace(".", "").toLowerCase();
    return ext && ext.length <= 5 ? ext : "";
  } catch {
    return "";
  }
}

export async function downloadImage({ url, uuid, imagesDir }) {
  await fs.mkdir(imagesDir, { recursive: true });
  const response = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 InspirationVault/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`图片下载失败：${response.status} ${response.statusText}`);
  }

  const contentType = response.headers.get("content-type")?.split(";")[0]?.trim();
  if (contentType && !contentType.startsWith("image/")) {
    throw new Error(`URL 不是图片资源：${contentType}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const detected = await fileTypeFromBuffer(buffer);
  const ext = detected?.ext || extensionByType[contentType] || extensionFromUrl(url) || "jpg";
  const filePath = path.join(imagesDir, `${uuid}.${ext}`);
  await fs.writeFile(filePath, buffer);

  return {
    buffer,
    filePath,
    fileSize: buffer.length
  };
}

export async function saveImageData({ imageData, uuid, imagesDir }) {
  await fs.mkdir(imagesDir, { recursive: true });
  const match = String(imageData).match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) {
    throw new Error("图片数据格式不正确");
  }

  const contentType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  const detected = await fileTypeFromBuffer(buffer);
  const ext = detected?.ext || extensionByType[contentType] || "png";
  const filePath = path.join(imagesDir, `${uuid}.${ext}`);
  await fs.writeFile(filePath, buffer);

  return {
    buffer,
    filePath,
    fileSize: buffer.length
  };
}
