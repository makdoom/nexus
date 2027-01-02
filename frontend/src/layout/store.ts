import { create } from "zustand";
import * as Layout from "./layout";
import { getNewId } from "@/lib/utils";

type LayoutStore = {
  layout: Layout.LayoutType;

  // UI actions
  addTab: (options?: Layout.AddTabOptions) => { tabId: string; paneId: string };
  setActiveTab: (tabId: string) => void;
  closeTab: (tabId: string) => Layout.LayoutType;

  attach: (paneId: string, sessionId: string) => void;
};

export const useLayoutStore = create<LayoutStore>((set, get) => ({
  layout: Layout.newLayout(getNewId("tab"), getNewId("pane")),

  addTab: (options = {}) => {
    const tabId = getNewId("tab");
    const paneId = getNewId("pan");

    set((state) => ({
      layout: Layout.addTab(state.layout, tabId, paneId, options).layout,
    }));
    return { tabId, paneId };
  },

  setActiveTab: (tabId) =>
    set((s) => ({ layout: Layout.setActiveTab(s.layout, tabId) })),

  closeTab: (tabId) => {
    const next = Layout.closeTab(get().layout, tabId, {
      tabId: getNewId("tab"),
      paneId: getNewId("pane"),
    }).layout;
    set({ layout: next });
    return next;
  },

  attach: (paneId, sessionId) =>
    set((s) => ({ layout: Layout.attachSession(s.layout, paneId, sessionId) })),
}));
