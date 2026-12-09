import { useEffect, useRef, useState } from 'react';
import type { Page } from '../../models/types';
import { useLibraryStore } from '../../store/useLibraryStore';
import { getCachedImage, loadImageCached } from '../../utils/imageCache';
import { renderPageThumbnailDataUrl } from '../../utils/pageThumbnail';

interface Props {
  page: Page;
  index: number;
  isActive: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
}

/** Coalesces bursts of edits (e.g. typing in a textbox) into one redraw. */
const DEBOUNCE_MS = 250;

/**
 * A single page navigation thumbnail showing the page's *actual* content
 * (photos, text, shapes), not just a flat colour swatch and a number.
 *
 * The preview is regenerated only when `page` itself gets a new object
 * reference — thanks to the project store's structural sharing, that only
 * happens when *this specific page* was edited, so editing one page never
 * triggers redraw work for the other 7-47 thumbnails.
 */
export default function PageThumbnail({
  page,
  index,
  isActive,
  canDelete,
  onSelect,
  onDuplicate,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
}: Props) {
  const images = useLibraryStore((s) => s.images);
  const [dataUrl, setDataUrl] = useState<string | undefined>();
  const assetUrlByIdRef = useRef(new Map<string, string>());
  useEffect(() => {
    assetUrlByIdRef.current = new Map(images.map((i) => [i.asset.id, i.objectUrl]));
  }, [images]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        const assetIds = [
          ...new Set(
            page.elements
              .filter((e) => e.type === 'image' && e.assetId)
              .map((e) => (e.type === 'image' ? e.assetId : '')),
          ),
        ];
        await Promise.all(
          assetIds.map((id) => {
            if (getCachedImage(id)) return Promise.resolve();
            const url = assetUrlByIdRef.current.get(id);
            return url ? loadImageCached(id, url).catch(() => undefined) : Promise.resolve();
          }),
        );
        if (cancelled) return;
        const url = renderPageThumbnailDataUrl(page, (id) => getCachedImage(id), 112);
        if (!cancelled && url) setDataUrl(url);
      })();
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [page]);

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={onSelect}
      className={`group relative shrink-0 w-14 h-[79px] border cursor-pointer overflow-hidden transition ${
        isActive ? 'border-risograph-pink ring-1 ring-risograph-pink' : 'border-panel-border hover:border-muted'
      }`}
      style={{ backgroundColor: page.background.color }}
      title={`Go to page ${index + 1}`}
    >
      {dataUrl && (
        <img src={dataUrl} alt="" draggable={false} className="w-full h-full object-cover pointer-events-none" />
      )}
      <span className="absolute top-0.5 left-0.5 font-mono-plex text-[8px] text-ink/80 bg-paper/80 px-1 leading-tight pointer-events-none">
        {index + 1}
      </span>
      <div className="absolute -bottom-5 left-0 right-0 flex justify-center gap-1 opacity-0 group-hover:opacity-100">
        <button
          title="Duplicate page"
          onClick={(e) => {
            e.stopPropagation();
            onDuplicate();
          }}
          className="text-[8px] font-mono-plex text-muted hover:text-paper"
        >
          dup
        </button>
        {canDelete && (
          <button
            title="Delete page"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="text-[8px] font-mono-plex text-muted hover:text-risograph-pink"
          >
            del
          </button>
        )}
      </div>
    </div>
  );
}
