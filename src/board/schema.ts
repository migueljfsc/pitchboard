/**
 * Runtime validation for BoardDoc.
 *
 * Imported by both the app and the Cloudflare Worker, so client and server cannot
 * disagree about what a valid document is. Do not add a second validator.
 */

import { z } from "zod";
import { BALL_ID, SPORT_IDS } from "./types";
import {
  MAX_ANNOTATIONS,
  MAX_ANNOTATION_NAME,
  MAX_POLYGON,
  MAX_TEXT_CHARS,
  MAX_VIA,
  MIN_POLYGON,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
  TEXT_WIDTH_MAX,
  TEXT_WIDTH_MIN,
} from "./annotations";
import { MAX_FLOW_SPEED, MIN_FLOW_SPEED } from "./timeline";
import { MAX_SCENE_ZOOM } from "./camera";
import { MAX_NOTE_CHARS, MAX_SCENES, MAX_SCENE_NAME, MAX_SPOTLIGHT } from "./scenes";
import { MAX_LINKS, MAX_LINK_NAME, MAX_MEMBERS } from "./links";
import { MAX_LABEL, MAX_SHIRT, MAX_SQUAD, MAX_TEAM_NAME } from "./players";

const vec2 = z.object({ x: z.number().finite(), y: z.number().finite() });

const pathCurve = z.object({ c1: vec2, c2: vec2 });

const player = z.object({
  id: z.string().min(1),
  number: z.number().int().min(0).max(99),
  shirt: z.string().min(1).max(MAX_SHIRT).optional(),
  label: z.string().max(MAX_LABEL),
});

/** A hand-drawn formation (D122): shared by the board, the setup file and the formation library. */
export const teamShapeSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    slots: z
      .array(
        z.object({
          depth: z.number().min(0).max(1),
          across: z.number().min(0).max(1),
          number: z.number().int().min(0).max(99),
        }),
      )
      .min(1)
      .max(30),
    units: z
      .array(
        z.object({
          name: z.string().max(60),
          style: z.enum(["chain", "polygon", "filled"]),
          slots: z.array(z.number().int().min(0)).min(2).max(30),
        }),
      )
      .max(20)
      .optional(),
  })
  .refine((shape) => (shape.units ?? []).every((u) => u.slots.every((i) => i < shape.slots.length)), {
    message: "a unit names a slot the shape does not have",
  });

const team = z.object({
  id: z.string().min(1),
  /** Empty is a side drawn without a name, as the renderer already treats it. */
  name: z.string().max(MAX_TEAM_NAME),
  color: z.string().min(1),
  textColor: z.string().min(1),
  pattern: z.enum(["solid", "vertical", "horizontal"]).optional(),
  players: z.array(player).max(MAX_SQUAD),
  keeper: z
    .object({ player: z.string().min(1).optional(), color: z.string().min(1), textColor: z.string().min(1) })
    .optional(),
  hidden: z.boolean().optional(),
  formation: z.string().min(1).max(20).optional(),
  shape: teamShapeSchema.optional(),
});

const scene = z.object({
  id: z.string().min(1),
  name: z.string().max(MAX_SCENE_NAME),
  note: z.string().max(MAX_NOTE_CHARS).optional(),
  offside: z.literal(true).optional(),
  transitionMs: z.number().int().min(0).max(60_000),
  holdMs: z.number().int().min(0).max(60_000),
  positions: z.record(z.string(), vec2),
  paths: z.record(z.string(), pathCurve.nullable()),
  carrier: z.string().nullable(),
  ballPos: vec2.optional(),
  ballPath: pathCurve.nullable().optional(),
  travel: z.record(z.string(), z.number().int().min(0).max(60_000)).optional(),
  delay: z.record(z.string(), z.number().int().min(0).max(60_000)).optional(),
  hiddenRuns: z.array(z.string().min(1)).max(64).optional(),
  unseen: z.array(z.string().min(1)).max(64).optional(),
  speed: z.number().min(MIN_FLOW_SPEED).max(MAX_FLOW_SPEED).optional(),
  shot: z.boolean().optional(),
  loft: z.boolean().optional(),
  highlight: z.record(z.string(), z.string().min(1)).optional(),
  spotlight: z.number().min(0).max(MAX_SPOTLIGHT).optional(),
  camera: z
    .object({ at: vec2, zoom: z.number().min(1).max(MAX_SCENE_ZOOM) })
    .optional(),
  run: z
    .record(
      z.string(),
      z.object({
        start: z.literal("sharp").optional(),
        end: z.enum(["sharp", "through"]).optional(),
      }),
    )
    .optional(),
});

const link = z.object({
  id: z.string().min(1),
  name: z.string().max(MAX_LINK_NAME),
  members: z.array(z.string().min(1)).min(2).max(MAX_MEMBERS),
  style: z.enum(["chain", "polygon", "filled"]),
  color: z.string().min(1).optional(),
  showDistances: z.boolean(),
  line: z.enum(["solid", "dotted"]).optional(),
  arrows: z.enum(["none", "forward", "both"]).optional(),
  animate: z.boolean().optional(),
  hidden: z.boolean().optional(),
  lit: z.boolean().optional(),
  /** Scene ids, checked against the real scene list by the refinement below.
   *  Both optional — absent is the open end, which is what every link predating
   *  ranges means (D47). */
  from: z.string().min(1).optional(),
  to: z.string().min(1).nullable().optional(),
});

const annotationBase = {
  id: z.string().min(1),
  name: z.string().max(MAX_ANNOTATION_NAME).optional(),
  /** Scene ids, checked against the real scene list by the refinement below. */
  from: z.string().min(1),
  to: z.string().min(1).nullable(),
  color: z.string().min(1),
  hidden: z.boolean().optional(),
  lit: z.boolean().optional(),
};

const dash = z.enum(["solid", "dashed", "wavy"]);
const curve = pathCurve.nullable().optional();
const via = z.array(vec2).max(MAX_VIA).optional();

export const annotationSchema = z.discriminatedUnion("kind", [
  z.object({ ...annotationBase, kind: z.literal("arrow"), a: vec2, b: vec2, curve, dash, via }),
  z.object({ ...annotationBase, kind: z.literal("line"), a: vec2, b: vec2, curve, dash, via }),
  z.object({
    ...annotationBase,
    kind: z.literal("rect"),
    a: vec2,
    b: vec2,
    filled: z.boolean().optional(),
  }),
  z.object({
    ...annotationBase,
    kind: z.literal("ellipse"),
    a: vec2,
    b: vec2,
    filled: z.boolean().optional(),
  }),
  // Capped: a freehand stroke is simplified on commit, and every point of it
  // ends up in the share URL.
  z.object({ ...annotationBase, kind: z.literal("pen"), points: z.array(vec2).min(2).max(400) }),
  z.object({
    ...annotationBase,
    kind: z.literal("polygon"),
    points: z.array(vec2).min(MIN_POLYGON).max(MAX_POLYGON),
    filled: z.boolean().optional(),
  }),
  z.object({ ...annotationBase, kind: z.literal("ball"), at: vec2 }),
  z.object({
    ...annotationBase,
    kind: z.literal("text"),
    at: vec2,
    // Raised from 120 when labels gained a box: a wrapped note is a sentence or two, not a
    // caption. Still bounded, because every character of it ends up in the share URL.
    text: z.string().max(MAX_TEXT_CHARS),
    size: z.number().min(TEXT_SCALE_MIN).max(TEXT_SCALE_MAX).optional(),
    width: z.number().min(TEXT_WIDTH_MIN).max(TEXT_WIDTH_MAX).optional(),
    // Absent is no panel, so there is nothing to migrate for a label drawn before one existed.
    bg: z.string().min(1).optional(),
    bgOpacity: z.number().min(0).max(1).optional(),
    // Absent is centred, so a label drawn before alignment existed needs no migration.
    align: z.enum(["left", "right"]).optional(),
  }),
]);

/**
 * Structural schema. The cross-field invariants that make a document actually
 * renderable are applied by `boardDocSchema` below.
 */
const boardDocShape = z.object({
  version: z.literal(1),
  name: z.string().min(1).max(120),
  pitch: z.object({
    length: z.number().min(50).max(150),
    width: z.number().min(30).max(100),
  }),
  sport: z.enum(SPORT_IDS).optional(),
  tokenScale: z.number().min(0.5).max(2.5).optional(),
  flow: z
    .object({
      speed: z.number().min(MIN_FLOW_SPEED).max(MAX_FLOW_SPEED),
      endHoldMs: z.number().int().min(0).max(60_000),
    })
    .optional(),
  teams: z.tuple([team, team]),
  scenes: z.array(scene).min(1).max(MAX_SCENES),
  links: z.array(link).max(MAX_LINKS),
  annotations: z.array(annotationSchema).max(MAX_ANNOTATIONS).optional(),
  grass: z
    .object({
      shade: z.number().min(-1).max(1).optional(),
      texture: z.enum(["stripes", "natural"]).optional(),
    })
    .optional(),
  overlays: z
    .object({
      offsideColor: z.string().min(1).max(32).optional(),
      offsideSolid: z.boolean().optional(),
      offsideZone: z.boolean().optional(),
    })
    .optional(),
  origin: z
    .object({
      clip: z.string().min(1).max(200),
      fps: z.number().positive().max(240),
      scenes: z.record(
        z.string(),
        z.object({
          frame: z.number().int().min(0),
          carrier: z.string().nullable(),
          positions: z.record(z.string(), z.tuple([z.number(), z.number()])),
        }),
      ),
      players: z.record(
        z.string(),
        z.object({
          track: z.number().int(),
          from: z.number().int(),
          to: z.number().int(),
          side: z.enum(["home", "away"]),
          number: z.number().int(),
        }),
      ),
    })
    .optional(),
});

export const boardDocSchema = boardDocShape.superRefine((doc, ctx) => {
  const playerIds = new Set(doc.teams.flatMap((t) => t.players.map((p) => p.id)));

  // Duplicate ids across teams would make positions ambiguous.
  const totalPlayers = doc.teams.reduce((n, t) => n + t.players.length, 0);
  if (playerIds.size !== totalPlayers) {
    ctx.addIssue({ code: "custom", message: "duplicate player id across teams", path: ["teams"] });
  }

  doc.scenes.forEach((s, i) => {
    for (const id of playerIds) {
      if (!(id in s.positions)) {
        ctx.addIssue({
          code: "custom",
          message: `scene is missing a position for player ${id}`,
          path: ["scenes", i, "positions"],
        });
      }
    }

    for (const id of Object.keys(s.paths)) {
      if (id !== BALL_ID && !(id in s.positions)) {
        ctx.addIssue({
          code: "custom",
          message: `path references ${id}, which has no position in this scene`,
          path: ["scenes", i, "paths"],
        });
      }
    }

    if (s.carrier !== null && !playerIds.has(s.carrier)) {
      ctx.addIssue({
        code: "custom",
        message: `carrier ${s.carrier} is not a player`,
        path: ["scenes", i, "carrier"],
      });
    }

    // The ball is derived while carried and explicit while loose, so never both.
    // Neither is also legal: a board has no ball until one is given out (D44).
    if (s.carrier !== null && s.ballPos !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: "a scene with a carrier must not give ballPos",
        path: ["scenes", i, "ballPos"],
      });
    }
  });

  // A scene range names scenes by id, so an id naming nothing is a range that
  // resolves to the open end and quietly means something else. Annotations and
  // links carry the same range and get the same check.
  const sceneIds = new Set(doc.scenes.map((s) => s.id));
  const checkRange = (
    what: "annotation" | "link",
    field: "annotations" | "links",
    range: { from?: string; to?: string | null },
    i: number,
  ) => {
    for (const key of ["from", "to"] as const) {
      const id = range[key];
      if (id !== null && id !== undefined && !sceneIds.has(id)) {
        ctx.addIssue({
          code: "custom",
          message: `${what} ${key} references scene ${id}, which does not exist`,
          path: [field, i, key],
        });
      }
    }
  };

  doc.annotations?.forEach((a, i) => checkRange("annotation", "annotations", a, i));
  doc.links.forEach((l, i) => checkRange("link", "links", l, i));

  doc.links.forEach((l, i) => {
    l.members.forEach((m, j) => {
      if (!playerIds.has(m)) {
        ctx.addIssue({
          code: "custom",
          message: `link member ${m} is not a player`,
          path: ["links", i, "members", j],
        });
      }
    });
  });
});
