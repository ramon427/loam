import type { NoteGraph, NoteGraphEdge, NoteGraphNode } from "@loam/shared/notes/noteModel";
import { createUuid } from "@loam/shared/utils/uuid";
import { isSafeImageReference } from "@loam/shared/notes/imageReferences";
import {
  noteGraphImageNodeDefaultSize,
  noteGraphNodeDefaultSize,
  clampNoteGraphNodeSize,
  getNoteGraphNodeSize,
} from "@loam/shared/notes/noteGraphGeometry";
import { noteGraphColorHex, resolveNoteGraphNodeHex } from "@loam/shared/notes/noteGraphColors";
import { encodeLinkDestination } from "../markdown/inlineMarkdown";
import {
  readNoteGraphLink,
  toNoteGraphWebLink,
  type NoteGraphLink,
} from "@loam/shared/notes/noteGraphLinks";

/* ------------------------------------------------------------------------ */
/* JSON Canvas export/import (https://jsoncanvas.org)                        */
/* ------------------------------------------------------------------------ */
const IMAGE_FILE_PATTERN = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;

/**
 * A linked note's place in the export, for its wiki link; null where there is none, such as a
 * canvas downloaded on its own, where a Loam note id would lead nowhere.
 */
export type JsonCanvasNoteLinkTarget = (noteId: string) => string | null;

/** Wiki link targets end at `|` and `]]`, and a title line ends at a line break. */
const toWikiLinkPart = (text: string) => text.replace(/[|\]\n]/g, " ").trim();

/** Markdown link text ends at `]`; a line break would end the title line. */
const toLinkText = (text: string) => text.replace(/[[\]\n]/g, " ").trim();

/**
 * A linked node's title as a link, which Obsidian and other canvas apps show as one: a
 * Markdown link to a web page, or a wiki link to the note's exported file.
 */
const linkedTitle = (
  title: string,
  link: NoteGraphLink,
  noteLinkTarget: JsonCanvasNoteLinkTarget,
) => {
  if (link.kind === "web") {
    return `[${toLinkText(title)}](${encodeLinkDestination(new URL(link.url).href)})`;
  }
  const target = noteLinkTarget(link.noteId);
  return target ? `[[${toWikiLinkPart(target)}|${toWikiLinkPart(title)}]]` : title;
};

// Image nodes travel as JSON Canvas file nodes that reference the image's storage path.
// The path stays private: only its owner can load it again, nothing is made public. File and
// group nodes have no place for a link, so an image's or frame's link is left out.
const toJsonCanvasContent = (node: NoteGraphNode, noteLinkTarget: JsonCanvasNoteLinkTarget) => {
  if (node.shape === "image" && node.imageUrl) return { type: "file", file: node.imageUrl };
  const link = node.shape === "frame" ? null : readNoteGraphLink(node.link);
  const title = link ? linkedTitle(node.title, link, noteLinkTarget) : node.title;
  const text = node.notes?.trim() ? `${title}\n\n${node.notes.trim()}` : title;
  return { type: node.shape === "frame" ? "group" : "text", text };
};

const resolveImportedShape = (type: string, imageUrl: string | null): NoteGraphNode["shape"] => {
  if (imageUrl) return "image";
  return type === "group" ? "frame" : "process";
};

export const buildNoteGraphJsonCanvas = (
  graph: Pick<NoteGraph, "nodes" | "edges">,
  { noteLinkTarget = () => null }: { noteLinkTarget?: JsonCanvasNoteLinkTarget } = {},
): string => {
  const nodes = graph.nodes.map((node) => {
    const size = getNoteGraphNodeSize(node);
    return {
      id: node.id,
      ...toJsonCanvasContent(node, noteLinkTarget),
      x: Math.round(node.position.x),
      y: Math.round(node.position.y),
      width: Math.round(size.width),
      height: Math.round(size.height),
      color: resolveNoteGraphNodeHex(node),
    };
  });
  const edges = graph.edges.map((edge) => ({
    id: edge.id,
    fromNode: edge.source,
    toNode: edge.target,
    ...(edge.label ? { label: edge.label } : {}),
    ...(edge.color ? { color: noteGraphColorHex[edge.color] } : {}),
  }));
  return JSON.stringify({ nodes, edges }, null, 2);
};

const readNumber = (value: unknown) => (typeof value === "number" ? value : undefined);

const MARKDOWN_LINK_LINE = /^\[([^\]]*)\]\(([^)\s]+)\)$/;
const WIKI_LINK_LINE = /^\[\[([^|\]]+)(?:\|([^\]]+))?\]\]$/;

/**
 * The title line the export writes for a linked node. A Markdown link to a web page keeps its
 * link; a wiki link names a note in another app, so only its text is kept.
 */
const readLinkedTitle = (line: string): { title: string; link?: NoteGraphLink } | null => {
  const trimmed = line.trim();
  const markdown = MARKDOWN_LINK_LINE.exec(trimmed);
  const link = markdown ? toNoteGraphWebLink(markdown[2]!) : null;
  if (markdown && link) return { title: markdown[1]!.trim(), link };
  const wiki = WIKI_LINK_LINE.exec(trimmed);
  return wiki ? { title: (wiki[2] ?? wiki[1]!).trim() } : null;
};

/** A JSON Canvas link node: a web page, shown as a node titled with its address. */
const parseJsonCanvasLinkNode = (raw: Record<string, unknown>): NoteGraphNode | null => {
  const link = typeof raw.url === "string" ? toNoteGraphWebLink(raw.url) : null;
  if (!link || link.kind !== "web") return null;
  const url = new URL(link.url);
  const title = `${url.host}${url.pathname === "/" ? "" : url.pathname}`;
  return {
    id: createUuid(),
    title: title.slice(0, 120),
    color: "blue",
    shape: "process",
    link,
    size: clampNoteGraphNodeSize({
      width: readNumber(raw.width) ?? noteGraphNodeDefaultSize.width,
      height: readNumber(raw.height) ?? noteGraphNodeDefaultSize.height,
    }),
    position: { x: Math.round(readNumber(raw.x) ?? 80), y: Math.round(readNumber(raw.y) ?? 80) },
  };
};

const parseJsonCanvasNode = (raw: Record<string, unknown>): NoteGraphNode | null => {
  const type = typeof raw.type === "string" ? raw.type : "text";
  if (type === "link") return parseJsonCanvasLinkNode(raw);
  if (type !== "text" && type !== "group" && type !== "file") return null;
  const file = type === "file" && typeof raw.file === "string" ? raw.file.trim() : "";
  // Only a storage image reference becomes an image; other files keep their name as text.
  const imageUrl =
    file && IMAGE_FILE_PATTERN.test(file) && isSafeImageReference(file) ? file : null;
  const content = typeof raw.text === "string" ? raw.text : (file.split("/").pop() ?? "");
  const [firstLine, ...rest] = content.split("\n");
  const linked = type === "text" ? readLinkedTitle(firstLine ?? "") : null;
  const titleLine = linked ? linked.title : (firstLine ?? "");
  const colorHex =
    typeof raw.color === "string" && raw.color.startsWith("#") ? raw.color : undefined;
  const defaultSize = imageUrl ? noteGraphImageNodeDefaultSize : noteGraphNodeDefaultSize;
  return {
    id: createUuid(),
    title: imageUrl ? "Image" : titleLine.trim().slice(0, 120) || "Imported node",
    ...(rest.length ? { notes: rest.join("\n").trim() || undefined } : {}),
    ...(linked?.link ? { link: linked.link } : {}),
    color: "blue",
    ...(colorHex ? { colorHex } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    shape: resolveImportedShape(type, imageUrl),
    size: clampNoteGraphNodeSize({
      width: readNumber(raw.width) ?? defaultSize.width,
      height: readNumber(raw.height) ?? defaultSize.height,
    }),
    position: { x: Math.round(readNumber(raw.x) ?? 80), y: Math.round(readNumber(raw.y) ?? 80) },
  };
};

export const parseNoteGraphJsonCanvas = (
  text: string,
): {
  nodes: NoteGraphNode[];
  edges: NoteGraphEdge[];
} => {
  const parsed = JSON.parse(text) as {
    nodes?: Array<Record<string, unknown>>;
    edges?: Array<Record<string, unknown>>;
  };
  if (!parsed || !Array.isArray(parsed.nodes)) {
    throw new Error("Not a JSON Canvas file: missing a nodes array.");
  }
  const nodes: NoteGraphNode[] = [];
  const idMap = new Map<string, string>();
  parsed.nodes.forEach((raw) => {
    const id = typeof raw.id === "string" ? raw.id : null;
    const node = id ? parseJsonCanvasNode(raw) : null;
    if (!id || !node) return;
    idMap.set(id, node.id);
    nodes.push(node);
  });
  const edges: NoteGraphEdge[] = [];
  (parsed.edges ?? []).forEach((raw) => {
    const from = typeof raw.fromNode === "string" ? idMap.get(raw.fromNode) : null;
    const to = typeof raw.toNode === "string" ? idMap.get(raw.toNode) : null;
    if (!from || !to) return;
    edges.push({
      id: createUuid(),
      source: from,
      target: to,
      ...(typeof raw.label === "string" && raw.label.trim() ? { label: raw.label.trim() } : {}),
    });
  });
  return { nodes, edges };
};
