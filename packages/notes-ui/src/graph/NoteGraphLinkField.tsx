import { ArrowUpRightIcon, FileTextIcon } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";

import { toNoteGraphWebLink, type NoteGraphLink } from "@loam/shared/notes/noteGraphLinks";
import type { NoteGraphNode } from "@loam/shared/notes/noteModel";
import { rankNoteLinkCandidates } from "../editor/noteMentions";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Label } from "../ui/Label";
import { cn } from "../ui/cn";

import {
  resolveNoteGraphLink,
  useNoteGraphLinkNavigation,
  type NoteGraphLinkNavigation,
} from "./noteGraphLinkNavigation";

type LinkKind = NoteGraphLink["kind"];

/** Notes to pick from, best match first: the `@` menu's ranking, without this graph's note. */
function NotePicker({
  navigation,
  onPick,
  onCancel,
}: {
  navigation: NoteGraphLinkNavigation;
  onPick: (link: NoteGraphLink) => void;
  onCancel: () => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const matches = rankNoteLinkCandidates(navigation.listLinkableNotes(), query, {
    excludeId: navigation.currentNoteId,
  });
  const active = matches[Math.min(selected, matches.length - 1)];
  const optionId = (noteId: string) => `${listId}-${noteId}`;

  const pick = (noteId: string | undefined) => {
    if (noteId) onPick({ kind: "note", noteId });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = Math.max(1, matches.length);
    const index = active ? matches.indexOf(active) : 0;
    if (event.key === "ArrowDown") setSelected((index + 1) % count);
    else if (event.key === "ArrowUp") setSelected((index - 1 + count) % count);
    else if (event.key === "Enter") pick(active?.candidate.id);
    else if (event.key === "Escape") onCancel();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="grid gap-1">
      <Input
        aria-activedescendant={active ? optionId(active.candidate.id) : undefined}
        aria-controls={listId}
        aria-expanded
        aria-label="Find a note to link"
        autoFocus
        className="h-8 text-xs"
        onChange={(event) => {
          setQuery(event.target.value);
          setSelected(0);
        }}
        onKeyDown={onKeyDown}
        placeholder="Find a note…"
        role="combobox"
        value={query}
      />
      <div aria-label="Notes" className="max-h-40 overflow-y-auto" id={listId} role="listbox">
        {matches.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-(--app-muted)">No note matches.</p>
        ) : (
          matches.map((match) => (
            <div
              aria-selected={match === active}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-(--radius-control) px-2 py-1.5 text-xs text-(--app-text)",
                match === active && "bg-(--menu-item-hover-bg)",
              )}
              id={optionId(match.candidate.id)}
              key={match.candidate.id}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(match.candidate.id)}
              role="option"
            >
              <FileTextIcon aria-hidden="true" className="size-3.5 shrink-0 text-(--app-muted)" />
              <span className="truncate">{match.title}</span>
              {match.candidate.folderName ? (
                <span className="ml-auto truncate text-(--app-muted)">
                  {match.candidate.folderName}
                </span>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** A web address, kept on Enter or Save; refused unless it is an http or https page. */
function WebAddressInput({
  onPick,
  onCancel,
}: {
  onPick: (link: NoteGraphLink) => void;
  onCancel: () => void;
}) {
  const errorId = useId();
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState(false);

  const commit = () => {
    if (!typed.trim()) return;
    const link = toNoteGraphWebLink(typed);
    setInvalid(link === null);
    if (link) onPick(link);
  };

  return (
    <div className="grid gap-1">
      <div className="flex gap-1">
        <Input
          aria-describedby={invalid ? errorId : undefined}
          aria-invalid={invalid || undefined}
          aria-label="Web address"
          autoFocus
          className="h-8 text-xs"
          onChange={(event) => {
            setTyped(event.target.value);
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            else if (event.key === "Escape") onCancel();
            else return;
            event.preventDefault();
            event.stopPropagation();
          }}
          placeholder="https://example.com"
          value={typed}
        />
        <Button disabled={!typed.trim()} onClick={commit} size="sm" variant="outline">
          Save
        </Button>
      </div>
      {invalid ? (
        <p className="text-xs text-(--status-danger)" id={errorId}>
          Use a web address that starts with http or https.
        </p>
      ) : null}
    </div>
  );
}

/** Choosing what a node links to: a note, picked by name, or a web address. */
function LinkEditor({
  navigation,
  onPick,
  onCancel,
}: {
  navigation: NoteGraphLinkNavigation | null;
  onPick: (link: NoteGraphLink) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<LinkKind>(navigation ? "note" : "web");
  const kindButton = (value: LinkKind, label: string) => (
    <Button
      aria-pressed={kind === value}
      disabled={value === "note" && !navigation}
      onClick={() => setKind(value)}
      size="sm"
      variant={kind === value ? "outline" : "ghost-muted"}
    >
      {label}
    </Button>
  );

  return (
    <div className="grid gap-1.5">
      <div aria-label="Link to" className="flex gap-1" role="group">
        {kindButton("note", "Note")}
        {kindButton("web", "Web page")}
        <Button className="ml-auto" onClick={onCancel} size="sm" variant="ghost-muted">
          Cancel
        </Button>
      </div>
      {kind === "note" && navigation ? (
        <NotePicker navigation={navigation} onPick={onPick} onCancel={onCancel} />
      ) : (
        <WebAddressInput onPick={onPick} onCancel={onCancel} />
      )}
    </div>
  );
}

/**
 * A node's one link: shown with a button that follows it, and set, changed or removed here.
 * Locked nodes and read-only graphs show the link without changing it.
 */
export function NoteGraphLinkField({
  node,
  disabled,
  onChange,
}: {
  node: NoteGraphNode;
  disabled: boolean;
  onChange: (patch: Partial<NoteGraphNode>) => void;
}) {
  const labelId = useId();
  const navigation = useNoteGraphLinkNavigation();
  const target = resolveNoteGraphLink(node.link, navigation);
  const [editing, setEditing] = useState(false);

  const setLink = (link: NoteGraphLink | undefined) => {
    onChange({ link });
    setEditing(false);
  };

  let body;
  if (editing && !disabled) {
    body = (
      <LinkEditor navigation={navigation} onPick={setLink} onCancel={() => setEditing(false)} />
    );
  } else if (target) {
    body = (
      <div className="flex items-center gap-1">
        <Button
          aria-label={`Open ${target.kind === "note" ? "note" : "page"} ${target.label}`}
          className="min-w-0 flex-1 justify-start"
          disabled={!target.open}
          onClick={() => target.open?.()}
          size="sm"
          variant="outline"
        >
          {target.kind === "note" ? (
            <FileTextIcon className="size-4" />
          ) : (
            <ArrowUpRightIcon className="size-4" />
          )}
          <span className="truncate">{target.label}</span>
        </Button>
        <Button
          disabled={disabled}
          onClick={() => setEditing(true)}
          size="sm"
          variant="ghost-muted"
        >
          Change
        </Button>
        <Button
          aria-label="Remove link"
          disabled={disabled}
          onClick={() => setLink(undefined)}
          size="sm"
          variant="ghost-muted"
        >
          Remove
        </Button>
      </div>
    );
  } else {
    body = (
      <Button
        className="w-fit"
        disabled={disabled}
        onClick={() => setEditing(true)}
        size="sm"
        variant="outline"
      >
        Add link
      </Button>
    );
  }

  return (
    <div aria-labelledby={labelId} className="grid gap-1.5" role="group">
      <Label className="text-xs" id={labelId}>
        Link
      </Label>
      {body}
    </div>
  );
}
