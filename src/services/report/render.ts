import type { ReportPayload } from "./payload";

/**
 * Renders the report from IDs + our own localized messages into an email-safe
 * HTML document (table layout, inline styles, dir/lang set) and a plain-text
 * version. Pure: used by the server (email) and the browser (download).
 */

type Messages = Record<string, unknown>;
export type ReportChannel = "email" | "download";

export interface RenderedReport {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Looks up a message; a missing key renders as empty text, never as a raw ID. */
function lookup(m: Messages, path: string): string {
  const v = path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], m);
  return typeof v === "string" ? v : "";
}

/** Fills simple {placeholders}. Values are inserted as-is; callers escape for HTML. */
function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}

const COLORS = {
  page: "#F8F9FC",
  card: "#FFFFFF",
  border: "#E5E7EF",
  ink: "#0F172A",
  soft: "#475069",
  faint: "#5B647A",
  brand: "#4F46E5",
  mint: "#0F766E",
  mintSoft: "#E6FAF6",
  brandSoft: "#EEF0FF",
};

export function renderReport(
  p: ReportPayload,
  m: Messages,
  opts: { date: string; appUrl?: string; channel: ReportChannel },
): RenderedReport {
  const t = (path: string, vars: Record<string, string> = {}) => fill(lookup(m, path), vars);
  const dim = (id: string) => t(`dimensions.${id}.name`);
  const level = (l: string) => t(`dimensions.levels.${l}`);
  const rtl = p.locale === "he";
  const dir = rtl ? "rtl" : "ltr";
  const align = rtl ? "right" : "left";
  const font = "Arial, 'Segoe UI', Helvetica, sans-serif";

  // ---- Build sections as structured data, then render to HTML and text ----
  type Block = { heading: string; paragraphs?: string[]; items?: string[]; richFirst?: { html: string; text: string } };
  const blocks: Block[] = [];

  if (p.topPair) {
    const tpl = lookup(m, "Profile.patternCore");
    const vars = { passion: dim(p.topPair.passion), aptitude: dim(p.topPair.aptitude) };
    const html = fill(escapeHtml(tpl), { passion: escapeHtml(vars.passion), aptitude: escapeHtml(vars.aptitude) })
      .replace(/&lt;b&gt;/g, "<strong>")
      .replace(/&lt;\/b&gt;/g, "</strong>");
    const text = fill(tpl, vars).replace(/<\/?b>/g, "");
    blocks.push({
      heading: t("Report.whereTitle"),
      paragraphs: [`${vars.aptitude} × ${vars.passion}`],
      richFirst: { html, text },
    });
  }

  const snapshot: string[] = [];
  if (p.aptitudes.length) snapshot.push(`${t("dimensions.quadrants.aptitude.name")}: ${p.aptitudes.map((s) => `${dim(s.dimension)} (${level(s.level)})`).join(" · ")}`);
  if (p.passions.length) snapshot.push(`${t("dimensions.quadrants.passion.name")}: ${p.passions.map((s) => `${dim(s.dimension)} (${level(s.level)})`).join(" · ")}`);
  if (p.enablers.length) snapshot.push(`${t("dimensions.quadrants.attitude.name")} · ${t("Profile.enablersTitle")}: ${p.enablers.map(dim).join(" · ")}`);
  for (const g of p.growthEdges) snapshot.push(`${t("Profile.growthTitle")} · ${dim(g)}: ${t(`coaching.attitudes.${g.split(".")[1]}`)}`);
  const ctxMap: [keyof ReportPayload["context"], string][] = [
    ["stage", "contextStage"],
    ["location", "contextLocation"],
    ["timePerWeek", "contextTime"],
    ["budget", "contextBudget"],
    ["learningFormat", "contextFormat"],
  ];
  const ctx = ctxMap.filter(([f]) => p.context[f]).map(([f, q]) => `${t(`Profile.context.${f}`)}: ${t(`questions.${q}.options.${p.context[f]}`)}`);
  if (ctx.length) snapshot.push(`${t("dimensions.quadrants.opportunity.name")}: ${ctx.join(" · ")}`);
  if (snapshot.length) blocks.push({ heading: t("Report.snapshotTitle"), items: snapshot });

  if (p.worthTesting.length) {
    blocks.push({ heading: t("Profile.worthTestingTitle"), paragraphs: [t("Profile.worthTestingBody")], items: p.worthTesting.map(dim) });
  }

  const pathItems: string[] = [];
  for (const c of p.core) {
    const lines = [
      `${t(`pathways.${c.clusterId}.name`)}: ${t(`pathways.${c.clusterId}.tagline`)}`,
      `${t("Pathways.why")}: ${c.reasons.map(dim).join(" · ")}`,
    ];
    if (c.demand) lines.push(t("Report.marketContext", { demand: t(`Market.demand.${c.demand}`) }));
    if (c.experimentId) {
      lines.push(t("Report.tryThis", { title: t(`experiments.${c.experimentId}.title`) }));
      for (const n of [1, 2, 3]) lines.push(`${n}. ${t(`experiments.${c.experimentId}.step${n}`)}`);
    }
    pathItems.push(lines.join("\n"));
  }
  if (pathItems.length) blocks.push({ heading: t("Pathways.coreTitle"), items: pathItems });

  const adjItems = p.adjacent.map((a) =>
    [
      `${t(`pathways.${a.clusterId}.name`)}: ${t(`pathways.${a.clusterId}.tagline`)}`,
      a.bridge ? t("Pathways.bridge", { a: dim(a.bridge[0]), b: dim(a.bridge[1]) }) : "",
      a.demand ? t("Report.marketContext", { demand: t(`Market.demand.${a.demand}`) }) : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  if (adjItems.length) blocks.push({ heading: t("Pathways.adjacentTitle"), items: adjItems });

  if (p.limitingBeliefs.length) {
    blocks.push({
      heading: t("Profile.mindsetTitle"),
      items: p.limitingBeliefs.map((id) =>
        [t(`coaching.beliefs.${id}.title`), t(`coaching.beliefs.${id}.reframe`), `→ ${t(`coaching.beliefs.${id}.tryThis`)}`].join("\n"),
      ),
    });
  }

  const closing = [t("Report.aiNote"), t("Report.verify"), opts.channel === "email" ? t("Report.privacyEmail") : t("Report.privacyDownload")];
  if (opts.appUrl) closing.push(t("Report.privacyMore", { url: `${opts.appUrl.replace(/\/+$/, "")}/${p.locale}/privacy` }));
  const subject = t("Report.subject");
  const title = t("Report.title");
  const intro = t("Report.intro");
  const created = t("Report.created", { date: opts.date });

  // ---- Plain text ----
  const textParts: string[] = [title, created, "", intro, ""];
  for (const b of blocks) {
    textParts.push(b.heading.toUpperCase(), "-".repeat(Math.min(40, b.heading.length)));
    if (b.richFirst) textParts.push(b.richFirst.text);
    for (const para of b.paragraphs ?? []) textParts.push(para);
    for (const it of b.items ?? []) textParts.push(`• ${it.replace(/\n/g, "\n  ")}`);
    textParts.push("");
  }
  textParts.push(...closing);
  if (opts.appUrl) textParts.push("", `${t("Report.openApp")}: ${opts.appUrl}`);
  const text = textParts.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";

  // ---- HTML (email-safe) ----
  const e = escapeHtml;
  const para = (s: string, style = "") =>
    `<p style="margin:0 0 10px;font-family:${font};font-size:15px;line-height:1.6;color:${COLORS.ink};text-align:${align};${style}">${s}</p>`;
  const multiline = (s: string) => e(s).replace(/\n/g, "<br>");
  const blockHtml = blocks
    .map((b) => {
      const parts: string[] = [
        `<h2 style="margin:24px 0 10px;font-family:${font};font-size:18px;line-height:1.3;color:${COLORS.ink};text-align:${align}">${e(b.heading)}</h2>`,
      ];
      if (b.richFirst) {
        parts.push(
          `<p style="margin:0 0 8px;font-family:${font};font-size:22px;font-weight:bold;line-height:1.3;color:${COLORS.brand};text-align:${align}">${e(b.paragraphs?.[0] ?? "")}</p>`,
        );
        parts.push(para(b.richFirst.html));
      } else {
        for (const pText of b.paragraphs ?? []) parts.push(para(e(pText), `color:${COLORS.soft}`));
      }
      if (b.items?.length) {
        parts.push(
          `<ul style="margin:0;padding-${rtl ? "right" : "left"}:20px;font-family:${font};font-size:15px;line-height:1.6;color:${COLORS.ink};text-align:${align}">` +
            b.items.map((it) => `<li style="margin:0 0 10px">${multiline(it)}</li>`).join("") +
            `</ul>`,
        );
      }
      return parts.join("");
    })
    .join("");

  const button = opts.appUrl
    ? `<p style="margin:20px 0 0;text-align:${align}"><a href="${e(opts.appUrl)}" style="display:inline-block;background:${COLORS.brand};color:#FFFFFF;text-decoration:none;font-family:${font};font-weight:bold;font-size:15px;padding:12px 20px;border-radius:999px">${e(t("Report.openApp"))}</a></p>`
    : "";

  const html = `<!doctype html>
<html lang="${p.locale}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${e(title)}</title>
</head>
<body dir="${dir}" style="margin:0;padding:0;background:${COLORS.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page}" dir="${dir}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" dir="${dir}" style="width:100%;max-width:600px;background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px">
<tr><td style="padding:28px 28px 8px">
<p style="margin:0 0 6px;font-family:${font};font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${COLORS.faint};text-align:${align}">${e(created)}</p>
<h1 style="margin:0 0 12px;font-family:${font};font-size:26px;line-height:1.2;color:${COLORS.ink};text-align:${align}">${e(title)}</h1>
${para(e(intro), `color:${COLORS.soft}`)}
${blockHtml}
</td></tr>
<tr><td style="padding:8px 28px 28px">
<div style="margin-top:16px;padding:16px;border-radius:12px;background:${COLORS.mintSoft}">
${closing.map((c) => para(e(c), `font-size:13px;color:${COLORS.mint};margin:0 0 6px`)).join("")}
</div>
${button}
</td></tr>
</table>
<p style="margin:16px 0 0;font-family:${font};font-size:12px;color:${COLORS.faint};text-align:center">${e(t("Report.footer"))}</p>
</td></tr>
</table>
</body>
</html>`;

  return { subject, html, text };
}
