import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getGalleryItem, loadGalleryItems } from "../../../lib/gallery";
import { SITE_COPY } from "../../../lib/site-copy";

export function generateStaticParams() {
  return loadGalleryItems().map((i) => ({ slug: i.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = getGalleryItem(decodeURIComponent(slug));
  return { title: item ? item.title : SITE_COPY.gallery.notFoundTitle };
}

export default async function GalleryDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  const slug = decodeURIComponent(rawSlug);
  const item = getGalleryItem(slug);
  if (!item) notFound();

  const gc = SITE_COPY.gallery;
  const all = loadGalleryItems();
  const idx = all.findIndex((i) => i.slug === item.slug);
  const prev = idx > 0 ? all[idx - 1] : null;
  const next = idx >= 0 && idx < all.length - 1 ? all[idx + 1] : null;

  return (
    <div className="container fade-in">
      <meta data-pagefind-meta="archive_type:gallery" />
      <meta data-pagefind-meta={`no:${item.no}`} />
      <meta data-pagefind-meta={`title:${item.title.replace(/"/g, "")}`} />

      <header className="dossier-head">
        <div className="eyebrow">// VISUAL ARCHIVE — {item.category}</div>
        {item.no ? <div className="dossier-no"><span className="suffix">{item.no}</span></div> : null}
        <div className="dossier-title-row">
          <h1>{item.title}</h1>
        </div>
      </header>

      <div className="gd-layout">
        <div>
          <figure className="gd-figure">
            <a href={item.image} target="_blank" rel="noreferrer" title={gc.viewOriginal}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.full} alt={item.caption || item.title} />
            </a>
          </figure>
          {item.caption ? (
            <section className="gd-caption-sec">
              <div className="sec-head"><span className="sec-name">{gc.captionTitle}</span><span className="sec-rule" aria-hidden="true" /></div>
              <p>{item.caption}</p>
            </section>
          ) : null}
          <div className="action-bar">
            <span className="ab-label">// ACTIONS</span>
            <Link href="/gallery/" className="btn">{gc.backToGallery}</Link>
            <Link href={`/gallery/?category=${encodeURIComponent(item.category)}`} className="btn">{item.category}</Link>
            {prev ? <Link href={`/gallery/${encodeURIComponent(prev.slug)}/`} className="btn">← {gc.prevItem}</Link> : null}
            {next ? <Link href={`/gallery/${encodeURIComponent(next.slug)}/`} className="btn">{gc.nextItem} →</Link> : null}
          </div>
        </div>

        <aside className="dossier-side">
          <div className="index-panel">
            <div className="ip-head">{gc.indexTitle}</div>
            {item.no ? (
              <div className="ip-row"><span className="ip-label">{gc.metaNo}</span><span className="ip-value mono">{item.no}</span></div>
            ) : null}
            <div className="ip-row"><span className="ip-label">{gc.metaCategory}</span><span className="ip-value">{item.category}</span></div>
            <div className="ip-row"><span className="ip-label">{gc.metaOrigin}</span><span className="ip-value">{item.originLabel}</span></div>
            {item.date ? <div className="ip-row"><span className="ip-label">{gc.metaDate}</span><span className="ip-value mono">{item.date}</span></div> : null}
            {item.tags.length ? (
              <div className="ip-row">
                <span className="ip-label">{gc.metaTags}</span>
                <span className="ip-value gd-tags">
                  {item.tags.map((t) => <Link key={t} className="tag-chip" href={`/gallery/?tag=${encodeURIComponent(t)}`}>{t}</Link>)}
                </span>
              </div>
            ) : null}
            <div className="ip-row">
              <span className="ip-label">{gc.metaRelated}</span>
              {item.related.length ? (
                <span className="ip-links">
                  {item.related.map((r) => (
                    <Link key={r.id} href={`/archives/${r.id}/`}>{r.archive_no} · {r.title}（{r.typeLabel}）</Link>
                  ))}
                </span>
              ) : (
                <span className="ip-value muted">{SITE_COPY.detail.indexRelatedEmpty}</span>
              )}
            </div>
          </div>
          <div className="gd-side-actions">
            <Link href={`/gallery/#${encodeURIComponent(item.slug)}`} className="btn btn-gold">{gc.inGalleryView}</Link>
            <a href={item.image} target="_blank" rel="noreferrer" className="btn">{gc.viewOriginal} ↗</a>
          </div>
        </aside>
      </div>
    </div>
  );
}
