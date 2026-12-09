/**
 * IndexedDB persistence layer for Zine Studio.
 *
 * Two object stores:
 *  - "projects": serialized ZineProject records (JSON-safe data only).
 *  - "images":   binary image assets (Blob) keyed by asset id, plus metadata.
 *
 * Images are stored separately from project JSON so projects stay small and
 * image bytes are never duplicated or needlessly recompressed.
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { ImageAsset, ZineProject } from '../models/types';
import { normalizeProject } from '../models/types';

const DB_NAME = 'zine-studio-db';
const DB_VERSION = 1;

interface ImageRecord {
  asset: ImageAsset;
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
}

export async function touchImageLastUsed(id: string): Promise<void> {
  const db = await getDb();
  const rec: ImageRecord | undefined = await db.get('images', id);
  if (rec) {
    rec.asset.lastUsedAt = Date.now();
    await db.put('images', rec);
  }
}
