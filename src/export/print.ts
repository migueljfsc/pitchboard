/**
 * A board, or a playbook of them, on paper: every scene at rest with its name and note, a
 * board to a page. Printed through the browser, whose dialog also saves it as a PDF.
 *
 * The scenes are drawn by `renderPng` without their surround, so the page shows the pitch
 * and nothing dark around it. The sheet is plain DOM beside the app, shown only in print.
 */

import type { BoardDoc, PitchView } from "@/board/types";
import { sceneStartSeconds } from "@/board/scenes";
import { renderPng } from "./image";
import type { MessageKey, Vars } from "@/i18n/core";

export type PrintBoard = {
  doc: BoardDoc;
  /** The line under its name, in the reader's language. */
  subtitle: string;
};

/** Long edge of each scene's picture: sharp on paper, small enough to draw fast. */
const PRINT_EDGE = 1400;

/** The class the stylesheet shows in print and hides on screen. */
const ROOT_CLASS = "print-root";

export async function printBoards(boards: PrintBoard[], view: PitchView, heading?: string): Promise<void> {
  document.querySelector(`.${ROOT_CLASS}`)?.remove();
  const root = document.createElement("div");
  root.className = ROOT_CLASS;
  const urls: string[] = [];

  if (heading) root.append(element("p", "print-heading", heading));

  for (const { doc, subtitle } of boards) {
    const section = element("section", "print-board");
    const header = element("header");
    header.append(element("h1", "", doc.name));
    header.append(element("p", "", subtitle));
    section.append(header);

    const grid = element("div", "print-grid");
    for (const [i, scene] of doc.scenes.entries()) {
      const blob = await renderPng(doc, sceneStartSeconds(doc, i), view, PRINT_EDGE, "board", { transparent: true });
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const figure = element("figure");
      const img = document.createElement("img");
      img.src = url;
      img.alt = scene.name;
      figure.append(img);
      const caption = element("figcaption");
      const title = element("strong");
      title.append(element("span", "print-number", String(i + 1)), document.createTextNode(scene.name));
      caption.append(title);
      if (scene.note?.trim()) caption.append(element("p", "", scene.note.trim()));
      figure.append(caption);
      grid.append(figure);
    }
    section.append(grid);
    root.append(section);
  }

  document.body.append(root);
  await Promise.all([...root.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));

  const cleanup = () => {
    root.remove();
    for (const url of urls) URL.revokeObjectURL(url);
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** The teams, and within a playbook the folder a board is filed in. */
export const printSubtitle = (t: (key: MessageKey, vars?: Vars) => string, doc: BoardDoc, folder?: string | null): string => {
  const teams = t("print.teams", { home: doc.teams[0].name, away: doc.teams[1].name });
  return folder ? t("print.inFolder", { folder, teams }) : teams;
};
