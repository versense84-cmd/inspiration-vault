import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const defaultCategories = [
  { name: "未分类", icon: "?", color: "#6b7280" },
  { name: "手机UI设计", icon: "UI", color: "#2563eb" },
  { name: "电影海报", icon: "Poster", color: "#dc2626" },
  { name: "字体", icon: "Type", color: "#7c3aed" },
  { name: "插画", icon: "Art", color: "#059669" }
];

export function createDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, "vault.db");
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  const schema = fs.readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
  db.exec(schema);

  const insertCategory = db.prepare(
    "INSERT OR IGNORE INTO categories (name, icon, color) VALUES (@name, @icon, @color)"
  );
  const insertMany = db.transaction((categories) => {
    categories.forEach((category) => insertCategory.run(category));
  });
  insertMany(defaultCategories);

  return db;
}

export function rowToItem(row) {
  if (!row) return null;
  return {
    ...row,
    ai_tags: row.ai_tags ? JSON.parse(row.ai_tags) : [],
    ai_suggested: Boolean(row.ai_suggested)
  };
}
