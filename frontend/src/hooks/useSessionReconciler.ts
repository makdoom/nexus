import { findPane, iterPanes, LayoutType } from "@/layout/layout";
import { useLayoutStore } from "@/layout/store";
import { RefObject, useEffect, useRef } from "react";
import { Manager } from "../../bindings/github.com/makdoom/nexus/internal/session";

export const useSessionReconciler = ({
  abandoned,
}: {
  abandoned: RefObject<Set<string>>;
}) => {
  const layout = useLayoutStore((state) => state.layout);

  const inflight = useRef(new Map<string, boolean>());
  const prevRef = useRef<LayoutType | null>(null);
  const released = useRef(new Set<string>());
  const deferred = useRef(
    new Map<string, { sessionId: string; status: number }>(),
  );

  const releaseSession = (sessionId: string) => {
    if (released.current.has(sessionId)) return;
    released.current.add(sessionId);
    // terminals.dispose(sessionId);
    Manager.Close(sessionId).catch((err) => {
      console.error(`failed to release session ${sessionId}:`, err);
    });
  };

  const createSession = (paneId: string) => {
    const create = Manager.CreateLocal();
    create
      .then((info) => {
        inflight.current.delete(paneId);

        const wasAbandoned = abandoned.current.has(paneId);
        abandoned.current.delete(paneId);
        if (!info) {
          // failCreation(paneId, "no session started");
          return;
        }

        const store = useLayoutStore.getState();
        const pane = findPane(store.layout, paneId);
        if (wasAbandoned || !pane || pane.state.kind !== "starting") {
          // The pane moved on (closed) before its session landed: drop the
          // orphan.
          releaseSession(info.id);
          return;
        }

        store.attach(pane.id, info.id);
      })
      .catch((err: unknown) => {
        inflight.current.delete(paneId);
        abandoned.current.delete(paneId);
        // failCreation(paneId, describeError(err));
      });
  };

  useEffect(() => {
    for (const pane of iterPanes(layout)) {
      if (pane.state.kind !== "starting" || inflight.current.has(pane.id))
        continue;

      inflight.current.set(pane.id, true);
      createSession(pane.id);
    }

    const prev = prevRef.current;
    if (prev) {
      const displayed = new Map<string, string>();
      for (const pane of iterPanes(layout)) {
        if (pane.state.kind === "running" || pane.state.kind === "ended") {
          displayed.set(pane.state.sessionId, pane.id);
        }
      }

      for (const pane of iterPanes(prev)) {
        if (pane.state.kind !== "running" && pane.state.kind !== "ended")
          continue;

        const sid = pane.state.sessionId;
        if (displayed.has(sid)) continue;

        if (pane.state.kind === "ended") {
          const next = findPane(layout, pane.id);
          if (next && next.state.kind === "starting") {
            deferred.current.set(pane.id, {
              sessionId: sid,
              status: pane.state.status,
            });
            continue;
          }
        }

        releaseSession(sid);
      }

      for (const [paneId, pending] of [...deferred.current]) {
        const pane = findPane(layout, paneId);
        if (!pane) {
          releaseSession(paneId);
          deferred.current.delete(paneId);
          continue;
        }

        const state = pane.state;
        if (
          state.kind === "error" ||
          ((state.kind === "running" || state.kind === "ended") &&
            state.sessionId !== pending.sessionId)
        ) {
          releaseSession(pending.sessionId);
          deferred.current.delete(paneId);
        } else if (
          state.kind === "ended" &&
          state.sessionId === pending.sessionId
        ) {
          deferred.current.delete(paneId);
        }
      }
    }

    prevRef.current = layout;
  }, [layout]);
};
