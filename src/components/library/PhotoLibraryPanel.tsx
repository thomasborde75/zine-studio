import { useEffect, useRef, useState } from 'react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useProjectStore } from '../../store/useProjectStore';
import { A5_HEIGHT_MM, A5_WIDTH_MM, defaultEffects } from '../../models/types';
import { nanoid } from 'nanoid';

const DEFAULT_PLACEMENT_MAX_MM = 100;

export default function PhotoLibraryPanel() {
  const {
    images,
    loading,
    importing,
    loadAll,
    importFiles,
    removeImage,
    markUsed,
    searchQuery,
    setSearchQuery,
  } = useLibraryStore();
  const project = useProjectStore((s) => s.project);
  const currentPageIndex = useProjectStore((s) => s.currentPageIndex);
  const addElement = useProjectStore((s) => s.addElement);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filtered = images.filter((i) =>
    i.asset.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );
  const recent = [...images]
    .sort((a, b) => b.asset.lastUsedAt - a.asset.lastUsedAt)
    .slice(0, 6);

  async function handleFiles(fileList: FileList | File[]) {
    await importFiles(Array.from(fileList));
  }

  function dropOnLibraryPage(assetId: string) {
    const page = project?.pages[currentPageIndex];
    if (!page) return;
    markUsed(assetId);

    // Size the initial frame to match the photo's own aspect ratio (up to
    // a sensible default max) rather than always dropping a fixed square —
    // in FIT/contain mode (the default), a frame that already matches the
    // photo shows it with zero letterboxing from the start.
    const asset = images.find((i) => i.asset.id === assetId)?.asset;
    let width = DEFAULT_PLACEMENT_MAX_MM;
    let height = DEFAULT_PLACEMENT_MAX_MM;
    if (asset && asset.width > 0 && asset.height > 0) {
      const aspect = asset.width / asset.height;
      if (aspect >= 1) {
        width = DEFAULT_PLACEMENT_MAX_MM;
        height = DEFAULT_PLACEMENT_MAX_MM / aspect;
      } else {
        height = DEFAULT_PLACEMENT_MAX_MM;
        width = DEFAULT_PLACEMENT_MAX_MM * aspect;
      }
      // Clamp to the page so a very wide/tall photo doesn't overflow it.
      width = Math.min(width, A5_WIDTH_MM - 10);
      height = Math.min(height, A5_HEIGHT_MM - 10);
    }

    addElement(page.id, {
      id: nanoid(),
      type: 'image',
      assetId,
      x: 20,
      y: 20,
      width,
      height,
      rotation: 0,
      zIndex: page.elements.length,
      fitMode: 'contain',
      cropX: 0,
      cropY: 0,
      cropWidth: 1,
      cropHeight: 1,
      effects: defaultEffects(),
    });
  }

  return (
    <div className="h-full flex flex-col bg-panel border-r border-panel-border">
      <div className="px-4 pt-4 pb-3 border-b border-panel-border">
        <h2 className="font-display-archivo text-xs uppercase tracking-widest text-risograph-pink mb-3">
          Library
        </h2>
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search photos…"
          className="w-full bg-ink border border-panel-border text-xs font-mono-plex px-2 py-1.5 text-paper placeholder:text-muted focus:outline-none focus:border-risograph-pink"
        />
      </div>

      <div
        className={`mx-4 mt-3 border border-dashed p-4 text-center text-[10px] font-mono-plex uppercase tracking-wide transition ${
          isDragOver ? 'border-risograph-pink text-risograph-pink' : 'border-panel-border text-muted'
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files.length) void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
      >
        Drop images or click to import
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {recent.length > 0 && !searchQuery && (
        <div className="px-4 mt-4">
          <p className="text-[10px] font-mono-plex uppercase tracking-wide text-muted mb-2">
            Recently used
          </p>
          <div className="flex gap-2 overflow-x-auto scrollbar-thin pb-1">
            {recent.map((img) => (
              <button
                key={img.asset.id}
                title={img.asset.name}
                onClick={() => dropOnLibraryPage(img.asset.id)}
                className="w-12 h-12 shrink-0 border border-panel-border overflow-hidden"
              >
                <img
                  src={img.thumbnailUrl}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                  alt=""
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {importing && (
        <p className="px-4 mt-2 text-[10px] font-mono-plex text-muted">
          Importing {importing.done}/{importing.total}…
        </p>
      )}

      <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-4">
        {loading && <p className="text-xs text-muted font-mono-plex">Loading…</p>}
        {!loading && filtered.length === 0 && (
          <p className="text-xs text-muted font-mono-plex">No photos yet.</p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {filtered.map((img) => (
            <div
              key={img.asset.id}
              className="group relative border border-panel-border bg-ink aspect-square cursor-pointer"
              onClick={() => dropOnLibraryPage(img.asset.id)}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/asset-id', img.asset.id)}
              title={`${img.asset.name} — click to add to current page`}
            >
              <img
                src={img.thumbnailUrl}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
                alt={img.asset.name}
              />
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void removeImage(img.asset.id);
                }}
                className="absolute top-1 right-1 bg-ink/80 text-[9px] px-1 opacity-0 group-hover:opacity-100 hover:text-risograph-pink"
              >
                ✕
              </button>
              <p className="absolute bottom-0 inset-x-0 bg-ink/70 text-[8px] font-mono-plex px-1 truncate">
                {img.asset.name}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
