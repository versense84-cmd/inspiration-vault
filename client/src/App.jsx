import { useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  FolderPlus,
  ImagePlus,
  Loader2,
  ReceiptText,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X
} from "lucide-react";
import {
  createCategory,
  deleteItem,
  fetchAiUsage,
  fetchCategories,
  fetchItems,
  reclassifyItem,
  saveItem,
  updateItem
} from "./api.js";

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function hostFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "本地图片";
  }
}

function formatMoney(value) {
  const amount = Number(value || 0);
  if (amount <= 0) return "¥0.0000";
  if (amount < 0.0001) return "< ¥0.0001";
  return `¥${amount.toFixed(4)}`;
}

function formatTokens(value) {
  return Number(value || 0).toLocaleString("zh-CN");
}

const defaultLayout = {
  type: "masonry",
  direction: "vertical",
  columns: 3,
  gap: 18,
  imageSize: 280
};

function loadLayout() {
  try {
    return { ...defaultLayout, ...JSON.parse(localStorage.getItem("vault-layout") || "{}") };
  } catch {
    return defaultLayout;
  }
}

function TopSearch({ query, setQuery, onAdd, onCreateCategory, onToggleSettings, onToggleUsage }) {
  return (
    <header className="site-topbar">
      <div className="vault-title">
        <div>
          <h1>wooper? wooper!</h1>
          <p>reimagine the traveler / 何以為家</p>
        </div>
      </div>

      <div className="top-actions">
        <label className="line-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="search"
          />
        </label>
        <button className="text-action" onClick={onCreateCategory}>
          <FolderPlus size={13} />
          分类
        </button>
        <button className="text-action" onClick={onToggleSettings}>
          <Settings2 size={13} />
          布局
        </button>
        <button className="text-action" onClick={onToggleUsage}>
          <ReceiptText size={13} />
          费用
        </button>
        <button className="text-action" onClick={onAdd}>
          <ImagePlus size={13} />
          添加
        </button>
      </div>
    </header>
  );
}

function SideIndex({ folders, activeCategory, onSelect, total }) {
  return (
    <aside className="side-index">
      <div>
        <p className="site-name">wooper? wooper!</p>
        <p className="site-sub">inspiration vault</p>
      </div>
      <nav>
        <button className={activeCategory === "all" ? "active" : ""} onClick={() => onSelect("all")}>
          全部收藏
          <span>{total}</span>
        </button>
        {folders
          .filter((folder) => folder.id !== "all")
          .map((folder) => (
            <button
              className={String(activeCategory) === String(folder.id) ? "active" : ""}
              onClick={() => onSelect(String(folder.id))}
              key={folder.id}
            >
              {folder.name}
              <span>{folder.count}</span>
            </button>
          ))}
      </nav>
      <a href="https://www.instagram.com/" target="_blank" rel="noreferrer">
        instagram
      </a>
    </aside>
  );
}

function LayoutPanel({ layout, setLayout, onClose }) {
  function update(next) {
    setLayout((current) => {
      const merged = { ...current, ...next };
      localStorage.setItem("vault-layout", JSON.stringify(merged));
      return merged;
    });
  }

  return (
    <section className="layout-panel">
      <div className="panel-head">
        <h2>Layout</h2>
        <button onClick={onClose} title="关闭">
          <X size={14} />
        </button>
      </div>

      <div className="control-row">
        <span>Type</span>
        <div className="segmented">
          <button className={layout.type === "masonry" ? "active" : ""} onClick={() => update({ type: "masonry" })}>
            Stack
          </button>
          <button className={layout.type === "grid" ? "active" : ""} onClick={() => update({ type: "grid" })}>
            Grid
          </button>
        </div>
      </div>

      <div className="control-row">
        <span>Direction</span>
        <div className="segmented">
          <button
            className={layout.direction === "vertical" ? "active" : ""}
            onClick={() => update({ direction: "vertical" })}
          >
            竖
          </button>
          <button
            className={layout.direction === "horizontal" ? "active" : ""}
            onClick={() => update({ direction: "horizontal" })}
          >
            横
          </button>
        </div>
      </div>

      <label className="range-row">
        <span>Columns</span>
        <input
          type="range"
          min="1"
          max="6"
          value={layout.columns}
          onChange={(event) => update({ columns: Number(event.target.value) })}
        />
        <strong>{layout.columns}</strong>
      </label>

      <label className="range-row">
        <span>Gap</span>
        <input
          type="range"
          min="0"
          max="42"
          value={layout.gap}
          onChange={(event) => update({ gap: Number(event.target.value) })}
        />
        <strong>{layout.gap}</strong>
      </label>

      <label className="range-row">
        <span>Size</span>
        <input
          type="range"
          min="160"
          max="520"
          step="10"
          value={layout.imageSize}
          onChange={(event) => update({ imageSize: Number(event.target.value) })}
        />
        <strong>{layout.imageSize}</strong>
      </label>
    </section>
  );
}

function ImageCard({ item, onOpen, onDelete }) {
  return (
    <article className="image-card" onClick={() => onOpen(item)}>
      <img src={item.thumb_url || item.image_url} alt={item.name || "灵感图片"} loading="lazy" />
      <div className="card-overlay">
        <div>
          <h2>{item.name || "未命名灵感"}</h2>
          <p>{hostFromUrl(item.page_url || item.source_url)}</p>
        </div>
        <div className="card-actions">
          <a
            href={item.page_url || item.source_url}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => event.stopPropagation()}
            title="打开来源"
          >
            <ExternalLink size={16} />
          </a>
          <button
            title="删除"
            onClick={(event) => {
              event.stopPropagation();
              onDelete(item);
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      <div className="card-meta">
        <span
          className="category-pill"
          style={{ borderColor: item.category_color || "#d1d5db", color: item.category_color || "#374151" }}
        >
          {item.ai_suggested ? "AI建议 · " : ""}
          {item.category_name || "未分类"}
        </span>
        {(item.ai_tags || []).slice(0, 3).map((tag) => (
          <span className="tag" key={tag}>
            {tag}
          </span>
        ))}
      </div>
    </article>
  );
}

function Gallery({ title, items, loading, onOpen, onDelete, layout }) {
  if (loading) {
    return (
      <div className="state-panel">
        <Loader2 className="spin" />
        正在整理灵感
      </div>
    );
  }

  return (
    <section className="gallery-section">
      <div className="section-head">
        <div>
          <p className="eyebrow">archive / collection</p>
          <h2>{title}</h2>
        </div>
        <span>{items.length} images</span>
      </div>

      {items.length ? (
        <div
          className={`image-flow ${layout.type} ${layout.direction}`}
          style={{
            "--columns": layout.columns,
            "--gap": `${layout.gap}px`,
            "--image-size": `${layout.imageSize}px`
          }}
        >
          {items.map((item) => (
            <ImageCard item={item} key={item.id} onOpen={onOpen} onDelete={onDelete} />
          ))}
        </div>
      ) : (
        <div className="state-panel empty-panel">
          <ImagePlus size={28} />
          这里还没有图片。去 Pinterest 或任意网页右键保存，或者先手动添加一张。
        </div>
      )}
    </section>
  );
}

function DetailDrawer({ item, categories, onClose, onSave, onDelete, onReclassify }) {
  const [draft, setDraft] = useState(item);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(item);
  }, [item]);

  if (!item) return null;

  async function save() {
    setSaving(true);
    await onSave(item.id, {
      name: draft.name,
      categoryId: Number(draft.category_id) || null,
      notes: draft.notes,
      aiTags: String(draft.ai_tags_text || "")
        .split(/[,，\n]/)
        .map((tag) => tag.trim())
        .filter(Boolean)
    });
    setSaving(false);
  }

  const tagsText = draft.ai_tags_text ?? (draft.ai_tags || []).join("，");

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(event) => event.stopPropagation()}>
        <button className="icon-button close" onClick={onClose} title="关闭">
          <X size={18} />
        </button>
        <img className="drawer-image" src={item.image_url} alt={item.name || "灵感图片"} />
        <div className="drawer-body">
          <label>
            名称
            <input
              value={draft.name || ""}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder="未命名灵感"
            />
          </label>
          <label>
            分类
            <select
              value={draft.category_id || ""}
              onChange={(event) => setDraft({ ...draft, category_id: event.target.value })}
            >
              <option value="">未分类</option>
              {categories.map((category) => (
                <option value={category.id} key={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            标签
            <input
              value={tagsText}
              onChange={(event) => setDraft({ ...draft, ai_tags_text: event.target.value })}
              placeholder="用逗号分隔"
            />
          </label>
          <div className="detail-grid">
            <span>来源</span>
            <strong>{hostFromUrl(item.page_url || item.source_url)}</strong>
            <span>保存时间</span>
            <strong>{formatDate(item.created_at)}</strong>
            <span>尺寸</span>
            <strong>{item.width && item.height ? `${item.width} x ${item.height}` : "未知"}</strong>
          </div>
          <label>
            备注
            <textarea
              value={draft.notes || ""}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
              rows={5}
            />
          </label>
          <div className="drawer-actions">
            <a className="secondary-action" href={item.page_url || item.source_url} target="_blank" rel="noreferrer">
              <ExternalLink size={16} />
              访问原页面
            </a>
            <a className="secondary-action" href={item.image_url} download>
              下载原图
            </a>
            <button className="secondary-action" onClick={() => onReclassify(item.id)}>
              <RefreshCw size={16} />
              重新分类
            </button>
            <button className="danger-action" onClick={() => onDelete(item)}>
              <Trash2 size={16} />
              删除
            </button>
            <button className="primary-action" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="spin" size={16} /> : null}
              保存修改
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

function AddDialog({ categories, onClose, onSave }) {
  const [form, setForm] = useState({ sourceUrl: "", pageUrl: "", name: "", categoryId: "", notes: "" });
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    await onSave({
      ...form,
      categoryId: form.categoryId ? Number(form.categoryId) : undefined
    });
    setSaving(false);
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onSubmit={submit} onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>手动添加图片</h2>
          <button type="button" className="icon-button" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </div>
        <label>
          图片 URL
          <input
            required
            value={form.sourceUrl}
            onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })}
            placeholder="https://..."
          />
        </label>
        <label>
          来源页面
          <input
            value={form.pageUrl}
            onChange={(event) => setForm({ ...form, pageUrl: event.target.value })}
            placeholder="可选"
          />
        </label>
        <label>
          名称
          <input
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="可留空，交给 AI 命名"
          />
        </label>
        <label>
          分类
          <select
            value={form.categoryId}
            onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
          >
            <option value="">自动分类</option>
            {categories.map((category) => (
              <option value={category.id} key={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          备注
          <textarea
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
            rows={3}
          />
        </label>
        <button className="primary-action wide" disabled={saving}>
          {saving ? <Loader2 className="spin" size={16} /> : null}
          保存
        </button>
      </form>
    </div>
  );
}

function UsagePanel({ usage, loading, onClose }) {
  const rows = [
    ["今天", usage?.summary?.today],
    ["7天", usage?.summary?.last7Days],
    ["30天", usage?.summary?.last30Days],
    ["总计", usage?.summary?.total]
  ];

  return (
    <aside className="usage-panel">
      <div className="panel-head">
        <div>
          <h2>AI 用量</h2>
          <p>estimated cost</p>
        </div>
        <button onClick={onClose} title="关闭">
          <X size={16} />
        </button>
      </div>

      {loading ? (
        <div className="usage-loading">
          <Loader2 className="spin" size={16} />
          正在读取
        </div>
      ) : (
        <>
          <div className="usage-summary">
            {rows.map(([label, row]) => (
              <div className="usage-card" key={label}>
                <span>{label}</span>
                <strong>{formatMoney(row?.estimated_cost_cny)}</strong>
                <em>{row?.calls || 0} calls / {formatTokens(row?.total_tokens)} tokens</em>
              </div>
            ))}
          </div>

          <div className="pricing-note">
            输入 ¥{usage?.pricing?.input_price_per_1m_tokens}/百万 token · 输出 ¥
            {usage?.pricing?.output_price_per_1m_tokens}/百万 token
            <br />
            {usage?.pricing?.note}
          </div>

          <div className="usage-list">
            {(usage?.recent || []).map((entry) => (
              <div className="usage-entry" key={entry.id}>
                <div>
                  <strong>{entry.item_name || entry.category_name || "AI 分类"}</strong>
                  <span>{formatDate(entry.created_at)} · {entry.model}</span>
                </div>
                <div>
                  <strong>{formatMoney(entry.estimated_cost_cny)}</strong>
                  <span>{formatTokens(entry.total_tokens)} tokens</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

export default function App() {
  const [allItems, setAllItems] = useState([]);
  const [visibleItems, setVisibleItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedItem, setSelectedItem] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showLayoutSettings, setShowLayoutSettings] = useState(false);
  const [showUsage, setShowUsage] = useState(false);
  const [usage, setUsage] = useState(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [layout, setLayout] = useState(loadLayout);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const folders = useMemo(() => {
    const total = categories.reduce((sum, category) => sum + category.item_count, 0);
    return [
      { id: "all", name: "全部收藏", count: total, description: "所有保存过的灵感" },
      ...categories.map((category) => ({
        id: category.id,
        name: category.name,
        count: category.item_count,
        description: category.item_count ? "最近收集的画面" : "等待第一张灵感"
      }))
    ];
  }, [categories]);

  const activeTitle =
    query.trim() ||
    folders.find((folder) => String(folder.id) === String(activeCategory))?.name ||
    "全部收藏";
  const total = folders[0]?.count || 0;

  async function load({ silent = false } = {}) {
    if (!silent) setLoading(true);
    setError("");
    try {
      const [allResult, visibleResult, categoriesResult] = await Promise.all([
        fetchItems({ limit: 200 }),
        fetchItems({ categoryId: activeCategory, q: query.trim(), limit: 200 }),
        fetchCategories()
      ]);
      setAllItems(allResult.items);
      setVisibleItems(visibleResult.items);
      setCategories(categoriesResult.categories);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  async function loadUsage() {
    setUsageLoading(true);
    try {
      const result = await fetchAiUsage();
      setUsage(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUsageLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(load, 160);
    const interval = setInterval(() => {
      if (!document.hidden) load({ silent: true });
    }, 5000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [activeCategory, query]);

  useEffect(() => {
    if (!showUsage) return undefined;
    const interval = setInterval(() => {
      if (!document.hidden) loadUsage();
    }, 5000);
    return () => clearInterval(interval);
  }, [showUsage]);

  async function handleCreateCategory() {
    const name = window.prompt("新分类名称");
    if (!name) return;
    await createCategory(name);
    await load();
  }

  async function handleSaveItem(id, payload) {
    const result = await updateItem(id, payload);
    setSelectedItem(result.item);
    await load();
  }

  async function handleDelete(item) {
    const ok = window.confirm(`删除「${item.name || "未命名灵感"}」？`);
    if (!ok) return;
    await deleteItem(item.id);
    setSelectedItem(null);
    await load();
  }

  async function handleReclassify(id) {
    const result = await reclassifyItem(id);
    setSelectedItem(result.item);
    await loadUsage();
    await load();
  }

  async function handleAdd(payload) {
    await saveItem(payload);
    if (showUsage) await loadUsage();
    await load();
  }

  return (
    <main className="vault-shell">
      <TopSearch
        query={query}
        setQuery={setQuery}
        onAdd={() => setShowAdd(true)}
        onCreateCategory={handleCreateCategory}
        onToggleSettings={() => setShowLayoutSettings((value) => !value)}
        onToggleUsage={() => {
          setShowUsage((value) => !value);
          if (!showUsage) loadUsage();
        }}
      />
      {error ? <div className="error-banner">{error}</div> : null}
      <div className="archive-layout">
        <SideIndex
          folders={folders}
          activeCategory={activeCategory}
          total={total}
          onSelect={(category) => {
            setActiveCategory(category);
            setQuery("");
          }}
        />
        <Gallery
          title={query.trim() ? `搜索：${query.trim()}` : activeTitle}
          items={visibleItems}
          loading={loading}
          onOpen={setSelectedItem}
          onDelete={handleDelete}
          layout={layout}
        />
      </div>
      {showLayoutSettings ? (
        <LayoutPanel layout={layout} setLayout={setLayout} onClose={() => setShowLayoutSettings(false)} />
      ) : null}
      {showUsage ? (
        <UsagePanel usage={usage} loading={usageLoading} onClose={() => setShowUsage(false)} />
      ) : null}
      {selectedItem ? (
        <DetailDrawer
          item={selectedItem}
          categories={categories}
          onClose={() => setSelectedItem(null)}
          onSave={handleSaveItem}
          onDelete={handleDelete}
          onReclassify={handleReclassify}
        />
      ) : null}
      {showAdd ? (
        <AddDialog categories={categories} onClose={() => setShowAdd(false)} onSave={handleAdd} />
      ) : null}
    </main>
  );
}
