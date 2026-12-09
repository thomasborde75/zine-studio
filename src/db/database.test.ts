import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import * as db from './database';
import { createEmptyProject } from '../models/types';

describe('IndexedDB project persistence', () => {
  it('saves and loads a project round-trip', async () => {
    const project = createEmptyProject('Persisted Zine', 8);
    await db.saveProject(project);

    const loaded = await db.loadProject(project.id);
    expect(loaded).toBeDefined();
    expect(loaded?.name).toBe('Persisted Zine');
    expect(loaded?.pages).toHaveLength(8);
  });

  it('lists all saved projects', async () => {
    const a = createEmptyProject('A', 8);
    const b = createEmptyProject('B', 12);
    await db.saveProject(a);
    await db.saveProject(b);

    const all = await db.listProjects();
    const names = all.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['A', 'B']));
  });

  it('deletes a project', async () => {
    const project = createEmptyProject('To delete', 8);
    await db.saveProject(project);
    await db.deleteProject(project.id);
    const loaded = await db.loadProject(project.id);
    expect(loaded).toBeUndefined();
  });
});

describe('IndexedDB image asset persistence', () => {
  it('saves and loads an image blob with its metadata', async () => {
    const blob = new Blob(['fake-image-bytes'], { type: 'image/png' });
    const asset = {
      id: 'asset-1',
      name: 'photo.png',
      mimeType: 'image/png',
      width: 800,
      height: 600,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
    };
    await db.saveImage(asset, blob);

    const loaded = await db.loadImage('asset-1');
    expect(loaded?.asset.name).toBe('photo.png');
    // Note: fake-indexeddb's structured-clone of Blob under jsdom does not
    // preserve the Blob prototype, so we only assert the record exists;
    // real browsers store/retrieve Blobs in IndexedDB natively.
    expect(loaded?.blob).toBeDefined();
  });

  it('updates lastUsedAt via touchImageLastUsed', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    const asset = {
      id: 'asset-2',
      name: 'other.png',
      mimeType: 'image/png',
      width: 10,
      height: 10,
      createdAt: 1,
      lastUsedAt: 1,
    };
    await db.saveImage(asset, blob);
    await db.touchImageLastUsed('asset-2');
    const loaded = await db.loadImage('asset-2');
    expect(loaded?.asset.lastUsedAt).toBeGreaterThan(1);
  });

  it('deletes an image', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    const asset = {
      id: 'asset-3',
      name: 'gone.png',
      mimeType: 'image/png',
      width: 1,
      height: 1,
      createdAt: 1,
      lastUsedAt: 1,
    };
    await db.saveImage(asset, blob);
    await db.deleteImage('asset-3');
    const loaded = await db.loadImage('asset-3');
    expect(loaded).toBeUndefined();
  });
});

describe('IndexedDB thumbnail persistence', () => {
  it('saves and loads a thumbnail blob', async () => {
    const blob = new Blob(['thumb-bytes'], { type: 'image/jpeg' });
    await db.saveThumbnail('thumb-asset-1', blob);
    const loaded = await db.loadThumbnail('thumb-asset-1');
    expect(loaded?.id).toBe('thumb-asset-1');
    expect(loaded?.blob).toBeDefined();
  });

  it('lists all thumbnails', async () => {
    await db.saveThumbnail('thumb-asset-2', new Blob(['a']));
    await db.saveThumbnail('thumb-asset-3', new Blob(['b']));
    const all = await db.listThumbnails();
    const ids = all.map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(['thumb-asset-2', 'thumb-asset-3']));
  });

  it('removing an image also removes its thumbnail', async () => {
    const asset = {
      id: 'asset-with-thumb',
      name: 'x.jpg',
      mimeType: 'image/jpeg',
      width: 10,
      height: 10,
      createdAt: 1,
      lastUsedAt: 1,
    };
    await db.saveImage(asset, new Blob(['orig']));
    await db.saveThumbnail(asset.id, new Blob(['thumb']));
    await db.deleteImage(asset.id);
    const loaded = await db.loadThumbnail(asset.id);
    expect(loaded).toBeUndefined();
  });
});
