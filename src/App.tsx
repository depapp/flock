import { Renderer, mergeStatements } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { streamProgram } from "./api";
import { layout, useBlock } from "./flock/layout";
import { Pane } from "./flock/Pane";
import paneCss from "./flock/pane.css?inline";
import { isElectron, wm } from "./flock/windows";
import { library } from "./openui/library";
import { FlockContext, type FlockHost } from "./openui/store";

wm.css = paneCss;

const IDEAS = ["Budget for a week in Tokyo", "Should I buy or lease a car?", "Pizza for a party of 12", "How long to charge an EV on a road trip?"];

const titleOf = (program: string) => /root\s*=\s*Flock\(\s*"((?:[^"\\]|\\.)*)"/.exec(program)?.[1] ?? "";

function Source({ program, streaming }: { program: string; streaming: boolean }) {
  const origin = useBlock("source", 420, 320);
  return (
    <Pane paneKey="source" title="OpenUI Lang" kind="source" geo={origin && { ...origin, w: 420, h: 320 }} onSettle={(h) => layout.pin("source", { x: h.geo.x, y: h.geo.y })}>
      <pre className="source">
        {program || "…"}
        {streaming && <span className="caret" />}
      </pre>
    </Pane>
  );
}

export function App() {
  const [intent, setIntent] = useState("");
  const [program, setProgram] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [initialState, setInitialState] = useState<Record<string, unknown> | undefined>();
  const [showSource, setShowSource] = useState(false);
  const [dismissed, setDismissed] = useState<Map<string, string>>(new Map());
  const [settledAt, setSettledAt] = useState(0);
  const uiState = useRef<Record<string, unknown>>({});
  const abort = useRef<AbortController | null>(null);
  const live = useRef({ program, dismissed, streaming });
  live.current = { program, dismissed, streaming };
  const blocked = useSyncExternalStore(wm.subscribe, wm.isBlocked);

  const ask = useCallback(async (text: string, change: boolean) => {
    const wanted = text.trim();
    if (!wanted) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const base = change && live.current.program ? live.current.program : undefined;
    setError(null);
    setStreaming(true);
    if (!base) {
      setProgram("");
      setDismissed(new Map());
      uiState.current = {};
      setInitialState(undefined);
      setGeneration((g) => g + 1);
    }
    const merge = (t: string) => (base ? mergeStatements(base, t) : t);
    try {
      const request = { intent: wanted, program: base, state: base ? uiState.current : undefined, closed: base ? [...live.current.dismissed.values()] : undefined };
      const final = await streamProgram(request, (t) => setProgram(merge(t)), controller.signal);
      setProgram(merge(final));
      if (base) {
        // Keep what the user dragged; the remount lets re-declared $variables take new defaults.
        const redeclared = new Set([...final.matchAll(/^\s*(\$\w+)\s*=/gm)].map((m) => m[1]));
        setInitialState(Object.fromEntries(Object.entries(uiState.current).filter(([k]) => !redeclared.has(k))));
        setDismissed(new Map());
        setGeneration((g) => g + 1);
      }
      setIntent("");
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Something went wrong.");
      if (!base) setProgram(null);
      else setProgram(base);
    } finally {
      if (abort.current === controller) {
        setStreaming(false);
        setSettledAt(performance.now() + 900);
      }
    }
  }, []);

  const host = useMemo<FlockHost>(
    () => ({
      dismissed: new Set(dismissed.keys()),
      dismiss: (key, title) => setDismissed((d) => new Map(d).set(key, title)),
      combine: (a, b) => {
        if (live.current.streaming) return;
        void ask(`Merge windows "${a}" and "${b}".`, true);
      },
      settledAt,
    }),
    [dismissed, settledAt, ask],
  );

  const clear = () => {
    abort.current?.abort();
    setStreaming(false);
    setProgram(null);
    setError(null);
    setShowSource(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && clear();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onScreen = program !== null;
  const title = onScreen ? titleOf(program) : "";

  return (
    <div className={`nest ${isElectron ? "nest-app" : "nest-web"}`}>
      <header className="nest-bar">
        <span className="brand">
          <span className="brand-mark" aria-hidden />
          Flock
        </span>
        <span className="nest-title">{title || (onScreen ? "…" : "The answer is a flock of windows")}</span>
        <span className="nest-actions">
          {onScreen && (
            <>
              <button type="button" className={`icon-btn ${showSource ? "active" : ""}`} onClick={() => setShowSource((v) => !v)} title="Show the OpenUI Lang behind these windows" aria-label="Show OpenUI Lang">
                {"</>"}
              </button>
              <button type="button" className="icon-btn" onClick={() => layout.gather()} title="Line the windows up again">
                Gather
              </button>
              <button type="button" className="icon-btn" onClick={clear} title="Close every window (Esc)">
                Clear
              </button>
            </>
          )}
          {isElectron && (
            <button type="button" className="icon-btn" onClick={() => window.close()} aria-label="Quit Flock" title="Quit">
              ×
            </button>
          )}
        </span>
      </header>

      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(intent, onScreen);
        }}
      >
        <input
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          placeholder={onScreen ? "Change it: “add a flight cost”, or ask something new" : "Ask anything with numbers in it…"}
          aria-label="Ask Flock"
          autoFocus
        />
        {onScreen && (
          <button type="button" className="btn btn-outline" disabled={!intent.trim()} onClick={() => void ask(intent, false)} title="Start over with this question">
            New
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={!intent.trim()}>
          {streaming ? "…" : onScreen ? "Change" : "Ask"}
        </button>
      </form>

      {!onScreen && (
        <div className="ideas">
          {IDEAS.map((idea) => (
            <button key={idea} type="button" className="chip" onClick={() => void ask(idea, false)}>
              {idea}
            </button>
          ))}
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {blocked && (
        <p className="blocked">
          Your browser blocked the windows. Allow pop-ups for this site (the icon at the right of the address bar), then ask again. Until then the answer is shown here.
        </p>
      )}
      {!isElectron && !onScreen && (
        <p className="pitch">
          Every part of the answer opens as its own window. Drag a window along its rail to change a number, resize one to change a quantity, click one to pick it, and drop one card on another to merge them. The other windows react as you move.
        </p>
      )}

      <FlockContext.Provider value={host}>
        {onScreen && (
          <Renderer key={generation} response={program} library={library} isStreaming={streaming} initialState={initialState} onStateUpdate={(s) => (uiState.current = s)} />
        )}
        {onScreen && showSource && <Source program={program} streaming={streaming} />}
      </FlockContext.Provider>
    </div>
  );
}
