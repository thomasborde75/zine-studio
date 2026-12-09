/**
 * Portable project package format: a ZIP archive containing the project
 * JSON plus every referenced image asset, so a project can be exported,
 * copied elsewhere, and re-imported with zero data loss.
 *
 * Archive layout:
 *   project.json        — ZineProject + image metadata index
 *   images/<assetId>.<ext>
 */
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import * as db from '../db/database';
import type { ImageAsset, ZineElement, ZineProject } from '../models/types';
import { normalizeProject } from '../models/types';

interface PackageManifest {
  project: ZineProject;
  images: ImageAsset[];
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

function collectAssetIds(project: ZineProject): string[] {
  const ids = new Set<string>();
  for (const page of project.pages) {
    for (const el of page.elements as ZineElement[]) {
      if (el.type === 'image' && el.assetId) ids.add(el.assetId);
    }
  }
  return [...ids];
}

export async function exportProjectToZip(project: ZineProject): Promise<void> {
  const zip = new JSZip();
  const assetIds = collectAssetIds(project);
  const images: ImageAsset[] = [];

  const imagesFolder = zip.folder('images');
  for (const id of assetIds) {
    const record = await db.loadImage(id);
    if (!record) continue;
    images.push(record.asset);
    const ext = extensionForMime(record.asset.mimeType);
    imagesFolder?.file(`${id}.${ext}`, record.blob);
  }

  const manifest: PackageManifest = { project, images };
  zip.file('project.json', JSON.stringify(manifest, null, 2));

  const blob = await zip.generateAsync({ type: 'blob' });
  const safeName = project.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
  saveAs(blob, `${safeName || 'zine'}.zinezip`);
}

export async function importProjectFromZip(file: File | Blob): Promise<ZineProject> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('project.json');
  if (!manifestFile) throw new Error('Invalid project package: missing project.json');
  const manifest: PackageManifest = JSON.parse(await manifestFile.async('string'));

  for (const asset of manifest.images) {
    const ext = extensionForMime(asset.mimeType);
    const entry = zip.file(`images/${asset.id}.${ext}`);
    if (!entry) continue;
    const blob = await entry.async('blob');
    await db.saveImage(asset, blob);
  }

  await db.saveProject(manifest.project);
  return normalizeProject(manifest.project);
}
