import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

export async function createThumbnail({ inputPath, uuid, thumbsDir }) {
  await fs.mkdir(thumbsDir, { recursive: true });
  const image = sharp(inputPath, { animated: false });
  const metadata = await image.metadata();
  const thumbPath = path.join(thumbsDir, `${uuid}.webp`);

  await image
    .resize(420, 420, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(thumbPath);

  return {
    thumbPath,
    width: metadata.width || null,
    height: metadata.height || null
  };
}
