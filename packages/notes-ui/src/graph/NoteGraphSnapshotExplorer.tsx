import { getViewportForBounds, useReactFlow, type ReactFlowInstance } from "@xyflow/react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import type { NoteGraph, NoteGraphSnapshot } from "@loam/shared/notes/noteModel";
import { cn } from "../ui/cn";
import { EDITOR_ISLAND_ATTRIBUTE } from "../editor/editorIslands";

import { resolveNoteGraphViewPreferences } from "./noteGraph";
import { NoteGraphFlow } from "./NoteGraphFlow";
import {
  toFlowEdge,
  toFlowNodes,
  type GraphFlowEdge,
  type GraphFlowNode,
} from "./noteGraphFlowElements";
import { findCollapsedFrameHiddenNodeIds, findNoteGraphFrameMemberIds } from "./noteGraphFrames";
import { NoteGraphNodeActionsContext, type NoteGraphNodeActions } from "./noteGraphNodeActions";

type SnapshotBounds = Pick<NoteGraphSnapshot, "x" | "y" | "width" | "height">;
type PaneSize = { width: number; height: number };

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4;
/** How far one arrow key pans, in screen pixels. */
const KEYBOARD_PAN_STEP = 60;
const KEYBOARD_ZOOM_STEP = 1.2;

const keyboardHints =
  "Drag or use the arrow keys to pan. Scroll, pinch, or press plus or minus to zoom. Tab moves through the nodes, and Enter shows a node's details. Escape returns to the page.";

/** The node a key was pressed on, when it was pressed on one rather than the pane. */
const nodeIdOf = (target: EventTarget) =>
  target instanceof Element
    ? (target.closest(".react-flow__node")?.getAttribute("data-id") ?? null)
    : null;

const ignore = () => undefined;

/** The viewport that shows exactly the snapshot's area, as its picture in the page does. */
const snapshotViewport = (bounds: SnapshotBounds, pane: PaneSize) =>
  getViewportForBounds(bounds, pane.width, pane.height, MIN_ZOOM, MAX_ZOOM, 0);

/** Shows the snapshot's area again, as the page shows it. */
export function useFitNoteGraphSnapshot(bounds: SnapshotBounds) {
  const flow = useReactFlow<GraphFlowNode, GraphFlowEdge>();
  return () => void flow.fitBounds(bounds, { padding: 0, duration: 200 });
}

/**
 * Node cards read what they may do from context. Here they may do nothing that edits: the
 * graph is explored, not changed, so every editing action is a no-op.
 */
const createReadOnlyNodeActions = (
  graph: NoteGraph,
): Omit<NoteGraphNodeActions, "focusGraphPane"> => ({
  readOnly: true,
  detailsVisible: true,
  updateNode: ignore,
  resizeNode: ignore,
  chainFromNode: ignore,
  toggleFrameCollapsed: ignore,
  removeEmptyText: ignore,
  frameMemberCount: (frameId) => {
    const frame = graph.nodes.find((node) => node.id === frameId);
    return frame ? findNoteGraphFrameMemberIds(graph.nodes, frame).length : 0;
  },
  requestImageUpload: ignore,
  titleEdit: null,
  beginTitleEdit: ignore,
  endTitleEdit: ignore,
  openDetails: ignore,
});

/** Pans and zooms the explorer from the keyboard while the pane itself has focus. */
const moveViewportForKey = (
  flow: ReactFlowInstance<GraphFlowNode, GraphFlowEdge>,
  key: string,
): boolean => {
  const pans: Record<string, [number, number]> = {
    ArrowLeft: [KEYBOARD_PAN_STEP, 0],
    ArrowRight: [-KEYBOARD_PAN_STEP, 0],
    ArrowUp: [0, KEYBOARD_PAN_STEP],
    ArrowDown: [0, -KEYBOARD_PAN_STEP],
  };
  const pan = pans[key];
  if (pan) {
    const { x, y, zoom } = flow.getViewport();
    void flow.setViewport({ x: x + pan[0], y: y + pan[1], zoom });
    return true;
  }
  if (key === "+" || key === "=") {
    void flow.zoomTo(Math.min(MAX_ZOOM, flow.getZoom() * KEYBOARD_ZOOM_STEP));
    return true;
  }
  if (key === "-") {
    void flow.zoomTo(Math.max(MIN_ZOOM, flow.getZoom() / KEYBOARD_ZOOM_STEP));
    return true;
  }
  return false;
};

/**
 * The pane's first size, measured before the first paint so the flow starts on the snapshot.
 * A pane opened in a dialog may have no size until the dialog lays out, so it keeps watching
 * until it has one.
 */
function usePaneSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState<PaneSize | null>(null);
  useLayoutEffect(() => {
    const pane = ref.current;
    if (!pane) return;
    const measure = () => {
      const { width, height } = pane.getBoundingClientRect();
      if (width > 0 && height > 0) setSize((current) => current ?? { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/**
 * A graph snapshot that can be panned, zoomed and clicked in place: the graph's own React Flow
 * canvas and node cards, read-only, starting on the snapshot's area. It sits inside a page,
 * so it is marked as an editor island and the editor leaves its keys and clicks alone.
 * Expects a `ReactFlowProvider` above it, which the snapshot's controls share.
 */
export function NoteGraphSnapshotExplorer({
  graph,
  bounds,
  label,
  fill = false,
  autoFocus = false,
  onEscape,
  onOpenNode,
  children,
}: {
  graph: NoteGraph;
  bounds: SnapshotBounds;
  label: string;
  /** Fill the container (full screen) rather than keep the snapshot's shape. */
  fill?: boolean;
  autoFocus?: boolean;
  /** Escape on the explorer; left to the caller's dialog when absent. */
  onEscape?: () => void;
  /** A node was clicked, or Enter pressed on it: show its details. */
  onOpenNode?: (nodeId: string, by: "pointer" | "keyboard") => void;
  /** Shown over the canvas, such as a node's details. */
  children?: React.ReactNode;
}) {
  const paneRef = useRef<HTMLDivElement | null>(null);
  const hintsId = useId();
  const flow = useReactFlow<GraphFlowNode, GraphFlowEdge>();
  const size = usePaneSize(paneRef);
  // React Flow reads its viewport once, when it mounts after the pane is measured.
  const initialViewport = size ? snapshotViewport(bounds, size) : null;

  useEffect(() => {
    if (autoFocus) paneRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const preferences = resolveNoteGraphViewPreferences(graph);
  const focusPane = useCallback(() => paneRef.current?.focus({ preventScroll: true }), []);
  const nodeActions = useMemo<NoteGraphNodeActions>(
    () => ({ ...createReadOnlyNodeActions(graph), focusGraphPane: focusPane }),
    [focusPane, graph],
  );
  const hiddenIds = useMemo(() => findCollapsedFrameHiddenNodeIds(graph.nodes), [graph.nodes]);
  const nodes = useMemo(
    () =>
      toFlowNodes({
        nodes: graph.nodes,
        hiddenIds,
        selectedIds: new Set(),
        measured: new Map(),
        transient: new Map(),
        decorations: new Map(),
      }).map((node) => ({ ...node, draggable: false })),
    [graph.nodes, hiddenIds],
  );
  const edges = useMemo(() => {
    const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
    return graph.edges.map((edge) =>
      toFlowEdge(edge, {
        selected: false,
        hidden: hiddenIds.has(edge.source) || hiddenIds.has(edge.target),
        nodesById,
      }),
    );
  }, [graph.edges, graph.nodes, hiddenIds]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && onEscape) {
      event.preventDefault();
      onEscape();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const nodeId = nodeIdOf(event.target);
    if (nodeId && onOpenNode && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      onOpenNode(nodeId, "keyboard");
      return;
    }
    // Keys in what is shown over the canvas, such as a node's details, are its own.
    if (!nodeId && event.target !== paneRef.current) return;
    if (moveViewportForKey(flow, event.key)) event.preventDefault();
  };

  return (
    <NoteGraphNodeActionsContext value={nodeActions}>
      <div
        ref={paneRef}
        {...{ [EDITOR_ISLAND_ATTRIBUTE]: "" }}
        aria-describedby={hintsId}
        aria-label={label}
        aria-roledescription="interactive diagram"
        className={cn(
          "relative flex w-full flex-col overflow-hidden bg-(--app-page) outline-none",
          fill ? "h-full min-h-0 flex-1" : undefined,
          preferences.theme !== "default" && `note-graph-theme-${preferences.theme}`,
        )}
        data-graph-snapshot-explorer=""
        onKeyDown={handleKeyDown}
        role="region"
        style={fill ? undefined : { aspectRatio: `${bounds.width} / ${bounds.height}` }}
        tabIndex={0}
      >
        <p className="sr-only" id={hintsId}>
          {keyboardHints}
        </p>
        {initialViewport ? (
          <NoteGraphFlow
            nodes={nodes}
            edges={edges}
            initialViewport={initialViewport}
            readOnly
            preferences={preferences}
            spaceHeld={false}
            touchMarquee={false}
            showMinimap={false}
            reconnecting={false}
            flowProps={{
              elementsSelectable: false,
              edgesFocusable: false,
              // Keyboard a11y only selects and moves nodes, which a snapshot can't, and it adds an
              // aria-live region. A modal's aria-hidden pass keeps live regions visible, so one in
              // the page walks into the editor and marks its blocks hidden; ProseMirror reads those
              // attribute changes as an edit and redraws the page, unmounting this explorer.
              disableKeyboardA11y: true,
              maxZoom: MAX_ZOOM,
              minZoom: MIN_ZOOM,
              // Without a click handler React Flow leaves read-only nodes to the pane.
              ...(onOpenNode && { onNodeClick: (_event, node) => onOpenNode(node.id, "pointer") }),
            }}
            onInit={ignore}
            onMinimapClick={ignore}
          />
        ) : null}
        {children}
      </div>
    </NoteGraphNodeActionsContext>
  );
}
