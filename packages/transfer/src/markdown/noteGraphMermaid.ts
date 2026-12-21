import type { NoteGraph, NoteGraphNode } from "@loam/shared/notes/noteModel";
import { readNoteGraphLink } from "@loam/shared/notes/noteGraphLinks";

/**
 * Characters that would end or reinterpret a quoted Mermaid label, written as
 * Mermaid entity codes. `#` goes first so an existing code is not decoded twice.
 */
const escapeMermaidLabel = (text: string) =>
  text
    .replace(/[#"[\]{}()|<>]/g, (character) =>
      character === '"' ? "#quot;" : `#${character.codePointAt(0)};`,
    )
    .replace(/\s*\n\s*/g, " ")
    .trim();

const nodeShape = (node: NoteGraphNode, label: string) => {
  switch (node.shape) {
    case "decision":
      return `{"${label}"}`;
    case "terminator":
    case "ellipse":
      return `("${label}")`;
    default:
      return `["${label}"]`;
  }
};

const edgeArrow = (direction: string | undefined, dashed: boolean | undefined) => {
  if (direction === "none") return dashed ? "-.-" : "---";
  if (direction === "both") return "<-->";
  return dashed ? "-.->" : "-->";
};

/**
 * A node's web link as a Mermaid click, which opens the page from a rendered chart. A note
 * link has no address outside Loam, so the `.canvas` file's wiki link carries it instead.
 */
const clickLine = (node: NoteGraphNode, id: string) => {
  const link = readNoteGraphLink(node.link);
  if (link?.kind !== "web") return null;
  const href = new URL(link.url).href.replace(/"/g, "%22");
  return `  click ${id} href "${href}" _blank`;
};

/**
 * A Mermaid flowchart for a note's diagram. Frames are visual grouping only, so
 * they become comments; the `.canvas` file keeps the full layout.
 */
export const buildNoteGraphMermaid = (graph: Pick<NoteGraph, "nodes" | "edges">) => {
  const ids = new Map<string, string>();
  const lines = ["flowchart TD"];
  const clicks: string[] = [];
  for (const node of graph.nodes) {
    const label = escapeMermaidLabel(node.title || "Untitled");
    if (node.shape === "frame") {
      lines.push(`  %% frame: ${label}`);
      continue;
    }
    const id = `n${ids.size}`;
    ids.set(node.id, id);
    lines.push(`  ${id}${nodeShape(node, label)}`);
    const click = clickLine(node, id);
    if (click) clicks.push(click);
  }
  for (const edge of graph.edges) {
    let source = ids.get(edge.source);
    let target = ids.get(edge.target);
    if (!source || !target) continue;
    // Mermaid has no "arrow at the start", so the edge is written the other way round.
    if (edge.direction === "start") [source, target] = [target, source];
    const label = edge.label?.trim() ? `|"${escapeMermaidLabel(edge.label)}"| ` : "";
    lines.push(`  ${source} ${edgeArrow(edge.direction, edge.dashed)} ${label}${target}`);
  }
  return [...lines, ...clicks].join("\n");
};
