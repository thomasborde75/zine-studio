/**
 * Photo library store — manages imported image assets persisted in
 * IndexedDB, with in-memory object URLs for fast rendering.
 *
 * Performance: the library grid renders a small, optimized JPEG
 * *thumbnail* (`thumbnailUrl`) generated once at import time rather than
 * the full-resolution original — importing dozens of multi-megapixel
 * camera photos no longer means the browser has to decode and paint every
 * original at full size just to show a tiny grid preview. The untouched
 * original (`objectUrl`) is still what gets placed on pages and exported.
 */
import { create } from 'zustand';
import { nanoid } from 'nanoid';
import * as db from '../db/database';
import { invalidateCachedImage } from '../utils/imageCache';
import { createThumbnail } from '../utils/imageThumbnail';
import type { ImageAsset } from '../models/types';

interface LibraryImage {
  asset: ImageAsset;
  objectUrl: string;
  thumbnailUrl: string;
}

interface LibraryState {
  images: LibraryImage[];
  loading: boolean;
  importing: { done: number; total: number } | null;
  searchQuery: string;
  loadAll: () => Promise<void>;
  importFiles: (files: File[]) => Promise<ImageAsset[]>;
  removeImage: (id: string) => Promise<void>;
  markUsed: (id: string) => void;
  setSearchQuery: (q: string) => void;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  images: [],
  loading: false,
  importing: null,
  searchQuery: '',

  async loadAll() {
    set({ loading: true });
    const [records, thumbnailRecords] = await Promise.all([
      db.listImages(),
      db.listThumbnails(),
    ]);
    const thumbByAssetId = new Map(thumbnailRecords.map((t) => [t.id, t.blob]));
    const images: LibraryImage[] = records
      .map((r) => {
        const objectUrl = URL.createObjectURL(r.blob);
        const thumbBlob = thumbByAssetId.get(r.asset.id);
        return {
          asset: r.asset,
          objectUrl,
          // Fall back to the original if no thumbnail was ever generated
          // (e.g. images imported before thumbnails existed).
          thumbnailUrl: thumbBlob ? URL.createObjectURL(thumbBlob) : objectUrl,
        };
      })
      .sort((a, b) => b.asset.lastUsedAt - a.asset.lastUsedAt);
    set({ images, loading: false });
  },

  async importFiles(files: File[]) {
    const accepted = files.filter((f) =>
      ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(f.type),
    );
    const newAssets: ImageAsset[] = [];
    set({ importing: { done: 0, total: accepted.length } });

    // Imports run sequentially (not Promise.all) so dozens of large photos
    // don't all decode/encode at once and lock up the main thread; the
    // library grid still fills in progressively as each file completes.
    for (const file of accepted) {
      try {
        const objectUrl = URL.createObjectURL(file);
        const { blob: thumbBlob, width, height } = await createThumbnail(file);
        const thumbnailUrl = URL.createObjectURL(thumbBlob);
        const now = Date.now();
        const asset: ImageAsset = {
          id: nanoid(),
          name: file.name,
          mimeType: file.type,
          width,
          height,
          createdAt: now,
          lastUsedAt: now,
        };
        // Store the original file blob untouched — no recompression —
        // alongside a small lossy thumbnail used only for the library grid.
        await Promise.all([db.saveImage(asset, file), db.saveThumbnail(asset.id, thumbBlob)]);
        newAssets.push(asset);
        set((state) => ({
          images: [{ asset, objectUrl, thumbnailUrl }, ...state.images],
          importing: { done: (state.importing?.done ?? 0) + 1, total: accepted.length },
        }));
      } catch {
        set((state) => ({
          importing: { done: (state.importing?.done ?? 0) + 1, total: accepted.length },
        }));
      }
    }

    set({ importing: null });
    return newAssets;
  },

  async removeImage(id: string) {
    const target = get().images.find((i) => i.asset.id === id);
    if (target) {
      URL.revokeObjectURL(target.objectUrl);
      if (target.thumbnailUrl !== target.objectUrl) URL.revokeObjectURL(target.thumbnailUrl);
    }
    invalidateCachedImage(id);
    await db.deleteImage(id);
    set((state) => ({ images: state.images.filter((i) => i.asset.id !== id) }));
  },

  markUsed(id: string) {
    void db.touchImageLastUsed(id);
    set((state) => ({
      images: state.images.map((i) =>
        i.asset.id === id ? { ...i, asset: { ...i.asset, lastUsedAt: Date.now() } } : i,
      ),
    }));
  },

  setSearchQuery(q: string) {
    set({ searchQuery: q });
  },
}));
