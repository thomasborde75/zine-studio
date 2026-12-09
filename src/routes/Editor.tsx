import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import * as db from '../db/database';
import { useProjectStore } from '../store/useProjectStore';
import ThreePanelLayout from '../components/layout/ThreePanelLayout';
import TopBar from '../components/layout/TopBar';
import EditorToolbar from '../components/editor/EditorToolbar';
import PhotoLibraryPanel from '../components/library/PhotoLibraryPanel';
import PageCanvas from '../components/editor/PageCanvas';
import PropertiesPanel from '../components/inspector/PropertiesPanel';
import PageThumbnailsBar from '../components/pages/PageThumbnailsBar';

export default function Editor() {
  const { projectId } = useParams();
  const loadProject = useProjectStore((s) => s.loadProject);
  const project = useProjectStore((s) => s.project);
  const [status, setStatus] = useState<'loading' | 'not-found' | 'ready'>('loading');

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    void (async () => {
      if (!projectId) return;
      const found = await db.loadProject(projectId);
      if (cancelled) return;
      if (found) {
        loadProject(found);
        setStatus('ready');
      } else {
        setStatus('not-found');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, loadProject]);

  // Periodic safety-net autosave in addition to the store's debounced save.
  useEffect(() => {
    const id = setInterval(() => {
      void useProjectStore.getState().saveNow();
    }, 10_000);
    return () => clearInterval(id);
  }, []);

  if (status === 'loading') {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-ink text-paper font-mono-plex text-sm">
        Loading zine…
      </div>
    );
  }
  if (status === 'not-found' || !project) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-ink text-paper font-mono-plex text-sm">
        Project not found.
      </div>
    );
  }

  return (
    <ThreePanelLayout
      topBar={<TopBar />}
      toolbar={<EditorToolbar />}
      left={<PhotoLibraryPanel />}
      center={<PageCanvas />}
      right={<PropertiesPanel />}
      bottom={<PageThumbnailsBar />}
    />
  );
}
