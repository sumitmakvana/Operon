/** Turning a note into a link, plain text or Markdown, and putting it on the clipboard. */
import type { NoteItem } from "./noteUtils";

type Shareable = Pick<NoteItem, "title" | "content" | "tags" | "images">;

export const noteLink = (origin: string, id: string) =>
  `${origin}/notebook?note=${encodeURIComponent(id)}`;

const isWebUrl = (v: string) => /^https?:\/\//i.test(v);

/** Editor HTML to text. Parsed with DOMParser, which runs nothing and loads nothing. */
function convert(html: string, markdown: boolean): string {
  const doc = new DOMParser().parseFromString(html, "text/html");

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ");
    if (!(node instanceof Element)) return "";
    const tag = node.tagName.toLowerCase();
    const inner = () => Array.from(node.childNodes).map(walk).join("");
    const wrap = (mark: string) => {
      const text = inner();
      return markdown && text.trim() ? `${mark}${text.trim()}${mark}` : text;
    };
    switch (tag) {
      case "script":
      case "style":
        return "";
      case "br":
        return "\n";
      case "b":
      case "strong":
        return wrap("**");
      case "i":
      case "em":
        return wrap("_");
      case "a": {
        const href = node.getAttribute("href") ?? "";
        const text = inner();
        if (!isWebUrl(href) || text === href) return text;
        return markdown ? `[${text}](${href})` : `${text} (${href})`;
      }
      case "img": {
        const src = node.getAttribute("src") ?? "";
        if (!isWebUrl(src)) return "[image]";
        return markdown ? `![image](${src})` : src;
      }
      case "ul":
      case "ol": {
        const items = Array.from(node.children).map((li, i) => {
          const marker = tag === "ol" ? `${i + 1}. ` : "- ";
          return `${marker}${walk(li).trim().replace(/\n/g, "\n   ")}`;
        });
        return `\n${items.join("\n")}\n`;
      }
      case "div":
      case "p":
      case "h1":
      case "h2":
      case "h3":
        return `\n${inner()}\n`;
      default:
        return inner();
    }
  };

  return walk(doc.body)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function noteAsText(note: Shareable, markdown = false): string {
  const title = note.title.trim() || "Untitled note";
  const images = note.images ?? [];
  const links = images.filter(isWebUrl).map((u) => (markdown ? `![image](${u})` : u));
  const embedded = images.length - links.length;
  return [
    markdown ? `# ${title}` : title,
    convert(note.content, markdown),
    links.join("\n"),
    embedded ? `(${embedded} attached ${embedded === 1 ? "image" : "images"} not included)` : "",
    note.tags.length ? note.tags.map((t) => `#${t}`).join(" ") : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const isBlankNote = (note: Shareable) =>
  !note.title.trim() &&
  !note.content.replace(/<[^>]*>|&nbsp;/g, "").trim() &&
  (note.images ?? []).length === 0;

/**
 * Copy with a fallback for pages without the Clipboard API (plain http on a LAN) or where it is
 * refused. `host` must be inside the open dialog, or its focus trap blocks the selection.
 * Returns false when the user has to copy by hand.
 */
export async function copyToClipboard(value: string, host: HTMLElement = document.body) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;opacity:0;pointer-events:none;";
    host.appendChild(area);
    area.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}
