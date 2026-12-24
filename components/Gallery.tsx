"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { asset } from "../lib/assets";
import { SITE_COPY } from "../lib/site-copy";

export default function Gallery({ items }: { items: { src: string; caption?: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (open === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      else if (e.key === "ArrowRight") setOpen((i) => (i === null || i >= items.length - 1 ? i : i + 1));
      else if (e.key === "ArrowLeft") setOpen((i) => (i === null || i <= 0 ? i : i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open !== null, items.length]);

  if (!items.length) return null;
  return (
    <>
      <h2 className="sp-title" style={{ marginTop: 34 }}>{SITE_COPY.detail.galleryTitle}</h2>
      <div className="gallery-grid">
        {items.map((g, i) => (
          <figure key={g.src} className="gal-card" onClick={() => setOpen(i)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={asset(g.src)} alt={g.caption || "图档"} loading="lazy" decoding="async" />
            {g.caption ? <figcaption>{g.caption}</figcaption> : null}
          </figure>
        ))}
      </div>
      {open !== null && items[open] && typeof document !== "undefined" ? createPortal(
        <div className="lightbox" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <button type="button" className="lb-close" aria-label="关闭" onClick={(e) => { e.stopPropagation(); setOpen(null); }}>×</button>
          {open > 0 ? (
            <button type="button" className="lb-nav lb-prev" aria-label="上一张" onClick={(e) => { e.stopPropagation(); setOpen(open - 1); }}>‹</button>
          ) : null}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset(items[open].src)} alt={items[open].caption || "图档"} onClick={(e) => e.stopPropagation()} />
          {items[open].caption ? <div className="lb-caption">{items[open].caption}</div> : null}
          {open < items.length - 1 ? (
            <button type="button" className="lb-nav lb-next" aria-label="下一张" onClick={(e) => { e.stopPropagation(); setOpen(open + 1); }}>›</button>
          ) : null}
        </div>,
        document.body
      ) : null}
    </>
  );
}
