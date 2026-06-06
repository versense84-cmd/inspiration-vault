import os from "node:os";
import path from "node:path";

export function resolveDataDir() {
  if (process.env.DATA_DIR) {
    return path.resolve(process.env.DATA_DIR.replace(/^~(?=$|\/|\\)/, os.homedir()));
  }
  return path.join(os.homedir(), "inspiration-vault");
}

export function toPublicPath(filePath, dataDir) {
  const relative = path.relative(dataDir, filePath).split(path.sep).join("/");
  return `/media/${relative}`;
}
