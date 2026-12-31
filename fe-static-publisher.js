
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
  const folder = collectionType === "watch_entertainment" ? "watch" :
                 collectionType === "entertainment" ? "download" : "products";
  const title = item.name || item.title || "untitled";
  const slug = slugify(title, item.id);
  return `${folder}/${slug}.html`;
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
  const existing = await githubApi(`${filePath}?ref=${GITHUB_BRANCH}&_t=${Date.now()}`, { cache: "no-store" });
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
  const existing = await githubApi(`${filePath}?ref=${GITHUB_BRANCH}&_t=${Date.now()}`, { cache: "no-store" });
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


function normalizeVideo(raw) {
  const str = String(raw || "").trim();
  if (!str) return null;
  const ytHost = ["www", "youtube-nocookie", "com"].join(".");
  const ytMatch = str.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{6,})/);
  if (ytMatch) return { kind: "embed", src: `https://${ytHost}/embed/${ytMatch[1]}?rel=0` };
  const vimeoHost = ["player", "vimeo", "com"].join(".");
  const vimeoMatch = str.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) return { kind: "embed", src: `https://${vimeoHost}/video/${vimeoMatch[1]}` };
  return { kind: "direct", src: str };
}
export function generateProductHtml(item, collectionType = "apps") {
  const isEnt = collectionType === "entertainment" || collectionType === "watch_entertainment";
  const isWatch = collectionType === "watch_entertainment";
  const title = item.name || item.title || "Untitled";
  const slugPath = getProductFilePath(item, collectionType);
  const siteHost = ["rageruntime", "github", "io"].join(".");
  const canonicalUrl = `https://${siteHost}/${slugPath}`;
  const cover = item.icon || item.coverUrl || item.backgroundUrl || "../logo.png";
  const desc = item.description || "Explore full details, previews, and download options on RAGE.";
  const tags = isEnt
    ? (Array.isArray(item.tags) ? item.tags : [])
    : (Array.isArray(item.tags)
        ? item.tags
        : (typeof item.tags === "string" ? item.tags.split(",") : []))
          .map(tag => String(tag || "").trim())
          .filter(Boolean);
  const shots = isEnt
    ? (Array.isArray(item.screenshots) ? item.screenshots.filter(Boolean) : [])
    : (Array.isArray(item.screenshots)
        ? item.screenshots
        : (typeof item.screenshots === "string" ? item.screenshots.split(/\r?\n/) : []))
          .map(url => String(url || "").trim())
          .filter(Boolean);
  const bg = item.detailsBackground || item.backgroundUrl || (isEnt ? (item.screenshots && item.screenshots[0]) : shots[0]) || cover;
  const rawVideos = isEnt
    ? [item.trailerUrl, ...(Array.isArray(item.videos) ? item.videos : [])].filter(Boolean)
    : [...new Set([
        item.trailerUrl,
        ...(Array.isArray(item.videos) ? item.videos : []),
        ...(Array.isArray(item.videoUrls) ? item.videoUrls : []),
        item.video1,
        item.video2,
        item.video3
      ].map(url => String(url || "").trim()).filter(Boolean))];
  const mediaList = rawVideos.map(normalizeVideo).filter(Boolean);
  const primaryUrl = item.apk || item.downloadUrl || "#";
  const mirrors = Array.isArray(item.downloadLinks) ? item.downloadLinks.filter(Boolean) : [];

    const isDesktopRestricted = collectionType === "entertainment" && item.desktopOnlyDownload === true;
  const effectivePrimaryUrl = isDesktopRestricted ? "../download-restricted-to-app.html" : primaryUrl;

  const actionBtnHtml = isWatch
    ? `<button type="button" class="details-download" onclick="openWatchPrompt('${escapeHtml(primaryUrl)}', '${escapeHtml(title)}')"><i class="fa-solid fa-play"></i> Play</button>`
    : (effectivePrimaryUrl && effectivePrimaryUrl !== "#"
        ? `<a class="details-download" href="${escapeHtml(effectivePrimaryUrl)}"${isDesktopRestricted ? "" : ' target="_blank" rel="noopener noreferrer"'}><i class="fa-solid fa-download"></i> Download</a>`
        : "");

  const mirrorsHtml = mirrors.map((m, i) => {
    const label = (typeof m === "object" ? m.label : "") || (isWatch ? `Play Server ${i + 1}` : `Mirror ${i + 1}`);
    const url = typeof m === "object" ? m.url : m;
    if (!url) return "";
    const targetUrl = isDesktopRestricted ? "../download-restricted-to-app.html" : url;
    return isWatch
      ? `<button type="button" class="details-download-mirror" onclick="openWatchPrompt('${escapeHtml(url)}', '${escapeHtml(title)}')"><i class="fa-solid fa-play"></i> ${escapeHtml(label)}</button>`
      : `<a class="details-download-mirror" href="${escapeHtml(targetUrl)}"${isDesktopRestricted ? "" : ' target="_blank" rel="noopener noreferrer"'}><i class="fa-solid fa-download"></i> ${escapeHtml(label)}</a>`;
  }).join("");


  const downloadsBoxHtml = `
    <div id="feDownloadsContainer">
      <div class="ae-product-hero-action">
        ${actionBtnHtml}
        ${mirrorsHtml ? `<div class="details-download-mirrors">${mirrorsHtml}</div>` : ""}
                ${item.homepage ? `<a class="details-official-link" href="${escapeHtml(item.homepage)}" target="_blank" rel="noopener noreferrer">Official Website</a>` : ""}

        <span class="ae-safe-note"><i class="fa-solid fa-shield-halved"></i> Check platform and publisher information before installing.</span>
      </div>
    </div>`;

  const firstMedia = mediaList[0];
  const videoStageHtml = firstMedia
    ? (firstMedia.kind === "embed"
        ? `<iframe id="stageFrame" src="${escapeHtml(firstMedia.src)}" title="${escapeHtml(title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>`
        : `<video id="stageVideo" src="${escapeHtml(firstMedia.src)}" poster="${escapeHtml(bg)}" controls playsinline preload="metadata"></video>`)
    : `<img id="stageImg" src="${escapeHtml(shots[0] || bg)}" alt="${escapeHtml(title)}" style="width:100%;height:100%;object-fit:contain;">`;

  const playlistHtml = mediaList.length > 1
    ? `<div class="ae-video-playlist">${mediaList.map((m, idx) => `<button type="button" class="ae-video-chip${idx === 0 ? " active" : ""}" onclick="switchMedia('${m.kind}', '${escapeHtml(m.src)}', this)"><i class="fa-solid fa-play"></i> Preview ${idx + 1}</button>`).join("")}</div>`
    : "";

  const shotsRailHtml = shots.length
    ? `<div class="ae-screenshot-rail">${shots.map((s, idx) => `<button type="button" class="ae-screenshot-thumb" onclick="switchMedia('img', '${escapeHtml(s)}', this)"><img src="${escapeHtml(s)}" alt="Thumb ${idx + 1}" loading="lazy"></button>`).join("")}</div>`
    : "";

  const appMetaChips = [
    ["Developer", item.developer], ["Publisher", item.publisher], ["Version", item.version],
    ["Size", item.size], ["Platform", item.android || item.contentType], ["Released", item.releaseDate],
    ["Age Rating", item.ageRating], ["Compatible", item.downloads]
  ].filter(([, v]) => Boolean(String(v || "").trim()))
   .map(([k, v]) => `<div class="fe-ag-meta-chip"><span>${escapeHtml(k)}</span><strong>${escapeHtml(String(v))}</strong></div>`).join("");

  const entInfoItems = [
    ["Full Name", title], ["Category", item.category], ["Released", item.year],
    ["Quality", item.quality], ["Language", item.language], ["Runtime", item.runtime],
    ["Country", item.country], ["Status", item.status], ["Cast", item.cast]
  ].filter(([, v]) => Boolean(String(v || "").trim()))
   .map(([k, v]) => `<li><strong>${escapeHtml(k)}:</strong> ${escapeHtml(String(v))}</li>`).join("");

  const specsContent = String(item.whatsNew || "").trim();
  const storylineContent = !isEnt ? String(item.storyline || "").trim() : "";

    const fontsHost = ["fonts", "googleapis", "com"].join(".");
  const gstaticHost = ["fonts", "gstatic", "com"].join(".");
  const cdnHost = ["cdnjs", "cloudflare", "com"].join(".");

    if (!isEnt) {
    const capsuleImg = item.backgroundUrl || shots[0] || cover;

    // Prefer dedicated requirements fields, with a fallback for older product records.
    let minReqText = String(item.minimumRequirements || "").trim();
    let recReqText = String(item.recommendedRequirements || "").trim();
    if (!minReqText && !recReqText && specsContent) {
      const recSplit = specsContent.split(/\n*\s*Recommended\s*:\s*/i);
      if (recSplit.length > 1) {
        minReqText = recSplit[0].replace(/^\s*Minimum\s*:\s*/i, "").trim();
        recReqText = recSplit.slice(1).join("\n").trim();
      } else {
        minReqText = specsContent.replace(/^\s*Minimum\s*:\s*/i, "").trim();
      }
    }

    const stripThumbs = [
      ...mediaList.map((m, idx) => `<button type="button" class="fe-rg-thumb${idx === 0 ? " active" : ""}" data-kind="${m.kind}" data-src="${escapeHtml(m.src)}" onclick="switchMedia(this.dataset.kind, this.dataset.src, this)"><img src="${escapeHtml(shots[idx] || capsuleImg)}" alt="Preview ${idx + 1}" data-fb="../logo.png" onerror="this.src=this.dataset.fb"><span class="fe-rg-thumb-badge"><i class="fa-solid fa-play"></i></span></button>`),
      ...shots.map((s, idx) => `<button type="button" class="fe-rg-thumb${!mediaList.length && idx === 0 ? " active" : ""}" data-kind="img" data-src="${escapeHtml(s)}" onclick="switchMedia(this.dataset.kind, this.dataset.src, this)"><img src="${escapeHtml(s)}" alt="Screenshot ${idx + 1}" loading="lazy" data-fb="../logo.png" onerror="this.src=this.dataset.fb"></button>`)
    ].join("");

    const miniSpecs = [
      ["Publisher", item.publisher],
      ["Platform", item.android || item.contentType],
      ["Version", item.version],
      ["File Size", item.size],
      ["Release Date", item.releaseDate],
      ["Age Rating", item.ageRating],
      ["Compatibility", item.downloads],
      ["Game Engine", item.gameEngine]
    ].filter(([, v]) => Boolean(String(v || "").trim()))
     .slice(0, 6)
     .map(([k, v]) => `<div class="fe-rg-spec-box"><span>${escapeHtml(k)}</span><strong>${escapeHtml(String(v))}</strong></div>`).join("");

    const homepageCollectionLabels = {
      popular: "Popular Apps",
      recommended: "Recommended Games",
      featured: "Featured Showcase",
      trending: "Trending Games"
    };
    const listingStatus = [
      item.topHeroBanner === true ? "Top Hero" : "",
      item.featured === true ? "Featured" : "",
      item.verified === true ? "RAGE Verified" : ""
    ].filter(Boolean).join(" · ");
    const fullMetaItems = [
      ["Developer", item.developer],
      ["Publisher", item.publisher],
      ["Category", item.category],
      ["Content Type", item.contentType],
      ["Platform / Device", item.android || item.contentType],
      ["Version", item.version],
      ["File Size", item.size],
      ["Compatibility", item.downloads],
      ["Rating", item.rating !== undefined && item.rating !== null && String(item.rating).trim() !== "" ? `${item.rating} / 5` : ""],
      ["Release Date", item.releaseDate],
      ["Age Rating", item.ageRating],
      ["Game Modes & Perspectives", item.gameModes],
      ["Franchise / Collection", item.franchise],
      ["Game Engine", item.gameEngine],
      ["IGDB ID", item.igdbId],
      ["RAGE Collection", homepageCollectionLabels[item.homepageSection] || item.homepageSection],
      ["Listing Status", listingStatus]
    ].filter(([, value]) => Boolean(String(value ?? "").trim()));
    const fullMetaHtml = fullMetaItems.map(([label, value]) =>
      `<div class="fe-rg-fact"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`
    ).join("");

    const verifiedBadge = item.verified === true
      ? `<span class="fe-rg-pill verified"><i class="fa-solid fa-circle-check"></i> RAGE Verified</span>`
      : "";
    const featuredBadge = item.featured === true || item.topHeroBanner === true
      ? `<span class="fe-rg-pill featured"><i class="fa-solid fa-bolt"></i> Featured</span>`
      : "";

        const storeMirrors = mirrors.map((m, i) => {
      const label = (typeof m === "object" ? m.label : "") || `Mirror ${i + 1}`;
      const url = typeof m === "object" ? m.url : m;
      return url ? `<a class="fe-rg-mirror-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-download"></i> ${escapeHtml(label)}</a>` : "";
    }).join("");

    const steamUrl = String(item.steamUrl || item.steamLink || "").trim();
    const epicUrl = String(item.epicUrl || item.epicGamesUrl || item.epicLink || "").trim();
            const epicSvg = `<svg viewBox="0 0 64 64" width="22" height="22" aria-hidden="true"><path d="M12 6h40a3 3 0 0 1 3 3v33.5a4 4 0 0 1-1.75 3.31l-19.5 13.2a3.1 3.1 0 0 1-3.5 0l-19.5-13.2A4 4 0 0 1 9 42.5V9a3 3 0 0 1 3-3z" fill="currentColor"/><text x="32" y="29" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-weight="900" font-size="14" letter-spacing="0.6">EPIC</text><text x="32" y="40" text-anchor="middle" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="7.2" letter-spacing="0.8">GAMES</text><path d="M21 44.5L32 51.5L43 44.5" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;


    const storeSupportBanners = [
      steamUrl ? `<a class="fe-rg-store-banner steam" href="${escapeHtml(steamUrl)}" target="_blank" rel="noopener noreferrer">
        <span class="fe-rg-sb-left"><span class="fe-rg-sb-icon"><i class="fa-brands fa-steam"></i></span><span>Support the developers by purchasing the game</span></span>
        <span class="fe-rg-sb-right"><strong>Get it on Steam</strong><i class="fa-solid fa-arrow-up-right"></i></span>
      </a>` : "",
      epicUrl ? `<a class="fe-rg-store-banner epic" href="${escapeHtml(epicUrl)}" target="_blank" rel="noopener noreferrer">
        <span class="fe-rg-sb-left"><span class="fe-rg-sb-icon">${epicSvg}</span><span>Support the developers by purchasing the game</span></span>
        <span class="fe-rg-sb-right"><strong>Get it on Epic Games</strong><i class="fa-solid fa-arrow-up-right"></i></span>
      </a>` : ""
    ].filter(Boolean).join("");
    const storeSupportHtml = storeSupportBanners ? `<div class="fe-rg-store-banners">${storeSupportBanners}</div>` : "";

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
<link rel="preconnect" href="https://${fontsHost}">
<link rel="preconnect" href="https://${gstaticHost}" crossorigin>
<link href="https://${fontsHost}/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://${cdnHost}/ajax/libs/font-awesome/6.7.2/css/all.min.css">
<link rel="stylesheet" href="../product-page.css">
</head>
<body>
<div class="ae-product-page fe-product-page-v2">
  <div class="ae-product-background"><img src="${escapeHtml(bg)}" alt="" onerror="this.parentElement.style.display='none'"><div class="ae-product-background-shade"></div></div>
    <header class="ae-product-topbar">
    <a class="ae-product-brand" href="../index.html"><img src="../logo.png" alt="RAGE" data-fb="../favicon.png" onerror="this.src=this.dataset.fb"><span>RAGE</span></a>
    <div class="fe-nav-search" id="feNavSearchWrap">
      <form class="fe-nav-search-box" id="feSidebarSearchForm">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input type="search" id="feSidebarSearchInput" placeholder="Search products, publishers, categories or tags..." aria-label="Search products by name, publisher, category or tag" autocomplete="off">
      </form>
      <div class="fe-nav-search-dd" id="feSidebarSearchDropdown" hidden></div>
    </div>
  </header>

    <main class="ae-product-main">
    <nav class="fe-lib-crumb" aria-label="Breadcrumb">
      <a href="../index.html">RAGE</a>
      <i class="fa-solid fa-chevron-right"></i>
      <a href="../index.html">PRODUCTS</a>
      <i class="fa-solid fa-chevron-right"></i>
      <strong>${escapeHtml(title)}</strong>
    </nav>
    <section class="fe-rg-hero">

      <div class="fe-rg-media">
        <div class="fe-rg-stage" id="detailsVideoStage">${videoStageHtml}</div>
        ${stripThumbs ? `<div class="fe-rg-strip">${stripThumbs}</div>` : ""}
      </div>
      <div class="fe-rg-info">
        <div class="fe-rg-top-card">
          <img class="fe-rg-poster" src="${escapeHtml(cover)}" alt="${escapeHtml(title)}" loading="eager" data-fb="../logo.png" onerror="this.src=this.dataset.fb">
          <div class="fe-rg-title-wrap">
            <div class="fe-rg-kicker"><span class="fe-rg-kicker-dot"></span> RAGE STORE <span aria-hidden="true">/</span> ${escapeHtml(item.contentType || item.category || "PRODUCT")}</div>
            <h1>${escapeHtml(title)}</h1>
            <div class="fe-rg-dev">${item.developer ? `Developed by ${escapeHtml(item.developer)}` : "RAGE Product Listing"}${item.publisher && item.publisher !== item.developer ? ` <span aria-hidden="true">·</span> Published by ${escapeHtml(item.publisher)}` : ""}</div>
          </div>
        </div>
        <div class="fe-rg-pills">
          ${item.version ? `<span class="fe-rg-pill ver"><i class="fa-solid fa-code-branch"></i> V ${escapeHtml(item.version)}</span>` : ""}
          ${item.size ? `<span class="fe-rg-pill"><i class="fa-solid fa-hard-drive"></i> ${escapeHtml(item.size)}</span>` : ""}
          ${(item.android || item.contentType) ? `<span class="fe-rg-pill"><i class="fa-solid fa-desktop"></i> ${escapeHtml(item.android || item.contentType)}</span>` : ""}
          ${item.rating !== undefined && item.rating !== null && String(item.rating).trim() !== "" ? `<span class="fe-rg-pill rate"><i class="fa-solid fa-star"></i> ${escapeHtml(String(item.rating))} / 5</span>` : ""}
          ${item.category ? `<span class="fe-rg-pill"><i class="fa-solid fa-layer-group"></i> ${escapeHtml(item.category)}</span>` : ""}
          ${verifiedBadge}
          ${featuredBadge}
        </div>
        <p class="fe-rg-summary-short">${escapeHtml(desc)}</p>
        ${miniSpecs ? `<div class="fe-rg-specs-mini">${miniSpecs}</div>` : ""}
        <div class="fe-rg-actions" id="feDownloadsContainer">
          ${primaryUrl && primaryUrl !== "#" ? `<a class="details-download" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-download"></i> Download ${escapeHtml(title)}</a>` : ""}
          ${storeMirrors ? `<div class="fe-rg-mirrors">${storeMirrors}</div>` : ""}
          ${item.homepage ? `<a class="details-official-link" href="${escapeHtml(item.homepage)}" target="_blank" rel="noopener noreferrer">Official Website</a>` : ""}
        </div>
            </div>
    </section>

    ${storeSupportHtml}

    ${fullMetaHtml ? `
    <section class="fe-rg-panel fe-rg-facts-panel" data-reveal="panel">

      <div class="fe-rg-panel-head">
        <div>
          <span class="fe-rg-eyebrow">THE DETAILS</span>
          <h2>Product Specifications</h2>
        </div>
        <span>OFFICIAL LISTING INFO</span>
      </div>
      <div class="fe-rg-facts-grid">${fullMetaHtml}</div>
    </section>` : ""}

    <div class="fe-rg-lower-grid">
      <div class="fe-rg-col-left">
        <section class="fe-rg-panel" data-reveal="panel">
          <div class="fe-rg-panel-head">
            <h2>About ${escapeHtml(title)}</h2>
            <span>OVERVIEW</span>
          </div>
          <p class="fe-rg-body-copy">${escapeHtml(desc)}</p>
          ${storylineContent ? `
          <div class="fe-rg-storyline-box">
            <h3 class="fe-rg-storyline-title"><i class="fa-solid fa-book-open"></i> Storyline &amp; Lore</h3>
            <p class="fe-rg-body-copy">${escapeHtml(storylineContent)}</p>
          </div>` : ""}
          ${tags.length ? `<div class="details-tags" style="margin-top:18px;">${tags.map(t => `<span>${escapeHtml(t)}</span>`).join("")}</div>` : ""}
        </section>

              </div>

      <div class="fe-rg-col-right">


        ${(minReqText || recReqText) ? `
        <section class="fe-rg-panel fe-system-requirements" data-reveal="panel">
          <div class="fe-rg-panel-head">
            <h2><i class="fa-solid fa-microchip" aria-hidden="true"></i> System Requirements</h2>
            ${minReqText && recReqText ? `
            <div class="fe-req-tabs" role="tablist" aria-label="System requirements">
              <button type="button" class="fe-req-tab active" role="tab" aria-selected="true" aria-controls="feReqMinPane" onclick="switchReqTab('min', this)">Minimum</button>
              <button type="button" class="fe-req-tab" role="tab" aria-selected="false" aria-controls="feReqRecPane" onclick="switchReqTab('rec', this)">Recommended</button>
            </div>` : `<span>${minReqText ? "MINIMUM SPECS" : "RECOMMENDED SPECS"}</span>`}
          </div>
          <div class="fe-req-content">
            ${minReqText ? `<p class="fe-req-pane" id="feReqMinPane" role="tabpanel">${escapeHtml(minReqText || "Not specified in the listing.")}</p>` : ""}
            ${recReqText ? `<p class="fe-req-pane" id="feReqRecPane" role="tabpanel"${minReqText && recReqText ? " hidden" : ""}>${escapeHtml(recReqText)}</p>` : ""}
          </div>
        </section>` : ""}

        <section class="fe-rg-panel" id="feRelatedWidget" hidden data-reveal="panel">
          <div class="fe-rg-panel-head">
            <h2>You May Also Like</h2>
            <span>SIMILAR TITLES</span>
          </div>
          <div class="fe-rg-vgrid" id="feRelatedList"></div>
        </section>

        <section class="fe-rg-panel" data-reveal="panel">
          <div class="fe-rg-panel-head">
            <h2>Follow RAGE</h2>
            <span>COMMUNITY</span>
          </div>
          <div class="fe-rg-social-grid">
            <a class="fe-rg-social-btn" href="https://x.com/rageruntime" target="_blank" rel="noopener noreferrer">
              <i class="fa-brands fa-x-twitter"></i>
              <div><strong>X (Twitter)</strong><small>@rageruntime · News & updates</small></div>
            </a>
            <a class="fe-rg-social-btn" href="https://instagram.com/rageruntime" target="_blank" rel="noopener noreferrer">
              <i class="fa-brands fa-instagram"></i>
              <div><strong>Instagram</strong><small>@rageruntime · Store highlights</small></div>
            </a>
          </div>
        </section>

        <section class="fe-rg-panel" data-reveal="panel">
          <div class="fe-rg-panel-head">
            <h2>Explore &amp; Legal</h2>
            <span>RAGE STORE</span>
          </div>
          <div class="fe-rg-legal-grid">
            <a class="fe-rg-legal-link" href="../about-us.html"><span>About Us</span><i class="fa-solid fa-chevron-right"></i></a>
            <a class="fe-rg-legal-link" href="../privacy-policy.html"><span>Privacy Policy</span><i class="fa-solid fa-chevron-right"></i></a>
            <a class="fe-rg-legal-link" href="../terms.html"><span>Terms &amp; Conditions</span><i class="fa-solid fa-chevron-right"></i></a>
                        <a class="fe-rg-legal-link" href="../contact.html"><span>Contact Us</span><i class="fa-solid fa-chevron-right"></i></a>
          </div>
        </section>
      </div>
    </div>

    ${shots.length ? `
    <section class="fe-rg-panel fe-full-shots-wrap" data-reveal="panel">
      <div class="fe-rg-panel-head">
        <h2>Screenshots &amp; Artwork</h2>
        <span>${shots.length} IMAGES</span>
      </div>
      <div class="fe-shots-carousel">
        <button type="button" class="fe-shot-arrow prev" aria-label="Previous screenshots" onclick="scrollShots(-1)"><i class="fa-solid fa-chevron-left"></i></button>
        <div class="fe-shots-track" id="feShotsTrack">${shots.map(s => `<img src="${escapeHtml(s)}" alt="${escapeHtml(title)}" loading="lazy" data-src="${escapeHtml(s)}" data-fb="../logo.png" onerror="this.src=this.dataset.fb" onclick="switchMedia('img', this.dataset.src);document.getElementById('detailsVideoStage').scrollIntoView({behavior:'smooth'})">`).join("")}</div>
        <button type="button" class="fe-shot-arrow next" aria-label="Next screenshots" onclick="scrollShots(1)"><i class="fa-solid fa-chevron-right"></i></button>
      </div>
    </section>` : ""}

  </main>

  <footer class="fe-site-footer">
    <div class="fe-site-footer-inner">
      <div class="fe-sf-brand-col">
        <div class="fe-sf-brand-row">
          <img src="../logo.png" alt="RAGE" data-fb="../favicon.png" onerror="this.src=this.dataset.fb">
          <div class="fe-sf-brand-name"><strong>RAGE</strong><span>RUNTIME FOR APPS, GAMES, ENTERTAINMENT</span></div>
          <span class="fe-sf-pill">RAGE</span>
        </div>
        <p class="fe-sf-copy">© 2026 RAGE. All rights reserved. All trademarks and software listings belong to their respective publishers and owners.</p>
        <div class="fe-sf-socials">
          <a href="https://instagram.com/rageruntime" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><i class="fa-brands fa-instagram"></i></a>
          <a href="https://x.com/rageruntime" target="_blank" rel="noopener noreferrer" aria-label="X"><i class="fa-brands fa-x-twitter"></i></a>
          <a href="../contact.html" aria-label="Contact"><i class="fa-regular fa-envelope"></i></a>
        </div>
      </div>
      <div class="fe-sf-col">
        <h4>RAGE</h4>
        <ul>
          <li><a href="../about-us.html">About RAGE</a></li>
          <li><a href="../index.html">All Products</a></li>
          <li><a href="../index.html">Entertainment</a></li>
          <li><a href="../developer-console.html">Creator Upload</a></li>
        </ul>
      </div>
      <div class="fe-sf-col">
        <h4>ECOSYSTEM</h4>
        <ul>
          <li><a href="../rage-download.html">RAGE Client</a></li>
          <li><a href="../ledgerOS-rage.html">LedgerOS</a></li>
        </ul>
      </div>
      <div class="fe-sf-col">
        <h4>LEGAL</h4>
        <ul>
          <li><a href="../privacy-policy.html">Privacy Policy</a></li>
          <li><a href="../terms.html">Terms of Service</a></li>
          <li><a href="../contact.html">Contact</a></li>
          <li><a href="../about-us.html">About Us</a></li>
          <li><a href="../privacy-policy.html">Cookies</a></li>
        </ul>
      </div>
      <div class="fe-sf-col">
        <h4>MORE</h4>
        <ul>
          <li><a href="../rage-download.html">Get RAGE</a></li>
          <li><a href="../contact.html">Get Support</a></li>
          <li><a href="../terms.html">Guidelines</a></li>
        </ul>
      </div>
    </div>
  </footer>
</div>

<script>
function switchMedia(kind, src, btn) {
  const stage = document.getElementById("detailsVideoStage");
  if (!stage || !src) return;
  document.querySelectorAll(".fe-rg-thumb").forEach(el => el.classList.remove("active"));
  if (btn) btn.classList.add("active");
  stage.innerHTML = "";
  if (kind === "embed") {
    const f = document.createElement("iframe");
    f.src = src;
    f.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    f.allowFullscreen = true;
    stage.appendChild(f);
  } else if (kind === "direct") {
    const v = document.createElement("video");
    v.src = src;
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    stage.appendChild(v);
  } else {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Preview";
    stage.appendChild(img);
  }
}

function switchReqTab(mode, btn) {
  const panel = btn ? btn.closest(".fe-system-requirements") : document.querySelector(".fe-system-requirements");
  if (!panel) return;
  const minPane = panel.querySelector("#feReqMinPane");
  const recPane = panel.querySelector("#feReqRecPane");
  if (!minPane || !recPane) return;
  panel.querySelectorAll(".fe-req-tab").forEach(tab => {
    const active = tab === btn;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  minPane.hidden = mode !== "min";
  recPane.hidden = mode !== "rec";
}

function initProductScrollReveal() {
  const page = document.querySelector(".ae-product-page");
  if (!page) return;
    const selector = [
    ".fe-rg-store-banner",
    ".fe-rg-spec-box",
    ".fe-rg-fact",
    ".fe-rg-lower-grid .fe-rg-panel",
    ".fe-idx-card",
    ".fe-rg-social-btn",
    ".fe-rg-legal-link",
    ".fe-shots-track img",
    ".details-download",
    ".fe-rg-mirror-btn",
    ".details-official-link",
    ".fe-req-tab",
    ".details-tags span",
    ".fe-rg-panel-head",
    ".fe-rg-body-copy",
    ".fe-req-content"
  ].join(",");


    document.body.classList.add("fe-reveal-ready");

  const observer = ("IntersectionObserver" in window)

    ? new IntersectionObserver((entries, currentObserver) => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          el.classList.add("is-visible");
          currentObserver.unobserve(el);
          setTimeout(() => el.classList.add("fe-reveal-done"), 750);
        });
      }, { threshold: 0.08, rootMargin: "0px 0px -24px 0px" })
    : null;

  const bindCards = (scope = page) => {
    const nodes = [...(scope.querySelectorAll ? scope.querySelectorAll(selector) : [])];
    const parentCount = new WeakMap();
    nodes.forEach(el => {
      if (el.dataset.feRevealBound || el.closest("[hidden]")) return;
      el.dataset.feRevealBound = "1";
      const parent = el.parentElement || page;
      const idx = parentCount.get(parent) || 0;
      parentCount.set(parent, idx + 1);
      el.classList.add("fe-scroll-reveal");
      el.style.setProperty("--fe-reveal-delay", ((idx % 6) * 65) + "ms");
      if (observer) observer.observe(el);
      else el.classList.add("is-visible", "fe-reveal-done");
    });
  };

  bindCards(page);
  new MutationObserver(mutations => {
    mutations.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) bindCards(n); }));
  }).observe(page, { childList: true, subtree: true });
}
initProductScrollReveal();


function scrollShots(dir) {
  const track = document.getElementById("feShotsTrack");
  if (!track) return;
  track.scrollBy({ left: dir * 700, behavior: "smooth" });
}

(async function initStoreCatalogWidgets() {
  const currentSlug = ${JSON.stringify(slugPath)};
  const currentCat = ${JSON.stringify(String(item.category || "").toLowerCase())};
  const currentTags = new Set(${JSON.stringify(tags.map(t => String(t).toLowerCase().trim()).filter(Boolean))});
  const widget = document.getElementById("feRelatedWidget");
  const listEl = document.getElementById("feRelatedList");
  const navWrap = document.getElementById("feNavSearchWrap");
  const sForm = document.getElementById("feSidebarSearchForm");
  const sInput = document.getElementById("feSidebarSearchInput");
  const sDrop = document.getElementById("feSidebarSearchDropdown");

  function renderIndexCards(items) {
    if (!widget || !listEl || !items.length) return;
    listEl.innerHTML = "";
    items.forEach(p => {
      const card = document.createElement("a");
      card.className = "fe-idx-card";
      card.href = "../" + p.staticUrl;

      const thumb = document.createElement("div");
      thumb.className = "fe-idx-thumb";

      const img = document.createElement("img");
      img.src = p.icon || p.backgroundUrl || "../logo.png";
      img.alt = p.name || "";
      img.loading = "lazy";
      img.onerror = function () { this.src = "../logo.png"; };

      const badge = document.createElement("span");
      badge.className = "fe-idx-badge";
      badge.textContent = p.category || "Store";

      thumb.append(img, badge);

      const body = document.createElement("div");
      body.className = "fe-idx-body";

      const titleEl = document.createElement("div");
      titleEl.className = "fe-idx-title";
      titleEl.textContent = p.name || "Untitled";

      const subEl = document.createElement("div");
      subEl.className = "fe-idx-sub";
      subEl.textContent = p.developer || p.android || p.contentType || "RAGE Store";

      const foot = document.createElement("div");
      foot.className = "fe-idx-foot";
      const leftSpan = document.createElement("span");
      leftSpan.textContent = p.version ? "v" + p.version : "Latest";
      const rightSpan = document.createElement("span");
      rightSpan.textContent = p.size || "Free";
      foot.append(leftSpan, rightSpan);

      body.append(titleEl, subEl, foot);
      card.append(thumb, body);
      listEl.appendChild(card);
    });
    widget.hidden = false;
  }

  let runSearch = () => {};

  function renderNavDropdown(matches, tagSuggestions = []) {
    if (!sDrop) return;
    sDrop.replaceChildren();
    const head = document.createElement("div");
    head.className = "fe-nav-dd-head";
    const left = document.createElement("span");
    left.textContent = (sInput?.value || "").trim() ? "Search results" : "Discover RAGE";
    const right = document.createElement("span");
    right.textContent = matches.length ? (matches.length + " product" + (matches.length === 1 ? "" : "s")) : "Browse by tag";
    head.append(left, right);
    sDrop.appendChild(head);

    if (tagSuggestions.length) {
      const tagWrap = document.createElement("div");
      tagWrap.className = "fe-nav-dd-tags";
      const tagLabel = document.createElement("span");
      tagLabel.className = "fe-nav-dd-tags-label";
      tagLabel.textContent = "SEARCH TAGS";
      tagWrap.appendChild(tagLabel);
      tagSuggestions.forEach(tag => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "fe-nav-tag-suggestion";
        button.textContent = tag;
        button.addEventListener("click", () => {
          if (!sInput) return;
          sInput.value = tag;
          runSearch();
          sInput.focus();
        });
        tagWrap.appendChild(button);
      });
      sDrop.appendChild(tagWrap);
    }

    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "fe-nav-dd-empty";
      empty.textContent = (sInput?.value || "").trim()
        ? "No matching products yet. Try one of the search tags above."
        : "Start typing a product, publisher, category or search tag.";
      sDrop.appendChild(empty);
      sDrop.hidden = false;
      return;
    }

    const list = document.createElement("div");
    list.className = "fe-nav-dd-list";
    matches.forEach(p => {
      if (!p.staticUrl) return;
      const row = document.createElement("a");
      row.className = "fe-nav-dd-row";
      row.href = "../" + p.staticUrl;

      const img = document.createElement("img");
      img.src = p.backgroundUrl || (Array.isArray(p.screenshots) && p.screenshots[0]) || p.icon || "../logo.png";
      img.alt = p.name || "";
      img.loading = "lazy";
      img.onerror = function () { this.src = "../logo.png"; };

      const info = document.createElement("div");
      info.className = "fe-nav-dd-info";
      const t = document.createElement("div");
      t.className = "fe-nav-dd-title";
      t.textContent = p.name || "Untitled";
      const m = document.createElement("div");
      m.className = "fe-nav-dd-sub";
      m.textContent = [p.developer || p.publisher, p.category || p.contentType, p.version ? "v" + p.version : ""]
        .filter(Boolean).join(" · ") || p.size || "RAGE Store";
      info.append(t, m);
      row.append(img, info);
      list.appendChild(row);
    });
    sDrop.appendChild(list);
    sDrop.hidden = false;
  }


  try {
    const res = await fetch("../data/catalog.json", { cache: "no-store" });
    if (!res.ok) return;
    const cat = await res.json();
    const pool = Array.isArray(cat.apps) ? cat.apps.filter(Boolean) : [];
    // Keep this reference for tag suggestions; all suggestions are drawn from the store catalog.
    const poolForTags = pool;

    const related = pool
      .filter(p => p.staticUrl && p.staticUrl !== currentSlug)
      .map(p => {
        let score = 0;
        const candidateTags = Array.isArray(p.tags) ? p.tags : (typeof p.tags === "string" ? p.tags.split(",") : []);
        candidateTags.forEach(t => {
          if (currentTags.has(String(t).toLowerCase().trim())) score += 4;
        });
        if (currentCat && String(p.category || "").toLowerCase() === currentCat) score += 2;
        const candidateType = String(p.contentType || "").toLowerCase();
        if (candidateType && candidateType === String(${JSON.stringify(String(item.contentType || ""))}).toLowerCase()) score += 1;
        return { item: p, score };
      })
      .filter(x => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 9)
      .map(x => x.item);

    renderIndexCards(related);

    const getTagSuggestions = (query = "") => {
      const q = String(query || "").trim().toLowerCase();
      const counts = new Map();
      poolForTags.forEach(p => {
        const entries = Array.isArray(p.tags) ? p.tags : (typeof p.tags === "string" ? p.tags.split(",") : []);
        entries.forEach(tag => {
          const clean = String(tag || "").trim();
          const key = clean.toLowerCase();
          if (!clean || (q && !key.includes(q))) return;
          counts.set(clean, (counts.get(clean) || 0) + 1);
        });
      });
      return [...counts.entries()]
        .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
        .slice(0, 6)
        .map(([tag]) => tag);
    };

    runSearch = () => {
      const q = (sInput?.value || "").trim().toLowerCase();
      const tagsForDropdown = getTagSuggestions(q);
      if (!q) {
        const popular = [...pool]
          .sort((a, b) => Number(b.featured === true) - Number(a.featured === true))
          .filter(p => p.staticUrl)
          .slice(0, 5);
        renderNavDropdown(popular, getTagSuggestions(""));
        return;
      }

      const tokens = q.split(/\s+/).filter(Boolean);
      const hits = pool.map(p => {
        const productTags = Array.isArray(p.tags) ? p.tags : (typeof p.tags === "string" ? p.tags.split(",") : []);
        const fields = {
          name: String(p.name || "").toLowerCase(),
          developer: String(p.developer || "").toLowerCase(),
          publisher: String(p.publisher || "").toLowerCase(),
          category: String(p.category || "").toLowerCase(),
          type: String(p.contentType || "").toLowerCase(),
          platform: String(p.android || "").toLowerCase(),
          tags: productTags.join(" ").toLowerCase(),
          game: [p.gameModes, p.franchise, p.gameEngine].filter(Boolean).join(" ").toLowerCase(),
          description: String(p.description || "").toLowerCase()
        };
        const allText = Object.values(fields).join(" ");
        if (!tokens.every(token => allText.includes(token))) return null;
        let score = 0;
        if (fields.name === q) score += 100;
        if (fields.name.startsWith(q)) score += 35;
        if (fields.name.includes(q)) score += 20;
        if (fields.developer.includes(q) || fields.publisher.includes(q)) score += 12;
        if (fields.tags.includes(q)) score += 14;
        if (fields.category.includes(q) || fields.type.includes(q)) score += 8;
        if (fields.platform.includes(q) || fields.game.includes(q)) score += 5;
        if (p.featured === true) score += 1;
        return { item: p, score };
      }).filter(Boolean)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map(x => x.item);
      renderNavDropdown(hits, tagsForDropdown);
    };

    sInput?.addEventListener("input", runSearch);
    sInput?.addEventListener("focus", runSearch);
    sForm?.addEventListener("submit", e => { e.preventDefault(); runSearch(); });
    document.addEventListener("click", e => {
      if (navWrap && !navWrap.contains(e.target) && sDrop) sDrop.hidden = true;
    });
  } catch (_) {}
})();

<\/script>
<script src="../fe-protect.js"><\/script>
</body>
</html>`;
  }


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
<link rel="preconnect" href="https://${fontsHost}">
<link rel="preconnect" href="https://${gstaticHost}" crossorigin>
<link href="https://${fontsHost}/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://${cdnHost}/ajax/libs/font-awesome/6.7.2/css/all.min.css">
<link rel="stylesheet" href="../product-page.css">
</head>
<body>
<div class="ae-product-page${isEnt ? " is-ent-layout" : ""}">
  <div class="ae-product-background"><img src="${escapeHtml(bg)}" alt="" onerror="this.parentElement.style.display='none'"><div class="ae-product-background-shade"></div></div>
    <header class="ae-product-topbar">
    <a class="ae-product-brand" href="../index.html"><img src="../logo.png" alt="RAGE" onerror="this.src='../favicon.png'"><span>RAGE</span></a>
  </header>

  <main class="ae-product-main">
    <nav class="product-breadcrumb rage-ent-breadcrumb" aria-label="Breadcrumb"><a href="../index.html">RAGE</a><i class="fa-solid fa-chevron-right"></i><span>${isWatch ? "WATCH" : "DOWNLOAD"}</span><i class="fa-solid fa-chevron-right"></i><strong>${escapeHtml(title)}</strong></nav>
    <div class="fe-mm-main-col">
      <section class="ae-product-hero">
        <div class="fe-ag-poster-col">
          <img class="details-icon" src="${escapeHtml(cover)}" alt="${escapeHtml(title)}" onerror="this.src='../logo.png'">
          <button type="button" class="fe-ag-trailer-jump" onclick="document.getElementById('feProductMediaSection').scrollIntoView({behavior:'smooth'})"><i class="fa-solid fa-play"></i><span>Watch preview</span></button>
          ${!isEnt ? downloadsBoxHtml : ""}
        </div>
                <div class="ae-product-hero-copy">
          ${isEnt ? `
          <div class="fe-mm-post-tags"><i class="fa-solid fa-tags"></i> ${escapeHtml([item.quality, item.year, item.language, item.category, ...tags].filter(Boolean).join(", "))}</div>
          <h2 class="fe-mm-post-title">${isWatch ? "Watch" : "Download"} ${escapeHtml(title)}${item.year ? ` (${escapeHtml(item.year)})` : ""}</h2>
          <div class="fe-mm-post-meta">
            <span><i class="fa-regular fa-calendar"></i><strong>${escapeHtml(item.year || "2026")}</strong></span>
            <span><i class="fa-solid fa-film"></i><strong>${escapeHtml(item.quality || "HD")}</strong></span>
            <span><i class="fa-solid fa-language"></i><strong>${escapeHtml(item.language || "Original")}</strong></span>
          </div>
          <p class="fe-mm-intro-check"><i class="fa-solid fa-square-check"></i>${isWatch ? "Stream" : "Download"} <strong>${escapeHtml(title)}</strong> with full details, media previews, and available links below.</p>
          <div class="fe-mm-site-note"><strong>RAGE Entertainment</strong> — Discover movies, anime, dramas, and series with their available details and previews.</div>
          <div class="fe-mm-poster-card">
            <img src="${escapeHtml(cover)}" alt="${escapeHtml(title)}" onerror="this.src='../logo.png'">
            <div class="fe-mm-poster-info">
              <h2>${escapeHtml(title)}</h2>
              <div class="fe-mm-poster-sub">${escapeHtml([item.category, item.runtime, item.country].filter(Boolean).join(" | "))}</div>
              ${item.rating ? `<div class="fe-mm-rating-row"><i class="fa-solid fa-star"></i><span>Rating: ${escapeHtml(String(item.rating))}</span></div>` : ""}
              <p class="fe-mm-poster-bio">${escapeHtml(item.tagline || desc.slice(0, 220))}</p>
              ${downloadsBoxHtml}
            </div>
          </div>
          <h3 class="fe-mm-section-heading">Title Info</h3>
          <ul class="fe-mm-info-list">${entInfoItems}</ul>` : `
          <section class="ae-product-heading">
            <div class="details-title">
              <div class="ae-product-kicker">RAGE STORE LISTING</div>
              <h1>${escapeHtml(title)}</h1>
              <div class="details-developer">${escapeHtml(item.developer || "RAGE Publisher")}</div>
              <div class="fe-ag-pills">
                <span class="fe-ag-pill version">${item.version ? `V ${escapeHtml(item.version)}` : "LATEST"}</span>
                <span class="fe-ag-pill">${escapeHtml(item.size || "Free")}</span>
                <span class="fe-ag-pill">${escapeHtml(item.android || item.contentType || "PC / Android")}</span>
                ${item.rating ? `<span class="fe-ag-pill rating"><i class="fa-solid fa-star"></i> ${escapeHtml(String(item.rating))}</span>` : ""}
                <span class="details-badge">${escapeHtml(item.category || "Apps")}</span>
              </div>
            </div>
          </section>`}
          <section class="details-section" id="detailsDescriptionSection">
            ${isEnt ? `<div class="ae-section-heading"><span>STORYLINE</span><h2>Storyline:</h2></div>` : ""}
            <p id="detailsDescription">${escapeHtml(desc)}</p>
          </section>
          ${!isEnt ? `<div class="fe-ag-meta-grid">${appMetaChips}</div>` : ""}
          ${tags.length ? `<div class="details-tags">${tags.map(t => `<span>${escapeHtml(t)}</span>`).join("")}</div>` : ""}
        </div>
      </section>
      <section class="ae-product-showcase" id="feProductMediaSection">
        <div class="ae-product-media-column">
          <div class="ae-media-label"><span>MEDIA &amp; GAMEPLAY</span><span>PREVIEW</span></div>
          <div class="ae-video-stage" id="detailsVideoStage">${videoStageHtml}</div>
          ${playlistHtml}
          ${shotsRailHtml}
        </div>
      </section>
      ${shots.length ? `
      <section class="details-section ae-screenshots-section">
        <div class="ae-section-heading"><span>GALLERY</span><h2>Screenshots &amp; artwork</h2></div>
        <div class="details-screenshots">${shots.map(s => `<img src="${escapeHtml(s)}" alt="${escapeHtml(title)} screenshot" loading="lazy" onerror="this.remove()">`).join("")}</div>
      </section>` : ""}
    </div>
        <aside class="fe-mm-sidebar">
            <div class="fe-mm-widget">
        <h4 class="fe-mm-widget-title">${isEnt ? (isWatch ? "Search Watch" : "Search Download Ent") : "Search Store"}</h4>
        <form class="fe-mm-search-form" id="feSidebarSearchForm">
          <input type="search" id="feSidebarSearchInput" placeholder="${isEnt ? "Search movies, anime, series..." : "Search games, apps, software..."}" aria-label="Search" autocomplete="off">
          <button type="submit" aria-label="Search"><i class="fa-solid fa-magnifying-glass"></i></button>
        </form>
        <p class="fe-mm-search-hint" id="feSidebarSearchHint">${isEnt ? (isWatch ? "Search across Watch Entertainment titles." : "Search across Download Entertainment titles.") : "Search across Games, Apps and PC Software in the RAGE store."}</p>
        <div class="fe-mm-search-results" id="feSidebarSearchResults" hidden></div>
      </div>

      ${storylineContent ? `
      <div class="fe-mm-widget fe-mm-storyline-widget">
        <h4 class="fe-mm-widget-title"><i class="fa-solid fa-book-open" style="color:#a995ff;"></i> Storyline</h4>
        <p class="fe-mm-sidebar-text">${escapeHtml(storylineContent)}</p>
      </div>` : ""}
      ${specsContent ? `
      <div class="fe-mm-widget ${isEnt ? "fe-mm-storyline-widget" : "fe-mm-specs-widget"}">
        <h4 class="fe-mm-widget-title"><i class="fa-solid ${isEnt ? "fa-circle-info" : "fa-microchip"}" style="color:#6ce7dc;"></i> ${isEnt ? "Additional Notes" : "System Requirements"}</h4>
        <p class="fe-mm-sidebar-text">${escapeHtml(specsContent)}</p>
      </div>` : ""}

      <div class="fe-mm-widget">
        <h4 class="fe-mm-widget-title">About RAGE</h4>
        <p class="fe-mm-about-copy">RAGE brings games, apps, PC software and entertainment together in one place. Explore titles, check available details and previews, and discover something new.</p>
        <a class="fe-mm-text-link" href="../index.html"><i class="fa-solid fa-compass"></i> Explore the store <i class="fa-solid fa-arrow-right"></i></a>
      </div>
      <div class="fe-mm-widget">
        <h4 class="fe-mm-widget-title">Follow RAGE</h4>
        <a href="https://x.com/rageruntime" target="_blank" rel="noopener noreferrer" class="fe-mm-social-link">
          <span class="fe-mm-social-icon"><i class="fa-brands fa-x-twitter"></i></span>
          <span><strong>X / Twitter</strong><small>@rageruntime · News and updates</small></span>
          <i class="fa-solid fa-arrow-up-right-from-square"></i>
        </a>
        <a href="https://instagram.com/rageruntime" target="_blank" rel="noopener noreferrer" class="fe-mm-social-link fe-mm-social-instagram">
          <span class="fe-mm-social-icon"><i class="fa-brands fa-instagram"></i></span>
          <span><strong>Instagram</strong><small>Updates and store highlights</small></span>
          <i class="fa-solid fa-arrow-up-right-from-square"></i>
        </a>
      </div>
            <div class="fe-mm-widget">
        <h4 class="fe-mm-widget-title">Useful Pages</h4>
        <nav class="fe-mm-page-links">
          <a href="../index.html"><i class="fa-solid fa-store"></i><span>Store Home</span><i class="fa-solid fa-chevron-right"></i></a>
          <a href="../privacy-policy.html"><i class="fa-solid fa-shield-halved"></i><span>Privacy Policy</span><i class="fa-solid fa-chevron-right"></i></a>
          <a href="../terms.html"><i class="fa-solid fa-file-contract"></i><span>Terms of Service</span><i class="fa-solid fa-chevron-right"></i></a>
          <a href="../contact.html"><i class="fa-regular fa-envelope"></i><span>Contact &amp; Support</span><i class="fa-solid fa-chevron-right"></i></a>
        </nav>
      </div>
      <div class="fe-mm-widget" id="feRelatedWidget" hidden>
        <h4 class="fe-mm-widget-title" style="font-size:13px;text-transform:none;letter-spacing:-0.2px;border-bottom:0;padding-bottom:0;">You may also like</h4>
        <p class="fe-rel-sub">Discover more titles with similar tags, genres, or categories.</p>
        <div class="fe-rel-list" id="feRelatedList"></div>
      </div>
    </aside>

  </main>
  <footer class="fe-site-footer">
    <div class="fe-site-footer-inner">
      <div class="fe-sf-brand-col">
        <div class="fe-sf-brand-row">
          <img src="../logo.png" alt="RAGE" data-fb="../favicon.png" onerror="this.src=this.dataset.fb">
          <div class="fe-sf-brand-name"><strong>RAGE</strong><span>RUNTIME FOR APPS, GAMES, ENTERTAINMENT</span></div>
          <span class="fe-sf-pill">RAGE</span>
        </div>
        <p class="fe-sf-copy">© 2026 RAGE. All rights reserved. All trademarks and software listings belong to their respective publishers and owners.</p>
        <div class="fe-sf-socials">
          <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><i class="fa-brands fa-instagram"></i></a>
          <a href="https://x.com" target="_blank" rel="noopener noreferrer" aria-label="X"><i class="fa-brands fa-x-twitter"></i></a>
          <a href="../contact.html" aria-label="Contact"><i class="fa-regular fa-envelope"></i></a>
        </div>
      </div>
      <div class="fe-sf-col">
        <h4>RAGE</h4>
        <ul>
          <li><a href="../about-us.html">About RAGE</a></li>
          <li><a href="../index.html">All Products</a></li>
          <li><a href="../index.html">Entertainment</a></li>
          <li><a href="../developer-console.html">Creator Upload</a></li>
        </ul>
      </div>
      <div class="fe-sf-col">
        <h4>ECOSYSTEM</h4>
        <ul>
          <li><a href="../rage-download.html">RAGE Client</a></li>
          <li><a href="../ledgerOS-rage.html">LedgerOS</a></li>
        </ul>
      </div>
      <div class="fe-sf-col">
        <h4>LEGAL</h4>
        <ul>
          <li><a href="../privacy-policy.html">Privacy Policy</a></li>
          <li><a href="../terms.html">Terms of Service</a></li>
          <li><a href="../contact.html">Contact</a></li>
          <li><a href="../about-us.html">About Us</a></li>
          <li><a href="../privacy-policy.html">Cookies</a></li>
        </ul>
      </div>
      <div class="fe-sf-col">
        <h4>MORE</h4>
        <ul>
          <li><a href="../rage-download.html">Get RAGE</a></li>
          <li><a href="../contact.html">Get Support</a></li>
          <li><a href="../terms.html">Guidelines</a></li>
        </ul>
      </div>
    </div>
  </footer>
</div>

<div class="fe-got-backdrop" id="feGotModal" onclick="if(event.target===this)this.classList.remove('open')">
  <div class="fe-got-modal">
    <button type="button" class="fe-got-close" onclick="document.getElementById('feGotModal').classList.remove('open')"><i class="fa-solid fa-xmark"></i></button>
    <div class="fe-got-head">
      <img class="fe-got-logo" src="../logo.png" alt="RAGE" onerror="this.src='../favicon.png'">
      <div>
        <div class="fe-got-kicker">RAGE DESKTOP CLIENT</div>
        <h2>Launch in RAGE?</h2>
      </div>
    </div>
    <p class="fe-got-copy">Streaming <strong id="feGotName" style="color:#fff;">this title</strong> requires the <strong style="color:#fff;">RAGE PC App</strong>. Is RAGE already installed on your computer?</p>
    <div class="fe-got-actions">
      <a href="#" id="feGotYes" class="fe-got-choice yes">
        <div class="fe-got-choice-top"><i class="fa-solid fa-play"></i><i class="fa-solid fa-arrow-up-right-from-square"></i></div>
        <strong>Yes, Open RAGE</strong>
        <span>Launch installed PC app &amp; play</span>
      </a>
      <a href="../rage-download.html" class="fe-got-choice no">
        <div class="fe-got-choice-top"><i class="fa-solid fa-download"></i><i class="fa-solid fa-arrow-right"></i></div>
        <strong>No, Download Client</strong>
        <span>Get RAGE for Windows PC</span>
      </a>
    </div>
    <div class="fe-got-foot">
      <span>RAGE STREAM PROTOCOL</span>
      <span>Powered by RAGE</span>
    </div>
  </div>
</div>

<script>
function switchMedia(kind, src, btn) {
  const stage = document.getElementById("detailsVideoStage");
  if (!stage) return;
  document.querySelectorAll(".ae-video-chip, .ae-screenshot-thumb").forEach(el => el.classList.remove("active"));
  if (btn) btn.classList.add("active");
  if (kind === "embed") stage.innerHTML = '<iframe src="' + src + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>';
  else if (kind === "direct") stage.innerHTML = '<video src="' + src + '" controls autoplay playsinline></video>';
  else stage.innerHTML = '<img src="' + src + '" style="width:100%;height:100%;object-fit:contain;">';
}
function openWatchPrompt(url, title) {
  if (!url || url === "#") return;
  document.getElementById("feGotName").textContent = title;
  document.getElementById("feGotYes").href = "fistengine://watch?url=" + encodeURIComponent(url) + "&title=" + encodeURIComponent(title);
  document.getElementById("feGotModal").classList.add("open");
}

(async function loadRelatedSidebar() {
  const widget = document.getElementById("feRelatedWidget");
  const listEl = document.getElementById("feRelatedList");
  if (!widget || !listEl) return;
  const currentCol = ${JSON.stringify(collectionType)};
  const currentSlug = ${JSON.stringify(slugPath)};
  const currentCat = ${JSON.stringify(String(item.category || "").toLowerCase())};
  const currentTags = new Set(${JSON.stringify(tags.map(t => String(t).toLowerCase().trim()).filter(Boolean))});
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));
  try {
        const res = await fetch("../data/catalog.json");
    if (!res.ok) return;
    const cat = await res.json();
    const pool = Array.isArray(cat[currentCol]) ? cat[currentCol] : [];

    // Wire up live & Enter search within this exact section
    const sForm = document.getElementById("feSidebarSearchForm");
    const sInput = document.getElementById("feSidebarSearchInput");
    const sBox = document.getElementById("feSidebarSearchResults");
    const sHint = document.getElementById("feSidebarSearchHint");
    const runSectionSearch = (limit = 6) => {
      const q = (sInput?.value || "").trim().toLowerCase();
      if (!q) {
        if (sBox) { sBox.hidden = true; sBox.innerHTML = ""; }
        if (sHint) sHint.hidden = false;
        return;
      }
      if (sHint) sHint.hidden = true;
      const matches = pool.filter(p => {
        const hay = [
          p.name, p.title, p.category, p.developer, p.language, p.year,
          ...(Array.isArray(p.tags) ? p.tags : [])
        ].filter(Boolean).join(" ").toLowerCase();
        return hay.includes(q);
      }).slice(0, limit);
      if (!sBox) return;
      sBox.hidden = false;
      if (!matches.length) {
        sBox.innerHTML = '<div class="fe-mm-sr-empty">No matching titles found in this section.</div>';
        return;
      }
      sBox.innerHTML = matches.map(p => {
        const n = p.name || p.title || "Untitled";
        const im = p.icon || p.coverUrl || p.backgroundUrl || "../logo.png";
        const mt = [p.category, p.year || p.version, p.quality || p.size].filter(Boolean).join(" · ");
        return '<a class="fe-mm-sr-item" href="../' + esc(p.staticUrl) + '">' +
          '<img src="' + esc(im) + '" alt="' + esc(n) + '" onerror="this.src=\\'../logo.png\\'">' +
          '<div class="fe-mm-sr-info"><div class="fe-mm-sr-title">' + esc(n) + '</div><div class="fe-mm-sr-meta">' + esc(mt) + '</div></div>' +
        '</a>';
      }).join("");
    };
    sInput?.addEventListener("input", () => runSectionSearch(6));
    sForm?.addEventListener("submit", e => { e.preventDefault(); runSectionSearch(15); });

    const scored = pool
      .filter(p => p && p.staticUrl && p.staticUrl !== currentSlug)
      .map(p => {
        const pTags = Array.isArray(p.tags) ? p.tags.map(t => String(t).toLowerCase().trim()) : [];
        let score = 0;
        pTags.forEach(t => { if (currentTags.has(t)) score += 3; });
        if (currentCat && String(p.category || "").toLowerCase() === currentCat) score += 2;
        return { item: p, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map(x => x.item);
    if (!scored.length) return;
        listEl.innerHTML = scored.map(p => {
      const tName = p.name || p.title || "Untitled";
      const img = p.icon || p.coverUrl || p.backgroundUrl || "../logo.png";
      const meta = [p.year || p.version, p.quality || p.size, p.language || p.android || p.contentType].filter(Boolean).join(" · ");
      const tagsTxt = Array.isArray(p.tags) && p.tags.length ? p.tags.slice(0, 3).join(", ") : (p.category || "");
      return '<a class="fe-rel-card" href="../' + esc(p.staticUrl) + '">' +
        '<img src="' + esc(img) + '" alt="' + esc(tName) + '" loading="lazy" onerror="this.src=\\'../logo.png\\'">' +
        '<div class="fe-rel-body">' +
          '<div class="fe-rel-top"><span class="fe-rel-cat">' + esc(p.category || "RAGE") + '</span><i class="fa-solid fa-arrow-up-right-from-square"></i></div>' +
          '<div class="fe-rel-title">' + esc(tName) + '</div>' +
          (meta ? '<div class="fe-rel-meta">' + esc(meta) + '</div>' : '') +
          (tagsTxt ? '<div class="fe-rel-tags"><i class="fa-solid fa-tag"></i>' + esc(tagsTxt) + '</div>' : '') +
          '<p class="fe-rel-desc">' + esc(p.description || "") + '</p>' +
        '</div>' +
      '</a>';
    }).join("");
    widget.hidden = false;
  } catch (_) {}
})();

(function initEntScrollReveal() {
  const page = document.querySelector(".ae-product-page");
  if (!page) return;
  const selector = [
    ".fe-mm-poster-card",
    "#detailsDescriptionSection",
    ".ae-product-showcase",
    ".ae-screenshots-section",
    ".details-screenshots img",
    ".fe-mm-widget",
    ".fe-rel-card",
    ".fe-mm-social-link"
  ].join(",");

    document.body.classList.add("fe-reveal-ready");

  const observer = ("IntersectionObserver" in window)

    ? new IntersectionObserver((entries, currentObserver) => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          el.classList.add("is-visible");
          currentObserver.unobserve(el);
          setTimeout(() => el.classList.add("fe-reveal-done"), 750);
        });
      }, { threshold: 0.08, rootMargin: "0px 0px -24px 0px" })
    : null;

  const bindCards = (scope = page) => {
    const nodes = [...(scope.querySelectorAll ? scope.querySelectorAll(selector) : [])];
    const parentCount = new WeakMap();
    nodes.forEach(el => {
      if (el.dataset.feRevealBound || el.closest("[hidden]")) return;
      el.dataset.feRevealBound = "1";
      const parent = el.parentElement || page;
      const idx = parentCount.get(parent) || 0;
      parentCount.set(parent, idx + 1);
      el.classList.add("fe-scroll-reveal");
      el.style.setProperty("--fe-reveal-delay", ((idx % 6) * 65) + "ms");
      if (observer) observer.observe(el);
      else el.classList.add("is-visible", "fe-reveal-done");
    });
  };

    bindCards(page);
  new MutationObserver(mutations => {
    mutations.forEach(m => {
      if (m.type === "attributes" && m.target.nodeType === 1) bindCards(m.target);
      m.addedNodes.forEach(n => { if (n.nodeType === 1) bindCards(n); });
    });
  }).observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });

})();
<\/script>
<script src="../fe-protect.js"><\/script>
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

  const mappedApps = apps.map(i => formatEntry(i, "apps"));
  const mappedEnt = entertainment.map(i => formatEntry(i, "entertainment"));
  const mappedWatch = watchEntertainment.map(i => formatEntry(i, "watch_entertainment"));

  const payload = {
    updatedAt: new Date().toISOString(),
    apps: mappedApps,
    entertainment: mappedEnt,
    watch_entertainment: mappedWatch
  };

  await pushFileToGithub("data/catalog.json", JSON.stringify(payload, null, 2), "Update static catalog index");

  // Build sitemap.xml with homepage + all static product/watch/download pages
  const host = ["rageruntime", "github", "io"].join(".");
  const baseUrl = `https://${host}`;
  const today = new Date().toISOString().split("T")[0];

    const staticPages = [
    { loc: `${baseUrl}/`, priority: "1.0" },
    { loc: `${baseUrl}/rage-download.html`, priority: "0.8" },
    { loc: `${baseUrl}/ledgerOS-rage.html`, priority: "0.7" },
    { loc: `${baseUrl}/about-us.html`, priority: "0.6" },
    { loc: `${baseUrl}/contact.html`, priority: "0.5" },
    { loc: `${baseUrl}/privacy-policy.html`, priority: "0.4" },
    { loc: `${baseUrl}/terms.html`, priority: "0.4" }
  ];

  const allProductPages = [...mappedApps, ...mappedEnt, ...mappedWatch].map(entry => ({
    loc: `${baseUrl}/${entry.staticUrl}`,
    priority: "0.8"
  }));

  const urlsXml = [...staticPages, ...allProductPages]
    .map(u => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${u.priority}</priority>\n  </url>`)
    .join("\n");

  const schemaNs = ["www", "sitemaps", "org"].join(".");
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://${schemaNs}/schemas/sitemap/0.9">\n${urlsXml}\n</urlset>`;

  await pushFileToGithub("sitemap.xml", sitemapXml, `Update sitemap.xml (${allProductPages.length} pages)`);
}


