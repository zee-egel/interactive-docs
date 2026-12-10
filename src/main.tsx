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
  ArrowLeft,
  ArrowUpRight,
  Box,
  CircleHelp,
  FolderOpen,
  Layers3,
  MousePointer2,
  RotateCcw,
  Tag,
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
          src={asset('models/assembly-v3-cad.png')}
          alt="Columbot assembly from the source FreeCAD file"
        />
      </div>
    ) : (
      this.props.children
    );
  }
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [hovered, setHovered] = useState<string>();
  const [components, setComponents] = useState(false);
  const [configuration, setConfiguration] = useState(false);
  const [reset, setReset] = useState(0);
  const [view, setView] = useState('perspective');
  const [labels, setLabels] = useState(true);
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
    navigate(id, route.doc);
  }
  function overview() {
    setView('perspective');
    setReset((value) => value + 1);
    navigate(undefined, route.doc);
  }

  return (
    <main
      className="workbench"
      data-panel={configuration || components || !!part}
    >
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
      <div className="scene-stage" data-testid="scene" data-ready={ready}>
        <SceneBoundary onFailure={() => setFailed(true)}>
          <Suspense fallback={null}>
            <Scene
              selected={configuration ? undefined : route.part}
              hovered={hovered}
              onSelect={select}
              onHover={setHovered}
              reduced={reduced}
              reset={reset}
              view={view}
              labels={labels}
              onReady={() => setReady(true)}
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
          <span className="brand-mark" aria-hidden="true">
            <Box size={23} strokeWidth={1.5} />
          </span>
          <span className="brand-name">
            Christopher Columbot<small>Hardware field guide</small>
          </span>
        </a>
        <span className="header-edition">Columbot / Assembly 03</span>
        <nav aria-label="Documentation">
          <button
            aria-expanded={!configuration && (components || !!part)}
            onClick={() => {
              setComponents(configuration || !components);
              setConfiguration(false);
            }}
          >
            <Layers3 size={16} />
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

      <div className="viewport-heading">
        <p className="eyebrow">Assembly explorer</p>
        <h1>Christopher Columbot</h1>
        <p>Three wheels. One autonomous robot.</p>
      </div>
      <div className="viewport-caption">
        <span>
          <span className="status-dot" />
          Source-aligned assembly
        </span>
        <button onClick={() => navigate(route.part, 'model-notes.md')}>
          FreeCAD v3 · Illustrative details <ArrowUpRight size={13} />
        </button>
      </div>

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
          <MousePointer2 size={13} /> Drag to orbit <span>Scroll to zoom</span>
        </span>
        <div className="scene-options">
          <button aria-pressed={labels} onClick={() => setLabels(!labels)}>
            <Tag size={15} />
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
            <CircleHelp size={15} />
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
          <p className="panel-description">
            Positions follow Mecanum_assemblyv3.FCStd. No guessed V2 chassis
            placements or geometry cut to hide intersections.
          </p>
          <dl className="assembly-facts">
            <div>
              <dt>Source components</dt>
              <dd>17</dd>
            </div>
            <div>
              <dt>CAD envelope</dt>
              <dd>260 × 254 × 68 mm</dd>
            </div>
            <div>
              <dt>Wheel diameter</dt>
              <dd>80 mm · estimated</dd>
            </div>
            <div>
              <dt>Materials & board details</dt>
              <dd>Illustrative</dd>
            </div>
          </dl>
          <p>
            Source CAD contains three small envelope intersections. Electronics
            use detailed representations inside those envelopes; original
            placements stay unchanged.
          </p>
          <button
            className="source-link"
            onClick={() => navigate(route.part, 'model-notes.md')}
          >
            Source & limitations <ArrowUpRight size={16} />
          </button>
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
