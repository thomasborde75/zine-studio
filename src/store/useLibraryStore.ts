/**
 * Photo library store — manages imported image assets persisted in
 * IndexedDB, with in-memory object URLs for fast rendering.
 */
import { create } from 'zustand';
import { nanoid } from 'nanoid';
import * as db from '../db/database';
import type { ImageAsset } from '../models/types';

interface LibraryImage {
  asset: ImageAsset;
  objectUrl: string;
}

interface LibraryState {
  images: LibraryImage[];
  loading: boolean;
  searchQuery: string;
  loadAll: () => Promise<void>;
  importFiles: (files: File[]) => Promise<ImageAsset[]>;
  removeImage: (id: string) => Promise<void>;
  markUsed: (id: string) => void;
  setSearchQuery: (q: string) => void;
}

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = reject;
    image.src = url;
  });
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  images: [],
  loading: false,
  searchQuery: '',

  async loadAll() {
    set({ loading: true });
    const records = await db.listImages();
    const images: LibraryImage[] = records
      .map((r) => ({ asset: r.asset, objectUrl: URL.createObjectURL(r.blob) }))
      .sort((a, b) => b.asset.lastUsedAt - a.asset.lastUsedAt);
    set({ images, loading: false });
  },

  async importFiles(files: File[]) {
    const accepted = files.filter((f) =>
      ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(f.type),
    );
    const newAssets: ImageAsset[] = [];
    for (const file of accepted) {
      const objectUrl = URL.createObjectURL(file);
      const { width, height } = await readImageDimensions(objectUrl);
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
      // Store the original file blob untouched — no recompression.
      await db.saveImage(asset, file);
      newAssets.push(asset);
      set((state) => ({ images: [{ asset, objectUrl }, ...state.images] }));
    }
    return newAssets;
  },

  async removeImage(id: string) {
    const target = get().images.find((i) => i.asset.id === id);
    if (target) URL.revokeObjectURL(target.objectUrl);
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
