import { describe, expect, it } from "vitest";

import type { NoteGraphEdge, NoteGraphNode } from "@loam/shared/notes/noteModel";
import { buildNoteGraphJsonCanvas, parseNoteGraphJsonCanvas } from "../noteGraphJsonCanvas";

describe("JSON Canvas conversion", () => {
  const nodeAt = (
    id: string,
    x: number,
    y: number,
    patch?: Partial<NoteGraphNode>,
  ): NoteGraphNode => ({
    id,
    title: id,
    position: { x, y },
    size: { width: 100, height: 50 },
    ...patch,
  });

  it("round-trips JSON Canvas export and import", () => {
    const nodes = [
      nodeAt("a", 0, 0, { title: "Alpha", notes: "detail" }),
      nodeAt("f", 500, 0, { shape: "frame", title: "Group" }),
    ];
    const edges: NoteGraphEdge[] = [{ id: "e", source: "a", target: "f", label: "in" }];
    const canvas = buildNoteGraphJsonCanvas({ nodes, edges });
    const parsed = parseNoteGraphJsonCanvas(canvas);
    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.nodes.find((node) => node.title === "Alpha")?.notes).toBe("detail");
    expect(parsed.nodes.find((node) => node.title === "Group")?.shape).toBe("frame");
    expect(parsed.edges).toHaveLength(1);
    expect(parsed.edges[0]?.label).toBe("in");
    const nodeIds = new Set(parsed.nodes.map((node) => node.id));
    expect(nodeIds.has(parsed.edges[0]!.source)).toBe(true);
    expect(nodeIds.has(parsed.edges[0]!.target)).toBe(true);
  });

  it("keeps image nodes as JSON Canvas file references through export and import", () => {
    const imagePath = "user-1/notes/note-1/chart.png";
    const canvas = buildNoteGraphJsonCanvas({
      nodes: [
        nodeAt("a", 0, 0, { title: "Alpha" }),
        nodeAt("i", 300, 0, { shape: "image", title: "Image", imageUrl: imagePath }),
      ],
      edges: [],
    });
    expect(JSON.parse(canvas).nodes[1]).toMatchObject({ type: "file", file: imagePath });

    const parsed = parseNoteGraphJsonCanvas(canvas);
    expect(parsed.nodes.find((node) => node.shape === "image")?.imageUrl).toBe(imagePath);

    // Other files, or images outside app storage, never become loadable images.
    const foreign = parseNoteGraphJsonCanvas(
      JSON.stringify({
        nodes: [
          { id: "md", type: "file", file: "Ideas/Plan.md", x: 0, y: 0 },
          { id: "web", type: "file", file: "https://example.com/a.png", x: 0, y: 0 },
        ],
      }),
    );
    expect(foreign.nodes.map((node) => [node.shape, node.title, node.imageUrl])).toEqual([
      ["process", "Plan.md", undefined],
      ["process", "a.png", undefined],
    ]);
  });

  it("rejects invalid JSON Canvas input with a readable error", () => {
    expect(() => parseNoteGraphJsonCanvas("{}")).toThrow(/nodes array/);
    expect(() => parseNoteGraphJsonCanvas("not json")).toThrow();
  });

  it("keeps a node's web link through export and import, and reads link nodes", () => {
    const canvas = buildNoteGraphJsonCanvas({
      nodes: [
        nodeAt("w", 0, 0, {
          title: "Docs",
          notes: "Read first",
          link: { kind: "web", url: "https://example.com/docs" },
        }),
        nodeAt("n", 300, 0, { title: "Plan", link: { kind: "note", noteId: "note-2" } }),
      ],
      edges: [],
    });
    const texts = (JSON.parse(canvas) as { nodes: Array<{ text: string }> }).nodes.map(
      (node) => node.text,
    );
    // A canvas downloaded on its own has nowhere for a note link to lead.
    expect(texts).toEqual(["[Docs](https://example.com/docs)\n\nRead first", "Plan"]);

    const parsed = parseNoteGraphJsonCanvas(
      JSON.stringify({
        nodes: [
          ...JSON.parse(canvas).nodes,
          { id: "l", type: "link", url: "https://jsoncanvas.org/spec", x: 0, y: 300 },
          { id: "bad", type: "link", url: "javascript:alert(1)", x: 0, y: 400 },
          { id: "wiki", type: "text", text: "[[Projects/Plan|The plan]]", x: 0, y: 500 },
        ],
      }),
    );
    expect(parsed.nodes.map((node) => [node.title, node.notes, node.link])).toEqual([
      ["Docs", "Read first", { kind: "web", url: "https://example.com/docs" }],
      ["Plan", undefined, undefined],
      ["jsoncanvas.org/spec", undefined, { kind: "web", url: "https://jsoncanvas.org/spec" }],
      ["The plan", undefined, undefined],
    ]);
  });
});
