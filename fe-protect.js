(function () {
  // 1. Inject CSS to stop text selection & dragging on media/buttons/links
  const style = document.createElement("style");
  style.textContent = `
    img, video, a, button, .app-card, .fe-ent-card, .fe-marquee-card {
      -webkit-user-select: none;
      user-select: none;
      -webkit-user-drag: none;
    }
  `;
  document.head.appendChild(style);

  // 2. Disable native download controls on all <video> tags
  function protectVideos() {
    document.querySelectorAll("video").forEach((v) => {
      v.setAttribute("controlsList", "nodownload");
      v.setAttribute("disablePictureInPicture", "");
    });
  }
  protectVideos();
  new MutationObserver(protectVideos).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  // 3. Block Right-Click (except inside text inputs and textareas so you can paste links)
  document.addEventListener("contextmenu", function (e) {
    if (e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA") {
      e.preventDefault();
    }
  });

  // 4. Block Dragging
  document.addEventListener("dragstart", function (e) {
    e.preventDefault();
  });

  // 5. Block DevTools, View Source, and Save Page Shortcuts
  document.addEventListener("keydown", function (e) {
    const key = e.key.toLowerCase();
    const ctrlOrCmd = e.ctrlKey || e.metaKey;

    if (
      e.key === "F12" ||
      (ctrlOrCmd && e.shiftKey && ["i", "j", "c"].includes(key)) ||
      (ctrlOrCmd && ["u", "s"].includes(key))
    ) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
  });

  // 6. Docked, Detached & Pre-Opened DevTools Blocker
  function lockPage() {
    if (!document.body || document.body.dataset.feLocked === "1") return;
    document.body.dataset.feLocked = "1";
    document.body.innerHTML =
      '<div style="display:grid;place-items:center;height:100vh;background:#080c14;color:#6ce7dc;font-family:sans-serif;text-align:center;padding:20px;">' +
      '<div><h2 style="margin:0 0 8px;">Inspection Disabled</h2>' +
      '<p style="color:#8f98a0;margin:0;">Please close Developer Tools and refresh the page to continue browsing FistEngine.</p></div></div>';
  }

  const trap = new Image();
  Object.defineProperty(trap, "id", {
    get: function () {
      lockPage();
      return "";
    },
  });

  setInterval(function () {
    const threshold = 170;
    const widthDiff = window.outerWidth - window.innerWidth > threshold;
    const heightDiff = window.outerHeight - window.innerHeight > threshold;
    if (widthDiff || heightDiff) {
      lockPage();
      return;
    }

    console.log("%c", trap);
    console.clear();

    const start = performance.now();
    debugger;
    if (performance.now() - start > 100) {
      lockPage();
    }
  }, 1000);
})();

/* ============================================================================
   AUTO-MASK HREFS TO HIDE BROWSER BOTTOM-LEFT URL PREVIEW
============================================================================ */
(function maskAllPreviewLinks() {
  const TARGET_SELECTOR = [
    ".details-download",
    ".details-download-mirror",
    ".details-official-link",
    ".fe-rel-card",
    ".fe-mm-sr-item",
    ".fe-steam-dd-row",
    ".link-get",
    ".link-back"
  ].join(",");

  function stripHref(el) {
    if (!el || el.tagName !== "A" || !el.hasAttribute("href")) return;
    const rawHref = el.getAttribute("href");
    if (!rawHref || rawHref === "#") return;
    el.dataset.feUrl = rawHref;
    if (el.getAttribute("target") === "_blank") el.dataset.feBlank = "1";
    el.removeAttribute("href");
    el.style.cursor = "pointer";
  }

  function scanLinks(root = document) {
    root.querySelectorAll(TARGET_SELECTOR).forEach(stripHref);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => scanLinks());
  } else {
    scanLinks();
  }

  const obs = new MutationObserver(mutations => {
    mutations.forEach(m => {
      m.addedNodes.forEach(node => {
        if (node.nodeType === 1) {
          if (node.matches && node.matches(TARGET_SELECTOR)) stripHref(node);
          scanLinks(node);
        }
      });
    });
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener("click", e => {
    const el = e.target.closest("[data-fe-url]");
    if (!el) return;
    e.preventDefault();
    const dest = el.dataset.feUrl;
    if (!dest) return;
    if (dest.startsWith("javascript:")) {
      if (dest.includes("history.back")) history.back();
      return;
    }
    if (el.dataset.feBlank === "1") {
      window.open(dest, "_blank", "noopener,noreferrer");
    } else {
      window.location.href = dest;
    }
  });
})();

