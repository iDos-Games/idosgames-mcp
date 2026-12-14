import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
  applyRawOps,
  checkProject,
  describeProject,
  episodeDuration,
  installProjectPacks,
  parseProject,
  platformLibrary,
  type VideoProject,
} from "@idosgames/video-studio";

// The video studio for the user's OWN AI (Claude Code, Codex…), free and offline, with the studio's own code
// (@idosgames/video-studio is bundled into the server; it stays under its own license, BUSL-1.1): parse a project as
// the studio opens it, apply edit operations as the studio applies the AI director's answer, run the studio's checks,
// describe a project the way the director sees it, list the platform library. No prompts here (they are closed, on the
// platform's servers): the user's AI thinks on its own. Reading and saving the user's projects is the platform MCP
// (list_video_projects, get_video_project, save_video_project with the version read: a newer one is a conflict).

const readOnly = (title: string): Tool["annotations"] => ({
  title,
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

const projectArg = { description: "The project: its JSON object (get_video_project's Project) or JSON text." };

export const VIDEO_STUDIO_TOOLS: Tool[] = [
  {
    name: "validate_video_project",
    title: "Validate a video project",
    annotations: readOnly("Validate a video project"),
    description:
      "Check a project of the iDos Games video studio exactly as the studio opens it (format version, episodes, scenes, " +
      "shots, objects, tracks, lines, assets): ok, what it repaired, counts. With ops (edit operations in the studio's " +
      "own format, e.g. [{\"op\":\"addLine\",...}]) it applies them like the studio applies the AI director's answer and " +
      "returns each operation's error and the edited project, ready for save_video_project. Free, offline.",
    inputSchema: {
      type: "object",
      properties: {
        project: projectArg,
        ops: { type: "array", items: { type: "object" }, description: "Edit operations to apply (optional)." },
      },
      required: ["project"],
    },
  },
  {
    name: "check_video_project",
    title: "Check a video project",
    annotations: readOnly("Check a video project"),
    description:
      "Run the studio's free checks on a project (the same report the studio's AI agent fixes): lines spoken at once, " +
      "a speaker not in the shot, a shot without a camera, things past the scene's end, missing assets, empty scenes. " +
      "Each issue has a code, the scene, the id it is about and a text. Pass scenes to check only those. Free, offline.",
    inputSchema: {
      type: "object",
      properties: {
        project: projectArg,
        scenes: { type: "array", items: { type: "string" }, description: "Scene ids to check (optional: all)." },
      },
      required: ["project"],
    },
  },
  {
    name: "describe_video_project",
    title: "Describe a video project",
    annotations: readOnly("Describe a video project"),
    description:
      "A project as compact text, the way the studio's director reads it: the assets, one scene in full (objects with " +
      "ids and places, shots, lines with times) and the rest briefly. Use it before writing operations. Free, offline.",
    inputSchema: {
      type: "object",
      properties: {
        project: projectArg,
        scene: { type: "string", description: "Scene id to show in full (optional: the first scene)." },
      },
      required: ["project"],
    },
  },
  {
    name: "list_video_library",
    title: "List the video library",
    annotations: readOnly("List the video library"),
    description:
      "The platform library of the video studio: ready characters, skies, music and sounds with their refs " +
      "(\"lib:…@1\"), names, tags and voices. Use a ref as an asset source ({\"type\":\"lib\",\"ref\":…}) instead of " +
      "generating a new asset. Free, offline.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", description: "Only this kind: character, prop, set, sky, music, sound (optional)." },
        query: { type: "string", description: "Words to look for in names and tags (optional)." },
        language: { type: "string", enum: ["en", "ru"], description: "Language of the names (default en)." },
      },
    },
  },
];

type Content = { ok: true; value: unknown } | { ok: false; error: string };

function project(args: Record<string, unknown> | undefined, tool: string): { project: VideoProject; repaired: string[] } | string {
  if (args?.["project"] == null) return `${tool} requires a 'project'.`;
  const parsed = parseProject(args["project"]);
  if (!parsed.ok) return parsed.error;
  // the extension packs the project carries (their motions and layer sets), as the studio does
  installProjectPacks(parsed.project);
  return { project: parsed.project, repaired: parsed.repaired };
}

export function callVideoStudioTool(name: string, args: Record<string, unknown> | undefined): Content | null {
  if (!VIDEO_STUDIO_TOOLS.some((t) => t.name === name)) return null;

  if (name === "list_video_library") {
    const lang = args?.["language"] === "ru" ? "ru" : "en";
    const kind = typeof args?.["kind"] === "string" ? args["kind"] : null;
    const words = typeof args?.["query"] === "string" ? args["query"].toLowerCase().split(/\s+/).filter(Boolean) : [];
    const items = platformLibrary(lang)
      .filter((it) => !kind || it.kind === kind)
      .filter((it) => words.every((w) => `${it.name} ${(it.tags ?? []).join(" ")}`.toLowerCase().includes(w)))
      .map(({ ref, kind: k, name: n, tags, voice, duration, height }) => ({ ref, kind: k, name: n, tags, voice, duration, height }));
    return { ok: true, value: { count: items.length, items } };
  }

  const p = project(args, name);
  if (typeof p === "string") return name === "validate_video_project" ? { ok: true, value: { ok: false, error: p } } : { ok: false, error: p };

  if (name === "check_video_project") {
    const scenes = Array.isArray(args?.["scenes"]) ? (args["scenes"] as unknown[]).filter((s): s is string => typeof s === "string") : undefined;
    const issues = checkProject(p.project, scenes);
    return { ok: true, value: { clean: issues.length === 0, issues } };
  }

  if (name === "describe_video_project") {
    const want = typeof args?.["scene"] === "string" ? args["scene"] : null;
    const ep = p.project.episodes.find((e) => e.scenes.some((s) => s.id === want)) ?? p.project.episodes[0]!;
    const scene = ep.scenes.find((s) => s.id === want) ?? ep.scenes[0]!;
    return { ok: true, value: { text: describeProject(p.project, { episode: ep.id, scene: scene.id }) } };
  }

  const pr = p.project;
  const counts = {
    episodes: pr.episodes.length,
    scenes: pr.episodes.reduce((n, e) => n + e.scenes.length, 0),
    seconds: Math.round(pr.episodes.reduce((n, e) => n + episodeDuration(e), 0) * 10) / 10,
    assets: Object.keys(pr.assets).length,
  };
  const ops = args?.["ops"];
  if (!Array.isArray(ops)) return { ok: true, value: { ok: true, repaired: p.repaired, ...counts } };
  const r = applyRawOps(pr, ops);
  return {
    ok: true,
    value: { ok: r.errors.length === 0, repaired: p.repaired, ...counts, applied: r.applied, errors: r.errors, project: r.project },
  };
}
