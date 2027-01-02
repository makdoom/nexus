// Per-session xterm.js registry (ADR-0004). React renders the pane tree; the
// registry owns the terminals. Each Terminal opens into a persistent host
// div that outlives React reconciliation: pane components attach and detach
// the host as the tree rearranges, and a terminal is disposed only when its
// session is released — never on pane unmount. Recreating a Terminal on
// layout change is the bug this registry exists to prevent: a fresh
// instance is blank, and a mid-run shell's screen and scrollback are lost.

import { Events } from "@wailsio/runtime";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";

import {
  SESSION_OUTPUT_EVENT,
  type SessionOutputPayload,
} from "@/sessionEvents";
import { xtermTheme } from "@/xtermTheme";
import { Manager } from "../../bindings/github.com/makdoom/nexus/internal/session";

const TERM_FONT = "JetBrains Mono Variable";
const TERM_FONT_SIZE = 13;
// All-match highlighting for in-Pane search, in the Signal accent family
// (the selection tint is the accent at ~28% over the surface; the active
// match sits a step brighter so navigation is visible).
const SEARCH_DECORATIONS = {
  matchBackground: "#322553",
  activeMatchBackground: "#553990",
  matchOverviewRuler: "#8b5cf6",
  activeMatchColorOverviewRuler: "#a78bfa",
};
// Trailing debounce for PTY resizes: a divider drag produces a stream of
// grid changes, and only the last one per interval reaches the PTY.
const RESIZE_DEBOUNCE_MS = 100;

interface Entry {
  term: Terminal;
  fit: FitAddon;
  search: SearchAddon;
  host: HTMLDivElement;
  observer: ResizeObserver;
  offOutput: () => void;
  cancelResize: () => void;
}

const entries = new Map<string, Entry>();
const opening = new Map<string, Promise<HTMLDivElement>>();
// Sessions released while their terminal was still opening: the in-flight
// creation must not resurrect a terminal for them.
const disposed = new Set<string>();

// The terminal's webfont, loaded once per page: xterm caches character
// metrics on first measure (at open), so every terminal is opened after the
// font is available. A stalled load degrades to the fallback font.
let fontPromise: Promise<void> | undefined;
function loadTermFont(): Promise<void> {
  fontPromise ??= new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1000);
    document.fonts
      .load(`${TERM_FONT_SIZE}px "${TERM_FONT}"`)
      .then(() => {
        clearTimeout(timer);
        resolve();
      })
      .catch(() => {
        clearTimeout(timer);
        resolve();
      });
  });
  return fontPromise;
}

function createEntry(sessionId: string): Entry {
  const host = document.createElement("div");
  host.className = "h-full w-full";

  const term = new Terminal({
    fontFamily: TERM_FONT,
    fontSize: TERM_FONT_SIZE,
    lineHeight: 1.6,
    cursorBlink: true,
    scrollback: 10000,
    theme: xtermTheme,
    // The search addon's match highlighting uses the decorations API,
    // which xterm gates behind this opt-in.
    allowProposedApi: true,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  // In-Pane search (ticket 04): one addon per Terminal, so each pane's
  // matches are independent by construction.
  const search = new SearchAddon();
  term.loadAddon(search);
  term.open(host);

  term.onData((data) => {
    Manager.Write(sessionId, data).catch((err) => {
      console.error(`failed to write to session ${sessionId}:`, err);
    });
  });

  // Grid changes carry the resize to the PTY, debounced so a divider drag
  // does not hammer the pty. Listeners are disposed with the terminal.
  let resizeTimer: number | undefined;
  term.onResize(({ cols, rows }) => {
    if (resizeTimer !== undefined) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resizeTimer = undefined;
      Manager.Resize(sessionId, { Rows: rows, Cols: cols }).catch((err) => {
        console.error(`failed to resize session ${sessionId}:`, err);
      });
    }, RESIZE_DEBOUNCE_MS);
  });
  const cancelResize = () => {
    if (resizeTimer !== undefined) {
      window.clearTimeout(resizeTimer);
      resizeTimer = undefined;
    }
  };

  // The output subscription lives as long as the terminal, so an
  // unattached terminal (background tab) keeps its buffer current and a
  // re-attach shows the screen the session actually has.
  const offOutput = Events.On(SESSION_OUTPUT_EVENT, (ev) => {
    const payload = ev.data as SessionOutputPayload | null;
    if (payload && payload.id === sessionId) term.write(payload.data);
  });

  // Keep the grid in step with the host (window resizes, splits, re-attach).
  // A detached or zero-sized host is skipped: fitting a 0×0 element would
  // collapse the grid and send a 0×0 resize to the PTY.
  const observer = new ResizeObserver(() => {
    if (host.clientWidth === 0 || host.clientHeight === 0) return;
    fit.fit();
  });
  observer.observe(host);

  return { term, fit, search, host, observer, offOutput, cancelResize };
}

/** Idempotently create and open the terminal for a session, returning its
 *  persistent host div. Concurrent callers (StrictMode double-effects)
 *  share one creation promise per session, so a session is never created
 *  twice. */
export function open(sessionId: string): Promise<HTMLDivElement> {
  const existing = entries.get(sessionId);
  if (existing) return Promise.resolve(existing.host);
  const inflight = opening.get(sessionId);
  if (inflight) return inflight;

  const promise = loadTermFont().then(() => {
    if (disposed.has(sessionId)) {
      disposed.delete(sessionId);
      throw new Error(
        `session ${sessionId} was released before its terminal opened`,
      );
    }
    // The font promise is shared, so re-check: another caller may have
    // created the entry while it was settling.
    const done = entries.get(sessionId);
    if (done) return done.host;
    const entry = createEntry(sessionId);
    entries.set(sessionId, entry);
    disposed.delete(sessionId); // stale tombstone from a raced dispose
    return entry.host;
  });
  opening.set(sessionId, promise);
  promise
    .finally(() => opening.delete(sessionId))
    .catch(() => {
      // The caller handles the rejection; swallow only this cleanup chain
      // so it cannot surface as an unhandled rejection.
    });
  return promise;
}

/** Fit the session's terminal to its host, if the host is laid out. */
export function fit(sessionId: string): void {
  const entry = entries.get(sessionId);
  if (!entry) return;
  if (entry.host.clientWidth === 0 || entry.host.clientHeight === 0) return;
  entry.fit.fit();
}

/** Give the session's terminal keyboard focus (no-op if detached). */
export function focus(sessionId: string): void {
  entries.get(sessionId)?.term.focus();
}

/** As-you-type search: find `query` keeping the current match anchored.
 *  An empty query clears the highlights. */
export function search(sessionId: string, query: string): boolean {
  const entry = entries.get(sessionId);
  if (!entry) return false;
  if (!query) {
    clearSearch(sessionId);
    return false;
  }
  return entry.search.findNext(query, {
    incremental: true,
    decorations: SEARCH_DECORATIONS,
  });
}

// Next or previous match from the current match. An empty query is a
// no-op: an empty pattern would match every position in the buffer.
export function findNext(sessionId: string, query: string): boolean {
  if (!query) return false;
  return (
    entries.get(sessionId)?.search.findNext(query, {
      decorations: SEARCH_DECORATIONS,
    }) ?? false
  );
}

export function findPrevious(sessionId: string, query: string): boolean {
  if (!query) return false;
  return (
    entries.get(sessionId)?.search.findPrevious(query, {
      decorations: SEARCH_DECORATIONS,
    }) ?? false
  );
}

/** Remove all search highlights. Safe for a session with no terminal.
 *  The addon's active match is a real text selection and
 *  clearDecorations() leaves it, so clear it explicitly. */
export function clearSearch(sessionId: string): void {
  const entry = entries.get(sessionId);
  if (!entry) return;
  entry.search.clearDecorations();
  entry.term.clearSelection();
}

/** Release a session's terminal: the only place a Terminal is disposed.
 *  Safe to call for a session with no terminal. */
export function dispose(sessionId: string): void {
  const entry = entries.get(sessionId);
  if (entry) {
    entries.delete(sessionId);
    entry.cancelResize();
    entry.observer.disconnect();
    entry.offOutput();
    entry.term.dispose();
    entry.host.remove();
  }
  if (opening.has(sessionId)) {
    // A creation is in flight: tombstone it so its settling promise cannot
    // resurrect a terminal for a session Go has already closed.
    opening.delete(sessionId);
    disposed.add(sessionId);
  }
}
