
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
  const bg = item.detailsBackground || item.backgroundUrl || (item.screenshots && item.screenshots[0]) || cover;
  const desc = item.description || "Explore full details, previews, and download options on RAGE.";
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const shots = Array.isArray(item.screenshots) ? item.screenshots.filter(Boolean) : [];
  const rawVideos = [item.trailerUrl, ...(Array.isArray(item.videos) ? item.videos : [])].filter(Boolean);
  const mediaList = rawVideos.map(normalizeVideo).filter(Boolean);
  const primaryUrl = item.apk || item.downloadUrl || "#";
  const mirrors = Array.isArray(item.downloadLinks) ? item.downloadLinks.filter(Boolean) : [];

  const actionBtnHtml = isWatch
    ? `<button type="button" class="details-download" onclick="openWatchPrompt('${escapeHtml(primaryUrl)}', '${escapeHtml(title)}')"><i class="fa-solid fa-play"></i> Play</button>`
    : (primaryUrl && primaryUrl !== "#"
        ? `<a class="details-download" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-download"></i> Download</a>`
        : "");

  const mirrorsHtml = mirrors.map((m, i) => {
    const label = (typeof m === "object" ? m.label : "") || (isWatch ? `Play Server ${i + 1}` : `Mirror ${i + 1}`);
    const url = typeof m === "object" ? m.url : m;
    if (!url) return "";
    return isWatch
      ? `<button type="button" class="details-download-mirror" onclick="openWatchPrompt('${escapeHtml(url)}', '${escapeHtml(title)}')"><i class="fa-solid fa-play"></i> ${escapeHtml(label)}</button>`
      : `<a class="details-download-mirror" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-download"></i> ${escapeHtml(label)}</a>`;
  }).join("");

  const downloadsBoxHtml = `
    <div id="feDownloadsContainer">
      <div class="ae-product-hero-action">
        ${actionBtnHtml}
        ${mirrorsHtml ? `<div class="details-download-mirrors">${mirrorsHtml}</div>` : ""}
        ${item.homepage ? `<a class="details-official-link" href="${escapeHtml(item.homepage)}" target="_blank" rel="noopener noreferrer"><i class="fa-solid fa-arrow-up-right-from-square"></i> Official Website</a>` : ""}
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

  const specsContent = isEnt ? item.whatsNew : (item.whatsNew || item.storyline);
  const fontsHost = ["fonts", "googleapis", "com"].join(".");
  const gstaticHost = ["fonts", "gstatic", "com"].join(".");
  const cdnHost = ["cdnjs", "cloudflare", "com"].join(".");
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
    <div class="fe-mm-main-col">
      <section class="ae-product-hero">
        <div class="fe-ag-poster-col">
          <img class="details-icon" src="${escapeHtml(cover)}" alt="${escapeHtml(title)}" onerror="this.src='../logo.png'">
          <button type="button" class="fe-ag-trailer-jump" onclick="document.getElementById('feProductMediaSection').scrollIntoView({behavior:'smooth'})"><i class="fa-solid fa-play"></i><span>Watch preview</span></button>
          ${!isEnt ? downloadsBoxHtml : ""}
        </div>
        <div class="ae-product-hero-copy">
          <div class="product-breadcrumb"><span>RAGE STORE</span><i class="fa-solid fa-chevron-right"></i><strong>${isEnt ? "ENTERTAINMENT" : "PRODUCT DETAILS"}</strong></div>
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
      ${specsContent ? `
      <div class="fe-mm-widget ${isEnt ? "fe-mm-storyline-widget" : "fe-mm-specs-widget"}">
        <h4 class="fe-mm-widget-title"><i class="fa-solid ${isEnt ? "fa-book-open" : "fa-microchip"}"></i> ${isEnt ? "Additional Notes" : "System Requirements"}</h4>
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
    </aside>
  </main>
  <footer class="ae-product-footer"><span>RAGE Store · Discover your next favourite.</span><span>Publisher details and download availability may change.</span></footer>
</div>
<div class="fe-got-backdrop" id="feGotModal" onclick="if(event.target===this)this.classList.remove('open')">
  <div class="fe-got-modal">
    <button type="button" class="fe-got-close" onclick="document.getElementById('feGotModal').classList.remove('open')"><i class="fa-solid fa-xmark"></i></button>
    <h2 style="margin:0 0 10px;">Launch in RAGE?</h2>
    <p style="margin:0;color:#a8b9ce;">Streaming <strong id="feGotName" style="color:#fff;">this title</strong> requires the RAGE PC App.</p>
    <div class="fe-got-actions">
      <a href="#" id="feGotYes" class="fe-got-choice yes"><strong>Yes, Open RAGE</strong><span style="font-size:11px;color:#8fa2b8;">Launch installed PC app</span></a>
      <a href="../rage-download.html" class="fe-got-choice no"><strong>No, Download Client</strong><span style="font-size:11px;color:#8fa2b8;">Get RAGE for Windows PC</span></a>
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
<\/script>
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


