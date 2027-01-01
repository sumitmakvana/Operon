import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteItem } from "@/components/notebook/noteUtils";

const save = vi.hoisted(() => ({ state: "saved" }));
const send = vi.hoisted(() => vi.fn());

vi.mock("@/components/notebook/notesStore", () => ({
  flushNotes: vi.fn(),
  useNoteSaveState: () => save.state,
}));
vi.mock("@/services/notebook-share.functions", () => ({ sendNoteCopyFn: send }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/lib/people", () => ({
  loadPeople: async () => [
    { id: "me", display_name: "Me" },
    { id: "u2", display_name: "Sample Member" },
    { id: "u3", display_name: "Gone", is_active: false },
  ],
  assignable: (p: Array<{ is_active?: boolean }>) => p.filter((x) => x.is_active !== false),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { NoteShare } from "@/components/notebook/NoteShare";
import { noteAsText } from "@/components/notebook/shareUtils";

const note: NoteItem = {
  id: "n1",
  title: "Plan",
  content:
    '<div><b>Bold</b> and <a href="https://example.com">a link</a></div><ul><li>one</li><li>two</li></ul>',
  tags: ["sprint"],
  color: "slate",
  isPinned: false,
  images: ["data:image/png;base64,AAAA"],
  createdAt: "",
  updatedAt: "",
};

const writeText = vi.fn();
const open = () => fireEvent.click(screen.getByRole("button", { name: "Share" }));

beforeEach(() => {
  save.state = "saved";
  send.mockReset().mockResolvedValue({ ok: true });
  writeText.mockReset().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  document.execCommand = vi.fn(() => false);
});

describe("noteAsText", () => {
  it("writes Markdown and plain text, leaving embedded images out", () => {
    expect(noteAsText(note, true)).toBe(
      "# Plan\n\n**Bold** and [a link](https://example.com)\n\n- one\n- two\n\n(1 attached image not included)\n\n#sprint",
    );
    expect(noteAsText(note)).toContain("Bold and a link (https://example.com)\n\n- one");
  });
});

describe("NoteShare", () => {
  it("copies a link to the note", async () => {
    render(<NoteShare note={note} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/notebook?note=n1`),
    );
  });

  it("shows the text to copy by hand when the clipboard is blocked", async () => {
    writeText.mockRejectedValue(new Error("blocked"));
    render(<NoteShare note={note} />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Copy as Markdown" }));
    const box = (await screen.findByLabelText(/blocked copying/)) as HTMLTextAreaElement;
    expect(box.value).toContain("# Plan");
  });

  it("turns link and send off while unsaved, but still copies the text", async () => {
    save.state = "failed";
    render(<NoteShare note={note} />);
    open();
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Copy as text" })).toHaveProperty("disabled", false);
    await screen.findByRole("combobox");
    expect(screen.getByRole("button", { name: "Send" })).toHaveProperty("disabled", true);
  });

  it("sends a copy to an active teammate and reports success or failure", async () => {
    render(<NoteShare note={note} />);
    open();
    const select = await screen.findByRole("combobox");
    expect(screen.queryByRole("option", { name: "Me" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Gone" })).toBeNull();
    fireEvent.change(select, { target: { value: "u2" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Copy sent to Sample Member.");
    expect(send).toHaveBeenCalledWith({ data: { noteId: "n1", recipientId: "u2" } });

    send.mockRejectedValue(new Error("That person is no longer an active member."));
    fireEvent.change(select, { target: { value: "u2" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect((await screen.findByRole("alert")).textContent).toContain("no longer an active member");
  });

  it("asks for content before sharing an empty note", () => {
    render(<NoteShare note={{ ...note, title: "", content: "", images: [] }} />);
    open();
    expect(screen.getByText(/Add a title or some text/)).toBeTruthy();
  });
});
