import { createFileRoute } from "@tanstack/react-router";
import { NotebookView } from "@/components/notebook/NotebookView";

export const Route = createFileRoute("/_authenticated/notebook")({
  validateSearch: (search: Record<string, unknown>): { note?: string; incoming?: boolean } => ({
    note: typeof search.note === "string" ? search.note : undefined,
    incoming: search.incoming === true || search.incoming === "true" || undefined,
  }),
  component: NotebookPage,
});

function NotebookPage() {
  const { note, incoming } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <NotebookView
      openNoteId={note}
      incoming={incoming}
      onLinkHandled={() => void navigate({ search: {}, replace: true })}
    />
  );
}
