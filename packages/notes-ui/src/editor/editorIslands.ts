import type { EditorView } from "@tiptap/pm/view";

/**
 * Marks a part of a block that takes its own keys, clicks and clipboard, such as an explored
 * graph snapshot. The editor leaves events from inside it alone, so a key pressed there
 * never edits the page around it (Enter splitting a block, Backspace deleting the snapshot).
 */
export const EDITOR_ISLAND_ATTRIBUTE = "data-editor-island";

const isFromIsland = (event: Event) =>
  event.target instanceof Element && event.target.closest(`[${EDITOR_ISLAND_ATTRIBUTE}]`) !== null;

/** The events ProseMirror handles itself, and so must skip when they come from an island. */
const ISLAND_EVENTS = [
  "keydown",
  "keypress",
  "keyup",
  "beforeinput",
  "input",
  "mousedown",
  "touchstart",
  "compositionstart",
  "copy",
  "cut",
  "paste",
  "dragstart",
  "drop",
] as const;

/**
 * The editor's `handleDOMEvents`: true tells ProseMirror (and every keymap and plugin after
 * it) that the event was handled, so it skips it; the island's own handlers still run.
 */
export const editorIslandDomEvents = Object.fromEntries(
  ISLAND_EVENTS.map((name) => [name, (_view: EditorView, event: Event) => isFromIsland(event)]),
);
