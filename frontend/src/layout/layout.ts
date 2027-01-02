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

export function iterPanes(layout: LayoutType): PaneNode[] {
  const out: PaneNode[] = [];
  for (const tab of layout.tabs) collectPanes(tab.root, out);
  return out;
}

// TODO: need to re-check again
const collectPanes = (root: Node, out: PaneNode[]) => {
  if (root.kind === "pane") {
    out.push(root);
    return;
  }
  collectPanes(root.children[0], out);
  collectPanes(root.children[1], out);
};

export const findPane = (
  layout: LayoutType,
  paneId: string,
): PaneNode | undefined => {
  for (const tab of layout.tabs) {
    const pane = findPaneIn(tab.root, paneId);
    if (pane) return pane;
  }
  return undefined;
};

const findPaneIn = (root: Node, paneId: string): PaneNode | undefined => {
  if (root.kind === "pane") return root.id === paneId ? root : undefined;
  return (
    findPaneIn(root.children[0], paneId) ?? findPaneIn(root.children[1], paneId)
  );
};

const findTabByPane = (layout: LayoutType, paneId: string): Tab | undefined => {
  return layout.tabs.find((tab) => findPaneIn(tab.root, paneId) !== undefined);
};

export const attachSession = (
  layout: LayoutType,
  paneId: string,
  sessionId: string,
): LayoutType => {
  console.log("here from attaching sesion");
  const pane = findPane(layout, paneId);
  if (!pane || pane.state.kind !== "starting") return layout;
  return setPaneState(layout, paneId, { kind: "running", sessionId });
};

const setPaneState = (
  layout: LayoutType,
  paneId: string,
  state: PaneState,
): LayoutType => {
  const tab = findTabByPane(layout, paneId);
  if (!tab) return layout;
  const root = mapPane(tab.root, paneId, (p) => ({ ...p, state }));
  if (root === null || root === undefined) return layout; // unreachable
  return replaceTabRoot(layout, tab.id, root);
};

const replaceTabRoot = (
  layout: LayoutType,
  tabId: string,
  root: Node,
): LayoutType => {
  return {
    ...layout,
    tabs: layout.tabs.map((tab) => (tab.id === tabId ? { ...tab, root } : tab)),
  };
};

const mapPane = (
  root: Node,
  paneId: string,
  transform: (pane: PaneNode) => Node | null,
): Node | null | undefined => {
  if (root.kind === "pane") {
    if (root.id !== paneId) return root;
    return transform(root);
  }
  const first = mapPane(root.children[0], paneId, transform);
  const second = mapPane(root.children[1], paneId, transform);
  if (first === undefined && second === undefined) return root;
  const a = first === undefined ? root.children[0] : first;
  const b = second === undefined ? root.children[1] : second;
  if (a === null) return b as Node; // collapse: the survivor takes the split's place
  if (b === null) return a; // collapse
  return { ...root, children: [a, b] };
};
