"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GalleryItem } from "../lib/gallery";
import { SITE_COPY } from "../lib/site-copy";

const gc = SITE_COPY.gallery;

export default function GalleryBoard({ items, categories }: { items: GalleryItem[]; categories: string[] }) {
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const [archive, setArchive] = useState("");
  const [q, setQ] = useState("");
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [zoomDims, setZoomDims] = useState<{ w: number; h: number } | null>(null);
  const touchStartX = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const zoomAnchor = useRef<{ px: number; py: number }>({ px: 0.5, py: 0.5 });
  const zoomed = zoomDims !== null;

  const tags = useMemo(
    () => [...new Set(items.flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b, "zh")),
    [items]
  );

  const archiveOptions = useMemo(() => {
    const m = new Map<string, { id: string; label: string }>();
    for (const item of items) {
      for (const r of item.related) {
        if (!m.has(r.id)) m.set(r.id, { id: r.id, label: `${r.archive_no} · ${r.title}` });
      }
    }
    return [...m.values()].sort((a, b) => a.label.localeCompare(b.label, "zh"));
  }, [items]);

  const catCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) m.set(i.category, (m.get(i.category) || 0) + 1);
    return m;
  }, [items]);

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return items.filter((i) => {
      if (category && i.category !== category) return false;
      if (tag && !i.tags.includes(tag)) return false;
      if (archive && !i.related.some((r) => r.id === archive)) return false;
      if (kw) {
        const hay = [
          i.no,
          i.title,
          i.caption,
          i.category,
          ...i.tags,
          ...i.related.map((r) => `${r.title} ${r.archive_no}`),
        ].join(" ").toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [items, category, tag, archive, q]);

  const openItem = openSlug ? items.find((i) => i.slug === openSlug) || null : null;
  const navList = openItem && filtered.some((i) => i.slug === openItem.slug) ? filtered : items;
  const openIdx = openItem ? navList.findIndex((i) => i.slug === openItem.slug) : -1;

  useEffect(() => {
    const applyLocation = () => {
      const params = new URLSearchParams(window.location.search);
      setCategory(params.get("category") || "");
      setTag(params.get("tag") || "");
      setArchive(params.get("archive") || "");
      setQ(params.get("q") || "");
      const hash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      setOpenSlug(hash && items.some((i) => i.slug === hash) ? hash : null);
    };
    applyLocation();
    window.addEventListener("hashchange", applyLocation);
    window.addEventListener("popstate", applyLocation);
    return () => {
      window.removeEventListener("hashchange", applyLocation);
      window.removeEventListener("popstate", applyLocation);
    };
  }, [items]);

  function syncUrl(mutate: (u: URL) => void) {
    const u = new URL(window.location.href);
    mutate(u);
    window.history.replaceState(null, "", u.pathname + u.search + u.hash);
  }

  function updateFilter(key: "category" | "tag" | "archive" | "q", value: string) {
    if (key === "category") setCategory(value);
    if (key === "tag") setTag(value);
    if (key === "archive") setArchive(value);
    if (key === "q") setQ(value);
    syncUrl((u) => {
      if (value) u.searchParams.set(key, value);
      else u.searchParams.delete(key);
    });
  }

  function clearFilters() {
    setCategory("");
    setTag("");
    setArchive("");
    setQ("");
    syncUrl((u) => {
      ["category", "tag", "archive", "q"].forEach((k) => u.searchParams.delete(k));
    });
  }

  function resetZoom() {
    zoomAnchor.current = { px: 0.5, py: 0.5 };
    setZoomDims(null);
  }

  function openLightbox(slug: string) {
    resetZoom();
    setOpenSlug(slug);
    syncUrl((u) => { u.hash = `#${encodeURIComponent(slug)}`; });
  }

  function closeLightbox() {
    resetZoom();
    setOpenSlug(null);
    syncUrl((u) => { u.hash = ""; });
  }

  function stepLightbox(delta: number) {
    if (openIdx < 0 || !navList.length) return;
    const next = navList[(openIdx + delta + navList.length) % navList.length];
    resetZoom();
    setOpenSlug(next.slug);
    syncUrl((u) => { u.hash = `#${encodeURIComponent(next.slug)}`; });
  }

  function toggleZoom(e?: React.MouseEvent<HTMLImageElement>) {
    if (zoomDims) {
      resetZoom();
      const st = stageRef.current;
      if (st) { st.scrollLeft = 0; st.scrollTop = 0; }
      return;
    }
    const img = e?.currentTarget || stageRef.current?.querySelector("img");
    if (!img) return;
    const r = img.getBoundingClientRect();
    let px = 0.5;
    let py = 0.5;
    if (e && (e.clientX !== 0 || e.clientY !== 0)) {
      px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    }
    zoomAnchor.current = { px, py };
    setZoomDims({ w: Math.max(1, Math.round(r.width * 2)), h: Math.max(1, Math.round(r.height * 2)) });
  }

  useEffect(() => {
    if (!zoomDims || !stageRef.current) return;
    const st = stageRef.current;
    const a = zoomAnchor.current;
    st.scrollLeft = Math.max(0, a.px * zoomDims.w - st.clientWidth / 2);
    st.scrollTop = Math.max(0, a.py * zoomDims.h - st.clientHeight / 2);
  }, [zoomDims]);

  useEffect(() => {
    if (zoomDims) return;
    const st = stageRef.current;
    if (st) { st.scrollLeft = 0; st.scrollTop = 0; }
  }, [openItem?.slug, zoomDims]);

  useEffect(() => {
    if (!openItem) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); closeLightbox(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepLightbox(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); stepLightbox(-1); }
    };
    window.addEventListener("keydown", onKey);
    const neighbors = [navList[(openIdx + 1) % navList.length], navList[(openIdx - 1 + navList.length) % navList.length]];
    for (const n of neighbors) {
      if (n) { const img = new window.Image(); img.src = n.full; }
    }
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openItem?.slug, openIdx, navList.length]);

  const hasFilter = !!(category || tag || archive || q.trim());

  const lightbox = openItem && typeof document !== "undefined" ? createPortal(
    <div className="lightbox gbc-lightbox" role="dialog" aria-modal="true" aria-label={openItem.title} onClick={closeLightbox}>
      <button type="button" className="lb-close" aria-label={gc.lightboxClose} onClick={(e) => { e.stopPropagation(); closeLightbox(); }}>×</button>
      {navList.length > 1 ? (
        <>
          <button type="button" className="lb-nav lb-prev" aria-label={gc.lightboxPrev} onClick={(e) => { e.stopPropagation(); stepLightbox(-1); }}>‹</button>
          <button type="button" className="lb-nav lb-next" aria-label={gc.lightboxNext} onClick={(e) => { e.stopPropagation(); stepLightbox(1); }}>›</button>
        </>
      ) : null}
      <div
        ref={stageRef}
        className={`gbc-lb-stage${zoomed ? " is-zoomed" : ""}`}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => { touchStartX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const endX = e.changedTouches[0]?.clientX ?? null;
          if (!zoomed && touchStartX.current != null && endX != null && Math.abs(endX - touchStartX.current) > 55) {
            stepLightbox(endX < touchStartX.current ? 1 : -1);
          }
          touchStartX.current = null;
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={openItem.full}
          alt={openItem.caption || openItem.title}
          style={zoomDims ? { width: zoomDims.w, height: zoomDims.h, maxWidth: "none", maxHeight: "none" } : undefined}
          onClick={toggleZoom}
          draggable={false}
          title={zoomed ? gc.zoomOut : gc.zoomIn}
        />
      </div>
      <div className="gbc-lb-panel" onClick={(e) => e.stopPropagation()}>
        <div className="gbc-lb-head">
          <span className="mono gbc-lb-count">{openIdx + 1} / {navList.length}</span>
          <span className="gbc-cat-inline">{openItem.category}</span>
          <strong>{openItem.title}</strong>
        </div>
        {openItem.caption && openItem.caption !== openItem.title ? <p className="gbc-lb-cap">{openItem.caption}</p> : null}
        {openItem.related.length ? (
          <div className="gbc-lb-rels">
            <span className="gbc-rel-label">{gc.relatedLabel}</span>
            {openItem.related.map((r) => (
              <Link key={r.id} href={`/archives/${r.id}/`} className="gbc-rel">{r.title}</Link>
            ))}
          </div>
        ) : null}
        <div className="gbc-lb-actions">
          <button type="button" className="gbc-zoom-btn" onClick={() => toggleZoom()}>{zoomed ? gc.zoomOut : gc.zoomIn}</button>
          <Link href={`/gallery/${encodeURIComponent(openItem.slug)}/`}>{gc.detailLink} →</Link>
          <a href={openItem.image} target="_blank" rel="noreferrer">{gc.viewOriginal} ↗</a>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <div className="gal-board">
      <div className="tabs gal-cat-tabs" role="tablist" aria-label={gc.title}>
        <button type="button" className={`tab${!category ? " active" : ""}`} onClick={() => updateFilter("category", "")}>
          {gc.tabAll} ({items.length})
        </button>
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            className={`tab${category === c ? " active" : ""}`}
            onClick={() => updateFilter("category", category === c ? "" : c)}
          >
            {c} ({catCounts.get(c) || 0})
          </button>
        ))}
      </div>

      <div className="gbc-filters" data-pagefind-ignore>
        <input
          type="search"
          className="gbc-input"
          value={q}
          onChange={(e) => updateFilter("q", e.target.value)}
          placeholder={gc.searchPlaceholder}
          aria-label={gc.searchPlaceholder}
        />
        <select className="gbc-select" value={tag} onChange={(e) => updateFilter("tag", e.target.value)} aria-label={gc.filterTagAll}>
          <option value="">{gc.filterTagAll}</option>
          {tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select className="gbc-select gbc-select-wide" value={archive} onChange={(e) => updateFilter("archive", e.target.value)} aria-label={gc.filterArchiveAll}>
          <option value="">{gc.filterArchiveAll}</option>
          {archiveOptions.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
        {hasFilter ? (
          <button type="button" className="btn gbc-clear" onClick={clearFilters}>{gc.filterClear}</button>
        ) : null}
        <span className="gbc-count mono">{gc.count(filtered.length, items.length)}</span>
      </div>

      {filtered.length ? (
        <div className="gal-board-grid">
          {filtered.map((item) => (
            <article key={item.slug} id={item.slug} className="gbc-card">
              <button type="button" className="gbc-media" onClick={() => openLightbox(item.slug)} aria-label={`${gc.title}：${item.title}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.thumb} alt={item.caption || item.title} width={item.width} height={item.height} loading="lazy" decoding="async" />
                <span className="gbc-cat">{item.category}</span>
              </button>
              <div className="gbc-body">
                <div className="gbc-no mono">{item.no ? `${item.no} · ` : ""}{item.originLabel}</div>
                <h3 className="gbc-title"><Link href={`/gallery/${encodeURIComponent(item.slug)}/`}>{item.title}</Link></h3>
                {item.caption && item.caption !== item.title ? <p className="gbc-cap">{item.caption}</p> : null}
                {item.related.length ? (
                  <div className="gbc-rels">
                    <span className="gbc-rel-label">{gc.relatedLabel}</span>
                    {item.related.map((r) => (
                      <Link key={r.id} className="gbc-rel" href={`/archives/${r.id}/`} title={`${r.typeLabel} · ${r.archive_no}`}>
                        {r.title}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="muted gal-empty">{gc.empty}</p>
      )}

      {lightbox}
    </div>
  );
}
