import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { v4 as uuidv4 } from "uuid";
import { createDb, rowToItem } from "./db/database.js";
import { downloadImage, saveImageData } from "./services/downloader.js";
import { createThumbnail } from "./services/thumbnail.js";
import { classifyImage } from "./services/classifier.js";
import { resolveDataDir, toPublicPath } from "./services/paths.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3000);
const dataDir = resolveDataDir();
const imagesDir = path.join(dataDir, "images");
const thumbsDir = path.join(dataDir, "thumbs");
const db = createDb(dataDir);

app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use("/media", express.static(dataDir, { fallthrough: false }));

const itemSelect = `
  SELECT
    items.*,
    categories.name AS category_name,
    categories.icon AS category_icon,
    categories.color AS category_color
  FROM items
  LEFT JOIN categories ON categories.id = items.category_id
`;

function getCategories() {
  return db
    .prepare(
      `SELECT categories.*,
        COUNT(items.id) AS item_count
       FROM categories
       LEFT JOIN items ON items.category_id = categories.id
       GROUP BY categories.id
       ORDER BY categories.name = '未分类' DESC, categories.created_at ASC`
    )
    .all();
}

function ensureCategory(name) {
  const cleanName = String(name || "未分类").trim() || "未分类";
  const existing = db.prepare("SELECT * FROM categories WHERE name = ?").get(cleanName);
  if (existing) return existing;

  const palette = ["#2563eb", "#059669", "#dc2626", "#7c3aed", "#d97706", "#0891b2"];
  const color = palette[Math.floor(Math.random() * palette.length)];
  const result = db
    .prepare("INSERT INTO categories (name, icon, color) VALUES (?, ?, ?)")
    .run(cleanName, cleanName.slice(0, 2), color);
  return db.prepare("SELECT * FROM categories WHERE id = ?").get(result.lastInsertRowid);
}

function itemWithPublicPaths(item) {
  if (!item) return null;
  return {
    ...item,
    image_url: toPublicPath(item.local_path, dataDir),
    thumb_url: item.thumb_path ? toPublicPath(item.thumb_path, dataDir) : toPublicPath(item.local_path, dataDir)
  };
}

function recordAiUsage({ itemId, result, action = "classify", status = "success", error = "" }) {
  const usage = result?.usage || {};
  db.prepare(
    `INSERT INTO ai_usage (
      item_id, provider, model, action, input_tokens, output_tokens, total_tokens,
      estimated_cost_cny, category_name, confidence, status, error
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    itemId || null,
    usage.provider || "unknown",
    usage.model || process.env.AI_MODEL || "unknown",
    action,
    Number(usage.input_tokens || 0),
    Number(usage.output_tokens || 0),
    Number(usage.total_tokens || 0),
    Number(usage.estimated_cost_cny || 0),
    result?.category || "",
    Number(result?.confidence || 0),
    status,
    error
  );
}

async function applyClassification(itemId, imagePath, providedName) {
  const categories = db.prepare("SELECT * FROM categories ORDER BY created_at ASC").all();
  let result;
  try {
    result = await classifyImage({ imagePath, categories, providedName });
  } catch (error) {
    recordAiUsage({
      itemId,
      result: { usage: { provider: process.env.AI_PROVIDER || "unknown", model: process.env.AI_MODEL || "unknown" } },
      status: "failed",
      error: error.message
    });
    throw error;
  }
  const category =
    result.confidence >= 0.5 ? ensureCategory(result.category) : ensureCategory("未分类");
  const aiSuggested = result.confidence >= 0.5 && result.confidence < 0.8 ? 1 : 0;
  recordAiUsage({ itemId, result });

  db.prepare(
    `UPDATE items
     SET name = COALESCE(NULLIF(name, ''), ?),
         category_id = ?,
         ai_tags = ?,
         ai_confidence = ?,
         ai_suggested = ?
     WHERE id = ?`
  ).run(
    result.suggested_name || providedName || "未命名灵感",
    category.id,
    JSON.stringify(result.tags || []),
    result.confidence,
    aiSuggested,
    itemId
  );
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, dataDir });
});

app.post("/api/save", async (req, res, next) => {
  try {
    const { url, sourceUrl, pageUrl, name, categoryId, categoryName, notes, imageData } = req.body;
    const imageUrl = sourceUrl || url;
    if (!imageUrl && !imageData) {
      res.status(400).json({ error: "缺少图片 URL" });
      return;
    }

    const uuid = uuidv4();
    const downloaded = imageData
      ? await saveImageData({ imageData, uuid, imagesDir })
      : await downloadImage({ url: imageUrl, uuid, imagesDir });
    const thumb = await createThumbnail({ inputPath: downloaded.filePath, uuid, thumbsDir });
    const selectedCategory = categoryId
      ? db.prepare("SELECT * FROM categories WHERE id = ?").get(categoryId)
      : categoryName
        ? ensureCategory(categoryName)
        : null;

    const result = db
      .prepare(
        `INSERT INTO items (
          uuid, name, source_url, page_url, local_path, thumb_path, category_id,
          ai_tags, ai_confidence, notes, width, height, file_size
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        uuid,
        name?.trim() || "",
        imageUrl,
        pageUrl || "",
        downloaded.filePath,
        thumb.thumbPath,
        selectedCategory?.id || null,
        JSON.stringify([]),
        null,
        notes || "",
        thumb.width,
        thumb.height,
        downloaded.fileSize
      );

    if (!selectedCategory) {
      applyClassification(result.lastInsertRowid, downloaded.filePath, name).catch((error) => {
        console.error("AI 分类失败：", error);
      });
    }

    const item = rowToItem(db.prepare(`${itemSelect} WHERE items.id = ?`).get(result.lastInsertRowid));
    res.status(201).json({ item: itemWithPublicPaths(item) });
  } catch (error) {
    next(error);
  }
});

function queryItems(query) {
  const { categoryId, q, limit = 80, offset = 0 } = query;
  const where = [];
  const params = {};

  if (categoryId && categoryId !== "all") {
    where.push("items.category_id = @categoryId");
    params.categoryId = Number(categoryId);
  }

  if (q) {
    where.push(
      `(items.name LIKE @q OR items.notes LIKE @q OR items.ai_tags LIKE @q OR items.source_url LIKE @q OR items.page_url LIKE @q)`
    );
    params.q = `%${q}%`;
  }

  params.limit = Math.min(Number(limit) || 80, 200);
  params.offset = Number(offset) || 0;
  const sql = `${itemSelect} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY items.created_at DESC
    LIMIT @limit OFFSET @offset`;
  return db.prepare(sql).all(params).map(rowToItem).map(itemWithPublicPaths);
}

app.get("/api/items", (req, res) => {
  const items = queryItems(req.query);
  res.json({ items });
});

app.get("/api/items/:id", (req, res) => {
  const item = rowToItem(db.prepare(`${itemSelect} WHERE items.id = ?`).get(req.params.id));
  if (!item) {
    res.status(404).json({ error: "未找到收藏" });
    return;
  }
  res.json({ item: itemWithPublicPaths(item) });
});

app.put("/api/items/:id", (req, res) => {
  const { name, categoryId, categoryName, notes, aiTags } = req.body;
  const category = categoryName ? ensureCategory(categoryName) : null;
  db.prepare(
    `UPDATE items
     SET name = COALESCE(@name, name),
         category_id = COALESCE(@categoryId, @categoryNameId, category_id),
         notes = COALESCE(@notes, notes),
         ai_tags = COALESCE(@aiTags, ai_tags),
         ai_suggested = 0
     WHERE id = @id`
  ).run({
    id: req.params.id,
    name: name ?? null,
    categoryId: categoryId ?? null,
    categoryNameId: category?.id ?? null,
    notes: notes ?? null,
    aiTags: aiTags ? JSON.stringify(aiTags) : null
  });
  const item = rowToItem(db.prepare(`${itemSelect} WHERE items.id = ?`).get(req.params.id));
  res.json({ item: itemWithPublicPaths(item) });
});

app.delete("/api/items/:id", async (req, res, next) => {
  try {
    const item = db.prepare("SELECT * FROM items WHERE id = ?").get(req.params.id);
    if (!item) {
      res.status(404).json({ error: "未找到收藏" });
      return;
    }
    db.prepare("DELETE FROM items WHERE id = ?").run(req.params.id);
    await Promise.allSettled([fs.unlink(item.local_path), item.thumb_path ? fs.unlink(item.thumb_path) : null]);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post("/api/items/:id/reclassify", async (req, res, next) => {
  try {
    const item = db.prepare("SELECT * FROM items WHERE id = ?").get(req.params.id);
    if (!item) {
      res.status(404).json({ error: "未找到收藏" });
      return;
    }
    await applyClassification(item.id, item.local_path, item.name);
    const updated = rowToItem(db.prepare(`${itemSelect} WHERE items.id = ?`).get(item.id));
    res.json({ item: itemWithPublicPaths(updated) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/ai-usage", (_req, res) => {
  const summaryFor = (days) =>
    db
      .prepare(
        `SELECT
          COUNT(*) AS calls,
          COALESCE(SUM(input_tokens), 0) AS input_tokens,
          COALESCE(SUM(output_tokens), 0) AS output_tokens,
          COALESCE(SUM(total_tokens), 0) AS total_tokens,
          COALESCE(SUM(estimated_cost_cny), 0) AS estimated_cost_cny
         FROM ai_usage
         WHERE status = 'success'
           AND created_at >= datetime('now', ?)`
      )
      .get(`-${days} days`);

  const today = db
    .prepare(
      `SELECT
        COUNT(*) AS calls,
        COALESCE(SUM(input_tokens), 0) AS input_tokens,
        COALESCE(SUM(output_tokens), 0) AS output_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(estimated_cost_cny), 0) AS estimated_cost_cny
       FROM ai_usage
       WHERE status = 'success'
         AND date(created_at, 'localtime') = date('now', 'localtime')`
    )
    .get();

  const total = db
    .prepare(
      `SELECT
        COUNT(*) AS calls,
        COALESCE(SUM(input_tokens), 0) AS input_tokens,
        COALESCE(SUM(output_tokens), 0) AS output_tokens,
        COALESCE(SUM(total_tokens), 0) AS total_tokens,
        COALESCE(SUM(estimated_cost_cny), 0) AS estimated_cost_cny
       FROM ai_usage
       WHERE status = 'success'`
    )
    .get();

  const recent = db
    .prepare(
      `SELECT ai_usage.*, items.name AS item_name
       FROM ai_usage
       LEFT JOIN items ON items.id = ai_usage.item_id
       ORDER BY ai_usage.created_at DESC
       LIMIT 12`
    )
    .all();

  res.json({
    pricing: {
      currency: "CNY",
      input_price_per_1m_tokens: Number(process.env.AI_INPUT_PRICE_PER_1M_CNY || 1.541),
      output_price_per_1m_tokens: Number(process.env.AI_OUTPUT_PRICE_PER_1M_CNY || 4.624),
      note: "本地按配置单价估算，最终费用以阿里云百炼账单为准。"
    },
    summary: {
      today,
      last7Days: summaryFor(7),
      last30Days: summaryFor(30),
      total
    },
    recent
  });
});

app.get("/api/categories", (_req, res) => {
  res.json({ categories: getCategories() });
});

app.post("/api/categories", (req, res) => {
  const category = ensureCategory(req.body.name);
  res.status(201).json({ category });
});

app.put("/api/categories/:id", (req, res) => {
  const { name, icon, color } = req.body;
  db.prepare(
    `UPDATE categories
     SET name = COALESCE(@name, name),
         icon = COALESCE(@icon, icon),
         color = COALESCE(@color, color)
     WHERE id = @id`
  ).run({ id: req.params.id, name: name || null, icon: icon || null, color: color || null });
  res.json({ category: db.prepare("SELECT * FROM categories WHERE id = ?").get(req.params.id) });
});

app.delete("/api/categories/:id", (req, res) => {
  const uncategorized = ensureCategory("未分类");
  db.prepare("UPDATE items SET category_id = ? WHERE category_id = ?").run(uncategorized.id, req.params.id);
  db.prepare("DELETE FROM categories WHERE id = ? AND name != '未分类'").run(req.params.id);
  res.status(204).end();
});

app.get("/api/search", (req, res) => {
  const items = queryItems({ ...req.query, q: req.query.q || "" });
  res.json({ items });
});

const clientDist = path.resolve(__dirname, "../client/dist");
app.use(express.static(clientDist));
app.get(/^(?!\/api|\/media).*/, (_req, res) => {
  res.sendFile(path.join(clientDist, "index.html"));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: error.message || "服务异常" });
});

app.listen(port, () => {
  console.log(`灵感收藏夹已启动：http://localhost:${port}`);
  console.log(`数据目录：${dataDir}`);
});
