(function () {
  const libCache = {};

  function getBasePath() {
    return (document.documentElement.dataset.basePath || ".").replace(/\/+$/, "");
  }

  function url(path) {
    const base = getBasePath();
    const clean = path.replace(/^\/+/, "");
    return base === "." ? clean : `${base}/${clean}`;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function toast(message, type = "info") {
    let stack = document.getElementById("fnToastStack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "fnToastStack";
      stack.className = "fn-toast-stack";
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }
    const item = document.createElement("div");
    item.className = `fn-toast fn-toast-${type}`;
    item.textContent = message;
    stack.appendChild(item);
    setTimeout(() => {
      item.classList.add("fn-toast-hide");
      setTimeout(() => item.remove(), 250);
    }, 4200);
  }

  function loadScript(source) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${source}"]`);
      if (existing) {
        if (existing.dataset.loaded === "true") {
          resolve();
          return;
        }
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = source;
      script.async = true;
      script.onload = () => {
        script.dataset.loaded = "true";
        resolve();
      };
      script.onerror = () => reject(new Error(`Failed to load ${source}`));
      document.head.appendChild(script);
    });
  }

  async function loadLibrary(key, sources, readyCheck) {
    if (readyCheck()) return;
    if (!libCache[key]) {
      libCache[key] = (async () => {
        let lastErr;
        for (const src of sources) {
          try {
            await loadScript(src);
            if (readyCheck()) return;
          } catch (err) {
            lastErr = err;
          }
        }
        throw lastErr || new Error(`Could not load ${key}`);
      })();
    }
    await libCache[key];
    if (!readyCheck()) {
      delete libCache[key];
      throw new Error("Could not load required library. Check your internet connection.");
    }
  }

  async function requirePdfLib() {
    await loadLibrary("pdfLib", [
      url("libs/pdf-lib.min.js"),
      "https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js",
      "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js"
    ], () => window.PDFLib);
    return window.PDFLib;
  }

  async function requireCantooPdfLib() {
    await loadLibrary("cantooPdfLib", [
      "https://cdn.jsdelivr.net/npm/@cantoo/pdf-lib@2.5.3/dist/pdf-lib.min.js",
      "https://unpkg.com/@cantoo/pdf-lib@2.5.3/dist/pdf-lib.min.js"
    ], () => window.PDFLib && typeof window.PDFLib.PDFDocument?.prototype?.encrypt === "function");
    return window.PDFLib;
  }

  async function requirePdfJs() {
    await loadLibrary("pdfjs", [
      url("libs/pdf.min.js"),
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js"
    ], () => window.pdfjsLib);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    return window.pdfjsLib;
  }

  async function requireJsZip() {
    await loadLibrary("jszip", [
      "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
      "https://unpkg.com/jszip@3.10.1/dist/jszip.min.js"
    ], () => window.JSZip);
    return window.JSZip;
  }

  async function requireQRCode() {
    await loadLibrary("qrcode", [
      url("lib/qrcode.min.js"),
      "https://cdn.jsdelivr.net/npm/qrious@4.0.2/dist/qrious.min.js"
    ], () => window.QRious);
    return window.QRious;
  }

  async function requireJsQR() {
    await loadLibrary("jsqr", [
      "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js",
      "https://unpkg.com/jsqr@1.4.0/dist/jsQR.min.js"
    ], () => window.jsQR);
    return window.jsQR;
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) reject(new Error("Could not encode image."));
        else resolve(blob);
      }, type, quality);
    });
  }

  function triggerDownload(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
  }

  function promptPassword(title = "Password Required", message = "This PDF is encrypted. Enter its password to continue.") {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "fn-modal-backdrop";
      overlay.innerHTML = `
        <div class="fn-modal" role="dialog" aria-modal="true" aria-labelledby="fnPwdTitle">
          <h3 id="fnPwdTitle">${escapeHtml(title)}</h3>
          <p>${escapeHtml(message)}</p>
          <form class="fn-modal-form">
            <input type="password" class="fn-input" placeholder="Enter PDF password" autocomplete="off" required />
            <div class="fn-modal-actions">
              <button type="button" class="btn btn-secondary" data-cancel>Cancel</button>
              <button type="submit" class="btn btn-primary">Unlock</button>
            </div>
          </form>
        </div>
      `;
      document.body.appendChild(overlay);
      const input = overlay.querySelector("input");
      const form = overlay.querySelector("form");
      const cancelBtn = overlay.querySelector("[data-cancel]");
      setTimeout(() => input.focus(), 30);

      const cleanup = (val) => {
        overlay.remove();
        resolve(val);
      };
      cancelBtn.addEventListener("click", () => cleanup(null));
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) cleanup(null);
      });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        cleanup(input.value);
      });
    });
  }

  async function presentOutputs(outputs, options = {}) {
    const {
      toolName = "Filenest",
      container = document.getElementById("resultPanel"),
      metaEl = document.getElementById("resultMeta"),
      actionsEl = document.getElementById("resultActions"),
      autoSave = true
    } = options;

    if (!container || !actionsEl) return;
    actionsEl.innerHTML = "";
    container.hidden = false;

    const totalSize = outputs.reduce((sum, item) => sum + item.blob.size, 0);
    if (metaEl) {
      metaEl.textContent = outputs.length === 1
        ? `${outputs[0].name} (${formatBytes(outputs[0].blob.size)})`
        : `${outputs.length} files generated (${formatBytes(totalSize)} total)`;
    }

    let autoSavedCount = 0;
    let totalCleaned = 0;
    if (autoSave && window.FilenestStorage && window.FilenestStorage.isAutoSaveEnabled()) {
      for (const item of outputs) {
        try {
          const res = await window.FilenestStorage.saveFile({
            name: item.name,
            blob: item.blob,
            mimeType: item.blob.type,
            tool: toolName
          });
          autoSavedCount += 1;
          if (res.cleanup && res.cleanup.removedCount > 0) {
            totalCleaned += res.cleanup.removedCount;
          }
        } catch (err) {
          toast(`Could not auto-save ${item.name}: ${err.message}`, "error");
        }
      }
      if (totalCleaned > 0) {
        toast(`Cleaned up ${totalCleaned} older file(s) from My Files to stay within your storage budget.`, "info");
      } else if (autoSavedCount > 0) {
        toast(`Saved ${autoSavedCount} file(s) to My Files.`, "success");
      }
    }

    outputs.forEach((item) => {
      const row = document.createElement("div");
      row.className = "output-row";
      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn btn-primary";
      dlBtn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">download</span> Download ${escapeHtml(item.name)}`;
      dlBtn.addEventListener("click", () => triggerDownload(item.blob, item.name));
      row.appendChild(dlBtn);

      if (window.FilenestStorage && !window.FilenestStorage.isAutoSaveEnabled()) {
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn btn-secondary";
        saveBtn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">bookmark_add</span> Save to My Files`;
        saveBtn.addEventListener("click", async () => {
          try {
            saveBtn.disabled = true;
            const res = await window.FilenestStorage.saveFile({
              name: item.name,
              blob: item.blob,
              mimeType: item.blob.type,
              tool: toolName
            });
            saveBtn.textContent = "Saved";
            if (res.cleanup && res.cleanup.removedCount > 0) {
              toast(`Cleaned up ${res.cleanup.removedCount} older file(s) to make room.`, "info");
            } else {
              toast(`Saved ${item.name} to My Files.`, "success");
            }
          } catch (err) {
            saveBtn.disabled = false;
            toast(err.message, "error");
          }
        });
        row.appendChild(saveBtn);
      }

      actionsEl.appendChild(row);
    });

    if (outputs.length > 1) {
      const zipBtn = document.createElement("button");
      zipBtn.type = "button";
      zipBtn.className = "btn btn-secondary";
      zipBtn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">folder_zip</span> Download All as ZIP`;
      zipBtn.addEventListener("click", async () => {
        try {
          zipBtn.disabled = true;
          const JSZip = await requireJsZip();
          const zip = new JSZip();
          outputs.forEach((item) => zip.file(item.name, item.blob));
          const zipBlob = await zip.generateAsync({ type: "blob" });
          triggerDownload(zipBlob, `${toolName.toLowerCase().replace(/\s+/g, "-")}-outputs.zip`);
        } catch (err) {
          toast(err.message || "Failed to create ZIP archive.", "error");
        } finally {
          zipBtn.disabled = false;
        }
      });
      actionsEl.appendChild(zipBtn);
    }
  }

  function isDesktopDevice() {
    const ua = navigator.userAgent || "";
    const isMobileUa = /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const finePointer = window.matchMedia ? window.matchMedia("(pointer: fine)").matches : false;
    return !isMobileUa && (finePointer || (navigator.maxTouchPoints || 0) === 0);
  }

  function openCompassDesktopModal() {
    if (document.getElementById("fnCompassModal")) return;
    const overlay = document.createElement("div");
    overlay.id = "fnCompassModal";
    overlay.className = "fn-modal-backdrop";
    overlay.innerHTML = `
      <div class="fn-modal" role="dialog" aria-modal="true" aria-labelledby="fnCompassTitle">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="fn-tool-badge" style="background:#FF9800;width:44px;height:44px;">
            <span class="material-symbols-rounded" aria-hidden="true">explore</span>
          </span>
          <div>
            <h3 id="fnCompassTitle">Compass Unavailable on Desktop</h3>
            <p>Magnetometer Sensor Required</p>
          </div>
        </div>
        <p>Compass requires a hardware magnetometer sensor and only works on mobile devices. Open Filenest on your phone or use the Filenest Android app.</p>
        <div class="fn-modal-actions">
          <button type="button" class="btn btn-secondary" data-close>Close</button>
          <a class="btn btn-primary" href="${escapeHtml(url("android/download.html"))}">
            <span class="material-symbols-rounded" aria-hidden="true">download</span>
            Download Android App
          </a>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector("[data-close]").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
  }

  function openScannerAndroidModal() {
    if (document.getElementById("fnScanModal")) return;
    const overlay = document.createElement("div");
    overlay.id = "fnScanModal";
    overlay.className = "fn-modal-backdrop";
    overlay.innerHTML = `
      <div class="fn-modal" role="dialog" aria-modal="true" aria-labelledby="fnScanTitle">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="fn-tool-badge" style="background:#111111;width:44px;height:44px;">
            <span class="material-symbols-rounded" aria-hidden="true">document_scanner</span>
          </span>
          <div>
            <h3 id="fnScanTitle">Document Scanner</h3>
            <p>Android App Feature</p>
          </div>
        </div>
        <p>Document scanning is only available in the Filenest Android app. Download the Android APK to use the built-in scanner.</p>
        <div class="fn-modal-actions">
          <button type="button" class="btn btn-secondary" data-close>Close</button>
          <a class="btn btn-primary" href="${escapeHtml(url("android/download.html"))}">
            <span class="material-symbols-rounded" aria-hidden="true">download</span>
            Download Android App
          </a>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector("[data-close]").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
  }

  const GITHUB_ICON_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2z"/></svg>`;

  function openGithubRepoModal() {
    if (document.getElementById("fnGithubModal")) return;
    const repos = [
      {
        name: "Filenest Android",
        url: "https://github.com/uniquator/filenest-android"
      },
      {
        name: "Filenest Web",
        url: "https://github.com/uniquator/filenest"
      }
    ];

    const overlay = document.createElement("div");
    overlay.id = "fnGithubModal";
    overlay.className = "fn-modal-backdrop";
    overlay.innerHTML = `
      <div class="fn-modal" role="dialog" aria-modal="true" aria-labelledby="fnGithubTitle">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="fn-tool-badge" style="background:#111111;color:#ffffff;width:44px;height:44px;">
            ${GITHUB_ICON_SVG}
          </span>
          <div>
            <h3 id="fnGithubTitle">GitHub Repositories</h3>
            <p>Which repository do you want to visit?</p>
          </div>
        </div>
        <div class="fn-github-repo-list">
          ${repos.map((repo) => `
            <a class="fn-github-repo-option" href="${escapeHtml(repo.url)}" target="_blank" rel="noopener noreferrer">
              <span class="fn-github-repo-meta">
                <span class="fn-github-repo-name">${escapeHtml(repo.name)}</span>
                <span class="fn-github-repo-url">${escapeHtml(repo.url)}</span>
              </span>
              <span class="material-symbols-rounded" aria-hidden="true">open_in_new</span>
            </a>
          `).join("")}
        </div>
        <div class="fn-modal-actions">
          <button type="button" class="btn btn-secondary" data-close>Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const onKeyDown = (e) => {
      if (e.key === "Escape") close();
    };
    const close = () => {
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
    };

    document.addEventListener("keydown", onKeyDown);
    overlay.querySelector("[data-close]").addEventListener("click", close);
    overlay.querySelectorAll(".fn-github-repo-option").forEach((link) => {
      link.addEventListener("click", close);
    });
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
  }

  function createGithubButton() {
    const githubBtn = document.createElement("button");
    githubBtn.type = "button";
    githubBtn.className = "icon-link fn-github-btn";
    githubBtn.title = "GitHub Repositories";
    githubBtn.setAttribute("aria-label", "GitHub Repositories");
    githubBtn.innerHTML = GITHUB_ICON_SVG;
    githubBtn.addEventListener("click", openGithubRepoModal);
    return githubBtn;
  }

  function initMobileHamburger() {
    const header = document.querySelector(".app-shell, .topbar");
    if (!header || header.querySelector(".fn-hamburger-btn")) return;

    const actions = header.querySelector(".app-actions, .topnav");
    if (!actions) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "icon-link fn-hamburger-btn";
    btn.setAttribute("aria-label", "Open navigation menu");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">menu</span>`;

    if (header.classList.contains("topbar")) {
      const themeToggle = header.querySelector(".theme-toggle");
      if (themeToggle && !header.querySelector(".fn-topbar-desktop-actions")) {
        const desktopActions = document.createElement("div");
        desktopActions.className = "fn-topbar-desktop-actions";
        themeToggle.parentNode.insertBefore(desktopActions, themeToggle);
        desktopActions.appendChild(createGithubButton());
        desktopActions.appendChild(themeToggle);
      }

      const mobileQuick = document.createElement("div");
      mobileQuick.className = "fn-topbar-mobile-actions";
      mobileQuick.innerHTML = `
        <a class="icon-link" href="${escapeHtml(url("tools/qr-scanner.html"))}" title="Scan QR" aria-label="Scan QR"><span class="material-symbols-rounded" aria-hidden="true">qr_code_scanner</span></a>
        <a class="icon-link" href="${escapeHtml(url("my-files.html"))}" title="My Files" aria-label="My Files"><span class="material-symbols-rounded" aria-hidden="true">folder</span></a>
        <a class="icon-link" href="${escapeHtml(url("android/download.html"))}" title="Download Android App" aria-label="Download Android App"><span class="material-symbols-rounded" aria-hidden="true">download</span></a>
      `;
      mobileQuick.appendChild(createGithubButton());
      mobileQuick.appendChild(btn);
      header.appendChild(mobileQuick);
    } else {
      // Ensure QR Scanner, My Files, and Download App are present in .app-actions on all pages
      if (!actions.querySelector('a[href*="qr-scanner.html"]')) {
        const qrLink = document.createElement("a");
        qrLink.className = "icon-link";
        qrLink.href = url("tools/qr-scanner.html");
        qrLink.title = "Scan QR";
        qrLink.setAttribute("aria-label", "Scan QR");
        qrLink.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">qr_code_scanner</span>`;
        actions.prepend(qrLink);
      }
      actions.appendChild(createGithubButton());
      actions.appendChild(btn);
    }

    const drawer = document.createElement("div");
    drawer.className = "fn-mobile-drawer";
    drawer.hidden = true;

    const navLinks = [
      { label: "Home / Landing", href: url("index.html"), icon: "home" },
      { label: "Workspace (All Tools)", href: url("home.html"), icon: "apps" },
      { label: "Settings", href: url("settings.html"), icon: "settings" }
    ];

    drawer.innerHTML = `
      <div class="fn-mobile-sheet" role="dialog" aria-modal="true" aria-label="Navigation menu">
        <div class="fn-mobile-sheet-head">
          <strong>Filenest Menu</strong>
          <button type="button" class="icon-link" data-drawer-close aria-label="Close menu">
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
        <nav class="fn-mobile-nav-list">
          ${navLinks.map((item) => `
            <a class="fn-mobile-nav-item" href="${escapeHtml(item.href)}">
              <span class="material-symbols-rounded" aria-hidden="true">${item.icon}</span>
              <span>${escapeHtml(item.label)}</span>
            </a>
          `).join("")}
          <button type="button" class="fn-mobile-nav-item" data-theme-toggle>
            <span class="material-symbols-rounded" aria-hidden="true">dark_mode</span>
            <span>Toggle Dark / Light Mode</span>
          </button>
        </nav>
      </div>
    `;
    document.body.appendChild(drawer);

    const openDrawer = () => {
      drawer.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    };
    const closeDrawer = () => {
      drawer.hidden = true;
      btn.setAttribute("aria-expanded", "false");
    };

    btn.addEventListener("click", () => {
      if (drawer.hidden) openDrawer();
      else closeDrawer();
    });
    drawer.querySelector("[data-drawer-close]").addEventListener("click", closeDrawer);
    drawer.addEventListener("click", (e) => {
      if (e.target === drawer) closeDrawer();
    });
  }

  function initShell(options = {}) {
    const { showFab = true } = options;
    initMobileHamburger();

    if (showFab && !document.getElementById("fnFabStack")) {
      const stack = document.createElement("div");
      stack.id = "fnFabStack";
      stack.className = "fn-fab-stack";

      const scanBtn = document.createElement("button");
      scanBtn.type = "button";
      scanBtn.id = "fnScanFab";
      scanBtn.className = "fn-fab fn-fab-secondary";
      scanBtn.title = "Scan Document (Android App)";
      scanBtn.setAttribute("aria-label", "Scan Document");
      scanBtn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">document_scanner</span><span>Scan</span>`;
      scanBtn.addEventListener("click", openScannerAndroidModal);

      const dlBtn = document.createElement("a");
      dlBtn.id = "fnDownloadFab";
      dlBtn.className = "fn-fab";
      dlBtn.href = url("android/download.html");
      dlBtn.title = "Download Filenest Android App";
      dlBtn.setAttribute("aria-label", "Download Filenest Android App");
      dlBtn.innerHTML = `<span class="material-symbols-rounded" aria-hidden="true">download</span><span>Download App</span>`;

      stack.appendChild(scanBtn);
      stack.appendChild(dlBtn);
      document.body.appendChild(stack);

      const footer = document.querySelector("footer");
      if (footer) {
        const setFabHidden = (hidden) => {
          stack.classList.toggle("fn-fab-stack-hidden", hidden);
          stack.setAttribute("aria-hidden", hidden ? "true" : "false");
        };

        if ("IntersectionObserver" in window) {
          const observer = new IntersectionObserver((entries) => {
            setFabHidden(entries.some((entry) => entry.isIntersecting));
          }, { threshold: 0.01 });
          observer.observe(footer);
        } else {
          const onScroll = () => {
            const rect = footer.getBoundingClientRect();
            setFabHidden(rect.top < window.innerHeight && rect.bottom > 0);
          };
          window.addEventListener("scroll", onScroll, { passive: true });
          window.addEventListener("resize", onScroll, { passive: true });
          onScroll();
        }
      }
    }
  }

  window.FilenestCore = {
    url,
    escapeHtml,
    formatBytes,
    toast,
    requirePdfLib,
    requireCantooPdfLib,
    requirePdfJs,
    requireJsZip,
    requireQRCode,
    requireJsQR,
    canvasToBlob,
    triggerDownload,
    promptPassword,
    presentOutputs,
    isDesktopDevice,
    openCompassDesktopModal,
    openGithubRepoModal,
    initShell
  };
})();
