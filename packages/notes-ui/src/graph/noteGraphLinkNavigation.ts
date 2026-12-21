import { createContext, use } from "react";

import { readNoteGraphLink } from "@loam/shared/notes/noteGraphLinks";
import { getNoteLinkTitle, type NoteLinkCandidate } from "../editor/noteMentions";

/**
 * What a graph node's link needs from the screen around it: the notes it can name and a way
 * to open one. Absent where a note can't be opened from, such as a saved version's preview,
 * so a note link there shows its title without a way to follow it.
 */
export type NoteGraphLinkNavigation = {
  /** The note the graph belongs to, which a node doesn't link to. */
  currentNoteId: string;
  listLinkableNotes: () => NoteLinkCandidate[];
  openNote: (noteId: string) => void;
};

export const NoteGraphLinkContext = createContext<NoteGraphLinkNavigation | null>(null);

export const useNoteGraphLinkNavigation = () => use(NoteGraphLinkContext);

/** A node's link as a person reads it, and how to follow it when it can be. */
export type NoteGraphLinkTarget = {
  kind: "note" | "web";
  /** The note's title, or the page's address without its scheme. */
  label: string;
  /** Follows the link; null when it leads nowhere from here, such as to a deleted note. */
  open: (() => void) | null;
};

/** An address as people say it: its host and path, without `https://` or a lone `/`. */
const describeWebAddress = (url: string) => {
  const parsed = new URL(url);
  const path = parsed.pathname === "/" ? "" : parsed.pathname;
  return `${parsed.host}${path}${parsed.search}`;
};

/**
 * Web pages open in the browser. The main process receives the address through the window's
 * open handler and checks it again before handing it to the system, so a link a note was
 * synced or imported with can't open anything but an http or https page.
 */
const openWebPage = (url: string) => {
  window.open(url, "_blank", "noopener");
};

/** Where `link`, as stored on a node, leads from here; null for no link this version reads. */
export const resolveNoteGraphLink = (
  link: unknown,
  navigation: NoteGraphLinkNavigation | null,
): NoteGraphLinkTarget | null => {
  const readable = readNoteGraphLink(link);
  if (!readable) return null;

  if (readable.kind === "web") {
    return {
      kind: "web",
      label: describeWebAddress(readable.url),
      open: () => openWebPage(readable.url),
    };
  }

  if (!navigation) return { kind: "note", label: "another note", open: null };
  const note = navigation.listLinkableNotes().find((entry) => entry.id === readable.noteId);
  if (!note) return { kind: "note", label: "a deleted note", open: null };
  return {
    kind: "note",
    label: getNoteLinkTitle(note.title),
    open: () => navigation.openNote(readable.noteId),
  };
};

/** `resolveNoteGraphLink` with the screen's own navigation. */
export const useNoteGraphLinkTarget = (link: unknown) =>
  resolveNoteGraphLink(link, useNoteGraphLinkNavigation());
