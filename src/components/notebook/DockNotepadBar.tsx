import React, { useState } from "react";
import { BookOpen, ChevronUp, ChevronDown } from "lucide-react";
import { useNotes } from "./notesStore";
import { NoteSwitcher } from "./NoteSwitcher";

interface DockNotepadBarProps {
  onOpenNote: (noteId?: string) => void;
  activeNoteId?: string | null;
}

export function DockNotepadBar({ onOpenNote, activeNoteId }: DockNotepadBarProps) {
  const { notes: allNotes } = useNotes();
  const notes = allNotes.slice(0, 4); // up to 4 recent notes in the dock bar
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="hidden md:flex fixed bottom-1 right-[13.5rem] z-40 items-center gap-1.5 select-none">
      <div className="flex items-center gap-1 max-w-full text-xs text-muted-foreground">
        <button
          type="button"
          onClick={() => onOpenNote()}
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs transition-colors hover:bg-secondary hover:text-foreground"
          title="Open Quick Notepad"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Notepad</span>
        </button>

        {!collapsed && (
          <NoteSwitcher
            variant="chips"
            notes={notes}
            activeId={activeNoteId}
            onSelect={(id) => onOpenNote(id)}
            onNew={() => onOpenNote()}
          />
        )}

        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="p-1 rounded text-muted-foreground hover:text-foreground"
          title={collapsed ? "Expand notepad dock" : "Collapse notepad dock"}
        >
          {collapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>
    </div>
  );
}
