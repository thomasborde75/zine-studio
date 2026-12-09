import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { nanoid } from 'nanoid';
import * as db from '../db/database';
import { createEmptyProject, type ZineProject } from '../models/types';
import { exportProjectToZip, importProjectFromZip } from '../utils/projectPackage';

export default function ProjectsHome() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ZineProject[]>([]);
  const [loading, setLoading] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    setLoading(true);
    const list = await db.listProjects();
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    setProjects(list);
    setLoading(false);
  }

  async function createProject() {
    const project = createEmptyProject(`Untitled Zine ${projects.length + 1}`, 8);
    await db.saveProject(project);
    navigate(`/editor/${project.id}`);
  }

  async function duplicateProject(p: ZineProject) {
    const copy: ZineProject = structuredClone(p);
    copy.id = nanoid();
    copy.name = `${p.name} copy`;
    copy.createdAt = Date.now();
    copy.updatedAt = Date.now();
    await db.saveProject(copy);
    await refresh();
  }

  async function deleteProject(id: string) {
    if (!confirm('Delete this zine permanently? This cannot be undone.')) return;
    await db.deleteProject(id);
    await refresh();
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const project = await importProjectFromZip(file);
    await refresh();
    navigate(`/editor/${project.id}`);
  }

  return (
    <div className="h-full w-full overflow-y-auto scrollbar-thin bg-ink text-paper">
      <header className="border-b border-panel-border px-10 py-12">
        <p className="font-mono-space text-xs tracking-[0.3em] text-risograph-pink uppercase mb-3">
          Zine Studio
        </p>
        <h1 className="font-display-archivo text-5xl md:text-6xl uppercase leading-[0.95] mb-4">
          Make something
          <br />
          worth printing.
        </h1>
        <p className="font-editorial-inter text-muted max-w-xl">
          An editorial design tool for independent, underground and
          experimental A5 photographic zines. No account, no cloud — your
          project lives on this machine.
        </p>
      </header>

      <main className="px-10 py-10">
        <div className="flex flex-wrap items-center gap-3 mb-8">
          <button
            onClick={() => void createProject()}
            className="bg-risograph-pink text-ink font-display-archivo uppercase text-sm px-5 py-3 hover:brightness-110 transition"
          >
            + New Zine
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="border border-panel-border font-mono-plex uppercase text-xs px-5 py-3 hover:border-paper transition"
          >
            Import .zinezip
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".zinezip,.zip"
            className="hidden"
            onChange={(e) => void handleImport(e)}
          />
        </div>

        {loading ? (
          <p className="font-mono-plex text-muted text-sm">Loading projects…</p>
        ) : projects.length === 0 ? (
          <p className="font-mono-plex text-muted text-sm">
            No zines yet. Start your first issue.
          </p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-5">
            {projects.map((p) => (
              <li
                key={p.id}
                className="group border border-panel-border bg-panel hover:border-paper transition flex flex-col"
              >
                <button
                  onClick={() => navigate(`/editor/${p.id}`)}
                  className="aspect-[148/210] w-full bg-paper/5 flex items-center justify-center text-left p-4"
                >
                  <span className="font-display-syne text-lg leading-tight text-paper">
                    {p.name}
                  </span>
                </button>
                <div className="flex items-center justify-between border-t border-panel-border px-3 py-2 font-mono-plex text-[10px] uppercase tracking-wide text-muted">
                  <span>{p.pages.length}pp</span>
                  <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition">
                    <button
                      title="Export"
                      onClick={() => void exportProjectToZip(p)}
                      className="hover:text-paper"
                    >
                      Export
                    </button>
                    <button
                      title="Duplicate"
                      onClick={() => void duplicateProject(p)}
                      className="hover:text-paper"
                    >
                      Copy
                    </button>
                    <button
                      title="Delete"
                      onClick={() => void deleteProject(p.id)}
                      className="hover:text-risograph-pink"
                    >
                      Del
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
