import { z } from "zod";

/**
 * Where a graph node leads: another note, or a page on the web. A node has at most one link,
 * which its detail panel opens; the note's own graph is the place to draw how things relate.
 *
 * Web links are `http` and `https` only. A node never links a file on the computer: a note
 * moves between computers by sync, and a path from one computer means nothing, or something
 * else, on the next.
 */

/** As long as an address the main process opens in the browser may be. */
export const MAX_NOTE_GRAPH_WEB_LINK_LENGTH = 2048;

/** An address a node may open: `http` or `https`, with no name or password in it. */
const isNoteGraphWebLinkUrl = (value: string) => {
  if (value.length > MAX_NOTE_GRAPH_WEB_LINK_LENGTH) return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username || url.password) return false;
  return url.protocol === "https:" || url.protocol === "http:";
};

const noteGraphWebLinkSchema = z.object({
  kind: z.literal("web"),
  url: z.string().trim().refine(isNoteGraphWebLinkUrl, "Use an http or https address."),
});

const noteGraphNoteLinkSchema = z.object({
  kind: z.literal("note"),
  noteId: z.string().trim().min(1).max(120),
});

export const noteGraphLinkSchema = z.discriminatedUnion("kind", [
  noteGraphNoteLinkSchema,
  noteGraphWebLinkSchema,
]);

export type NoteGraphLink = z.infer<typeof noteGraphLinkSchema>;

/**
 * A stored node's link, when it is one this version can open. The store keeps whatever link a
 * note holds, so a kind a newer version added survives a save here; it reads as no link.
 */
export const readNoteGraphLink = (value: unknown): NoteGraphLink | null => {
  if (value === undefined) return null;
  const parsed = noteGraphLinkSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

/**
 * What a person typed as a web address, as one a node can hold, or null. A bare host such as
 * `example.com` gets `https://`, as a browser's address bar would give it.
 */
export const toNoteGraphWebLink = (typed: string): NoteGraphLink | null => {
  const trimmed = typed.trim();
  if (!trimmed) return null;
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed);
  const url = hasScheme ? trimmed : `https://${trimmed}`;
  return readNoteGraphLink({ kind: "web", url });
};
