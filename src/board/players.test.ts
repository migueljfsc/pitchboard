import { describe, expect, it } from "vitest";
import {
  MAX_SQUAD,
  addPlayer,
  displayName,
  keeperOf,
  removePlayer,
  setKeeper,
  setPlayerLabel,
  setPlayerNumber,
  setPlayerShirt,
  shirtClash,
  shirtOf,
  swapShirt,
  switchSide,
  teamOf,
} from "./players";
import { setCarrier, setHighlight, setPath, setTravel } from "./scenes";
import { createLink } from "./links";
import { createBoardDoc } from "@/formations";
import { boardDocSchema } from "./schema";
import type { BoardDoc } from "./types";

const A = "home-9";
const B = "home-10";

describe("displayName", () => {
  it("falls back to the shirt number until a player is named", () => {
    const doc = createBoardDoc();
    expect(displayName(doc, A)).toBe("9");
    expect(displayName(setPlayerLabel(doc, A, "Haaland"), A)).toBe("Haaland");
  });

  it("ignores a whitespace-only label", () => {
    const doc = setPlayerLabel(createBoardDoc(), A, "   ");
    expect(displayName(doc, A)).toBe("9");
  });

  it("returns the id for someone who is not in a squad", () => {
    expect(displayName(createBoardDoc(), "ghost")).toBe("ghost");
  });
});

describe("setPlayerLabel", () => {
  it("renames without disturbing positions, paths or identity", () => {
    const doc = createBoardDoc();
    const next = setPlayerLabel(doc, A, "Ødegaard");
    expect(next.teams[0].players.find((p) => p.id === A)!.label).toBe("Ødegaard");
    expect(next.scenes[0].positions).toEqual(doc.scenes[0].positions);
    expect(boardDocSchema.safeParse(next).success).toBe(true);
  });

  it("caps at the length the schema accepts", () => {
    const doc = setPlayerLabel(createBoardDoc(), A, "x".repeat(200));
    expect(doc.teams[0].players.find((p) => p.id === A)!.label).toHaveLength(40);
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

});

describe("setPlayerNumber", () => {
  it("clamps and rounds into the legal range", () => {
    const doc = createBoardDoc();
    const numberOf = (d: typeof doc) => d.teams[0].players.find((p) => p.id === A)!.number;
    expect(numberOf(setPlayerNumber(doc, A, -5))).toBe(0);
    expect(numberOf(setPlayerNumber(doc, A, 1000))).toBe(99);
    expect(numberOf(setPlayerNumber(doc, A, 23.6))).toBe(24);
  });

  it("rejects a non-finite number rather than corrupting the document", () => {
    const doc = createBoardDoc();
    expect(setPlayerNumber(doc, A, NaN)).toBe(doc);
  });
});

describe("setPlayerShirt", () => {
  const playerOf = (d: BoardDoc, id = A) => d.teams[0].players.find((p) => p.id === id)!;

  it("shows text in place of the number, which stays underneath", () => {
    const doc = setPlayerShirt(createBoardDoc(), A, "5L");
    expect(shirtOf(playerOf(doc))).toBe("5L");
    expect(playerOf(doc).number).toBe(9);
    expect(displayName(doc, A)).toBe("5L");
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

  it("trims and caps at three characters", () => {
    const doc = setPlayerShirt(createBoardDoc(), A, "  CAPT ");
    expect(playerOf(doc).shirt).toBe("CAP");
  });

  it("treats a whole number as a renumber, clearing the text", () => {
    const doc = setPlayerShirt(setPlayerShirt(createBoardDoc(), A, "5L"), A, "23");
    expect(playerOf(doc).number).toBe(23);
    expect(playerOf(doc)).not.toHaveProperty("shirt");
    expect(shirtOf(playerOf(doc))).toBe("23");
  });

  it("refuses a number the side already wears, and leaves the text", () => {
    const doc = setPlayerShirt(createBoardDoc(), A, "5L");
    expect(setPlayerShirt(doc, A, "10")).toBe(doc);
  });

  it("refuses digits past 99, which would read as a number nobody wears", () => {
    const doc = createBoardDoc();
    expect(setPlayerShirt(doc, A, "222")).toBe(doc);
    expect(setPlayerShirt(doc, A, "100")).toBe(doc);
  });

  it("lets two players share a text", () => {
    const doc = setPlayerShirt(setPlayerShirt(createBoardDoc(), A, "ST"), B, "ST");
    expect(shirtOf(playerOf(doc, A))).toBe("ST");
    expect(shirtOf(playerOf(doc, B))).toBe("ST");
  });

  it("ignores blank text", () => {
    const doc = createBoardDoc();
    expect(setPlayerShirt(doc, A, "  ")).toBe(doc);
  });

  it("rejects text longer than the token holds on load", () => {
    const doc = createBoardDoc();
    doc.teams[0].players[0] = { ...doc.teams[0].players[0], shirt: "TOOLONG" };
    expect(boardDocSchema.safeParse(doc).success).toBe(false);
  });
});

describe("swapping shirts", () => {
  const byNumber = (doc: BoardDoc, n: number) => doc.teams[0].players.find((p) => p.number === n)!;

  it("hands the teammate the number the player wore before the edit", () => {
    const doc = createBoardDoc();
    const seven = byNumber(doc, 7).id;
    const two = byNumber(doc, 2).id;
    const swapped = swapShirt(doc, seven, 2, 7);
    expect(byNumber(swapped, 2).id).toBe(seven);
    expect(byNumber(swapped, 7).id).toBe(two);
  });

  it("gives back the number from before the edit, not one typed on the way", () => {
    const doc = createBoardDoc();
    const seven = byNumber(doc, 7).id;
    const ten = byNumber(doc, 10).id;
    const midway = setPlayerNumber(doc, seven, 12);
    const swapped = swapShirt(midway, seven, 10, 7);
    expect(byNumber(swapped, 10).id).toBe(seven);
    expect(byNumber(swapped, 7).id).toBe(ten);
    expect(swapped.teams[0].players.some((p) => p.number === 12)).toBe(false);
  });

  it("frees a number by renumbering, then takes it without a swap", () => {
    const doc = createBoardDoc();
    const two = byNumber(doc, 2).id;
    const seven = byNumber(doc, 7).id;
    const freed = setPlayerShirt(setPlayerShirt(doc, two, "2"), two, "22");
    const taken = setPlayerShirt(freed, seven, "2");
    expect(byNumber(taken, 2).id).toBe(seven);
    expect(byNumber(taken, 22).id).toBe(two);
  });

  it("keeps the teammate's shirt text", () => {
    const doc = createBoardDoc();
    const two = byNumber(doc, 2).id;
    const seven = byNumber(doc, 7).id;
    const swapped = swapShirt(setPlayerShirt(doc, two, "C"), seven, 2, 7);
    expect(swapped.teams[0].players.find((p) => p.id === two)).toMatchObject({ number: 7, shirt: "C" });
  });

  it("refuses when the number to give back is worn by someone else", () => {
    const doc = createBoardDoc();
    const seven = byNumber(doc, 7).id;
    expect(swapShirt(doc, seven, 2, 9)).toBe(doc);
    expect(swapShirt(doc, seven, 2, 2)).toBe(doc);
    expect(swapShirt(doc, seven, 55, 7)).toBe(doc);
  });

  it("leaves the keeper's kit on the keeper, not on whoever takes the 1", () => {
    const base = createBoardDoc();
    const keeper = byNumber(base, 1).id;
    const seven = byNumber(base, 7).id;
    const doc: BoardDoc = {
      ...base,
      teams: [{ ...base.teams[0], keeper: { color: "#0891b2", textColor: "#ffffff" } }, base.teams[1]],
    };
    expect(keeperOf(doc.teams[0])).toBe(keeper);
    const swapped = swapShirt(doc, seven, 1, 7);
    expect(keeperOf(swapped.teams[0])).toBe(keeper);
    expect(boardDocSchema.safeParse(swapped).success).toBe(true);
  });
});

describe("links are named after their members", () => {
  it("uses shirt numbers before anyone is named, in squad order", () => {
    const doc = createLink(createBoardDoc(), [A, B]);
    // 10 is a midfielder and 9 a forward, so 10 comes first in the squad.
    expect(doc.links[doc.links.length - 1].name).toBe("10, 9");
  });

  it("uses names once given, in link order", () => {
    let doc = createBoardDoc();
    doc = setPlayerLabel(doc, A, "Havertz");
    doc = setPlayerLabel(doc, B, "Ødegaard");
    doc = createLink(doc, [A, B]);
    // Squad order, not click order — 10 is listed before 9 in a 4-3-3 midfield.
    expect(doc.links[doc.links.length - 1].name).toBe("Ødegaard, Havertz");
  });

  it("still honours an explicit name", () => {
    const doc = createLink(createBoardDoc(), [A, B], { name: "Press trap" });
    expect(doc.links[doc.links.length - 1].name).toBe("Press trap");
  });
});

describe("addPlayer", () => {
  it("adds to the right team with the next free shirt number", () => {
    const doc = addPlayer(createBoardDoc(), 0);
    expect(doc.teams[0].players).toHaveLength(12);
    expect(doc.teams[1].players).toHaveLength(11);
    // 1-11 are worn in a starting eleven.
    expect(doc.teams[0].players.at(-1)!.number).toBe(12);
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

  it("reuses a number freed by a departure", () => {
    let doc = createBoardDoc();
    const seven = doc.teams[0].players.find((p) => p.number === 7)!.id;
    doc = removePlayer(doc, seven);
    doc = addPlayer(doc, 0);
    expect(doc.teams[0].players.at(-1)!.number).toBe(7);
  });

  it("gives a position in EVERY scene, not just the current one", () => {
    let doc = createBoardDoc();
    doc = { ...doc, scenes: [doc.scenes[0], { ...structuredClone(doc.scenes[0]), id: "s2" }] };
    doc = addPlayer(doc, 1);

    const added = doc.teams[1].players.at(-1)!.id;
    for (const scene of doc.scenes) expect(scene.positions[added]).toBeDefined();
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

  it("does not drop a new player on top of anyone", () => {
    let doc = createBoardDoc();
    for (let i = 0; i < 6; i++) doc = addPlayer(doc, 0);

    const spots = Object.values(doc.scenes[0].positions);
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        expect(Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y)).toBeGreaterThan(2.2);
      }
    }
  });

  it("gives every player a unique id even after churn", () => {
    let doc = createBoardDoc();
    doc = removePlayer(doc, "home-3");
    doc = addPlayer(doc, 0);
    doc = addPlayer(doc, 0);
    const ids = doc.teams.flatMap((t) => t.players.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("refuses to exceed the squad cap", () => {
    let doc = createBoardDoc();
    while (doc.teams[0].players.length < MAX_SQUAD) doc = addPlayer(doc, 0);
    expect(doc.teams[0].players).toHaveLength(MAX_SQUAD);
    expect(addPlayer(doc, 0)).toBe(doc);
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });
});

describe("removePlayer", () => {
  it("clears them from every scene", () => {
    let doc = createBoardDoc();
    doc = { ...doc, scenes: [doc.scenes[0], { ...structuredClone(doc.scenes[0]), id: "s2" }] };
    doc = removePlayer(doc, A);

    expect(doc.teams[0].players.some((p) => p.id === A)).toBe(false);
    for (const scene of doc.scenes) expect(scene.positions[A]).toBeUndefined();
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

  it("takes their run and travel override with them", () => {
    let doc = createBoardDoc();
    doc = { ...doc, scenes: [doc.scenes[0], { ...structuredClone(doc.scenes[0]), id: "s2", transitionMs: 1000 }] };
    doc = setPath(doc, 1, A, { c1: { x: 10, y: 10 }, c2: { x: 20, y: 20 } });
    doc = setTravel(doc, 1, A, 2000);

    doc = removePlayer(doc, A);
    expect(doc.scenes[1].paths[A]).toBeUndefined();
    expect(doc.scenes[1].travel?.[A]).toBeUndefined();
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

  it("drops the ball where a carrier was standing", () => {
    let doc = setCarrier(createBoardDoc(), 0, A);
    const stood = doc.scenes[0].positions[A];

    doc = removePlayer(doc, A);
    expect(doc.scenes[0].carrier).toBeNull();
    // ballPos must exist exactly when there is no carrier, and the ball should
    // not teleport to the centre spot.
    expect(doc.scenes[0].ballPos).toEqual(stood);
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

  it("removes them from links, and drops a link left too small", () => {
    const doc = createBoardDoc();
    const back = doc.links.find((l) => l.name.includes("Back 4"))!;
    const mid = doc.links.find((l) => l.name.includes("Midfield 3"))!;

    let next = removePlayer(doc, back.members[0]);
    expect(next.links.find((l) => l.id === back.id)!.members).toHaveLength(3);

    next = removePlayer(next, mid.members[0]);
    next = removePlayer(next, mid.members[1]);
    expect(next.links.find((l) => l.id === mid.id)).toBeUndefined();
    expect(boardDocSchema.safeParse(next).success).toBe(true);
  });

  it("survives emptying a whole team", () => {
    let doc = createBoardDoc();
    for (const p of [...doc.teams[0].players]) doc = removePlayer(doc, p.id);
    expect(doc.teams[0].players).toHaveLength(0);
    expect(doc.teams[1].players).toHaveLength(11);
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });
});

describe("shirt numbers must be free", () => {
  const home = (doc: BoardDoc) => doc.teams[0].players;

  it("refuses a number already worn in the same team", () => {
    const doc = createBoardDoc();
    const [first, second] = home(doc);
    const next = setPlayerNumber(doc, second.id, first.number);
    expect(next).toBe(doc);
    expect(home(next)[1].number).toBe(second.number);
  });

  it("allows the number the player already wears", () => {
    const doc = createBoardDoc();
    const p = home(doc)[3];
    expect(home(setPlayerNumber(doc, p.id, p.number))[3].number).toBe(p.number);
  });

  it("allows a number worn by the OTHER team", () => {
    // Both sides are built from formations, so 1-11 are taken on each. Park a
    // home player on 50 first, then give the same shirt to an away player.
    let doc = createBoardDoc();
    doc = setPlayerNumber(doc, home(doc)[5].id, 50);
    expect(home(doc)[5].number).toBe(50);

    doc = setPlayerNumber(doc, doc.teams[1].players[0].id, 50);
    expect(doc.teams[1].players[0].number).toBe(50);
    expect(doc.teams[0].players[5].number).toBe(50);
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });

  it("allows a genuinely free number", () => {
    const doc = createBoardDoc();
    const worn = new Set(home(doc).map((p) => p.number));
    const free = [...Array(100).keys()].find((n) => !worn.has(n))!;
    expect(home(setPlayerNumber(doc, home(doc)[2].id, free))[2].number).toBe(free);
  });

  it("refuses after the clamp, not before it", () => {
    // 150 clamps to 99. If 99 is taken, the clamped value is what must be
    // refused — checking the raw input would let it through.
    let doc = createBoardDoc();
    doc = setPlayerNumber(doc, home(doc)[0].id, 99);
    const before = home(doc)[1].number;
    expect(setPlayerNumber(doc, home(doc)[1].id, 150).teams[0].players[1].number).toBe(before);
  });

  it("never leaves a team with two players on one shirt", () => {
    let doc = createBoardDoc();
    for (const p of home(doc)) doc = setPlayerNumber(doc, p.id, 7);
    const numbers = doc.teams[0].players.map((p) => p.number);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

});

describe("shirtClash", () => {
  it("names the player standing in the way", () => {
    const doc = createBoardDoc();
    const [first, second] = doc.teams[0].players;
    expect(shirtClash(doc, second.id, first.number)?.id).toBe(first.id);
  });

  it("is null for the player's own number, and for a free one", () => {
    const doc = createBoardDoc();
    const p = doc.teams[0].players[0];
    expect(shirtClash(doc, p.id, p.number)).toBeNull();
    const worn = new Set(doc.teams[0].players.map((x) => x.number));
    const free = [...Array(100).keys()].find((n) => !worn.has(n))!;
    expect(shirtClash(doc, p.id, free)).toBeNull();
  });
});

describe("removePlayer and the highlight", () => {
  it("takes the departing player's halo with them", () => {
    const doc = setHighlight(createBoardDoc(), 0, ["home-2", "home-5"], "#f59e0b");
    const after = removePlayer(doc, "home-2");
    expect(after.scenes[0].highlight).toEqual({ "home-5": "#f59e0b" });
    expect(boardDocSchema.safeParse(after).success).toBe(true);
  });

  // Absent rather than empty, so a scene with nothing lit serialises exactly as it
  // did before the field existed.
  it("drops the key when they were the only one lit", () => {
    const doc = setHighlight(createBoardDoc(), 0, ["home-2"], "#f59e0b");
    expect(removePlayer(doc, "home-2").scenes[0].highlight).toBeUndefined();
  });
});

describe("removePlayer and unseen players (D87)", () => {
  it("takes a removed player out of every scene's unseen list", () => {
    const doc = createBoardDoc();
    const [a, b] = doc.teams[0].players.slice(1, 3).map((p) => p.id);
    const marked = { ...doc, scenes: [{ ...doc.scenes[0], unseen: [a, b] }] };
    expect(removePlayer(marked, a).scenes[0].unseen).toEqual([b]);
    expect(removePlayer(removePlayer(marked, a), b).scenes[0].unseen).toBeUndefined();
  });
});

describe("switchSide (D88)", () => {
  it("moves a player to the other side and keeps everything he did", () => {
    const doc = createBoardDoc();
    const id = doc.teams[0].players[4].id;
    const next = switchSide(doc, id);
    expect(next.teams[0].players.some((p) => p.id === id)).toBe(false);
    expect(next.teams[1].players.some((p) => p.id === id)).toBe(true);
    expect(next.scenes[0].positions[id]).toEqual(doc.scenes[0].positions[id]);
    expect(teamOf(next, id)?.id).toBe(doc.teams[1].id);
  });

  it("takes him out of his old side's links", () => {
    let doc = createBoardDoc();
    const [a, b, c] = doc.teams[0].players.slice(1, 4).map((p) => p.id);
    doc = createLink(doc, [a, b, c], { name: "Back 3" });
    const next = switchSide(doc, a);
    expect(next.links.flatMap((l) => l.members)).not.toContain(a);
  });

});

describe("the keeper's kit (D90)", () => {
  const kit = { color: "#f59e0b", textColor: "#0b1210" };

  it("is worn by nobody until a side has one", () => {
    expect(keeperOf(createBoardDoc().teams[0])).toBeNull();
  });

  it("goes to whoever wears 1 until somebody is named", () => {
    const doc = createBoardDoc();
    const team = { ...doc.teams[0], keeper: kit };
    expect(keeperOf(team)).toBe(team.players.find((p) => p.number === 1)!.id);
  });

  it("dresses the player named, and gives a side a kit nobody is wearing", () => {
    const doc = createBoardDoc();
    const next = setKeeper(doc, A);
    expect(keeperOf(next.teams[0])).toBe(A);
    const worn = [doc.teams[0].color, doc.teams[1].color];
    expect(worn).not.toContain(next.teams[0].keeper!.color);
    const both = setKeeper(next, doc.teams[1].players[0].id);
    expect(both.teams[1].keeper!.color).not.toBe(next.teams[0].keeper!.color);
  });

  it("keeps a side's chosen colour when the keeper changes", () => {
    let doc = createBoardDoc();
    doc.teams[0] = { ...doc.teams[0], keeper: kit };
    doc = setKeeper(doc, A);
    expect(doc.teams[0].keeper).toEqual({ ...kit, player: A });
  });

  it("is taken off a player who leaves the side, and the kit stays", () => {
    const doc = setKeeper(createBoardDoc(), A);
    for (const next of [switchSide(doc, A), removePlayer(doc, A)]) {
      expect(next.teams[0].keeper?.player).toBeUndefined();
      expect(next.teams[0].keeper?.color).toBe(doc.teams[0].keeper!.color);
      expect(keeperOf(next.teams[1])).not.toBe(A);
    }
  });

});
