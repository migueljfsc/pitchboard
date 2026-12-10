import { describe, expect, it } from "vitest";
import { memoryStore } from "./storage";
import { DEFAULT_PEN, PEN_KEY, loadPen, savePen } from "./penPrefs";

describe("the pen's style", () => {
  it("comes back as it was saved", () => {
    const store = memoryStore();
    savePen({ color: "#e11d48", dashed: true, width: "thick" }, store);
    expect(loadPen(store)).toEqual({ color: "#e11d48", dashed: true, width: "thick" });
  });

  it("discards what it does not recognise, field by field", () => {
    const raw = JSON.stringify({ color: "url(x)", dashed: "yes", width: "huge" });
    expect(loadPen(memoryStore({ [PEN_KEY]: raw }))).toEqual(DEFAULT_PEN);
    expect(loadPen(memoryStore({ [PEN_KEY]: "not json" }))).toEqual(DEFAULT_PEN);
    expect(loadPen(null)).toEqual(DEFAULT_PEN);
  });
});
