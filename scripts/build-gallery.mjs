// 画廊图片优化：扫描内容中引用的本地图片，生成 WebP 缩略图与灯箱预览图
// 原图保留在 public/uploads 仅用于主动查看/下载；衍生图输出到 public/gallery-media（不入 Git）
// 由 predev / prebuild 自动调用；按 源路径+文件大小 哈希缓存，内容未变则跳过压缩
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import matter from "gray-matter";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const CONTENT_DIR = path.join(ROOT, "content");
const OUT_DIR = path.join(PUBLIC_DIR, "gallery-media");
const MANIFEST_FILE = path.join(OUT_DIR, "manifest.json");

const cfgText = fs.readFileSync(path.join(ROOT, "next.config.ts"), "utf-8");
const BASE_PATH = (cfgText.match(/basePath\s*=\s*"([^"]*)"/)?.[1] || "").replace(/\/+$/, "");

fs.mkdirSync(OUT_DIR, { recursive: true });

function normalizeLocalSrc(src) {
  if (!src || typeof src !== "string") return null;
  if (/^(https?:)?\/\//.test(src) || src.startsWith("data:")) return null;
  let p = src.split(/[?#]/)[0].trim();
  try { p = decodeURIComponent(p); } catch {}
  if (BASE_PATH && (p === BASE_PATH || p.startsWith(BASE_PATH + "/"))) p = p.slice(BASE_PATH.length);
  if (!p.startsWith("/uploads/") && !p.startsWith("/logos/")) return null;
  return p;
}

function listMarkdown(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...listMarkdown(full));
    else if (name.endsWith(".md")) out.push(full);
  }
  return out;
}

const srcSet = new Set();
const URL_RE = /(?:\/[A-Za-z0-9_.-]+)?\/(?:uploads|logos)\/[^\s)"'\]>]+/g;

for (const file of listMarkdown(CONTENT_DIR)) {
  const raw = fs.readFileSync(file, "utf-8");
  for (const m of raw.matchAll(URL_RE)) {
    const norm = normalizeLocalSrc(m[0]);
    if (norm) srcSet.add(norm);
  }
}

for (const file of listMarkdown(path.join(CONTENT_DIR, "gallery"))) {
  const { data } = matter(fs.readFileSync(file, "utf-8"));
  const norm = normalizeLocalSrc(data.image);
  if (norm) srcSet.add(norm);
}

const sortedSrcs = [...srcSet].sort();

let oldItems = {};
try {
  oldItems = JSON.parse(fs.readFileSync(MANIFEST_FILE, "utf-8")).items || {};
} catch {}

function safeExisting(abs) {
  try { return fs.existsSync(abs) && fs.statSync(abs).isFile(); } catch { return false; }
}

async function processOne(src) {
  const abs = path.join(PUBLIC_DIR, src);
  if (!safeExisting(abs)) {
    console.warn(`[gallery-media] 跳过不存在的图片：${src}`);
    return null;
  }
  const stat = fs.statSync(abs);
  const hash = crypto.createHash("sha1").update(`${src}:${stat.size}`).digest("hex").slice(0, 16);

  const old = oldItems[src];
  if (old && old.hash === hash) {
    const thumbOk = old.thumb.startsWith("/gallery-media/") ? safeExisting(path.join(PUBLIC_DIR, old.thumb)) : true;
    const fullOk = old.full.startsWith("/gallery-media/") ? safeExisting(path.join(PUBLIC_DIR, old.full)) : true;
    if (thumbOk && fullOk) return [src, old];
  }

  try {
    const meta = await sharp(abs).metadata();
    if (!meta.width || !meta.height) throw new Error("无法读取图片尺寸");

    if (src.toLowerCase().endsWith(".webp") && stat.size <= 150 * 1024) {
      return [src, {
        hash,
        thumb: src,
        full: src,
        width: meta.width,
        height: meta.height,
      }];
    }

    const thumbName = `${hash}-t.webp`;
    const fullName = `${hash}-f.webp`;
    const thumbInfo = await sharp(abs)
      .rotate()
      .resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78, effort: 4 })
      .toFile(path.join(OUT_DIR, thumbName));
    await sharp(abs)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toFile(path.join(OUT_DIR, fullName));

    return [src, {
      hash,
      thumb: `/gallery-media/${thumbName}`,
      full: `/gallery-media/${fullName}`,
      width: thumbInfo.width,
      height: thumbInfo.height,
    }];
  } catch (err) {
    console.warn(`[gallery-media] 处理失败 ${src}：${err.message}`);
    return null;
  }
}

const items = {};
let built = 0;
const queue = [...sortedSrcs];
const workers = Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const next = queue.shift();
    const before = oldItems[next]?.hash;
    const res = await processOne(next);
    if (res) {
      items[res[0]] = res[1];
      if (before !== res[1].hash) built++;
    }
  }
});
await Promise.all(workers);

const keepFiles = new Set(["manifest.json"]);
for (const entry of Object.values(items)) {
  for (const p of [entry.thumb, entry.full]) {
    if (p.startsWith("/gallery-media/")) keepFiles.add(path.basename(p));
  }
}
for (const name of fs.readdirSync(OUT_DIR)) {
  if (!keepFiles.has(name)) {
    fs.rmSync(path.join(OUT_DIR, name), { force: true });
  }
}

const sortedItems = {};
for (const k of Object.keys(items).sort()) sortedItems[k] = items[k];
fs.writeFileSync(MANIFEST_FILE, JSON.stringify({ items: sortedItems }, null, 2) + "\n");
console.log(`[gallery-media] 索引 ${Object.keys(sortedItems).length} 张图片（新压缩 ${built} 张），basePath=${BASE_PATH || "(无)"}`);
