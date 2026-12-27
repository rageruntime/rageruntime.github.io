// ============================================================================
// fe-static-publisher.js — PART 1 OF 2
// RAGE Static HTML Generator & GitHub Repo Sync Engine
// ============================================================================

const GITHUB_OWNER = "rageruntime";
const GITHUB_REPO = "rageruntime.github.io";
const GITHUB_BRANCH = "main";

export function getGithubToken() {
  try { return localStorage.getItem("rage_github_pat") || ""; } catch (_) { return ""; }
}

export function setGithubToken(token) {
  try { localStorage.setItem("rage_github_pat", String(token || "").trim()); } catch (_) {}
}

export function slugify(text, fallbackId = "") {
  const base = String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 75);
  return base || `item-${String(fallbackId || Date.now()).toLowerCase()}`;
}

export function getProductFilePath(item, collectionType = "apps") {
  const prefix = collectionType === "watch_entertainment" ? "watch-" :
                 collectionType === "entertainment" ? "ent-" : "";
  const title = item.name || item.title || "untitled";
  const slug = slugify(title, item.id);
  return `products/${prefix}${slug}.html`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[ch]));
}

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function githubApi(path, options = {}) {
  const token = getGithubToken();
  if (!token) throw new Error("GitHub Personal Access Token is missing. Paste it in the GitHub Sync box first.");
  const host = ["api", "github", "com"].join(".");
  const apiUrl = `https://${host}/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
  const res = await fetch(apiUrl, {
    ...options,
    headers: {
      "Authorization": `Bearer ${token}`,
      "Accept": "application/vnd.github+json",
      ...(options.headers || {})
    }
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `GitHub API Error (${res.status})`);
  }
  return res.json();
}

export async function pushFileToGithub(filePath, contentString, commitMessage) {
  const existing = await githubApi(`${filePath}?ref=${GITHUB_BRANCH}`);
  const body = {
    message: commitMessage,
    content: toBase64Utf8(contentString),
    branch: GITHUB_BRANCH
  };
  if (existing && existing.sha) body.sha = existing.sha;

  return githubApi(filePath, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

export async function deleteFileFromGithub(filePath, commitMessage) {
  const existing = await githubApi(`${filePath}?ref=${GITHUB_BRANCH}`);
  if (!existing || !existing.sha) return false;

  await githubApi(filePath, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: commitMessage,
      sha: existing.sha,
      branch: GITHUB_BRANCH
    })
  });
  return true;
}

function buildVideoEmbedHtml(videos, fallbackImg, title) {
  const list = (Array.isArray(videos) ? videos : []).filter(Boolean);
  if (!list.length) {
    return fallbackImg
      ? `<img src="${escapeHtml(fallbackImg)}" alt="${escapeHtml(title)}" style="width:100%;height:100%;object-fit:contain;">`
      : `<div style="display:grid;place-items:center;height:100%;color:#8fa8bb;">No preview media available</div>`;
  }
  const first = String(list[0]).trim();
    const ytHost = ["www", "youtube-nocookie", "com"].join(".");
  const ytMatch = first.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{6,})/);
  if (ytMatch) {
    return `<iframe src="https://${ytHost}/embed/${ytMatch[1]}?rel=0" title="${escapeHtml(title)} Trailer" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;"></iframe>`;
  }
  const vimeoHost = ["player", "vimeo", "com"].join(".");
  const vimeoMatch = first.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return `<iframe src="https://${vimeoHost}/video/${vimeoMatch[1]}" title="${escapeHtml(title)} Video" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;"></iframe>`;
  }

  return `<video src="${escapeHtml(first)}" poster="${escapeHtml(fallbackImg || "")}" controls playsinline preload="metadata" style="width:100%;height:100%;object-fit:contain;background:#03060c;"></video>`;
}
// ============================================================================
// fe-static-publisher.js — PART 2A
// Data Preparation & Static HTML Head / Styles
// ============================================================================

export function generateProductHtml(item, collectionType = "apps") {
  const isEntertainment = collectionType === "entertainment" || collectionType === "watch_entertainment";
  const isWatch = collectionType === "watch_entertainment";
  const title = item.name || item.title || "Untitled";
  const slugPath = getProductFilePath(item, collectionType);
    const siteHost = ["rageruntime", "github", "io"].join(".");
  const canonicalUrl = `https://${siteHost}/${slugPath}`;

  const cover = item.icon || item.coverUrl || item.backgroundUrl || "../logo.png";
  const bg = item.detailsBackground || item.backgroundUrl || (item.screenshots && item.screenshots[0]) || cover;
  const desc = item.description || "Download and explore full details on RAGE.";
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const shots = Array.isArray(item.screenshots) ? item.screenshots.filter(Boolean) : [];
  const videos = [item.trailerUrl, ...(Array.isArray(item.videos) ? item.videos : [])].filter(Boolean);
  const primaryUrl = item.apk || item.downloadUrl || "#";
  const mirrors = Array.isArray(item.downloadLinks) ? item.downloadLinks.filter(Boolean) : [];

  const actionButtonHtml = isWatch
    ? `<button type="button" class="btn-primary" onclick="openWatchPrompt('${escapeHtml(primaryUrl)}', '${escapeHtml(title)}')"><i class="fa-solid fa-play"></i> Play in RAGE</button>`
    : (primaryUrl && primaryUrl !== "#"
        ? `<a class="btn-primary" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-download"></i> Download</a>`
        : "");

  const mirrorsHtml = mirrors.map((m, idx) => {
    const label = (typeof m === "object" ? m.label : "") || (isWatch ? `Play Server ${idx + 1}` : `Mirror ${idx + 1}`);
    const url = typeof m === "object" ? m.url : m;
    if (!url) return "";
    return isWatch
      ? `<button type="button" class="btn-mirror" onclick="openWatchPrompt('${escapeHtml(url)}', '${escapeHtml(title)}')"><i class="fa-solid fa-play"></i> ${escapeHtml(label)}</button>`
      : `<a class="btn-mirror" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-download"></i> ${escapeHtml(label)}</a>`;
  }).join("");

  const screenshotsHtml = shots.length ? `
    <section class="panel-box">
      <div class="sec-head"><span>GALLERY</span><h2>Screenshots &amp; Artwork</h2></div>
      <div class="shots-grid">${shots.map(s => `<img src="${escapeHtml(s)}" alt="${escapeHtml(title)} screenshot" loading="lazy" onerror="this.remove()">`).join("")}</div>
    </section>` : "";

  const tagsHtml = tags.length ? `
    <div class="tags-row">${tags.map(t => `<span>${escapeHtml(t)}</span>`).join("")}</div>` : "";

  const infoRows = isEntertainment ? [
    ["Category", item.category],
    ["Released", item.year],
    ["Quality", item.quality],
    ["Language", item.language],
    ["Runtime", item.runtime],
    ["Country", item.country],
    ["Status", item.status],
    ["Cast", item.cast]
  ] : [
    ["Developer", item.developer],
    ["Publisher", item.publisher],
    ["Version", item.version],
    ["Size", item.size],
    ["Platform", item.android || item.contentType],
    ["Released", item.releaseDate],
    ["Age Rating", item.ageRating],
    ["Compatible", item.downloads]
  ];

  const metaChipsHtml = infoRows
    .filter(([, val]) => Boolean(String(val || "").trim()))
    .map(([k, v]) => `<div class="meta-chip"><span>${escapeHtml(k)}</span><strong>${escapeHtml(String(v))}</strong></div>`)
    .join("");

  const specsOrNotes = isEntertainment ? item.whatsNew : (item.whatsNew || item.storyline);
  const specsHtml = specsOrNotes ? `
    <section class="panel-box">
      <div class="sec-head"><span>${isEntertainment ? "NOTES" : "SYSTEM REQUIREMENTS & DETAILS"}</span><h2>${isEntertainment ? "Additional Information" : "Requirements & What's New"}</h2></div>
      <p class="pre-text">${escapeHtml(specsOrNotes)}</p>
    </section>` : "";
// ============================================================================
// fe-static-publisher.js — PART 2B
// HTML Document Head & Responsive Product Page CSS
// ============================================================================

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)} — RAGE</title>
<meta name="description" content="${escapeHtml(desc.slice(0, 160))}">
<link rel="canonical" href="${canonicalUrl}">
<link rel="icon" type="image/png" href="../favicon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="RAGE">
<meta property="og:title" content="${escapeHtml(title)} — RAGE">
<meta property="og:description" content="${escapeHtml(desc.slice(0, 160))}">
<meta property="og:url" content="${canonicalUrl}">
<meta property="og:image" content="${escapeHtml(cover)}">
<link rel="preconnect" href="https://${["fonts", "googleapis", "com"].join(".")}">
<link rel="preconnect" href="https://${["fonts", "gstatic", "com"].join(".")}" crossorigin>
<link href="https://${["fonts", "googleapis", "com"].join(".")}/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://${["cdnjs", "cloudflare", "com"].join(".")}/ajax/libs/font-awesome/6.7.2/css/all.min.css">

<style>
*{box-sizing:border-box}
body{margin:0;background:#080b13;color:#eaf1ff;font-family:Inter,system-ui,sans-serif;line-height:1.5;min-height:100vh}
a{color:inherit;text-decoration:none}
.bg-layer{position:fixed;inset:0 0 auto;height:680px;z-index:0;pointer-events:none;overflow:hidden}
.bg-layer img{width:100%;height:100%;object-fit:cover;opacity:.38;filter:blur(2px) saturate(1.1);transform:scale(1.03)}
.bg-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,11,19,.35),#080b13 95%)}
.topbar{position:sticky;top:0;z-index:50;display:flex;align-items:center;justify-content:space-between;height:62px;padding:0 clamp(16px,4vw,48px);background:rgba(8,12,22,.88);border-bottom:1px solid rgba(211,226,255,.12);backdrop-filter:blur(20px)}
.brand{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:900;letter-spacing:.5px}
.brand img{width:30px;height:30px;object-fit:contain}
.back-btn{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border:1px solid rgba(211,226,255,.2);border-radius:10px;background:rgba(255,255,255,.06);font-size:12px;font-weight:700}
.back-btn:hover{border-color:#6ce7dc;background:rgba(108,231,220,.14)}
.wrap{position:relative;z-index:1;width:min(100% - 32px,1180px);margin:26px auto 60px;display:grid;gap:20px}
.hero-card{display:grid;grid-template-columns:240px minmax(0,1fr);gap:28px;padding:28px;border:1px solid rgba(210,226,255,.16);border-radius:20px;background:rgba(14,20,34,.88);backdrop-filter:blur(22px);box-shadow:0 24px 60px rgba(0,0,0,.4)}
.poster-col{display:flex;flex-direction:column;gap:10px}
.poster-col img{width:100%;aspect-ratio:${isEntertainment ? "2/3" : "3/4"};object-fit:cover;border-radius:14px;border:1px solid rgba(255,255,255,.16);background:#101726}
.btn-primary{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;min-height:46px;padding:0 16px;border:1.5px solid rgba(108,231,220,.65);border-radius:11px;background:linear-gradient(110deg,#6ce7dc,#a4e5bc);color:#07131b;font-size:13px;font-weight:900;text-transform:uppercase;cursor:pointer}
.btn-primary:hover{filter:brightness(1.07)}
.mirrors-list{display:flex;flex-wrap:wrap;gap:8px}
.btn-mirror{flex:1 1 calc(50% - 4px);display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:0 10px;border:1px solid rgba(108,231,220,.3);border-radius:9px;background:rgba(108,231,220,.08);color:#d6f8f4;font-size:11px;font-weight:700;cursor:pointer}
.btn-mirror:hover{background:rgba(108,231,220,.18);color:#fff}
.kicker{color:#6ce7dc;font-size:10px;font-weight:900;letter-spacing:1.8px;text-transform:uppercase;margin-bottom:6px}
h1{margin:0 0 8px;font-size:clamp(26px,3.5vw,42px);font-weight:900;line-height:1.08;letter-spacing:-1px}
.sub-dev{color:#9eb0c9;font-size:13px;margin-bottom:14px}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
.pill{padding:5px 10px;border-radius:7px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-size:11px;font-weight:700}
.pill.star{color:#ffd27e;border-color:rgba(255,185,68,.3);background:rgba(255,185,68,.12)}
.desc{color:#c7d3e6;font-size:13px;line-height:1.8;white-space:pre-line;margin:0 0 18px}
.meta-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:9px;margin-bottom:16px}
.meta-chip{padding:10px 12px;border-radius:10px;background:rgba(8,13,24,.65);border:1px solid rgba(210,226,255,.1)}
.meta-chip span{display:block;color:#7f91af;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px}
.meta-chip strong{font-size:12px;color:#f3f7ff}
.tags-row{display:flex;flex-wrap:wrap;gap:6px}
.tags-row span{padding:5px 9px;border-radius:7px;background:rgba(27,39,61,.8);border:1px solid rgba(168,192,236,.15);color:#b9cae8;font-size:11px}
.panel-box{padding:22px;border:1px solid rgba(210,226,255,.13);border-radius:18px;background:rgba(14,20,34,.85)}
.sec-head span{color:#6ce7dc;font-size:9px;font-weight:900;letter-spacing:1.6px}
.sec-head h2{margin:4px 0 14px;font-size:18px;font-weight:800}
.video-stage{position:relative;width:100%;aspect-ratio:16/9;background:#04070d;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.1)}
.shots-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.shots-grid img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;border:1px solid rgba(255,255,255,.14)}
.pre-text{margin:0;color:#c7d3e6;font-size:12px;line-height:1.8;white-space:pre-wrap}
.footer{text-align:center;padding:24px;color:#7d8ba5;font-size:11px;border-top:1px solid rgba(211,226,255,.1)}
@media(max-width:760px){.hero-card{grid-template-columns:1fr;padding:18px}.poster-col img{max-width:210px;margin:auto}}
</style>
</head>
// ============================================================================
// fe-static-publisher.js — PART 2C (FINAL)
// HTML Body Template & GitHub Catalog Sync Exports
// ============================================================================

<body>
<div class="bg-layer"><img src="${escapeHtml(bg)}" alt="" onerror="this.parentElement.remove()"><div class="bg-shade"></div></div>
<header class="topbar">
  <a class="brand" href="../index.html"><img src="../favicon.png" alt="RAGE"><span>RAGE</span></a>
  <a class="back-btn" href="../index.html"><i class="fa-solid fa-arrow-left"></i> Back to Store</a>
</header>
<main class="wrap">
  <section class="hero-card">
    <div class="poster-col">
      <img src="${escapeHtml(cover)}" alt="${escapeHtml(title)}" onerror="this.src='../logo.png'">
      ${actionButtonHtml}
      ${mirrorsHtml ? `<div class="mirrors-list">${mirrorsHtml}</div>` : ""}
      ${item.homepage ? `<a class="btn-mirror" href="${escapeHtml(item.homepage)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> Official Website</a>` : ""}
    </div>
    <div>
      <div class="kicker">${isEntertainment ? "RAGE ENTERTAINMENT" : "RAGE STORE LISTING"}</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="sub-dev">${escapeHtml(isEntertainment ? [item.year, item.language].filter(Boolean).join(" · ") : (item.developer || "RAGE Publisher"))}</div>
      <div class="pills">
        ${item.rating ? `<span class="pill star"><i class="fa-solid fa-star"></i> ${escapeHtml(String(item.rating))}</span>` : ""}
        ${item.category ? `<span class="pill">${escapeHtml(String(item.category))}</span>` : ""}
        ${item.version ? `<span class="pill">v${escapeHtml(String(item.version))}</span>` : ""}
        ${item.size ? `<span class="pill">${escapeHtml(String(item.size))}</span>` : ""}
      </div>
      <p class="desc">${escapeHtml(desc)}</p>
      <div class="meta-grid">${metaChipsHtml}</div>
      ${tagsHtml}
    </div>
  </section>
  <section class="panel-box">
    <div class="sec-head"><span>MEDIA &amp; PREVIEW</span><h2>Trailer &amp; Gameplay</h2></div>
    <div class="video-stage">${buildVideoEmbedHtml(videos, bg, title)}</div>
  </section>
  ${specsHtml}
  ${screenshotsHtml}
</main>
<footer class="footer">© 2026 RAGE · Runtime for Apps, Games &amp; Entertainment</footer>
<script>
function openWatchPrompt(streamUrl, title) {
  if (!streamUrl || streamUrl === "#") return;
  const proto = "fistengine://watch?url=" + encodeURIComponent(streamUrl) + "&title=" + encodeURIComponent(title);
  if (confirm("Launch \\"" + title + "\\" in the RAGE Desktop Client?\\n\\nClick OK if RAGE PC App is installed, or Cancel to download the client.")) {
    window.location.href = proto;
  } else {
    window.location.href = "../rage-download.html";
  }
}
</script>
</body>
</html>`;
}

export async function syncItemToGithub(item, collectionType = "apps") {
  const filePath = getProductFilePath(item, collectionType);
  const html = generateProductHtml(item, collectionType);
  const title = item.name || item.title || "Item";
  await pushFileToGithub(filePath, html, `Publish static page: ${title}`);
  return filePath;
}

export async function rebuildCatalogJson(apps = [], entertainment = [], watchEntertainment = []) {
  const formatEntry = (item, col) => ({
    ...item,
    collectionType: col,
    staticUrl: getProductFilePath(item, col)
  });

  const payload = {
    updatedAt: new Date().toISOString(),
    apps: apps.map(i => formatEntry(i, "apps")),
    entertainment: entertainment.map(i => formatEntry(i, "entertainment")),
    watch_entertainment: watchEntertainment.map(i => formatEntry(i, "watch_entertainment"))
  };

  await pushFileToGithub(
    "data/catalog.json",
    JSON.stringify(payload, null, 2),
    `Update static catalog index (${apps.length + entertainment.length + watchEntertainment.length} items)`
  );
}
