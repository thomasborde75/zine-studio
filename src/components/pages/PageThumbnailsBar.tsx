import { useProjectStore } from '../../store/useProjectStore';
import { MAX_PAGES, MIN_PAGES } from '../../models/types';

export default function PageThumbnailsBar() {
  const project = useProjectStore((s) => s.project);
  const currentPageIndex = useProjectStore((s) => s.currentPageIndex);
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
          {project.pages.length} pages
        </span>
        <button
          disabled={!canAdd}
          onClick={() => addPage()}
          className="border border-panel-border text-[10px] font-mono-plex uppercase px-2 py-1 disabled:opacity-30 hover:border-paper"
        >
          + Page
        </button>
      </div>

      {project.pages.map((page, idx) => (
        <div
          key={page.id}
          draggable
          onDragStart={(e) => handleDragStart(e, idx)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleDrop(e, idx)}
          onClick={() => setCurrentPageIndex(idx)}
          className={`group relative shrink-0 w-12 h-[68px] border cursor-pointer flex items-center justify-center ${
            idx === currentPageIndex
              ? 'border-risograph-pink'
              : 'border-panel-border hover:border-muted'
          }`}
          style={{ backgroundColor: page.background.color }}
        >
          <span className="font-mono-plex text-[10px] text-ink/70">{idx + 1}</span>
          <div className="absolute -bottom-5 left-0 right-0 flex justify-center gap-1 opacity-0 group-hover:opacity-100">
            <button
              title="Duplicate page"
              onClick={(e) => {
                e.stopPropagation();
                duplicatePage(page.id);
              }}
              className="text-[8px] font-mono-plex text-muted hover:text-paper"
            >
              dup
            </button>
            {canDelete && (
              <button
                title="Delete page"
                onClick={(e) => {
                  e.stopPropagation();
                  deletePage(page.id);
                }}
                className="text-[8px] font-mono-plex text-muted hover:text-risograph-pink"
              >
                del
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
