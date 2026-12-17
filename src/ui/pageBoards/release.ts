import { boardElement, boardHidden, boardText } from "./dom.ts";

export interface PageReleaseValues {
  title: string;
  notes: readonly string[];
  message: string | null;
}

export function pageReleaseStatus(): { root: HTMLElement; set(value: PageReleaseValues): void } {
  const root = boardElement("page-release");
  const title = boardElement("page-release-title");
  const notes = boardElement("page-release-notes");
  const message = boardElement("page-release-message");
  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");
  root.append(title);
  root.append(notes);
  root.append(message);
  const lines: HTMLElement[] = [];
  return {
    root,
    set(value) {
      boardText(title, value.title);
      boardText(message, value.message ?? "");
      boardHidden(message, value.message === null);
      boardHidden(notes, value.message !== null);
      while (lines.length < value.notes.length) {
        const line = boardElement("page-release-note");
        notes.append(line);
        lines.push(line);
      }
      for (const [index, line] of lines.entries()) {
        boardText(line, value.notes[index] ?? "");
        boardHidden(line, index >= value.notes.length);
      }
    },
  };
}
