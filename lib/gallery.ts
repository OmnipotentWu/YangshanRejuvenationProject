// 画廊数据层：content/gallery/*.md 收录图档 + 自动汇总档案头像/画廊/徽标/正文插图 → 统一图库索引
// 关联档案在构建期反查（与编年史 chroniclesForArchive 同思路），不双写、不会失同步
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import matter from "gray-matter";
import { ASSET_BASE, asset } from "./assets";
import { includeDrafts, visibleArchives } from "./content";
import { parseMeta } from "./queries";
import { fmtDate } from "./format";
import { TYPE_META } from "./types";

export const GALLERY_CATEGORIES = ["人物肖像", "谬误观测", "势力徽标", "场景设定", "其他"] as const;

export interface GalleryArchiveRef {
  id: string;
  archive_no: string;
  title: string;
  typeLabel: string;
}

export interface GalleryItem {
  slug: string;
  no: string;
  title: string;
  image: string; // 原图 URL（已含 basePath）
  thumb: string; // 缩略图 URL（已含 basePath，卡片用）
  full: string; // 预览图 URL（已含 basePath，灯箱/详情页用）
  width: number; // 缩略图像素宽
  height: number; // 缩略图像素高
  caption: string;
  category: string;
  tags: string[];
  date: string;
  originLabel: string;
  curated: boolean; // 是否在「画廊图档」集合中单独收录
  related: GalleryArchiveRef[];
}

interface MediaEntry {
  thumb: string;
  full: string;
  width: number;
  height: number;
}

let cache: GalleryItem[] | null = null;

function normalizeLocalSrc(src: string): string | null {
  if (!src || typeof src !== "string") return null;
  if (/^(https?:)?\/\//.test(src) || src.startsWith("data:")) return null;
  let p = src.split(/[?#]/)[0].trim();
  try { p = decodeURIComponent(p); } catch {}
  if (ASSET_BASE && (p === ASSET_BASE || p.startsWith(ASSET_BASE + "/"))) p = p.slice(ASSET_BASE.length);
  if (!p.startsWith("/uploads/") && !p.startsWith("/logos/")) return null;
  return p;
}

function localFileExists(norm: string): boolean {
  const abs = path.join(process.cwd(), "public", norm);
  try { return fs.existsSync(abs) && fs.statSync(abs).isFile(); } catch { return false; }
}

function loadMediaManifest(): Record<string, MediaEntry> {
  try {
    const file = path.join(process.cwd(), "public", "gallery-media", "manifest.json");
    return JSON.parse(fs.readFileSync(file, "utf-8")).items || {};
  } catch {
    return {};
  }
}

function mediaFor(src: string, manifest: Record<string, MediaEntry>) {
  if (/^(https?:)?\/\//.test(src)) {
    return { image: src, thumb: src, full: src, width: 4, height: 3 };
  }
  const norm = normalizeLocalSrc(src) || src;
  const m = manifest[norm];
  return {
    image: asset(src),
    thumb: asset(m?.thumb || norm),
    full: asset(m?.full || norm),
    width: m?.width || 4,
    height: m?.height || 3,
  };
}

function toDateStr(v: unknown): string {
  if (!v) return "";
  if (v instanceof Date && !isNaN(v.getTime())) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  const f = fmtDate(String(v));
  return f === "--" ? "" : f;
}

function extractRelatedIds(raw: unknown): string[] {
  const out: string[] = [];
  const pushVal = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(pushVal);
    else if (typeof v === "string" || typeof v === "number") {
      String(v).split(",").map((s) => s.trim()).filter(Boolean).forEach((s) => out.push(s));
    }
  };
  if (Array.isArray(raw)) pushVal(raw);
  else if (raw && typeof raw === "object") Object.values(raw as Record<string, unknown>).forEach(pushVal);
  return [...new Set(out)];
}

const IMG_URL_RE = /(?:\/[A-Za-z0-9_.-]+)?\/(?:uploads|logos)\/[^\s)"'\]>]+/g;

export function loadGalleryItems(): GalleryItem[] {
  if (cache) return cache;
  const manifest = loadMediaManifest();
  const archives = visibleArchives();
  const archiveMap = new Map(archives.map((a) => [a.id, a]));

  const resolveRelated = (ids: string[]): GalleryArchiveRef[] =>
    [...new Set(ids)]
      .map((id) => archiveMap.get(id))
      .filter((a): a is NonNullable<typeof a> => !!a)
      .map((a) => ({ id: a.id, archive_no: a.archive_no, title: a.title, typeLabel: TYPE_META[a.type].label }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const usedSlugs = new Set<string>();
  const uniqueSlug = (base: string) => {
    let s = base || "item";
    let i = 2;
    while (usedSlugs.has(s)) s = `${base}-${i++}`;
    usedSlugs.add(s);
    return s;
  };

  const explicitItems: GalleryItem[] = [];
  const explicitSrcs = new Set<string>();
  const galleryDir = path.join(process.cwd(), "content", "gallery");
  if (fs.existsSync(galleryDir)) {
    for (const file of fs.readdirSync(galleryDir).filter((f) => f.endsWith(".md")).sort()) {
      const raw = fs.readFileSync(path.join(galleryDir, file), "utf-8");
      const { data } = matter(raw);
      if (data.draft && !includeDrafts()) continue;
      const src = String(data.image || "").trim();
      if (!src) continue;
      const norm = normalizeLocalSrc(src);
      if (norm && !localFileExists(norm)) {
        console.warn(`[gallery] 图档图片不存在，已跳过：${file} -> ${src}`);
        continue;
      }
      if (norm) explicitSrcs.add(norm);
      const slug = uniqueSlug(file.replace(/\.md$/, ""));
      const caption = String(data.caption || "");
      explicitItems.push({
        slug,
        no: String(data.no || ""),
        title: String(data.title || caption || data.no || slug),
        ...mediaFor(src, manifest),
        caption,
        category: String(data.category || "其他"),
        tags: Array.isArray(data.tags) ? data.tags.map(String).filter(Boolean) : [],
        date: toDateStr(data.date),
        originLabel: "画廊收录",
        curated: true,
        related: resolveRelated(extractRelatedIds(data.related)),
      });
    }
  }

  interface AutoAcc {
    src: string;
    caption: string;
    category: string;
    originLabel: string;
    date: string;
    relatedIds: Set<string>;
    tagSet: Set<string>;
  }
  const autoMap = new Map<string, AutoAcc>();

  const addAuto = (srcRaw: unknown, info: { caption?: string; category: string; originLabel: string; date?: string }, archiveId: string, tags: string[]) => {
    if (typeof srcRaw !== "string" || !srcRaw.trim()) return;
    const norm = normalizeLocalSrc(srcRaw.trim());
    if (!norm || explicitSrcs.has(norm) || !localFileExists(norm)) return;
    const existing = autoMap.get(norm);
    if (existing) {
      if (!existing.caption && info.caption) existing.caption = info.caption;
      existing.relatedIds.add(archiveId);
      info.date && (!existing.date || info.date < existing.date) && (existing.date = info.date);
      tags.forEach((t) => existing.tagSet.add(t));
    } else {
      autoMap.set(norm, {
        src: srcRaw.trim(),
        caption: info.caption || "",
        category: info.category,
        originLabel: info.originLabel,
        date: toDateStr(info.date),
        relatedIds: new Set([archiveId]),
        tagSet: new Set(tags),
      });
    }
  };

  for (const a of archives) {
    const meta = parseMeta(a);
    const tags = (a.tags || []).map((t) => t.name).filter(Boolean);
    const date = a.updated_at || "";

    if (a.type === "person") {
      if (meta.avatar) addAuto(meta.avatar, { category: "人物肖像", originLabel: "个体头像", date }, a.id, tags);
      for (const g of meta.gallery || []) {
        const src = (g as any).src || (g as any).image || "";
        addAuto(src, { caption: (g as any).caption || "", category: "人物肖像", originLabel: "个体画廊", date }, a.id, tags);
      }
    }
    if (a.type === "faction" && a.logo_path) {
      addAuto(a.logo_path, { category: "势力徽标", originLabel: "势力徽标", date }, a.id, tags);
    }

    const textFields = Object.values(meta).filter((v) => typeof v === "string").join("\n");
    const bodyCat = a.type === "anomaly" ? "谬误观测" : a.type === "faction" ? "势力徽标" : "场景设定";
    const bodySrc = `${textFields}\n${a.body_md || ""}`;
    const bodyMatches = [...new Set(Array.from(bodySrc.matchAll(IMG_URL_RE), (m) => m[0]))];
    for (const m of bodyMatches) {
      addAuto(m, { category: bodyCat, originLabel: `${TYPE_META[a.type].label}插图`, date }, a.id, tags);
    }
  }

  const autoItems: GalleryItem[] = [];
  for (const [norm, acc] of [...autoMap.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const related = resolveRelated([...acc.relatedIds]);
    if (!related.length) continue;
    const first = related[0];
    autoItems.push({
      slug: uniqueSlug(`auto-${crypto.createHash("sha1").update(norm).digest("hex").slice(0, 10)}`),
      no: first.archive_no,
      title: acc.caption || first.title,
      ...mediaFor(acc.src, manifest),
      caption: acc.caption,
      category: acc.category,
      tags: [...acc.tagSet].sort(),
      date: acc.date,
      originLabel: acc.originLabel,
      curated: false,
      related,
    });
  }

  cache = [...explicitItems, ...autoItems].sort((a, b) => {
    if (a.curated !== b.curated) return a.curated ? -1 : 1;
    return (a.no || "").localeCompare(b.no || "", "en") || a.slug.localeCompare(b.slug, "en");
  });
  return cache;
}

export function galleryCategories(): string[] {
  const items = loadGalleryItems();
  const extra = [...new Set(items.map((i) => i.category).filter(Boolean))].filter(
    (c) => !(GALLERY_CATEGORIES as readonly string[]).includes(c)
  );
  return [...GALLERY_CATEGORIES, ...extra];
}

export function getGalleryItem(slug: string): GalleryItem | undefined {
  return loadGalleryItems().find((i) => i.slug === slug);
}

export function galleryForArchive(archiveId: string): GalleryItem[] {
  return loadGalleryItems().filter((i) => i.related.some((r) => r.id === archiveId));
}
