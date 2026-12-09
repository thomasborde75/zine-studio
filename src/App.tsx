import { HashRouter, Route, Routes } from 'react-router-dom';
import ProjectsHome from './routes/ProjectsHome';
import Editor from './routes/Editor';

/**
 * We use HashRouter instead of BrowserRouter so the app works as a static
 * site (Render Static Site, GitHub Pages, file://) without any server-side
 * rewrite rules — the hash never hits the server, sidestepping the need
 * for SPA fallback routing in simple deployments. A `_redirects`/
 * `render.yaml` rewrite is still provided for completeness.
 */
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<ProjectsHome />} />
        <Route path="/editor/:projectId" element={<Editor />} />
      </Routes>
    </HashRouter>
  );
}
