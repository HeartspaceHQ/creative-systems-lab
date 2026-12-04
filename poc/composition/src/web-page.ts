/**
 * HTML for the section that presents the experiment after the film, and the escaping the whole page uses.
 * Pure string building, no file access: web-export.ts gathers the parts and writes the page.
 *
 * The section's prose comes from a data file (design/explainer.json); every fact in it,
 * from model and approval to output hashes and check counts, is read from the asset manifests and
 * the render report the page was exported from, so the page cannot claim what the render did not do.
 */
import type { AssetManifest, Hex, Layer, Tokens } from "./types.ts";

export const escapeHtml = (s: string): string =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

type Facts = "asset" | "layer" | "outputs" | "checks";

/** One part of the page's presentation: prose, what it shows, and records that stay folded. */
interface ExplainerSection {
  readonly id: string;
  readonly heading: string;
  readonly body: readonly string[];
  readonly steps?: readonly string[];
  readonly show?: "files" | "studio" | "demo" | "perf" | "status";
  /** Screenshots of the studio, shown by the section that shows "studio". */
  readonly shots?: readonly ExplainerShot[];
  /** Text after what the section shows. */
  readonly after?: readonly string[];
  readonly details?: { readonly summary: string; readonly body?: readonly string[]; readonly facts?: Facts };
}

/** One screenshot as the explainer asks for it. */
export interface ExplainerShot {
  /** The name of a .jpg in the repository's docs/img. */
  readonly file: string;
  /** Keep only this many pixels from the left edge. */
  readonly crop?: number;
  readonly alt: string;
  readonly caption: string;
}

/** The prose that presents the experiment after the film. */
export interface Explainer {
  /** Where the code is: linked after the introduction and at the end of the page. */
  readonly repository?: string;
  readonly heading: string;
  readonly byline: string;
  readonly intro: readonly string[];
  readonly sections: readonly ExplainerSection[];
}

/** One exported file as the page offers it. */
export interface OutputFile {
  readonly kind: string;
  readonly href: string;
  readonly bytes: number;
  /** False when the file is larger than the host accepts: it is named with its size, not linked. */
  readonly published: boolean;
  /** Pixel size, where it differs from the format's. */
  readonly size?: string;
}

/** One format of the campaign with the files the render made of it. */
export interface OutputFormat {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly preview: string;
  readonly alt: string;
  readonly files: readonly OutputFile[];
}

/** A screenshot as the export wrote it: a narrow and a full-width copy. */
export interface Shot {
  readonly small: { readonly href: string; readonly width: number };
  readonly full: { readonly href: string; readonly width: number };
  readonly height: number;
  readonly alt: string;
  readonly caption: string;
}

/** The parts of the render report the page states as facts. */
export interface RenderFacts {
  readonly checks: Readonly<Record<string, readonly { readonly name: string; readonly passed: boolean; readonly detail?: string }[]>>;
  readonly outputs: Readonly<Record<string, string>>;
  readonly rhetoric?: { readonly criteria: readonly { readonly judgement: string }[] };
}

/** One page's medians in a web-perf measurement (web-perf.ts writes them to web-perf.json). */
interface PerfRow {
  readonly ready: number | null;
  readonly bytes: number;
  readonly cpuBusy: number;
  readonly heap: number;
  readonly lateFrames: number;
}

/** The parts of the last web-perf measurement the page states as facts. */
export interface PerfFacts {
  readonly measured: string;
  readonly host: string;
  readonly results: Readonly<Record<string, Readonly<Record<string, PerfRow>>>>;
}

export interface ExplainerInput {
  readonly explainer: Explainer;
  readonly assets: readonly AssetManifest[];
  readonly layer: Layer;
  readonly tokens: Tokens;
  readonly report: RenderFacts;
  readonly lengthS: number;
  /** The rendered files, per format, in campaign order. */
  readonly formats: readonly OutputFormat[];
  /** The studio screenshots, in reading order. */
  readonly shots?: readonly Shot[];
  /** The last web-perf measurement of this page, if one was made. */
  readonly perf?: PerfFacts;
}

const short = (hash: string): string => hash.slice(0, 12);

function list(rows: readonly (readonly [string, string])[]): string {
  return `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
}

function assetFacts(assets: readonly AssetManifest[]): string {
  return assets.map((a) => list([
    ["Model", escapeHtml(a.source.model)],
    ["Licence", escapeHtml(a.source.licence)],
    ["Run, candidate", `<code>${escapeHtml(a.source.run_id)}</code>, <code>${escapeHtml(a.source.candidate_id)}</code>`],
    ["Recipe hash", `<code>${short(a.source.recipe_hash)}…</code>`],
    ["Image hash", `<code>${short(a.sha256)}…</code>`],
    ["Approval", escapeHtml(a.source.approved_by)],
    ["Approved media", escapeHtml((a.source.approved_for ?? []).join(", ") || "nothing")],
    ["Used in formats", escapeHtml(a.use?.join(", ") ?? "any format")],
  ])).join("");
}

function layerFacts(layer: Layer, tokens: Tokens): string {
  const swatch = (role: keyof Layer): readonly [string, string] => {
    const name = layer[role];
    const hex: Hex | undefined = tokens.colour[name];
    return [role, `<span class="swatch" style="background:${escapeHtml(hex ?? "transparent")}"></span>${escapeHtml(name)} <code>${escapeHtml(hex ?? "?")}</code>`];
  };
  const faces = [...new Set(Object.values(tokens.type).map((t) => t.family))].join(", ");
  return list([...(["ground", "text", "accent", "light", "glow", "warmth"] as const).map(swatch), ["Type", escapeHtml(faces)]]);
}

function outputFacts(report: RenderFacts): string {
  const rows = Object.entries(report.outputs).map(([name, hash]) => [name, `<code>${short(hash)}…</code>`] as const);
  return list(rows);
}

const passedOf = (checks: readonly { readonly passed: boolean }[]): string => `${String(checks.filter((c) => c.passed).length)} of ${String(checks.length)} passed`;

function checkFacts(report: RenderFacts): string {
  const repro = report.checks["reproducibility"] ?? [];
  const criteria = report.rhetoric?.criteria ?? [];
  return list([
    ...Object.entries(report.checks).map(([group, checks]) => [group, passedOf(checks)] as const),
    ["Reproducibility", repro.map((c) => `${escapeHtml(c.name)}: ${c.passed ? "yes" : "no"}`).join("<br>") || "not run"],
    ["Design criteria", `${String(criteria.length)}, each ${escapeHtml(criteria[0]?.judgement ?? "pending human review")}`],
  ]);
}

/** The three lines that say where the experiment stands, all read from the render report. */
function statusList(report: RenderFacts): string {
  const all = Object.values(report.checks).flat();
  const repro = report.checks["reproducibility"] ?? [];
  const reproducible = repro.length === 0 ? "not tested" : repro.every((c) => c.passed) ? "verified" : "failed";
  const open = [...new Set((report.rhetoric?.criteria ?? []).map((c) => c.judgement))];
  const review = open.length === 0 || open.every((j) => j.startsWith("pending")) ? "pending" : open.join(", ");
  const rows = [
    ["Technical checks passed", `${String(all.filter((c) => c.passed).length)}/${String(all.length)}`],
    ["Reproducible rendering", reproducible],
    ["Visual design review", review],
  ] as const;
  return `<ul class="status">${rows.map(([k, v]) => `<li>${k}: <b>${escapeHtml(v)}</b></li>`).join("")}</ul>`;
}

const megabytes = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;

/** Every format with its still, and the files made of it. */
function fileGallery(formats: readonly OutputFormat[]): string {
  const link = (format: string, f: OutputFile): string => {
    const detail = [f.size, megabytes(f.bytes)].filter((x) => x !== undefined).join(", ");
    const label = `<span class="visually-hidden">${escapeHtml(format)} </span>${escapeHtml(f.kind)} <span class="size">${escapeHtml(detail)}</span>`;
    if (!f.published) return `<li><span class="unpublished">${label}: too large for this host, not published here</span></li>`;
    // Video is saved rather than opened: the host does not answer the range requests some players need.
    return `<li><a href="${escapeHtml(f.href)}"${f.kind === "MP4" ? " download" : ""}>${label}</a></li>`;
  };
  return `<div class="gallery">${formats.map((f) => {
    const video = f.files.find((file) => file.kind === "MP4" && file.published);
    const title = f.name.charAt(0).toUpperCase() + f.name.slice(1);
    return `<figure class="format${f.width > f.height ? " wide" : ""}" style="--aspect: ${(f.width / f.height).toFixed(4)}">
<div class="frame" style="aspect-ratio: ${String(f.width)} / ${String(f.height)}"><img src="${escapeHtml(f.preview)}" alt="${escapeHtml(f.alt)}" loading="lazy" decoding="async"></div>
<figcaption><b>${escapeHtml(title)}</b> <span class="size">${String(f.width)} × ${String(f.height)}</span>
${video === undefined ? "" : `<button type="button" class="play" data-video="${escapeHtml(video.href)}" hidden>Play video<span class="visually-hidden">, ${escapeHtml(f.name)}</span></button>`}
<ul class="files">${f.files.map((file) => link(title, file)).join("")}</ul></figcaption>
</figure>`;
  }).join("\n")}</div>`;
}

/** The studio's screenshots. Their text is small on a phone, so each one opens at full size. */
function shotList(shots: readonly Shot[]): string {
  return `<div class="shots">${shots.map((s) => `<figure>
<a href="${escapeHtml(s.full.href)}"><img src="${escapeHtml(s.full.href)}" srcset="${escapeHtml(s.small.href)} ${String(s.small.width)}w, ${escapeHtml(s.full.href)} ${String(s.full.width)}w" sizes="(min-width: 48rem) 46rem, 100vw" width="${String(s.full.width)}" height="${String(s.height)}" alt="${escapeHtml(s.alt)}" loading="lazy" decoding="async"></a>
<figcaption>${escapeHtml(s.caption)}</figcaption>
</figure>`).join("\n")}</div>`;
}

const kB = (bytes: number): string => `${Math.round(bytes / 1000).toLocaleString("en")} kB`;
const seconds = (ms: number | null): string => (ms === null ? "not measured" : `${(ms / 1000).toFixed(1)} s`);

function perfFacts(perf: PerfFacts | undefined): string {
  const phone = perf?.results["phone"];
  const scene = phone?.["scene (web export)"];
  const mp4 = phone?.["MP4 page"];
  if (perf === undefined || scene === undefined || mp4 === undefined) return "<p>Performance has not yet been measured for this version.</p>";
  const later = scene.ready !== null && mp4.ready !== null ? `${seconds(scene.ready - mp4.ready)} after the MP4's first frame` : "not measured";
  return list([
    ["Measured", `${escapeHtml(perf.measured.slice(0, 10))}, ${escapeHtml(perf.host)}; phone screen, Slow 4G and a CPU slowed four times`],
    ["This page", `${kB(scene.bytes)}; scene drawn after ${seconds(scene.ready)}, its headline rising in over the next second; main thread ${String(Math.round(scene.cpuBusy * 100))} % busy while scrolling; ${(scene.heap / 1e6).toFixed(1)} MB JavaScript heap; ${String(scene.lateFrames)} late frames`],
    ["The same film as MP4", `${kB(mp4.bytes)}; first frame after ${seconds(mp4.ready)}`],
    ["Trade-off", `${String(Math.round((scene.bytes / mp4.bytes) * 100))} % of the MP4's bytes; scene drawn ${later}`],
  ]);
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six"];

export function explainerHtml(input: ExplainerInput): string {
  const { explainer, report } = input;
  // Numbers in the prose come from the build, so the text cannot fall behind it.
  const values: Readonly<Record<string, string>> = {
    photographs: NUMBER_WORDS[input.assets.length] ?? String(input.assets.length),
    fps: String(input.tokens.motion.fps),
    seconds: String(input.lengthS),
  };
  const prose = (text: string): string => escapeHtml(text.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`the explainer asks for {${key}}, which the build does not know`);
    return value;
  }));
  const paragraphs = (texts: readonly string[] | undefined): string => (texts ?? []).map((p) => `<p>${prose(p)}</p>`).join("\n");
  const facts: Readonly<Record<Facts, () => string>> = {
    asset: () => assetFacts(input.assets),
    layer: () => layerFacts(input.layer, input.tokens),
    outputs: () => outputFacts(report),
    checks: () => checkFacts(report),
  };
  const demo = `<figure class="demo">
<div class="demo-stage" aria-hidden="true" inert></div>
<figcaption><label for="demo-t">Point in the animation</label>
<input id="demo-t" type="range" min="0" max="${String(input.lengthS)}" step="0.1" value="${String(input.lengthS)}">
<output id="demo-readout" for="demo-t">t = ${input.lengthS.toFixed(1)} s</output></figcaption>
</figure>`;
  const shows: Readonly<Record<NonNullable<ExplainerSection["show"]>, () => string>> = {
    files: () => fileGallery(input.formats),
    studio: () => shotList(input.shots ?? []),
    demo: () => demo,
    perf: () => perfFacts(input.perf),
    status: () => statusList(report),
  };
  const sections = explainer.sections.map((s) => [
    `<section id="${escapeHtml(s.id)}" aria-labelledby="${escapeHtml(s.id)}-h">`,
    `<h3 id="${escapeHtml(s.id)}-h">${escapeHtml(s.heading)}</h3>`,
    paragraphs(s.body),
    s.steps === undefined ? "" : `<ol class="flow">${s.steps.map((step) => `<li>${prose(step)}</li>`).join("")}</ol>`,
    s.show === undefined ? "" : shows[s.show](),
    paragraphs(s.after),
    s.details === undefined ? "" : `<details>
<summary>${escapeHtml(s.details.summary)}</summary>
${paragraphs(s.details.body)}
${s.details.facts === undefined ? "" : facts[s.details.facts]()}
</details>`,
    "</section>",
  ].filter((part) => part !== "").join("\n")).join("\n");
  const repository = explainer.repository;
  if (repository !== undefined && !repository.startsWith("https://")) throw new Error(`the repository must be an https address: ${repository}`);
  const code = repository === undefined ? "" : `<p class="repo"><a href="${escapeHtml(repository)}">View the code on GitHub</a></p>`;
  return `<section class="explainer" aria-labelledby="explainer-h">
<h2 id="explainer-h">${escapeHtml(explainer.heading)}</h2>
<p class="byline">${escapeHtml(explainer.byline)}</p>
<div class="intro">${paragraphs(explainer.intro)}</div>
${code}
${sections}
${code === "" ? "" : `<footer>${code}</footer>`}
</section>`;
}
