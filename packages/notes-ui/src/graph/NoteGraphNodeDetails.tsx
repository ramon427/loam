import { ArrowUpRightIcon, FileTextIcon, XIcon } from "lucide-react";

import type { NoteGraphNode } from "@loam/shared/notes/noteModel";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";

import { useNoteGraphLinkTarget, type NoteGraphLinkTarget } from "./noteGraphLinkNavigation";

/** The node's link as a button that follows it, or as text where it can't be followed. */
function NodeLink({ target, autoFocus }: { target: NoteGraphLinkTarget; autoFocus: boolean }) {
  const icon =
    target.kind === "note" ? (
      <FileTextIcon className="size-4" />
    ) : (
      <ArrowUpRightIcon className="size-4" />
    );
  if (!target.open) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-(--app-muted)">
        {icon}
        <span className="truncate">Links to {target.label}</span>
      </p>
    );
  }
  return (
    <Button
      aria-label={`Open ${target.kind === "note" ? "note" : "page"} ${target.label}`}
      autoFocus={autoFocus}
      className="w-full justify-start"
      onClick={target.open}
      size="sm"
      variant="outline"
    >
      {icon}
      <span className="truncate">{target.label}</span>
    </Button>
  );
}

/**
 * A node's title, notes and link, where its details can be read but not changed: an explored
 * snapshot, a locked node or a read-only graph. Editing happens in the inspector instead.
 */
export function NoteGraphNodeDetails({
  node,
  onClose,
  autoFocus = false,
  className,
}: {
  node: NoteGraphNode;
  onClose: () => void;
  /** Focus the link (or Close) as the panel opens, when the keyboard opened it. */
  autoFocus?: boolean;
  className?: string;
}) {
  const target = useNoteGraphLinkTarget(node.link);
  const title = node.title.trim() || "Untitled node";
  const notes = node.notes?.trim();

  return (
    <section
      aria-label={`Details of ${title}`}
      className={cn(
        "grid max-h-full min-h-0 gap-2 overflow-y-auto rounded-md border border-(--app-border)/80 surface-glass p-3 shadow-lg",
        className,
      )}
      data-node-details=""
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-sm font-semibold break-words text-(--app-text)">{title}</h3>
        <Button
          aria-label="Close details"
          autoFocus={autoFocus && !target?.open}
          onClick={onClose}
          size="icon-xs"
          variant="ghost-muted"
        >
          <XIcon className="size-4" />
        </Button>
      </div>
      {notes ? (
        <p className="text-xs whitespace-pre-wrap break-words text-(--app-text)">{notes}</p>
      ) : null}
      {target ? <NodeLink target={target} autoFocus={autoFocus} /> : null}
    </section>
  );
}
