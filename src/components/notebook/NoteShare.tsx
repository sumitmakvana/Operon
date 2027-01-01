import React, { useEffect, useRef, useState } from "react";
import { Check, Link as LinkIcon, FileText, Hash, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/hooks/use-auth";
import { assignable, loadPeople } from "@/lib/people";
import type { Profile } from "@/lib/types";
import { sendNoteCopyFn } from "@/services/notebook-share.functions";
import { copyToClipboard, isBlankNote, noteAsText, noteLink } from "./shareUtils";
import { flushNotes, useNoteSaveState } from "./notesStore";
import type { NoteItem } from "./noteUtils";

type CopyKind = "link" | "text" | "markdown";

const COPIES: Array<{ kind: CopyKind; label: string; done: string; icon: typeof LinkIcon }> = [
  { kind: "link", label: "Copy link", done: "Link copied", icon: LinkIcon },
  { kind: "text", label: "Copy as text", done: "Text copied", icon: FileText },
  { kind: "markdown", label: "Copy as Markdown", done: "Markdown copied", icon: Hash },
];

/** Share button for one note: copy a link or its contents, or send a teammate a copy. */
export function NoteShare({ note }: { note: NoteItem }) {
  const [open, setOpen] = useState(false);
  const blank = isBlankNote(note);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // The link and the sent copy come from the database: save what is pending right away.
        if (next) flushNotes();
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5 border-border">
          <Share2 className="w-3.5 h-3.5" />
          Share
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 max-w-[calc(100vw-2rem)] p-3 space-y-3">
        {blank ? (
          <p className="text-xs text-muted-foreground">Add a title or some text to share this note.</p>
        ) : (
          <SharePanel note={note} />
        )}
      </PopoverContent>
    </Popover>
  );
}

function SharePanel({ note }: { note: NoteItem }) {
  const saveState = useNoteSaveState(note.id);
  const saved = saveState === "saved";
  const hostRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<CopyKind | null>(null);
  const [manual, setManual] = useState<string | null>(null);

  const copy = async (kind: CopyKind, done: string) => {
    const value =
      kind === "link"
        ? noteLink(window.location.origin, note.id)
        : noteAsText(note, kind === "markdown");
    if (await copyToClipboard(value, hostRef.current ?? undefined)) {
      setManual(null);
      setCopied(kind);
      toast.success(done);
    } else {
      setCopied(null);
      setManual(value);
    }
  };

  return (
    <div ref={hostRef} className="space-y-3">
      <p role="status" className="text-[11px] text-muted-foreground">
        {saveState === "saving" && "Saving your latest changes…"}
        {saveState === "failed" && (
          <span className="text-destructive">
            Latest changes aren't saved, so link and sending are off. Edit the note to retry. Copying
            still works.
          </span>
        )}
        {saved && "Saved. The link opens this note for you only."}
      </p>

      <div className="space-y-1">
        {COPIES.map(({ kind, label, done, icon: Icon }) => (
          <Button
            key={kind}
            variant="ghost"
            size="sm"
            disabled={kind === "link" && !saved}
            onClick={() => void copy(kind, done)}
            className="w-full justify-start h-8 text-xs gap-2"
          >
            {copied === kind ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
            {label}
          </Button>
        ))}
      </div>

      {manual !== null && (
        <div className="space-y-1">
          <label htmlFor="note-share-manual" className="block text-[11px] text-muted-foreground">
            Your browser blocked copying. Press Ctrl+C (⌘C on Mac).
          </label>
          <textarea
            id="note-share-manual"
            readOnly
            autoFocus
            rows={4}
            value={manual}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-md border border-border bg-background p-2 text-xs"
          />
        </div>
      )}

      <SendCopy noteId={note.id} disabled={!saved} />
    </div>
  );
}

function SendCopy({ noteId, disabled }: { noteId: string; disabled: boolean }) {
  const { user } = useAuth();
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [recipient, setRecipient] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoadFailed(false);
    loadPeople().then(
      (rows) => {
        if (!active) return;
        setPeople(
          assignable(rows)
            .filter((p) => p.id !== user?.id)
            .sort((a, b) => (a.display_name ?? "").localeCompare(b.display_name ?? "")),
        );
      },
      () => active && setLoadFailed(true),
    );
    return () => {
      active = false;
    };
  }, [user?.id, attempt]);

  const send = async () => {
    const name = people?.find((p) => p.id === recipient)?.display_name || "your teammate";
    setSending(true);
    setResult(null);
    try {
      await sendNoteCopyFn({ data: { noteId, recipientId: recipient } });
      setResult({ ok: true, message: `Copy sent to ${name}.` });
      setRecipient("");
    } catch (e) {
      setResult({ ok: false, message: (e as Error).message || "Could not send the note." });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border-t border-border pt-3 space-y-2">
      <div className="text-xs font-medium">Send a copy to a teammate</div>
      {loadFailed ? (
        <div className="text-[11px] text-destructive">
          Could not load people.{" "}
          <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : people === null ? (
        <p className="text-[11px] text-muted-foreground">Loading people…</p>
      ) : people.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">There is no one else to send to.</p>
      ) : (
        <div className="flex gap-2">
          <select
            aria-label="Teammate"
            value={recipient}
            onChange={(e) => {
              setRecipient(e.target.value);
              setResult(null);
            }}
            className="min-w-0 flex-1 h-8 rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="">Choose a person</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.display_name || "Unnamed"}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            className="h-8 text-xs gap-1.5"
            disabled={disabled || sending || !recipient}
            onClick={() => void send()}
          >
            <Send className="w-3.5 h-3.5" />
            {sending ? "Sending…" : "Send"}
          </Button>
        </div>
      )}
      {result && (
        <p
          role={result.ok ? "status" : "alert"}
          className={`text-[11px] ${result.ok ? "text-muted-foreground" : "text-destructive"}`}
        >
          {result.message}
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">
        They get their own copy. Your later edits don't change it.
      </p>
    </div>
  );
}
