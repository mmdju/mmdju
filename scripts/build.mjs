#!/usr/bin/env node
/**
 * Builds a "Designed Page"-style GitHub profile README with self-hosted SVG assets.
 *
 *   node scripts/build.mjs           # render from data.json (offline, reproducible)
 *   node scripts/build.mjs --live    # refresh data from GitHub, then render
 *
 * Outputs: README.md, assets/*.svg, preview.html
 */
import fs from "node:fs/promises";
import path from "node:path";

const HANDLE = "mmdju";
const DISPLAY_NAME = "Mohammad Javad";
// Repo shown in the "Right now I'm working on" line.
const CURRENT_REPO = "farsify";
const ROOT = path.resolve(import.meta.dirname, "..");
const ASSETS = path.join(ROOT, "assets");
const DATA_FILE = path.join(ROOT, "data.json");
const LIVE = process.argv.includes("--live");

const SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',sans-serif";
const MONO =
  "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,monospace";

const THEME_CSS = `
  :root { --strong:#f0f6fc; --muted:#9198a1; --body:#d1d7e0; --border:#262c36; --ring:#3d444d; --accent:#3fb950; --heat:#3fb950; --heat-empty:#3d444d; --lang-text:#d1d7e0; }
  @media (prefers-color-scheme: light) {
    :root { --strong:#1f2328; --muted:#59636e; --body:#353c44; --border:#e4e8ec; --ring:#d1d9e0; --accent:#1a7f37; --heat:#1a7f37; --heat-empty:#d1d9e0; --lang-text:#353c44; }
  }
`;

const THEMES = {
  adaptive: {
    muted: "var(--muted)",
    strong: "var(--strong)",
    body: "var(--body)",
    border: "var(--border)",
    ring: "var(--ring)",
    accent: "var(--accent)",
    heat: "var(--heat)",
    heatEmpty: "var(--heat-empty)",
    langText: "var(--lang-text)",
    css: THEME_CSS,
  },
  dark: {
    muted: "#9198a1",
    strong: "#f0f6fc",
    body: "#d1d7e0",
    border: "#262c36",
    ring: "#3d444d",
    accent: "#3fb950",
    heat: "#3fb950",
    heatEmpty: "#3d444d",
    langText: "#d1d7e0",
  },
  light: {
    muted: "#59636e",
    strong: "#1f2328",
    body: "#353c44",
    border: "#e4e8ec",
    ring: "#d1d9e0",
    accent: "#1a7f37",
    heat: "#1a7f37",
    heatEmpty: "#d1d9e0",
    langText: "#353c44",
  },
};

const LANGUAGE_COLORS = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  CSS: "#663399",
  HTML: "#e34c26",
  Python: "#3572A5",
  Dockerfile: "#384d54",
  Shell: "#89e051",
  MDX: "#fcb32c",
  SCSS: "#c6538c",
  Vue: "#41b883",
  Svelte: "#ff3e00",
  Go: "#00ADD8",
  Rust: "#dea584",
  Java: "#b07219",
  "C++": "#f34b7d",
  C: "#555555",
  Ruby: "#701516",
  PHP: "#4F5D95",
  "Jupyter Notebook": "#DA5B0B",
  Astro: "#ff5a03",
  JSON: "#292929",
  Markdown: "#083fa1",
};

const CONTACT = {
  github: "https://github.com/mmdju",
  x: "https://x.com/MmdjDev",
  telegram: "https://t.me/mmdju",
  email: "mailto:mmdj.dev@gmail.com",
};

function linksRow() {
  return `<a href="${CONTACT.github}">GitHub</a> · <a href="${CONTACT.x}">X</a> · <a href="${CONTACT.telegram}">Telegram</a> · <a href="${CONTACT.email}">Email</a>`;
}

const BIO_MAX_WIDTH = 540;

// ---------- text metrics (approximate Segoe UI / Helvetica) ----------
const NARROW = new Set([..."iljtfIr.,:;'!|()[]{}`"]);
function charUnit(ch) {
  if (ch === " ") return 0.28;
  if (NARROW.has(ch)) return 0.28;
  if ("mwMW".includes(ch)) return 0.9;
  if (ch >= "A" && ch <= "Z") return 0.66;
  if (ch >= "0" && ch <= "9") return 0.56;
  if ("·—…".includes(ch)) return 0.55;
  return 0.53;
}
function measure(text, size) {
  let units = 0;
  for (const ch of text) units += charUnit(ch);
  return units * size;
}
function wrap(text, size, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const esc = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const bioText = (data) =>
  data.profile.bio
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" · ");

function text(x, y, value, opts = {}) {
  const {
    size = 13,
    fill = "#9198a1",
    family = MONO,
    weight,
    anchor,
    spacing,
  } = opts;
  const attrs = [
    `x="${x}"`,
    `y="${y}"`,
    `font-family="${family}"`,
    `font-size="${size}"`,
  ];
  if (weight) attrs.push(`font-weight="${weight}"`);
  if (anchor) attrs.push(`text-anchor="${anchor}"`);
  if (spacing) attrs.push(`letter-spacing="${spacing}"`);
  attrs.push(`fill="${fill}"`);
  return `<text ${attrs.join(" ")}>${esc(value)}</text>`;
}

// ---------- data ----------
async function getJSON(url) {
  const headers = {
    "User-Agent": "mmdju-profile-readme",
    Accept: "application/vnd.github+json",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function collectLive() {
  console.log("Fetching live data from GitHub…");
  const user = await getJSON(`https://api.github.com/users/${HANDLE}`);
  const repos = await getJSON(
    `https://api.github.com/users/${HANDLE}/repos?per_page=100&sort=updated`,
  );

  const stars = repos.reduce((sum, repo) => sum + repo.stargazers_count, 0);

  const bytesByLanguage = {};
  await Promise.all(
    repos.map(async (repo) => {
      try {
        const langs = await getJSON(repo.languages_url);
        for (const [name, bytes] of Object.entries(langs)) {
          bytesByLanguage[name] = (bytesByLanguage[name] || 0) + bytes;
        }
      } catch {
        /* ignore a single repo failure */
      }
    }),
  );
  const totalBytes = Object.values(bytesByLanguage).reduce((a, b) => a + b, 0);
  const languages = Object.entries(bytesByLanguage)
    .map(([name, bytes]) => ({
      name,
      color: LANGUAGE_COLORS[name] || "#8b949e",
      percentage: totalBytes ? Math.round((bytes / totalBytes) * 100) : 0,
    }))
    .sort((a, b) => b.percentage - a.percentage);

  // Pinned repos from the public profile page, enriched with REST data.
  const profileHtml = await (
    await fetch(`https://github.com/${HANDLE}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
    })
  ).text();
  const pinnedNames = [
    ...profileHtml.matchAll(/<span class="repo">([^<]+)<\/span>/g),
  ]
    .map((m) => m[1])
    .slice(0, 6);
  const byName = new Map(repos.map((repo) => [repo.name, repo]));
  let pins = pinnedNames
    .map((name) => byName.get(name))
    .filter(Boolean)
    .map((repo) => ({
      name: repo.name,
      description: repo.description || "",
      stars: repo.stargazers_count,
      language: repo.language,
      url: repo.html_url,
      homepage: repo.homepage || null,
      pushedAt: repo.pushed_at,
    }));
  if (!pins.length) {
    pins = [...repos]
      .sort((a, b) => b.stargazers_count - a.stargazers_count)
      .slice(0, 6)
      .map((repo) => ({
        name: repo.name,
        description: repo.description || "",
        stars: repo.stargazers_count,
        language: repo.language,
        url: repo.html_url,
        homepage: repo.homepage || null,
        pushedAt: repo.pushed_at,
      }));
  }

  // Contribution calendar (counts live in the tooltips).
  const contributionsHtml = await (
    await fetch(`https://github.com/users/${HANDLE}/contributions`, {
      headers: { "User-Agent": "Mozilla/5.0" },
    })
  ).text();
  const tooltips = {};
  for (const m of contributionsHtml.matchAll(
    /for="(contribution-day-component-[^"]+)"[^>]*>([^<]*)<\/tool-tip>/g,
  )) {
    tooltips[m[1]] = m[2];
  }
  const weekMap = new Map();
  let totalContributions = 0;
  for (const m of contributionsHtml.matchAll(
    /<td[^>]*data-date="([^"]+)"[^>]*id="(contribution-day-component-[^"]+)"[^>]*data-level="(\d+)"/g,
  )) {
    const date = m[1];
    const weekIndex = Number(m[2].split("-")[4]);
    const match = (tooltips[m[2]] || "").match(/^(\d+) contribution/);
    const count = match ? Number(match[1]) : 0;
    totalContributions += count;
    if (!weekMap.has(weekIndex)) {
      weekMap.set(weekIndex, { start: date, end: date, total: 0 });
    }
    const week = weekMap.get(weekIndex);
    week.total += count;
    if (date < week.start) week.start = date;
    if (date > week.end) week.end = date;
  }
  const weeks = [...weekMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, week]) => week);

  const avatarRes = await fetch(`${user.avatar_url}&s=256`, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  const avatar = Buffer.from(await avatarRes.arrayBuffer());
  await fs.writeFile(path.join(ASSETS, "avatar.jpg"), avatar);

  return {
    updatedAt: new Date().toISOString(),
    avatar: `data:image/jpeg;base64,${avatar.toString("base64")}`,
    profile: {
      handle: user.login,
      name: DISPLAY_NAME,
      bio: user.bio || "",
      location: user.location || "",
      company: user.company || "",
      since: new Date(user.created_at).getUTCFullYear(),
      followers: user.followers,
      following: user.following,
      repos: user.public_repos,
      stars,
      contributions: totalContributions,
    },
    languages,
    pins,
    weeks,
  };
}

// ---------- SVG sections ----------
function masthead(data, t) {
  const p = data.profile;
  const bio = bioText(data);
  const bioLines = wrap(bio, 21, BIO_MAX_WIDTH).slice(0, 2);
  const meta = `@${p.handle}  ·  ${p.location}  ·  on GitHub since ${p.since}`;
  const alt = `${p.name}: ${bio.replace(/\s+/g, " ")}`;
  const stats = [
    [String(p.repos), "repositories"],
    [String(p.stars), "stars"],
    [String(p.followers), "followers"],
    [String(p.contributions), "contributions this year"],
  ];

  const bioSvg = bioLines
    .map((line, i) =>
      text(0, 170 + i * 28, line, {
        size: 21,
        fill: t.body,
        family: SANS,
      }),
    )
    .join("");
  const statsSvg = stats
    .map(([value, label], i) => {
      const x = i * 220;
      return (
        text(x, 290, value, {
          size: 26,
          fill: t.strong,
          family: SANS,
          weight: 600,
          spacing: "-.02em",
        }) +
        text(x, 314, label, { size: 12, fill: t.muted })
      );
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="350" viewBox="0 0 880 350" role="img" aria-label="${esc(alt)}">${t.css ? `<style>${t.css}</style>` : ""}
${text(0, 34, meta, { size: 13, fill: t.muted, spacing: ".04em" })}
${text(-3, 124, p.name, {
    size: 64,
    fill: t.strong,
    family: SANS,
    weight: 600,
    spacing: "-.035em",
  })}
${bioSvg}
<defs><clipPath id="avatar-clip"><circle cx="806" cy="102" r="64"/></clipPath></defs>
<image href="${data.avatar}" x="742" y="38" width="128" height="128" clip-path="url(#avatar-clip)" preserveAspectRatio="xMidYMid slice"/>
<circle cx="806" cy="102" r="69" fill="none" stroke="${t.ring}"/>
<line x1="0" y1="246" x2="880" y2="246" stroke="${t.border}"/>
${statsSvg}
</svg>`;
}

function rule(n, title, t) {
  const known = {
    Now: 91,
    "Selected work": 181,
    "The year in commits": 235,
    Tools: 109,
  };
  const lineX = known[title] ?? Math.round(34 + measure(title, 17) * 1.08 + 21);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="50" viewBox="0 0 880 50" role="img" aria-label="${esc(title)}">${t.css ? `<style>${t.css}</style>` : ""}${text(
    0,
    34,
    String(n).padStart(2, "0"),
    { size: 13, fill: t.accent },
  )}${text(34, 35, title, {
    size: 17,
    fill: t.strong,
    family: SANS,
    weight: 600,
  })}<line x1="${lineX}" y1="30" x2="880" y2="30" stroke="${t.border}"/></svg>`;
}

function work(index, repo, t) {
  let description = repo.description || "";
  if (description.length > 83) description = `${description.slice(0, 83)}…`;
  const langColor = repo.language
    ? LANGUAGE_COLORS[repo.language] || "#8b949e"
    : null;
  const langSvg = repo.language
    ? `<circle cx="710" cy="37" r="5" fill="${langColor}"/>${text(722, 41, repo.language, {
        size: 13,
        fill: t.muted,
      })}`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="96" viewBox="0 0 880 96" role="img" aria-label="${esc(
    `${repo.name}: ${description}`,
  )}">${t.css ? `<style>${t.css}</style>` : ""}${text(0, 40, String(index + 1).padStart(2, "0"), {
    size: 13,
    fill: t.muted,
  })}${text(34, 42, repo.name, {
    size: 22,
    fill: t.strong,
    family: SANS,
    weight: 600,
    spacing: "-.02em",
  })}${text(34, 70, description, {
    size: 15,
    fill: t.muted,
    family: SANS,
  })}${langSvg}${text(880, 70, `★ ${repo.stars}`, {
    size: 13,
    fill: t.muted,
    anchor: "end",
  })}<line x1="0" y1="95" x2="880" y2="95" stroke="${t.border}"/></svg>`;
}

function year(data, t) {
  const weeks = data.weeks.slice(-52);
  const busiest = Math.max(1, ...weeks.map((week) => week.total));
  const barWidth = 13.9;
  const step = 16.93;
  const baseY = 92;
  const maxHeight = 80;
  const bars = weeks
    .map((week, i) => {
      const x = (1 + i * step).toFixed(1);
      if (week.total <= 0) {
        return `<rect x="${x}" y="${baseY - 2}" width="${barWidth}" height="2" rx="2" fill="${t.heatEmpty}" opacity="1"/>`;
      }
      const height = Math.max(2, maxHeight * Math.pow(week.total / busiest, 0.45));
      const y = (baseY - height).toFixed(1);
      const opacity = (0.24 + 0.76 * (week.total / busiest)).toFixed(2);
      return `<rect x="${x}" y="${y}" width="${barWidth}" height="${height.toFixed(
        1,
      )}" rx="2" fill="${t.heat}" opacity="${opacity}"/>`;
    })
    .join("");
  const caption = `${data.profile.contributions} contributions in the last year · busiest week ${busiest}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="128" viewBox="0 0 880 128" role="img" aria-label="${esc(
    `${data.profile.contributions} contributions in the last year`,
  )}">${t.css ? `<style>${t.css}</style>` : ""}${bars}${text(0, 118, caption, { size: 12, fill: t.muted })}</svg>`;
}

function tools(data, t) {
  const languages = data.languages
    .filter((lang) => lang.percentage >= 1)
    .slice(0, 5);
  const total = languages.reduce((sum, lang) => sum + lang.percentage, 0) || 1;
  let barX = 0;
  let legendX = 5;
  const bars = languages
    .map((lang) => {
      const width = Math.max(4, (880 * lang.percentage) / total - 3);
      const rect = `<rect x="${barX.toFixed(1)}" y="6" width="${width.toFixed(
        1,
      )}" height="8" rx="4" fill="${lang.color}"/>`;
      barX += width + 3;
      return rect;
    })
    .join("");
  const legend = languages
    .map((lang) => {
      const label = `${lang.name} ${lang.percentage}%`;
      const svg =
        `<circle cx="${legendX}" cy="40" r="5" fill="${lang.color}"/>` +
        text(legendX + 11, 44, label, { size: 13, fill: t.langText });
      legendX += 11 + label.length * 8.2 + 18;
      return svg;
    })
    .join("");
  const alt = `Languages: ${languages
    .map((lang) => `${lang.name} ${lang.percentage}%`)
    .join(", ")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="56" viewBox="0 0 880 56" role="img" aria-label="${esc(
    alt,
  )}">${t.css ? `<style>${t.css}</style>` : ""}${bars}${legend}</svg>`;
}

// ---------- outputs ----------
const RAW_BASE = `https://raw.githubusercontent.com/${HANDLE}/${HANDLE}/main/assets`;
const IMAGE_WIDTH = 720;

function imageTag(name, alt) {
  return `<img src="${RAW_BASE}/${name}.svg" width="${IMAGE_WIDTH}" alt="${esc(alt)}" />`;
}

function renderSections(data, palette) {
  const sections = {
    masthead: masthead(data, palette),
    "rule-1": rule(1, "Now", palette),
    "rule-2": rule(2, "Selected work", palette),
    "rule-3": rule(3, "The year in commits", palette),
    "rule-4": rule(4, "Tools", palette),
    year: year(data, palette),
    tools: tools(data, palette),
  };
  data.pins.slice(0, 4).forEach((repo, i) => {
    sections[`work-${i + 1}`] = work(i, repo, palette);
  });
  return sections;
}

function currentPin(data) {
  return (
    data.pins.find((repo) => repo.name === CURRENT_REPO) ||
    [...data.pins].sort(
      (a, b) => Date.parse(b.pushedAt) - Date.parse(a.pushedAt),
    )[0]
  );
}

function readme(data) {
  const current = currentPin(data);
  const works = data.pins.slice(0, 4);
  const workBlocks = works
    .map(
      (repo, i) =>
        `<a href="${repo.url}">${imageTag(`work-${i + 1}`, `${repo.name}: ${repo.description}`)}</a>`,
    )
    .join("");

  return `${imageTag("masthead", `${data.profile.name}: ${bioText(data)}`)}

${linksRow()}

${imageTag("rule-1", "Now")}

Right now I'm working on **[${current.name}](${current.url})**: ${current.description}

${imageTag("rule-2", "Selected work")}

${workBlocks}

${imageTag("rule-3", "The year in commits")}

${imageTag("year", `${data.profile.contributions} contributions in the last year`)}

${imageTag("rule-4", "Tools")}

${imageTag("tools", "Languages")}
`;
}

async function preview(data) {
  const current = currentPin(data);
  const works = data.pins.slice(0, 4);
  const dark = renderSections(data, THEMES.dark);
  const light = renderSections(data, THEMES.light);
  const embed = (svg) =>
    `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const img = async (name, alt) =>
    `<img class="only-dark" src="${embed(dark[name])}" alt="${esc(alt)}"><img class="only-light" src="${embed(light[name])}" alt="${esc(alt)}">`;
  let workBlocks = "";
  for (let i = 0; i < works.length; i += 1) {
    const repo = works[i];
    workBlocks += `<a class="work" href="${repo.url}">${await img(
      `work-${i + 1}`,
      `${repo.name}: ${repo.description}`,
    )}</a>`;
  }
  const styles = `
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px 12px 48px; font-family: ${SANS}; background: transparent; }
    .toolbar { max-width: 784px; margin: 0 auto 10px; display: flex; justify-content: flex-end; }
    .toggle { border: 1px solid var(--border); background: var(--card); color: var(--foreground);
      border-radius: 999px; padding: 7px 14px; font-size: 12px; cursor: pointer; }
    .gh { max-width: 784px; margin: 0 auto; padding: 32px; border-radius: 14px;
      background: var(--background); color: var(--foreground); border: 1px solid var(--border);
      font-size: 16px; line-height: 1.5; }
    .gh img { display: block; width: 100%; max-width: 720px; height: auto; }
    .gh a { color: var(--link); text-decoration: none; }
    .gh a:hover { text-decoration: underline; }
    .gh p { margin: 16px 0; max-width: 720px; }
    .gh .only-light { display: none; }
    .gh sub { font-size: 12px; color: var(--muted); }
    html[data-theme="light"] { color-scheme: light; }
    html[data-theme="light"] .gh .only-light { display: block; }
    html[data-theme="light"] .gh .only-dark { display: none; }
    html { --background: #0d1117; --foreground: #e6edf3; --muted: #8b949e;
      --border: #30363d; --link: #4493f8; --card: #161b22; }
    html[data-theme="light"] { --background: #ffffff; --foreground: #1f2328; --muted: #59636e;
      --border: #d1d9e0; --link: #0969da; --card: #f6f8fa; }
  `;
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>README preview · @${data.profile.handle}</title>
<style>${styles}</style>
</head>
<body>
<div class="toolbar"><button class="toggle" id="theme">Light mode</button></div>
<div class="gh">
${await img("masthead", `${data.profile.name}: ${bioText(data)}`)}
<p>${linksRow()}</p>
${await img("rule-1", "Now")}
<p>Right now I'm working on <strong><a href="${current.url}">${current.name}</a></strong>: ${esc(current.description)}</p>
${await img("rule-2", "Selected work")}
${workBlocks}
${await img("rule-3", "The year in commits")}
${await img("year", `${data.profile.contributions} contributions in the last year`)}
${await img("rule-4", "Tools")}
${await img("tools", "Languages")}
</div>
<script>
const root = document.documentElement;
const button = document.getElementById("theme");
const setTheme = (theme) => {
  root.dataset.theme = theme;
  button.textContent = theme === "light" ? "Dark mode" : "Light mode";
};
setTheme(location.hash === "#light" ? "light" : "dark");
button.addEventListener("click", () => {
  setTheme(root.dataset.theme === "light" ? "dark" : "light");
});
</script>
</body>
</html>`;
}

// ---------- run ----------
await fs.mkdir(ASSETS, { recursive: true });

let data = null;
if (!LIVE) {
  try {
    data = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
  } catch {
    console.log("No data.json yet, switching to live mode.");
  }
}
if (!data) {
  data = await collectLive();
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
  console.log("Saved data.json");
}
data.profile.name = DISPLAY_NAME;

const sections = renderSections(data, THEMES.adaptive);
for (const [name, svg] of Object.entries(sections)) {
  await fs.writeFile(path.join(ASSETS, `${name}.svg`), svg);
}

// Remove the old paired dark/light assets, keep unrelated files.
for (const file of await fs.readdir(ASSETS)) {
  if (/^(masthead|rule-\d+|work-\d+|year|tools)-(dark|light)\.svg$/.test(file)) {
    await fs.rm(path.join(ASSETS, file));
  }
}

await fs.writeFile(path.join(ROOT, "README.md"), readme(data));
await fs.writeFile(path.join(ROOT, "preview.html"), await preview(data));

console.log(
  `Done. ${data.pins.length} pinned repos, ${data.weeks.length} weeks, ${data.profile.contributions} contributions.`,
);
