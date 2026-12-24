import type { Metadata } from "next";
import { galleryCategories, loadGalleryItems } from "../../lib/gallery";
import { SITE_COPY } from "../../lib/site-copy";
import GalleryBoard from "../../components/GalleryBoard";

export const metadata: Metadata = {
  title: SITE_COPY.gallery.title,
  description: "仰山档案画廊：图档索引与视觉资料库，按分类、标签与关联档案检索图档。",
};

export default function GalleryPage() {
  const items = loadGalleryItems();
  const categories = galleryCategories().filter((c) => items.some((i) => i.category === c));
  const gc = SITE_COPY.gallery;

  return (
    <div className="container fade-in">
      <header className="page-head">
        <div className="eyebrow">{gc.eyebrow}</div>
        <h1>{gc.title}</h1>
        <div className="ph-count">{items.length} IMAGES // INDEXED</div>
      </header>
      <p className="chron-intro">{gc.intro}</p>
      <GalleryBoard items={items} categories={categories} />
    </div>
  );
}
