import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useProjectStore } from '../../store/useProjectStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { generateReadingPdf } from '../../pdf/readingPdf';
import { generatePrintPdf } from '../../pdf/printPdf';
import { exportProjectToZip } from '../../utils/projectPackage';
import { loadImageCached } from '../../utils/imageCache';
import { saveAs } from 'file-saver';
import type { ImageElement } from '../../models/types';

/**
 * Safety net around the whole export pipeline (most notably font
 * embedding, which fetches from Google Fonts over the network): without
 * this, a single stalled `fetch()` with no response could hang the
 * export promise forever, permanently disabling *both* export buttons
 * since the `finally` block that resets `exporting` never gets a chance
 * to run. Set very generously — a full, many-photo booklet (dozens of
 * pages, several full-resolution photos each) can legitimately take a
 * couple of minutes to rasterize/encode even with the JPEG + downscale
 * optimizations in renderPageContent.ts, and a 23MB+ print PDF is a
 * normal, expected size for that kind of project, not a sign something
 * is wrong — so this should only ever fire on a genuine stall. Per-
 * request font fetches (6s, fonts.ts) and per-photo loads (20s, below)
 * already have their own much shorter timeouts, so a flaky network or a
 * single bad file can't silently eat this whole budget on its own.
 */
const EXPORT_TIMEOUT_MS = 360000;

function withExportTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('Export timed out — check your network connection and try again.')), EXPORT_TIMEOUT_MS),
    ),
  ]);
}

export default function TopBar() {
  const project = useProjectStore((s) => s.project);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const canUndo = useProjectStore((s) => s.canUndo());
  const canRedo = useProjectStore((s) => s.canRedo());
  const viewMode = useProjectStore((s) => s.viewMode);
  const setViewMode = useProjectStore((s) => s.setViewMode);
  const zoom = useProjectStore((s) => s.zoom);
  const setZoom = useProjectStore((s) => s.setZoom);
  const requestAutoFitZoom = useProjectStore((s) => s.requestAutoFitZoom);
  const isDirty = useProjectStore((s) => s.isDirty);
  const saveNow = useProjectStore((s) => s.saveNow);
  const images = useLibraryStore((s) => s.images);
  const [exporting, setExporting] = useState<'reading' | 'print' | null>(null);
  const [exportProgress, setExportProgress] = useState<string | null>(null);

  // Last-resort safety net: a small number of fontkit font-encoding bugs
  // are known to throw from an internal async task queue rather than
  // rejecting the actual embedFont() promise, meaning they bypass every
  // try/catch and Promise.race timeout above and only ever surface here,
  // as a global 'unhandledrejection'. Treat that the same as any other
  // export failure instead of leaving the button stuck disabled forever.
  useEffect(() => {
    function onUnhandledRejection(e: PromiseRejectionEvent) {
      if (exporting === null) return;
      console.error('Unhandled rejection during export', e.reason);
      setExporting(null);
      setExportProgress(null);
    }
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => window.removeEventListener('unhandledrejection', onUnhandledRejection);
  }, [exporting]);

  if (!project) return null;

  async function buildSyncImageProvider() {
    // Pre-load every referenced image via the shared decoded-image cache,
    // so a photo already used on the canvas (or by another export) isn't
    // fetched/decoded again from scratch.
    const assetIds = new Set<string>();
    for (const page of project!.pages) {
      for (const el of page.elements) {
        if (el.type === 'image' && (el as ImageElement).assetId) {
          assetIds.add((el as ImageElement).assetId);
        }
      }
    }
    const total = assetIds.size;
    let loadedCount = 0;
    const loaded = new Map<string, HTMLImageElement>();
    // Per-image timeout: a single photo whose blob URL is stale/corrupted
    // (e.g. referencing an asset IndexedDB has since lost) can leave its
    // `<img>` never firing either onload or onerror, which would hang
    // Promise.all — and therefore the *entire* export — forever waiting
    // on that one photo. Treat a photo that hasn't resolved within 20s as
    // failed and continue without it, same as any other load failure.
    const IMAGE_LOAD_TIMEOUT_MS = 20000;
    await Promise.all(
      [...assetIds].map(async (id) => {
        const found = images.find((i) => i.asset.id === id);
        if (!found) {
          loadedCount += 1;
          return;
        }
        try {
          const img = await Promise.race([
            loadImageCached(id, found.objectUrl),
            new Promise<HTMLImageElement>((_, reject) =>
              setTimeout(() => reject(new Error('timed out')), IMAGE_LOAD_TIMEOUT_MS),
            ),
          ]);
          loaded.set(id, img);
        } catch {
          // Skip images that fail (or time out) loading; export continues without them.
        } finally {
          loadedCount += 1;
          // First export of a session decodes every full-resolution photo
          // from scratch (subsequent exports reuse the shared cache and
          // are much faster) — for a project with dozens of large camera
          // photos this step alone can take a while, so surface visible
          // progress instead of letting the button look frozen.
          if (total > 0) setExportProgress(`Loading photos… ${loadedCount}/${total}`);
        }
      }),
    );
    setExportProgress(null);
    return (assetId: string) => {
      const htmlImage = loaded.get(assetId);
      return htmlImage ? { htmlImage } : undefined;
    };
  }

  async function exportReadingPdf() {
    setExporting('reading');
    try {
      await withExportTimeout(
        (async () => {
          const provider = await buildSyncImageProvider();
          const bytes = await generateReadingPdf(project!, provider, (done, total) =>
            setExportProgress(`Rendering page ${done}/${total}`),
          );
          saveAs(new Blob([bytes as BlobPart], { type: 'application/pdf' }), `${project!.name}-reading.pdf`);
        })(),
      );
    } catch (err) {
      console.error('Reading PDF export failed', err);
      window.alert(
        `Export failed: ${err instanceof Error ? err.message : String(err)}\n\n` +
          'The export button is unlocked — you can try again. Note: if this was a timeout (not a ' +
          "real error), the work wasn't cancelled and may still finish and download a moment later.",
      );
    } finally {
      setExporting(null);
      setExportProgress(null);
    }
  }

  async function exportPrintPdf() {
    setExporting('print');
    try {
      await withExportTimeout(
        (async () => {
          const provider = await buildSyncImageProvider();
          const { pdfBytes } = await generatePrintPdf(project!, provider, undefined, (done, total) =>
            setExportProgress(`Imposing sheet side ${done}/${total}`),
          );
          saveAs(new Blob([pdfBytes as BlobPart], { type: 'application/pdf' }), `${project!.name}-print.pdf`);
        })(),
      );
    } catch (err) {
      console.error('Print PDF export failed', err);
      window.alert(
        `Export failed: ${err instanceof Error ? err.message : String(err)}\n\n` +
          'The export button is unlocked — you can try again. Note: if this was a timeout (not a ' +
          "real error), the work wasn't cancelled and may still finish and download a moment later.",
      );
    } finally {
      setExporting(null);
      setExportProgress(null);
    }
  }

  return (
    <div className="flex items-center justify-between px-4 h-12 bg-ink border-b border-panel-border shrink-0">
      <div className="flex items-center gap-3">
        <Link
          to="/"
          onClick={() => void saveNow()}
          className="font-display-archivo text-xs uppercase tracking-widest text-risograph-pink"
        >
          ← Zine Studio
        </Link>
        <input
          value={project.name}
          onChange={(e) => {
            useProjectStore.setState((s) =>
              s.project ? { project: { ...s.project, name: e.target.value } } : s,
            );
          }}
          onBlur={() => void saveNow()}
          className="bg-transparent font-display-syne text-sm text-paper focus:outline-none border-b border-transparent focus:border-panel-border"
        />
        <span className="text-[9px] font-mono-plex text-muted uppercase">
          {isDirty ? 'Unsaved…' : 'Saved'}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          disabled={!canUndo}
          onClick={undo}
          className="text-[10px] font-mono-plex uppercase px-2 py-1 border border-panel-border disabled:opacity-30 hover:border-paper"
        >
          Undo
        </button>
        <button
          disabled={!canRedo}
          onClick={redo}
          className="text-[10px] font-mono-plex uppercase px-2 py-1 border border-panel-border disabled:opacity-30 hover:border-paper"
        >
          Redo
        </button>

        <div className="flex items-center border border-panel-border">
          <button
            onClick={() => setViewMode('single')}
            className={`text-[10px] font-mono-plex uppercase px-2 py-1 ${viewMode === 'single' ? 'bg-paper text-ink' : ''}`}
          >
            Single
          </button>
          <button
            onClick={() => setViewMode('spread')}
            className={`text-[10px] font-mono-plex uppercase px-2 py-1 ${viewMode === 'spread' ? 'bg-paper text-ink' : ''}`}
          >
            Spread
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setZoom(zoom - 0.1)}
            className="text-[10px] font-mono-plex px-2 py-1 border border-panel-border hover:border-paper"
          >
            −
          </button>
          <span className="text-[10px] font-mono-plex w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom(zoom + 0.1)}
            className="text-[10px] font-mono-plex px-2 py-1 border border-panel-border hover:border-paper"
          >
            +
          </button>
          <button
            onClick={requestAutoFitZoom}
            title="Fit the whole page in the editor view"
            className="text-[10px] font-mono-plex uppercase px-2 py-1 border border-panel-border hover:border-paper"
          >
            Fit
          </button>
        </div>

        <button
          disabled={exporting !== null}
          onClick={() => void exportReadingPdf()}
          title="A5 pages in normal reading order, for on-screen viewing — one page at a time"
          className="text-[10px] font-mono-plex uppercase px-3 py-1.5 border border-panel-border hover:border-paper disabled:opacity-40"
        >
          {exporting === 'reading' ? (exportProgress ?? 'Exporting…') : 'Export reading PDF (A5)'}
        </button>
        <button
          disabled={exporting !== null}
          onClick={() => void exportPrintPdf()}
          title="A4 landscape sheets, automatically imposed — print double-sided, fold and staple down the middle for an A5 booklet"
          className="text-[10px] font-mono-plex uppercase px-3 py-1.5 bg-risograph-pink text-ink hover:brightness-110 disabled:opacity-40"
        >
          {exporting === 'print' ? (exportProgress ?? 'Imposing…') : 'Export print PDF (A4, fold to A5)'}
        </button>
        <button
          onClick={() => void exportProjectToZip(project)}
          className="text-[10px] font-mono-plex uppercase px-3 py-1.5 border border-panel-border hover:border-paper"
        >
          .zinezip
        </button>
      </div>
    </div>
  );
}
