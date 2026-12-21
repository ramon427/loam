import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
} from "react";
import { createReactBlockSpec } from "@blocknote/react";
import { ReactFlowProvider } from "@xyflow/react";
import {
  ArrowUpRightIcon,
  FocusIcon,
  Maximize2Icon,
  Minimize2Icon,
  MoveIcon,
  ScanIcon,
  XIcon,
} from "lucide-react";
import type { NoteGraph, NoteGraphSnapshot } from "@loam/shared/notes/noteModel";
import {
  parseNoteGraphSnapshot,
  readNoteGraphSnapshot,
} from "@loam/shared/notes/noteGraphSnapshot";
import { useNoteDocument } from "../workspace/NotesWorkspace";
import { BridgeError } from "../host/notesHost";
import { Dialog, DialogContent, DialogTitle } from "../ui/Dialog";
import { EDITOR_ISLAND_ATTRIBUTE } from "../editor/editorIslands";
import { useGraphSnapshotExploring } from "./graphSnapshotExploring";
import { NoteGraphNodeDetails } from "./NoteGraphNodeDetails";
import { NoteGraphSnapshotExplorer, useFitNoteGraphSnapshot } from "./NoteGraphSnapshotExplorer";
import { NoteGraphSnapshotPreview } from "./NoteGraphSnapshotPreview";
import styles from "./noteGraphSnapshot.module.css";
import type { NoteDocument } from "../workspace/types";

/** The note a snapshot sits in, whose own graphs it shows without fetching them. */
export const NoteGraphSnapshotContext = createContext<{
  note: Pick<NoteDocument, "id" | "tabs" | "graphsByTab">;
  onOpenSource?: (snapshot: NoteGraphSnapshot) => void;
} | null>(null);

/** What the header offers while a snapshot is explored, in the page or full screen. */
function ExploringControls({
  snapshot,
  fullScreen,
  onToggleFullScreen,
  onOpenSource,
  canOpenSource,
  onDone,
}: {
  snapshot: NoteGraphSnapshot;
  fullScreen: boolean;
  onToggleFullScreen: () => void;
  onOpenSource: () => void;
  canOpenSource: boolean;
  onDone?: () => void;
}) {
  const fit = useFitNoteGraphSnapshot(snapshot);
  return (
    <div className={styles.controls}>
      <button type="button" onClick={fit} aria-label="Fit to snapshot" title="Fit to snapshot">
        <ScanIcon size={14} />
      </button>
      <button
        type="button"
        onClick={onToggleFullScreen}
        aria-label={fullScreen ? "Exit full screen" : "Full screen"}
        title={fullScreen ? "Exit full screen" : "Full screen"}
      >
        {fullScreen ? <Minimize2Icon size={14} /> : <Maximize2Icon size={14} />}
      </button>
      {canOpenSource ? (
        <button
          type="button"
          onClick={onOpenSource}
          aria-label="Open source graph"
          title="Edit in the source graph"
        >
          <ArrowUpRightIcon size={14} />
        </button>
      ) : null}
      {onDone ? (
        <button type="button" onClick={onDone} aria-label="Done exploring" title="Done (Esc)">
          <XIcon size={14} />
        </button>
      ) : null}
    </div>
  );
}

/** The node whose details are open in an explored snapshot, and what opened them. */
type OpenNodeDetails = { nodeId: string; by: "pointer" | "keyboard" };

/** Puts focus back on the node whose details closed, so the keyboard carries on from it. */
const focusExploredNode = (container: HTMLElement | null, nodeId: string) => {
  const explorer = container?.querySelector<HTMLElement>("[data-graph-snapshot-explorer]");
  const nodes = explorer?.querySelectorAll<HTMLElement>(".react-flow__node") ?? [];
  const node = Array.from(nodes).find((element) => element.dataset.id === nodeId);
  (node ?? explorer)?.focus({ preventScroll: true });
};

/** A node's details over the explored canvas, at its right edge. */
function ExploredNodeDetails({
  graph,
  details,
  onClose,
}: {
  graph: NoteGraph;
  details: OpenNodeDetails | null;
  onClose: () => void;
}) {
  const node = details ? graph.nodes.find((candidate) => candidate.id === details.nodeId) : null;
  if (!details || !node) return null;
  return (
    <div className={styles.details}>
      <NoteGraphNodeDetails
        key={node.id}
        node={node}
        onClose={onClose}
        autoFocus={details.by === "keyboard"}
      />
    </div>
  );
}

/** The snapshot's area, full window, for a closer look than the page's column allows. */
function FullScreenSnapshot({
  open,
  graph,
  snapshot,
  title,
  details,
  onOpenNode,
  onCloseDetails,
  onClose,
  onOpenSource,
  canOpenSource,
}: {
  open: boolean;
  graph: NoteGraph;
  snapshot: NoteGraphSnapshot;
  title: string;
  details: OpenNodeDetails | null;
  onOpenNode: (nodeId: string, by: OpenNodeDetails["by"]) => void;
  onCloseDetails: (container: HTMLElement | null) => void;
  onClose: () => void;
  onOpenSource: () => void;
  canOpenSource: boolean;
}) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent
        ref={contentRef}
        // Escape closes a node's details first, then the full screen view.
        onEscapeKeyDown={(event) => {
          if (!details) return;
          event.preventDefault();
          onCloseDetails(contentRef.current);
        }}
        aria-describedby={undefined}
        className="flex h-[calc(var(--app-viewport-height,100dvh)-2rem)] w-[calc(100%-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0"
        showCloseButton={false}
      >
        <ReactFlowProvider>
          <div className={styles.header}>
            <DialogTitle className={styles.source}>
              <FocusIcon size={13} />
              <span>{title}</span>
            </DialogTitle>
            <ExploringControls
              snapshot={snapshot}
              fullScreen
              onToggleFullScreen={onClose}
              onOpenSource={onOpenSource}
              canOpenSource={canOpenSource}
            />
          </div>
          <NoteGraphSnapshotExplorer
            graph={graph}
            bounds={snapshot}
            label={`Explore ${title}`}
            fill
            autoFocus
            onOpenNode={onOpenNode}
          >
            <ExploredNodeDetails
              graph={graph}
              details={details}
              onClose={() => onCloseDetails(contentRef.current)}
            />
          </NoteGraphSnapshotExplorer>
        </ReactFlowProvider>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A live snapshot in a page. It shows as a picture, which is cheap and scrolls with the page,
 * until it is explored: a click on it, its Explore button or Enter on the selected block swaps
 * in the graph's canvas, read-only, to pan, zoom and click in place. Escape, a click outside or
 * focus moving away returns it to the picture.
 */
function SnapshotSource({
  snapshot,
  exploreKey,
}: {
  snapshot: NoteGraphSnapshot;
  exploreKey: string;
}) {
  const context = use(NoteGraphSnapshotContext);
  const isCurrentNote = context?.note.id === snapshot.noteId;
  const source = useNoteDocument(isCurrentNote ? null : snapshot.noteId);
  const note = isCurrentNote ? context.note : source.data;
  const graph = note?.graphsByTab?.[snapshot.tabId];
  const title = note?.tabs.find((tab) => tab.id === snapshot.tabId)?.title || "Graph";
  const available = Boolean(graph?.enabled);
  const loadError =
    source.error && !(source.error instanceof BridgeError && source.error.code === "NOT_FOUND");

  const rootRef = useRef<HTMLDivElement | null>(null);
  const exploreButtonRef = useRef<HTMLButtonElement | null>(null);
  const returnFocus = useRef(false);
  const { explored, explore, stop } = useGraphSnapshotExploring(exploreKey, available);
  const [fullScreen, setFullScreen] = useState(false);
  const showFullScreen = explored && fullScreen;
  const [details, setDetails] = useState<OpenNodeDetails | null>(null);

  const startExploring = () => {
    setFullScreen(false);
    setDetails(null);
    explore();
  };
  const finish = useCallback(
    (refocus: boolean) => {
      returnFocus.current = refocus;
      setFullScreen(false);
      setDetails(null);
      stop();
    },
    [stop],
  );
  const openNode = (nodeId: string, by: OpenNodeDetails["by"]) => setDetails({ nodeId, by });
  const closeDetails = (container: HTMLElement | null) => {
    const nodeId = details?.nodeId;
    setDetails(null);
    if (nodeId) focusExploredNode(container, nodeId);
  };
  const toggleFullScreen = (next: boolean) => {
    setDetails(null);
    setFullScreen(next);
  };
  const onOpenSource = context?.onOpenSource;
  const openSourceGraph = useCallback(() => {
    finish(false);
    onOpenSource?.(snapshot);
  }, [finish, onOpenSource, snapshot]);

  // Escape and Done hand focus back to the Explore button, so the keyboard isn't left nowhere.
  useEffect(() => {
    if (explored || !returnFocus.current) return;
    returnFocus.current = false;
    exploreButtonRef.current?.focus({ preventScroll: true });
  }, [explored]);

  // A click anywhere else returns the snapshot to its picture; full screen is its own window.
  useEffect(() => {
    if (!explored || fullScreen) return;
    const finishOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      finish(false);
    };
    document.addEventListener("pointerdown", finishOnOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", finishOnOutsidePointer, true);
  }, [explored, finish, fullScreen]);

  /** Focus that leaves for somewhere else in the window ends exploring; leaving the window doesn't. */
  const finishWhenFocusLeaves = (event: FocusEvent<HTMLDivElement>) => {
    if (!explored || fullScreen) return;
    const next = event.relatedTarget;
    if (next instanceof Node && !event.currentTarget.contains(next)) finish(false);
  };

  return (
    <div
      ref={rootRef}
      className={styles.snapshot}
      contentEditable={false}
      data-graph-snapshot=""
      data-exploring={explored ? "" : undefined}
      onBlur={finishWhenFocusLeaves}
      {...(explored ? { [EDITOR_ISLAND_ATTRIBUTE]: "" } : {})}
    >
      <ExploringFrame explored={explored}>
        <div className={styles.header}>
          <div className={styles.source}>
            <FocusIcon size={13} />
            <span>{title}</span>
            {available ? <span className={styles.live}>Live</span> : null}
          </div>
          {available && graph && explored ? (
            <ExploringControls
              snapshot={snapshot}
              fullScreen={false}
              onToggleFullScreen={() => toggleFullScreen(true)}
              onOpenSource={openSourceGraph}
              canOpenSource={Boolean(onOpenSource)}
              onDone={() => finish(true)}
            />
          ) : null}
          {available && graph && !explored ? (
            <div className={styles.controls}>
              <button
                ref={exploreButtonRef}
                type="button"
                onClick={startExploring}
                aria-label={`Explore ${title}`}
                title="Pan, zoom and click the diagram here"
              >
                <MoveIcon size={13} />
                <span>Explore</span>
              </button>
              {onOpenSource ? (
                <button
                  type="button"
                  onClick={openSourceGraph}
                  aria-label="Open source graph"
                  title="Edit in the source graph"
                >
                  <ArrowUpRightIcon size={14} />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {available && graph && explored ? (
          <NoteGraphSnapshotExplorer
            graph={graph}
            bounds={snapshot}
            label={`Explore ${title}`}
            autoFocus={!fullScreen}
            // Escape closes a node's details first, then returns the snapshot to its picture.
            onEscape={() => (details ? closeDetails(rootRef.current) : finish(true))}
            onOpenNode={openNode}
          >
            {fullScreen ? null : (
              <ExploredNodeDetails
                graph={graph}
                details={details}
                onClose={() => closeDetails(rootRef.current)}
              />
            )}
          </NoteGraphSnapshotExplorer>
        ) : null}
      </ExploringFrame>
      {available && graph && !explored ? (
        // A click explores; keyboard users have the Explore button and Enter on the block.
        <div className={styles.previewButton} onClick={startExploring}>
          <NoteGraphSnapshotPreview
            graph={graph}
            bounds={snapshot}
            label={`Live snapshot of ${title}`}
          />
          <span className={styles.hint} aria-hidden="true">
            Click to explore
          </span>
        </div>
      ) : null}
      {!available || !graph ? (
        <p className={styles.notice} role="status">
          {!isCurrentNote && source.isLoading
            ? "Loading graph snapshot…"
            : loadError
              ? "Could not load the source graph."
              : "The source graph is no longer available."}
          {loadError ? (
            <button
              className={styles.retry}
              type="button"
              onClick={() => {
                void source.refetch();
              }}
            >
              Try again
            </button>
          ) : null}
        </p>
      ) : null}
      {graph ? (
        <FullScreenSnapshot
          open={showFullScreen}
          graph={graph}
          snapshot={snapshot}
          title={title}
          details={details}
          onOpenNode={openNode}
          onCloseDetails={closeDetails}
          onClose={() => toggleFullScreen(false)}
          onOpenSource={openSourceGraph}
          canOpenSource={Boolean(onOpenSource)}
        />
      ) : null}
    </div>
  );
}

/** While exploring, the header's controls and the canvas share one React Flow store. */
function ExploringFrame({ explored, children }: { explored: boolean; children: React.ReactNode }) {
  return explored ? <ReactFlowProvider>{children}</ReactFlowProvider> : children;
}

export function NoteGraphSnapshotContent({
  props,
  blockId,
}: {
  props: unknown;
  /** The block's id, which Enter on the selected block explores it by. */
  blockId?: string;
}) {
  const fallbackKey = useId();
  const snapshot = readNoteGraphSnapshot(props);
  return snapshot ? (
    <SnapshotSource snapshot={snapshot} exploreKey={blockId ?? fallbackKey} />
  ) : (
    <div className={styles.notice} contentEditable={false}>
      This graph snapshot is unavailable.
    </div>
  );
}

export const graphSnapshotBlockSpec = createReactBlockSpec(
  {
    type: "graphSnapshot",
    propSchema: {
      noteId: { default: "" },
      tabId: { default: "" },
      x: { default: 0 },
      y: { default: 0 },
      width: { default: 640 },
      height: { default: 360 },
    },
    content: "none",
  },
  {
    render: ({ block }) => <NoteGraphSnapshotContent props={block.props} blockId={block.id} />,
    toExternalHTML: ({ block }) => (
      <figure data-loam-graph-snapshot={JSON.stringify(block.props)}>
        <figcaption>Live graph snapshot</figcaption>
      </figure>
    ),
    parse: (element) => {
      const data = element.getAttribute("data-loam-graph-snapshot");
      return (data && parseNoteGraphSnapshot(data)) || undefined;
    },
  },
);
