import { describe, expect, it } from "vitest";

import {
  MAX_NOTE_GRAPH_WEB_LINK_LENGTH,
  readNoteGraphLink,
  toNoteGraphWebLink,
} from "../noteGraphLinks";

describe("readNoteGraphLink", () => {
  it("reads note links and http or https web links", () => {
    expect(readNoteGraphLink({ kind: "note", noteId: "n1" })).toEqual({
      kind: "note",
      noteId: "n1",
    });
    expect(readNoteGraphLink({ kind: "web", url: "https://example.com" })).toEqual({
      kind: "web",
      url: "https://example.com",
    });
  });

  it("reads a kind a newer version added, or a bad address, as no link", () => {
    expect(readNoteGraphLink(undefined)).toBeNull();
    expect(readNoteGraphLink({ kind: "file", path: "/tmp/a" })).toBeNull();
    expect(readNoteGraphLink({ kind: "web", url: "javascript:alert(1)" })).toBeNull();
    expect(readNoteGraphLink({ kind: "web", url: "mailto:a@example.com" })).toBeNull();
    expect(readNoteGraphLink("https://example.com")).toBeNull();
    const long = `https://example.com/${"a".repeat(MAX_NOTE_GRAPH_WEB_LINK_LENGTH)}`;
    expect(readNoteGraphLink({ kind: "web", url: long })).toBeNull();
  });
});

describe("toNoteGraphWebLink", () => {
  it("adds https to a bare host and keeps an address with its scheme", () => {
    expect(toNoteGraphWebLink(" example.com/docs ")).toEqual({
      kind: "web",
      url: "https://example.com/docs",
    });
    expect(toNoteGraphWebLink("http://intranet.local")).toEqual({
      kind: "web",
      url: "http://intranet.local",
    });
  });

  it("refuses what isn't a web page", () => {
    expect(toNoteGraphWebLink("")).toBeNull();
    expect(toNoteGraphWebLink("ftp://example.com")).toBeNull();
    expect(toNoteGraphWebLink("file:///Users/me/a.pdf")).toBeNull();
    expect(toNoteGraphWebLink("not a url")).toBeNull();
  });
});
