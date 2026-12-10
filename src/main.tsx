import React, {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  FolderOpen,
  Layers3,
  RotateCcw,
  X,
} from 'lucide-react';
import { Files, type DocEntry } from './Files';
import { asset, findPart, parts, readRoute, routeHash } from './parts';
import './styles.css';

const Scene = lazy(() => import('./Scene'));

class SceneBoundary extends Component<
  { children: React.ReactNode; onFailure: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure();
  }
  render() {
    return this.state.failed ? (
      <div className="scene-fallback">
        <h2>3D unavailable</h2>
        <p>Component documentation and project files remain available.</p>
        <img
          src={asset('models/columbot-v2-cad.png')}
          alt="Columbot V2 laser-cut fabrication drawing"
        />
      </div>
    ) : (
      this.props.children
    );
  }
}

const cutawayParts = [
  'lidar',
  'pi',
  'esp32',
  'drivers',
  'imu',
  'battery',
  'encoders',
];

function App() {
  const [route, setRoute] = useState(readRoute);
  const [hovered, setHovered] = useState<string>();
  const [components, setComponents] = useState(false);
  const [configuration, setConfiguration] = useState(false);
  const [cutaway, setCutaway] = useState(() =>
    cutawayParts.includes(route.part ?? ''),
  );
  const [detached, setDetached] = useState(false);
  const [settled, setSettled] = useState<boolean | undefined>(false);
  const [reset, setReset] = useState(0);
  const [view, setView] = useState('perspective');
  const [labels, setLabels] = useState(true);
  const [wiring, setWiring] = useState(true);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [entries, setEntries] = useState<DocEntry[]>([]);
  const [reduced, setReduced] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const filesButton = useRef<HTMLButtonElement>(null);
  const part = route.part ? findPart(route.part) : undefined;

  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReduced(query.matches);
    query.addEventListener('change', motion);
    fetch(asset('content/index.json'))
      .then((response) => {
        if (!response.ok) throw new Error('Index unavailable');
        return response.json();
      })
      .then(setEntries)
      .catch(() => setEntries([]));
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
      query.removeEventListener('change', motion);
    };
  }, []);

  function navigate(selected?: string, doc?: string) {
    const hash = routeHash(selected, doc);
    if (location.hash !== hash) history.pushState(null, '', hash);
    setRoute({ part: selected, doc });
  }
  function select(id: string) {
    setConfiguration(false);
    setView('perspective');
    if (id === 'platform') setCutaway(false);
    if (cutawayParts.includes(id)) setCutaway(true);
    navigate(id, route.doc);
  }
  function overview() {
    setView('perspective');
    setReset((value) => value + 1);
    navigate(undefined, route.doc);
  }

  return (
    <main className="workbench">
      <a
        className="skip-link"
        href="#parts-list"
        onClick={(event) => {
          event.preventDefault();
          setComponents(true);
          requestAnimationFrame(() =>
            document.querySelector<HTMLElement>('#parts-list button')?.focus(),
          );
        }}
      >
        Skip to components
      </a>
      <div
        className="scene-stage"
        data-testid="scene"
        data-ready={ready}
        data-platform={
          settled === detached
            ? detached
              ? 'detached'
              : 'attached'
            : detached
              ? 'detaching'
              : 'attaching'
        }
      >
        <SceneBoundary onFailure={() => setFailed(true)}>
          <Suspense fallback={null}>
            <Scene
              selected={configuration ? undefined : route.part}
              hovered={hovered}
              onSelect={select}
              onHover={setHovered}
              cutaway={cutaway}
              detached={detached}
              reduced={reduced}
              reset={reset}
              view={view}
              labels={labels}
              wiring={wiring}
              onReady={() => setReady(true)}
              onPlatformSettled={setSettled}
            />
          </Suspense>
        </SceneBoundary>
      </div>

      <header className="site-header">
        <a
          className="brand"
          href="#"
          aria-label="Columbot overview"
          onClick={(event) => {
            event.preventDefault();
            overview();
          }}
        >
          Christopher Columbot<span>Documentation / V2</span>
        </a>
        <nav aria-label="Documentation">
          <button
            aria-expanded={!configuration && (components || !!part)}
            onClick={() => {
              setComponents(configuration || !components);
              setConfiguration(false);
            }}
          >
            Components
          </button>
          <button
            ref={filesButton}
            aria-label="Project files"
            onClick={() => navigate(route.part, 'browse')}
          >
            <FolderOpen size={16} />
            Project files
          </button>
        </nav>
      </header>

      {!ready && !failed && (
        <p className="model-loading" role="status">
          Loading CAD assembly…
        </p>
      )}
      {!configuration && (components || part) && (
        <aside className="inspector" aria-label="Robot inspection panel">
          <div className="panel-heading">
            <button
              onClick={() => {
                overview();
                setComponents(true);
              }}
            >
              <ArrowLeft size={15} />
              Components
            </button>
            <button
              aria-label="Close components"
              onClick={() => {
                setComponents(false);
                overview();
              }}
            >
              <X size={18} />
            </button>
          </div>
          {part ? (
            <section className="part-detail" aria-labelledby="part-heading">
              <span className="part-category">{part.category}</span>
              <h1 id="part-heading">{part.title}</h1>
              <p>{part.what}</p>
              <h2>Role</h2>
              <p>{part.why}</p>
              <h2>Connections</h2>
              <p>{part.connects}</p>
              {part.note && <p className="evidence-note">{part.note}</p>}
              <button
                className="source-link"
                onClick={() => navigate(part.id, part.doc)}
              >
                Documentation
                <ArrowUpRight size={16} />
              </button>
            </section>
          ) : (
            <div className="parts-list" id="parts-list">
              {parts.map((item, index) => (
                <button
                  key={item.id}
                  onClick={() => select(item.id)}
                  onPointerEnter={() => setHovered(item.id)}
                  onPointerLeave={() => setHovered(undefined)}
                  onFocus={() => setHovered(item.id)}
                  onBlur={() => setHovered(undefined)}
                >
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  {item.title}
                  <small>{item.category}</small>
                </button>
              ))}
            </div>
          )}
        </aside>
      )}

      <footer className="scene-controls">
        <div className="view-controls" aria-label="Camera views">
          {[
            ['perspective', '3D'],
            ['top', 'Top'],
            ['front', 'Front'],
            ['side', 'Side'],
          ].map(([id, title]) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => {
                setView(id);
                setReset((value) => value + 1);
              }}
            >
              {title}
            </button>
          ))}
          <button aria-label="Reset view" onClick={overview}>
            <RotateCcw size={15} />
          </button>
        </div>
        <span className="interaction-hint">
          Drag to orbit · Scroll to zoom · Select a component
        </span>
        <div className="scene-options">
          <button aria-pressed={labels} onClick={() => setLabels(!labels)}>
            Labels
          </button>
          <button
            aria-expanded={configuration}
            onClick={() => setConfiguration(!configuration)}
          >
            <Layers3 size={15} />
            Assembly
          </button>
          <button
            aria-label="About this model"
            onClick={() => navigate(route.part, 'model-notes.md')}
          >
            Model notes
          </button>
        </div>
      </footer>
      {configuration && (
        <section className="assembly-panel" aria-label="Assembly controls">
          <div className="panel-heading">
            <h2>Assembly</h2>
            <button
              aria-label="Close assembly controls"
              onClick={() => setConfiguration(false)}
            >
              <X size={17} />
            </button>
          </div>
          <label>
            <input
              type="checkbox"
              checked={wiring}
              onChange={(event) => setWiring(event.target.checked)}
            />
            Cable routing <span>Illustrative</span>
          </label>
          <button
            className="source-link"
            onClick={() => navigate(route.part, 'model-notes.md#wiring')}
          >
            11-09 schematic <ArrowUpRight size={16} />
          </button>
          <label>
            <input
              type="checkbox"
              checked={cutaway}
              onChange={(event) => setCutaway(event.target.checked)}
            />
            Cutaway
          </label>
          <button
            className="detach-button"
            onClick={() => {
              setSettled(undefined);
              setDetached(!detached);
            }}
          >
            {detached ? <ArrowDown size={16} /> : <Layers3 size={16} />}
            {detached ? 'Attach top deck' : 'Detach top deck'}
          </button>
          <p role="status">
            {settled === detached
              ? detached
                ? 'Detached'
                : 'Attached'
              : 'Moving…'}
          </p>
        </section>
      )}
      {route.doc && (
        <Files
          document={route.doc}
          entries={entries}
          selected={route.part}
          navigate={navigate}
          close={() => {
            navigate(route.part);
            requestAnimationFrame(() => filesButton.current?.focus());
          }}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
