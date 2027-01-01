export type PaneState =
  | { kind: "starting" }
  | { kind: "running"; sessionId: string }
  | { kind: "ended"; sessionId: string; status: number }
  | { kind: "error"; message: string }
  | { kind: "empty" };

export type SplitDirection = "side-by-side" | "stacked";

export type PaneNode = {
  kind: "pane";
  id: string;
  state: PaneState;
  /** Set on panes created from an SSH Profile: the profile to (re)dial. */
  profileId?: string;
  /** Display name for an SSH pane, e.g. "deploy@10.0.0.5". */
  label?: string;
};

export interface SplitNode {
  kind: "split";
  id: string;
  /** Names the resulting arrangement: side-by-side is left/right, stacked is top/bottom. */
  direction: SplitDirection;
  /** The first child's share of the split's space, clamped to [FRACTION_MIN, FRACTION_MAX]. */
  fraction: number;
  children: [Node, Node];
}

export type Node = PaneNode | SplitNode;

export type Tab = {
  id: string;
  title: string;
  root: Node;
};

export type LayoutType = {
  tabs: Tab[];
  activeTabId: string;
};

export interface StructuralResult {
  layout: LayoutType;
  released: string[];
}

export type AddTabOptions = {
  title?: string;
  profileId?: string;
  label?: string;
};

export const newLayout = (tabId: string, paneId: string): LayoutType => ({
  tabs: [{ id: tabId, title: "zsh - Terminal", root: pane(paneId) }],
  activeTabId: tabId,
});

const pane = (
  id: string,
  state: PaneState = { kind: "starting" },
  opts: Omit<AddTabOptions, "title"> = {},
) => {
  const node: PaneNode = { kind: "pane", id, state };

  if (!node.profileId) node.profileId = opts.profileId;
  if (!node.label) node.label = opts.label;

  return node;
};

export const addTab = (
  layout: LayoutType,
  tabId: string,
  paneId: string,
  options: AddTabOptions,
): StructuralResult => {
  const tab: Tab = {
    id: tabId,
    title: options.title || "zsh - local terminal",
    root: pane(paneId, undefined, options),
  };

  return {
    layout: { tabs: [...layout.tabs, tab], activeTabId: tabId },
    released: [],
  };
};

export const setActiveTab = (layout: LayoutType, tabId: string): LayoutType => {
  if (!layout.tabs.some((t) => t.id === tabId)) return layout;
  return { ...layout, activeTabId: tabId };
};

const freshTabNode = (freshTab: { tabId: string; paneId: string }): Tab => {
  return { id: freshTab.tabId, title: "Terminal", root: pane(freshTab.paneId) };
};

const survivingActiveTabId = (layout: LayoutType, tabs: Tab[]): string => {
  return tabs.some((t) => t.id === layout.activeTabId)
    ? layout.activeTabId
    : tabs[0].id;
};

const stateSessionId = (state: PaneState): string | undefined => {
  return state.kind === "running" || state.kind === "ended"
    ? state.sessionId
    : undefined;
};

const collectSessionIds = (root: Node): string[] => {
  if (root.kind === "pane") {
    const id = stateSessionId(root.state);
    return id ? [id] : [];
  }
  return [
    ...collectSessionIds(root.children[0]),
    ...collectSessionIds(root.children[1]),
  ];
};

// TODO: need to comback here once we implement split node
// Closing a tab closes every session in it.
export const closeTab = (
  layout: LayoutType,
  tabId: string,
  freshTab: { tabId: string; paneId: string },
): StructuralResult => {
  const tab = layout.tabs.find((t) => t.id === tabId);
  if (!tab) return { layout, released: [] };

  let tabs = layout.tabs.filter((t) => t.id !== tabId);
  if (tabs.length === 0) tabs = [freshTabNode(freshTab)];

  return {
    layout: { tabs, activeTabId: survivingActiveTabId(layout, tabs) },
    released: collectSessionIds(tab.root),
  };
};
