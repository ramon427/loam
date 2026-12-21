// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BlockNoteEditor, BlockNoteSchema, defaultBlockSpecs } from "@blocknote/core";
import { describe, expect, it, vi } from "vitest";
import {
  NoteGraphSnapshotContext,
  NoteGraphSnapshotContent,
  graphSnapshotBlockSpec,
} from "../NoteGraphSnapshotBlock";
import { NoteGraphLinkContext } from "../noteGraphLinkNavigation";
import { installFakeBridge } from "../../testing/fakeBridge";
import { installReactFlowLayoutShims } from "./renderNoteGraph";
import type { NoteDocument } from "../../workspace/types";

vi.mock("../../media/useImageUrl", () => ({
  useImageUrl: () => ({ url: "https://example.test/node.png" }),
}));

const snapshot = { noteId: "source", tabId: "graph", x: -20, y: -30, width: 400, height: 200 };
const source: NoteDocument = {
  id: "source",
  title: "Source",
  updatedAt: "2026-10-11T00:00:00Z",
  activeTabId: "text",
  tabs: [
    { id: "text", title: "Notes" },
    { id: "graph", title: "Ideas", kind: "graph" },
  ],
  blocksByTab: { text: [], graph: [] },
  graphsByTab: {
    graph: {
      enabled: true,
      nodes: [
        {
          id: "idea",
          title: "Original idea",
          notes: "Details",
          position: { x: 20, y: 20 },
          size: { width: 100, height: 80 },
        },
      ],
      edges: [],
    },
  },
};

const { invoke } = installFakeBridge({ "notes.get": () => source });

describe("live read-only snapshot blocks", () => {
  it("uses current graph edits without refetching or embedding another editor", () => {
    const client = new QueryClient();
    const onOpenSource = vi.fn();
    const view = (note: NoteDocument) => (
      <QueryClientProvider client={client}>
        <NoteGraphSnapshotContext value={{ note, onOpenSource }}>
          <NoteGraphSnapshotContent props={snapshot} />
        </NoteGraphSnapshotContext>
      </QueryClientProvider>
    );
    const { container, rerender } = render(view(source));
    expect(
      screen.getByRole("img", { name: "Live snapshot of Ideas" }).getAttribute("viewBox"),
    ).toBe("-20 -30 400 200");
    expect(screen.getByText("Original idea")).toBeTruthy();
    expect(screen.getByText("Details")).toBeTruthy();
    expect(container.querySelector("[data-graph-snapshot]")?.getAttribute("contenteditable")).toBe(
      "false",
    );
    expect(container.querySelector(".react-flow")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open source graph" }));
    expect(onOpenSource).toHaveBeenCalledWith(snapshot);
    rerender(
      view({
        ...source,
        graphsByTab: {
          graph: {
            ...source.graphsByTab!.graph!,
            nodes: [{ ...source.graphsByTab!.graph!.nodes[0]!, title: "Changed idea" }],
          },
        },
      }),
    );
    expect(screen.getByText("Changed idea")).toBeTruthy();
    expect(screen.queryByText("Original idea")).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
    rerender(view({ ...source, graphsByTab: {} }));
    expect(screen.getByText("The source graph is no longer available.")).toBeTruthy();
  });

  it("shares one cached source between multiple snapshots and reacts to source updates and deletion", async () => {
    const client = new QueryClient();
    const destination = { ...source, id: "destination", graphsByTab: {} };
    render(
      <QueryClientProvider client={client}>
        <NoteGraphSnapshotContext value={{ note: destination }}>
          <NoteGraphSnapshotContent props={snapshot} />
          <NoteGraphSnapshotContent props={snapshot} />
        </NoteGraphSnapshotContext>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getAllByText("Original idea")).toHaveLength(2));
    expect(invoke).toHaveBeenCalledTimes(1);
    act(() =>
      client.setQueryData(["note", "source"], {
        ...source,
        graphsByTab: {
          graph: {
            ...source.graphsByTab!.graph!,
            nodes: [{ ...source.graphsByTab!.graph!.nodes[0]!, title: "Synced idea" }],
          },
        },
      }),
    );
    await waitFor(() => expect(screen.getAllByText("Synced idea")).toHaveLength(2));
    act(() => client.setQueryData(["note", "source"], null));
    await waitFor(() =>
      expect(screen.getAllByText("The source graph is no longer available.")).toHaveLength(2),
    );
    act(() => client.setQueryData(["note", "source"], source));
    await waitFor(() => expect(screen.getAllByText("Original idea")).toHaveLength(2));
  });

  it("explores one snapshot at a time in place and returns it to its picture", () => {
    installReactFlowLayoutShims();
    // jsdom has no layout; the explorer measures its pane before React Flow starts.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 800, 400),
    );
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <NoteGraphSnapshotContext value={{ note: source }}>
          <NoteGraphSnapshotContent props={snapshot} blockId="first" />
          <NoteGraphSnapshotContent props={snapshot} blockId="second" />
        </NoteGraphSnapshotContext>
        <button type="button">Elsewhere</button>
      </QueryClientProvider>,
    );
    const [first, second] = screen.getAllByRole("button", { name: "Explore Ideas" });

    fireEvent.click(first!);
    const explorer = screen.getByRole("region", { name: "Explore Ideas" });
    expect(document.activeElement).toBe(explorer);
    expect(explorer.querySelector(".react-flow")).not.toBeNull();
    expect(within(explorer).getByText("Original idea")).toBeTruthy();
    // Nothing in the explored graph can be moved or edited.
    expect(explorer.querySelector(".react-flow__node.draggable")).toBeNull();
    expect(screen.getAllByRole("img", { name: "Live snapshot of Ideas" })).toHaveLength(1);

    // Exploring another snapshot returns the first to its picture.
    fireEvent.click(second!);
    expect(screen.getAllByRole("region", { name: "Explore Ideas" })).toHaveLength(1);
    expect(screen.getAllByRole("img", { name: "Live snapshot of Ideas" })).toHaveLength(1);

    fireEvent.keyDown(screen.getByRole("region", { name: "Explore Ideas" }), { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Explore Ideas" })).toBeNull();
    expect(screen.getAllByRole("img", { name: "Live snapshot of Ideas" })).toHaveLength(2);
    expect(document.activeElement).toBe(
      screen.getAllByRole("button", { name: "Explore Ideas" })[1],
    );

    // A click on the picture explores, and a click anywhere else ends it.
    fireEvent.click(screen.getAllByRole("img", { name: "Live snapshot of Ideas" })[0]!);
    expect(screen.getByRole("region", { name: "Explore Ideas" })).toBeTruthy();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("region", { name: "Explore Ideas" })).toBeNull();
    vi.restoreAllMocks();
  });

  it("shows an explored node's details and link, and Escape closes them before exploring", () => {
    installReactFlowLayoutShims();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 800, 400),
    );
    const openNote = vi.fn();
    const graph = source.graphsByTab!.graph!;
    const linked: NoteDocument = {
      ...source,
      graphsByTab: {
        graph: {
          ...graph,
          nodes: graph.nodes.map((node) => ({
            ...node,
            link: { kind: "note" as const, noteId: "plan" },
          })),
        },
      },
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NoteGraphLinkContext
          value={{
            currentNoteId: "source",
            listLinkableNotes: () => [{ id: "plan", title: "Plan" }],
            openNote,
          }}
        >
          <NoteGraphSnapshotContext value={{ note: linked }}>
            <NoteGraphSnapshotContent props={snapshot} blockId="linked" />
          </NoteGraphSnapshotContext>
        </NoteGraphLinkContext>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Explore Ideas" }));
    const explorer = screen.getByRole("region", { name: "Explore Ideas" });
    const card = explorer.querySelector<HTMLElement>('.react-flow__node[data-id="idea"]')!;
    expect(within(card).getByRole("img", { name: "Links to a note" })).toBeTruthy();

    // Enter on a node opens its details with the link focused, as a click does.
    fireEvent.keyDown(card, { key: "Enter" });
    const details = screen.getByRole("region", { name: "Details of Original idea" });
    expect(within(details).getByText("Details")).toBeTruthy();
    const open = within(details).getByRole("button", { name: "Open note Plan" });
    expect(document.activeElement).toBe(open);
    fireEvent.click(open);
    expect(openNote).toHaveBeenCalledWith("plan");

    fireEvent.keyDown(open, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Details of Original idea" })).toBeNull();
    expect(screen.getByRole("region", { name: "Explore Ideas" })).toBeTruthy();
    expect(document.activeElement).toBe(card);
    fireEvent.keyDown(card, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Explore Ideas" })).toBeNull();
    vi.restoreAllMocks();
  });

  it("round-trips the custom block through BlockNote JSON and clipboard HTML", () => {
    const schema = BlockNoteSchema.create({
      blockSpecs: { ...defaultBlockSpecs, graphSnapshot: graphSnapshotBlockSpec() },
    });
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [{ type: "graphSnapshot", props: snapshot }],
    });
    expect(editor.document[0]!.type).toBe("graphSnapshot");
    expect(editor.document[0]!.props).toEqual(snapshot);
    const html = editor.blocksToHTMLLossy(editor.document);
    expect(html).toContain("data-loam-graph-snapshot");
    const parsed = editor.tryParseHTMLToBlocks(html);
    expect(parsed[0]!.type).toBe("graphSnapshot");
    expect(parsed[0]!.props).toEqual(snapshot);
    editor._tiptapEditor.destroy();
  });
});
