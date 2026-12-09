import { useProjectStore } from '../../store/useProjectStore';
import { MAX_PAGES, MIN_PAGES } from '../../models/types';
import PageThumbnail from './PageThumbnail';

export default function PageThumbnailsBar() {
  const project = useProjectStore((s) => s.project);
  const currentPageIndex = useProjectStore((s) => s.currentPageIndex);
  const selectedElementIds = useProjectStore((s) => s.selectedElementIds);
  const setCurrentPageIndex = useProjectStore((s) => s.setCurrentPageIndex);
  const addPage = useProjectStore((s) => s.addPage);
  const deletePage = useProjectStore((s) => s.deletePage);
  const duplicatePage = useProjectStore((s) => s.duplicatePage);
  const reorderPages = useProjectStore((s) => s.reorderPages);

  if (!project) return null;

  const canDelete = project.pages.length > MIN_PAGES;
  const canAdd = project.pages.length < MAX_PAGES;

  function handleDragStart(e: React.DragEvent, index: number) {
    e.dataTransfer.setData('text/page-index', String(index));
  }
  function handleDrop(e: React.DragEvent, toIndex: number) {
    e.preventDefault();
    const fromIndex = Number(e.dataTransfer.getData('text/page-index'));
    if (!Number.isNaN(fromIndex) && fromIndex !== toIndex) reorderPages(fromIndex, toIndex);
  }

  return (
    <div className="h-full flex items-center gap-3 px-4 bg-panel border-t border-panel-border overflow-x-auto scrollbar-thin">
      <div className="flex items-center gap-2 shrink-0 pr-3 border-r border-panel-border">
        <span className="font-mono-plex text-[10px] uppercase text-muted">
          Page {currentPageIndex + 1}/{project.pages.length}
        </span>
        {selectedElementIds.length > 0 && (
          <span
            title="An element is selected — click any thumbnail to jump to another page, selection will clear automatically."
            className="font-mono-plex text-[9px] uppercase text-risograph-pink border border-risograph-pink/50 px-1.5 py-0.5"
          >
            editing element
          </span>
        )}
        <button
          disabled={!canAdd}
          onClick={() => addPage()}
          className="border border-panel-border text-[10px] font-mono-plex uppercase px-2 py-1 disabled:opacity-30 hover:border-paper"
        >
          + Page
        </button>
      </div>

      {project.pages.map((page, idx) => (
        <PageThumbnail
          key={page.id}
          page={page}
          index={idx}
          isActive={idx === currentPageIndex}
          canDelete={canDelete}
          onSelect={() => setCurrentPageIndex(idx)}
          onDuplicate={() => duplicatePage(page.id)}
          onDelete={() => deletePage(page.id)}
          onDragStart={(e) => handleDragStart(e, idx)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleDrop(e, idx)}
        />
      ))}
    </div>
  );
}
