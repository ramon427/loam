// @vitest-environment jsdom

import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { NoteGraph, NoteGraphNode } from "@loam/shared/notes/noteModel";
import type { NoteGraphLinkNavigation } from "../noteGraphLinkNavigation";
import { installReactFlowLayoutShims, renderNoteGraph } from "./renderNoteGraph";

installReactFlowLayoutShims();

const node = (id: string, title: string, extra: Partial<NoteGraphNode> = {}): NoteGraphNode => ({
  id,
  title,
  position: { x: id === "a" ? 0 : 400, y: 0 },
  size: { width: 224, height: 84 },
  ...extra,
});

const graphOf = (...nodes: NoteGraphNode[]): NoteGraph => ({
  enabled: true,
  nodes,
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
});

const navigation = (): NoteGraphLinkNavigation => ({
  currentNoteId: "11111111-1111-4111-8111-111111111111",
  listLinkableNotes: () => [
    { id: "11111111-1111-4111-8111-111111111111", title: "Graph note" },
    { id: "roadmap", title: "Roadmap", folderName: "Plans" },
    { id: "retro", title: "Retro notes" },
  ],
  openNote: vi.fn(),
});

afterEach(() => vi.restoreAllMocks());

const linkOf = (saved: NoteGraph, id: string) => saved.nodes.find((n) => n.id === id)?.link;

describe("a node's link in the inspector", () => {
  it("links a note picked by name, then a web page, and removes the link", () => {
    const links = navigation();
    const { savedGraph } = renderNoteGraph(graphOf(node("a", "Plan"), node("b", "Ship")), {
      selectedNodeId: "a",
      linkNavigation: links,
    });
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    fireEvent.click(screen.getByRole("button", { name: "Add link" }));

    // The picker ranks notes as the @ menu does, without the graph's own note.
    const find = screen.getByRole("combobox", { name: "Find a note to link" });
    const notes = screen.getByRole("listbox", { name: "Notes" });
    expect(within(notes).queryByText("Graph note")).toBeNull();
    fireEvent.change(find, { target: { value: "road" } });
    expect(
      within(notes)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["RoadmapPlans"]);
    fireEvent.keyDown(find, { key: "Enter" });
    expect(linkOf(savedGraph(), "a")).toEqual({ kind: "note", noteId: "roadmap" });

    fireEvent.click(screen.getByRole("button", { name: "Open note Roadmap" }));
    expect(links.openNote).toHaveBeenCalledWith("roadmap");

    // A web address must be an http or https page; a bare host means https.
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Web page" }));
    const address = screen.getByRole("textbox", { name: "Web address" });
    fireEvent.change(address, { target: { value: "javascript:alert(1)" } });
    fireEvent.keyDown(address, { key: "Enter" });
    expect(address.getAttribute("aria-invalid")).toBe("true");
    expect(linkOf(savedGraph(), "a")).toEqual({ kind: "note", noteId: "roadmap" });
    fireEvent.change(address, { target: { value: "example.com/docs" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(linkOf(savedGraph(), "a")).toEqual({ kind: "web", url: "https://example.com/docs" });

    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
    expect(linkOf(savedGraph(), "a")).toBeUndefined();
    expect(screen.getByRole("button", { name: "Add link" })).toBeTruthy();
  });

  it("shows a locked node's link without letting it change", () => {
    renderNoteGraph(
      graphOf(node("a", "Plan", { locked: true, link: { kind: "note", noteId: "retro" } })),
      { selectedNodeId: "a", linkNavigation: navigation() },
    );
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    const field = screen.getByRole("group", { name: "Link" });
    expect(within(field).getByRole("button", { name: "Open note Retro notes" })).toBeTruthy();
    expect(within(field).getByRole("button", { name: "Change" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(
      within(field).getByRole("button", { name: "Remove link" }).hasAttribute("disabled"),
    ).toBe(true);
  });
});

describe("a node's details where it can't be changed", () => {
  it("shows a locked node's notes and opens its web page through the browser", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    renderNoteGraph(
      graphOf(
        node("a", "Docs", {
          locked: true,
          notes: "Read before the review.",
          link: { kind: "web", url: "https://example.com/docs" },
        }),
        node("b", "Ship"),
      ),
      { selectedNodeId: "a", linkNavigation: navigation() },
    );

    expect(screen.getByRole("img", { name: "Links to a web page" })).toBeTruthy();
    const details = screen.getByRole("region", { name: "Details of Docs" });
    expect(within(details).getByText("Read before the review.")).toBeTruthy();
    fireEvent.click(within(details).getByRole("button", { name: "Open page example.com/docs" }));
    expect(open).toHaveBeenCalledWith("https://example.com/docs", "_blank", "noopener");

    fireEvent.click(within(details).getByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("region", { name: "Details of Docs" })).toBeNull();
  });

  it("names a deleted note and a newer kind of link without following them", () => {
    renderNoteGraph(
      graphOf(
        node("a", "Gone", { locked: true, link: { kind: "note", noteId: "deleted" } }),
        node("b", "Newer", {
          locked: true,
          link: { kind: "calendar", eventId: "e1" } as unknown as NoteGraphNode["link"],
        }),
      ),
      { selectedNodeId: "a", readOnly: true, linkNavigation: navigation() },
    );
    const details = screen.getByRole("region", { name: "Details of Gone" });
    expect(within(details).getByText("Links to a deleted note")).toBeTruthy();
    expect(within(details).queryByRole("button", { name: /^Open/ })).toBeNull();
    // A kind this version can't read is no link here, and has no mark.
    expect(screen.getAllByRole("img", { name: /^Links to/ })).toHaveLength(1);
  });
});
