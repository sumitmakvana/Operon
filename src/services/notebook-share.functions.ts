import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getPool } from "@/integrations/postgres/client.server";
import { withUser } from "@/integrations/postgres/query.server";
import { escapeHtml } from "@/services/email-layout";

/**
 * Send a teammate their own copy of one of your notes. The original stays private; later edits are not
 * shared. No schema change: the copy is an ordinary note of the recipient.
 *
 * The note is read as the sender (row-level security: only their own), and written as the recipient.
 * The sender's id always comes from the session, never from the request.
 */
export const sendNoteCopyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { noteId: string; recipientId: string }) =>
    z.object({ noteId: z.string().uuid(), recipientId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.recipientId === context.userId) throw new Error("Choose someone other than yourself.");

    const note = await withUser(context.userId, async (client) => {
      const res = await client.query<{
        title: string;
        content: string;
        tags: string[];
        color: string;
        images: unknown;
      }>(
        `SELECT title, content, tags, color, images FROM public.notebook_notes
          WHERE id = $1 AND user_id = $2`,
        [data.noteId, context.userId],
      );
      return res.rows[0];
    });
    if (!note) throw new Error("That note is not in your notebook.");

    const people = await getPool().query<{ id: string; display_name: string | null }>(
      `SELECT id, display_name FROM public.profiles
        WHERE id = ANY($1::uuid[]) AND is_active IS NOT FALSE`,
      [[context.userId, data.recipientId]],
    );
    const nameOf = (id: string) => people.rows.find((p) => p.id === id)?.display_name;
    if (!people.rows.some((p) => p.id === context.userId)) throw new Error("You can't send notes.");
    if (!people.rows.some((p) => p.id === data.recipientId)) {
      throw new Error("That person is no longer an active member.");
    }
    const sender = nameOf(context.userId) || "A teammate";

    await withUser(data.recipientId, (client) =>
      client.query(
        `INSERT INTO public.notebook_notes (id, user_id, title, content, tags, color, is_pinned, images)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, false, $6::jsonb)`,
        [
          data.recipientId,
          note.title,
          `<p><em>Shared by ${escapeHtml(sender)}</em></p>${note.content}`,
          note.tags.includes("shared") ? note.tags : [...note.tags, "shared"],
          note.color,
          JSON.stringify(note.images ?? []),
        ],
      ),
    );

    // The copy is already delivered: a failed notification must not report the send as failed.
    try {
      await getPool().query(
        `INSERT INTO public.notifications (user_id, type, title, body) VALUES ($1, 'note_shared', $2, $3)`,
        [
          data.recipientId,
          `${sender} shared a note with you`,
          `"${note.title.trim() || "Untitled note"}" is now in your Notebook.`,
        ],
      );
    } catch (err) {
      console.warn("[notebook] share notification failed:", (err as Error).message);
    }
    return { ok: true };
  });
