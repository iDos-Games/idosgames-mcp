import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { applyRawOps, episodeDuration, parseProject } from "@idosgames/cartoon";

// Проверка проектов мультстудии (шаблон `cartoon-studio`, студия idosgames.com/ai/cartoon) — БЕСПЛАТНО и
// локально, тем же кодом, что у студии (@idosgames/cartoon вшит в сборку сервера): parseProject — как при
// открытии файла проекта, applyRawOps — как при ответе ИИ-режиссёра. Платные шаги (3D, голос, музыка) идут через
// MCP платформы или саму студию.

export const CARTOON_TOOLS: Tool[] = [
  {
    name: "validate_cartoon",
    title: "Validate a cartoon project",
    annotations: {
      title: "Validate a cartoon project",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    description:
      "Check a project of the iDos Games 3D cartoon studio (the cartoon-studio template and idosgames.com/ai/cartoon) " +
      "exactly as the studio opens it: the format version, episodes, scenes, shots, objects, tracks, lines and assets. " +
      "Returns ok, what the studio repaired on load, and counts (episodes, scenes, length in seconds). With ops — a list " +
      "of edit operations in the studio's own format (what the AI director answers) — it also applies them to the " +
      "project and returns the errors of each operation and the edited project. Free, offline.",
    inputSchema: {
      type: "object",
      properties: {
        project: { description: "The project: its JSON object or JSON text." },
        ops: {
          type: "array",
          items: { type: "object" },
          description: "Edit operations to apply (optional), e.g. [{\"op\":\"addScene\",...}].",
        },
      },
      required: ["project"],
    },
  },
];

type Content = { ok: true; value: unknown } | { ok: false; error: string };

export function callCartoonTool(name: string, args: Record<string, unknown> | undefined): Content | null {
  if (name !== "validate_cartoon") return null;
  if (args?.["project"] == null) return { ok: false, error: "validate_cartoon requires a 'project'." };
  const parsed = parseProject(args["project"]);
  if (!parsed.ok) return { ok: true, value: { ok: false, error: parsed.error } };
  const p = parsed.project;
  const counts = {
    episodes: p.episodes.length,
    scenes: p.episodes.reduce((n, e) => n + e.scenes.length, 0),
    seconds: Math.round(p.episodes.reduce((n, e) => n + episodeDuration(e), 0) * 10) / 10,
    assets: Object.keys(p.assets).length,
  };
  const ops = args["ops"];
  if (!Array.isArray(ops)) return { ok: true, value: { ok: true, repaired: parsed.repaired, ...counts } };
  const r = applyRawOps(p, ops);
  return {
    ok: true,
    value: { ok: r.errors.length === 0, repaired: parsed.repaired, ...counts, applied: r.applied, errors: r.errors, project: r.project },
  };
}
