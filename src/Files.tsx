import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowDownToLine,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  Search,
  X,
  ArrowLeft,
  ExternalLink,
} from 'lucide-react';
import { asset, routeHash } from './parts';

export type DocEntry = { title: string; path: string; folder: string };

function Diagram({ source }: { source: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    import('mermaid').then(async ({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'neutral',
        fontFamily: 'Arial, sans-serif',
        suppressErrorRendering: true,
      });
      try {
        const { svg } = await mermaid.render(
          `diagram-${crypto.randomUUID()}`,
          source,
        );
        if (active && ref.current) ref.current.innerHTML = svg;
      } catch {
        if (active) setFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [source]);
  return (
    <figure className="diagram">
      {failed ? (
        <>
          <figcaption>Diagram source — rendering unavailable</figcaption>
          <pre>{source}</pre>
        </>
      ) : (
        <div ref={ref} aria-label="Project architecture diagram" />
      )}
      <details>
        <summary>View diagram source</summary>
        <pre>{source}</pre>
      </details>
    </figure>
  );
}

function slug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function docRelative(current: string, href: string) {
  const url = new URL(href, `https://docs.invalid/${current}`);
  return {
    path: decodeURIComponent(url.pathname.slice(1)),
    anchor: decodeURIComponent(url.hash.slice(1)),
  };
}

export function Files({
  document,
  entries,
  selected,
  navigate,
  close,
}: {
  document: string;
  entries: DocEntry[];
  selected?: string;
  navigate: (part?: string, doc?: string) => void;
  close: () => void;
}) {
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState('loading');
  const dialog = useRef<HTMLDialogElement>(null);
  const article = useRef<HTMLElement>(null);
  const [path, anchor] = document.split('#');
  const entry = entries.find((item) => item.path === path);
  const [unavailable, setUnavailable] = useState<string>();
  const isBrowser = document === 'browse';
  const folders = [...new Set(entries.map((item) => item.folder))];

  useEffect(() => {
    const previous = window.document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => {
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    if (isBrowser) return;
    if (!entry) {
      setStatus('missing');
      return;
    }
    const controller = new AbortController();
    setStatus('loading');
    fetch(asset(`content/${path}`), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Document unavailable');
        return response.text();
      })
      .then((content) => {
        // MkDocs attributes are display hints, not content. Keep original downloads untouched.
        setText(
          content
            .replace(/\{(?:height|width)="[^"]*"\}/g, '')
            .replace(/^\[TOC\]\s*$/gm, ''),
        );
        setStatus('ready');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setStatus('error');
      });
    return () => controller.abort();
  }, [path, !!entry, isBrowser]);

  useEffect(() => {
    if (status !== 'ready') return;
    article.current?.scrollTo(0, 0);
    if (anchor)
      requestAnimationFrame(() => {
        article.current
          ?.querySelector(`[id="${CSS.escape(anchor)}"]`)
          ?.scrollIntoView();
      });
  }, [status, anchor]);

  const visible = entries.filter(
    (item) =>
      (!folder || item.folder === folder) &&
      `${item.title} ${item.path}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <dialog
      ref={dialog}
      className="files-dialog"
      aria-labelledby="files-heading"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className="files-header">
        <div className="files-brand">
          <FolderOpen size={20} />
          <h2 id="files-heading">Project files</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close project files"
          onClick={close}
        >
          <X size={21} />
        </button>
      </header>
      <div className="files-layout">
        <nav
          className={`file-sidebar ${!isBrowser ? 'reading' : ''}`}
          aria-label="Documentation folders"
        >
          <label className="file-search">
            <Search size={16} />
            <input
              placeholder="Find a file…"
              aria-label="Find a file"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <button
            className={`folder-button ${folder === '' ? 'active' : ''}`}
            onClick={() => setFolder('')}
          >
            <Folder size={17} />
            All project files<span>{entries.length}</span>
          </button>
          {folders.map((name) => (
            <button
              key={name}
              className={`folder-button ${folder === name ? 'active' : ''}`}
              onClick={() => setFolder(name)}
            >
              <Folder size={16} />
              {name}
              <ChevronRight size={13} />
            </button>
          ))}
        </nav>
        <div className="file-main">
          <div className="breadcrumbs">
            <button onClick={() => navigate(selected, 'browse')}>
              columbot
            </button>
            <ChevronRight size={13} />
            <button
              onClick={() => {
                setFolder(entry?.folder || '');
                navigate(selected, 'browse');
              }}
            >
              {entry?.folder || folder || 'Project files'}
            </button>
            {entry && (
              <>
                <ChevronRight size={13} />
                <span>{path.split('/').at(-1)}</span>
              </>
            )}
          </div>
          {isBrowser ? (
            <div className="file-browser">
              <div className="browser-title">
                <div>
                  <h3>{folder || 'Project files'}</h3>
                </div>
                <span className="file-count mono">{visible.length} FILES</span>
              </div>
              <div className="file-table-heading mono">
                <span>NAME</span>
                <span>LOCATION</span>
                <span>TYPE</span>
              </div>
              {visible.map((item) => (
                <a
                  className="file-row"
                  href={routeHash(selected, item.path)}
                  key={item.path}
                  onClick={(event) => {
                    event.preventDefault();
                    navigate(selected, item.path);
                  }}
                >
                  <span>
                    <FileText size={18} />
                    <b>{item.title}</b>
                  </span>
                  <span>{item.folder}</span>
                  <span className="mono">
                    MD
                    <ChevronRight size={15} />
                  </span>
                </a>
              ))}
              {!visible.length && (
                <p className="empty-files">
                  No matching files. Try another name.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="document-toolbar">
                <button onClick={() => navigate(selected, 'browse')}>
                  <ArrowLeft size={15} />
                  All files
                </button>
                {entry && (
                  <a href={asset(`content/${path}`)} download>
                    <ArrowDownToLine size={15} />
                    Markdown source
                  </a>
                )}
              </div>
              <article
                className="document-preview"
                ref={article}
                aria-live="polite"
              >
                {status === 'loading' && <p>Opening document…</p>}
                {status === 'missing' && (
                  <>
                    <h1>Outside this field guide</h1>
                    <p>
                      This reference is missing or is not in the approved public
                      index. No private repository files are included.
                    </p>
                    <code>{path}</code>
                    <p>
                      <button onClick={() => navigate(selected, 'browse')}>
                        Browse available files
                      </button>
                    </p>
                  </>
                )}
                {status === 'error' && (
                  <>
                    <h1>Could not open this document</h1>
                    <p>
                      Check your connection, then reopen the file. The parts
                      list is still available.
                    </p>
                  </>
                )}
                {status === 'ready' && (
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ children }) => (
                        <h1 id={slug(String(children))}>{children}</h1>
                      ),
                      h2: ({ children }) => (
                        <h2 id={slug(String(children))}>{children}</h2>
                      ),
                      h3: ({ children }) => (
                        <h3 id={slug(String(children))}>{children}</h3>
                      ),
                      h4: ({ children }) => (
                        <h4 id={slug(String(children))}>{children}</h4>
                      ),
                      pre: ({ children }) => (
                        <div className="code-block">{children}</div>
                      ),
                      code: ({ className, children }) =>
                        className === 'language-mermaid' ? (
                          <Diagram source={String(children)} />
                        ) : (
                          <code className={className}>{children}</code>
                        ),
                      img: ({ src, alt }) => (
                        <img
                          loading="lazy"
                          src={
                            src && !/^https?:/.test(src)
                              ? asset(`content/${docRelative(path, src).path}`)
                              : src
                          }
                          alt={alt || ''}
                        />
                      ),
                      a: ({ href, children }) => {
                        if (!href) return <span>{children}</span>;
                        if (/^(https?:|mailto:)/.test(href))
                          return (
                            <a href={href} target="_blank" rel="noreferrer">
                              {children}
                              <ExternalLink size={11} />
                            </a>
                          );
                        if (href.startsWith('#')) {
                          return (
                            <a
                              href={routeHash(selected, `${path}${href}`)}
                              onClick={(event) => {
                                event.preventDefault();
                                navigate(selected, `${path}${href}`);
                              }}
                            >
                              {children}
                            </a>
                          );
                        }
                        if (
                          path === 'model-notes.md' &&
                          href === '../models/cad-report.json'
                        )
                          return (
                            <a href={asset('models/cad-report.json')} download>
                              {children}
                            </a>
                          );
                        const ref = docRelative(path, href);
                        if (ref.path.endsWith('.md')) {
                          const target =
                            ref.path + (ref.anchor ? `#${ref.anchor}` : '');
                          return (
                            <a
                              href={routeHash(selected, target)}
                              onClick={(event) => {
                                event.preventDefault();
                                navigate(selected, target);
                              }}
                            >
                              {children}
                            </a>
                          );
                        }
                        return (
                          <a
                            href={asset(`content/${ref.path}`)}
                            download
                            onClick={async (event) => {
                              event.preventDefault();
                              const response = await fetch(
                                asset('content/references.json'),
                              );
                              const inventory = await response.json();
                              if (!inventory.assets.includes(ref.path)) {
                                setUnavailable(href);
                                return;
                              }
                              const link = window.document.createElement('a');
                              link.href = asset(`content/${ref.path}`);
                              link.download =
                                ref.path.split('/').at(-1) || 'reference';
                              link.click();
                            }}
                          >
                            {children}
                          </a>
                        );
                      },
                    }}
                  >
                    {text}
                  </ReactMarkdown>
                )}
              </article>
            </>
          )}
          {unavailable && (
            <div className="reference-warning" role="alert">
              <span>
                Reference not included: <code>{unavailable}</code>. Check
                original checkout; no private/local files are published.
              </span>
              <button
                aria-label="Dismiss reference warning"
                onClick={() => setUnavailable(undefined)}
              >
                <X size={15} />
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
