/**
 * IndexedDB persistence layer for Zine Studio.
 *
 * Three object stores:
 *  - "projects":    serialized ZineProject records (JSON-safe data only).
 *  - "images":      binary image assets (Blob) keyed by asset id, plus
 *                    metadata — these are the untouched originals, used for
 *                    canvas placement and PDF export.
 *  - "thumbnails":  small, lossily re-encoded JPEG blobs keyed by asset id,
 *                    used only for fast photo-library grid rendering.
 *
 * Images are stored separately from project JSON so projects stay small and
 * image bytes are never duplicated or needlessly recompressed.
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { ImageAsset, ZineProject } from '../models/types';
import { normalizeProject } from '../models/types';

const DB_NAME = 'zine-studio-db';
const DB_VERSION = 2;

interface ImageRecord {
  asset: ImageAsset;
  blob: Blob;
}

interface ThumbnailRecord {
  id: string;
  blob: Blob;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('images')) {
          db.createObjectStore('images', { keyPath: 'asset.id' });
        }
        if (!db.objectStoreNames.contains('thumbnails')) {
          db.createObjectStore('thumbnails', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveProject(project: ZineProject): Promise<void> {
  const db = await getDb();
  await db.put('projects', project);
}

export async function loadProject(id: string): Promise<ZineProject | undefined> {
  const db = await getDb();
  const project: ZineProject | undefined = await db.get('projects', id);
  return project ? normalizeProject(project) : undefined;
}

export async function listProjects(): Promise<ZineProject[]> {
  const db = await getDb();
  const projects: ZineProject[] = await db.getAll('projects');
  return projects.map(normalizeProject);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('projects', id);
}

export async function saveImage(asset: ImageAsset, blob: Blob): Promise<void> {
  const db = await getDb();
  const record: ImageRecord = { asset, blob };
  await db.put('images', record);
}

export async function loadImage(id: string): Promise<ImageRecord | undefined> {
  const db = await getDb();
  return db.get('images', id);
}

export async function listImages(): Promise<ImageRecord[]> {
  const db = await getDb();
  return db.getAll('images');
}

export async function deleteImage(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('images', id);
  await db.delete('thumbnails', id).catch(() => undefined);
}

export async function saveThumbnail(id: string, blob: Blob): Promise<void> {
  const db = await getDb();
  const record: ThumbnailRecord = { id, blob };
  await db.put('thumbnails', record);
}

export async function loadThumbnail(id: string): Promise<ThumbnailRecord | undefined> {
  const db = await getDb();
  return db.get('thumbnails', id);
}

export async function listThumbnails(): Promise<ThumbnailRecord[]> {
  const db = await getDb();
  return db.getAll('thumbnails');
}

export async function touchImageLastUsed(id: string): Promise<void> {
  const db = await getDb();
  const rec: ImageRecord | undefined = await db.get('images', id);
  if (rec) {
    rec.asset.lastUsedAt = Date.now();
    await db.put('images', rec);
  }
}
