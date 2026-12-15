(function () {
  function parsePageFormula(formula, maxPages) {
    const selected = new Set();
    const parts = String(formula || "").split(",").map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (/^\d+$/.test(part)) {
        const n = Number(part);
        if (n >= 1 && n <= maxPages) selected.add(n - 1);
      } else if (/^(\d+)\s*-\s*(\d+)$/.test(part)) {
        const [, aStr, bStr] = part.match(/^(\d+)\s*-\s*(\d+)$/);
        const start = Math.max(1, Math.min(Number(aStr), Number(bStr)));
        const end = Math.min(maxPages, Math.max(Number(aStr), Number(bStr)));
        for (let i = start; i <= end; i += 1) selected.add(i - 1);
      }
    }
    return selected;
  }

  async function loadPdfWithPrompt(file) {
    const pdfjsLib = await window.FilenestCore.requirePdfJs();
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    let password = "";
    while (true) {
      try {
        const doc = await pdfjsLib.getDocument({ data: rawBytes.slice(), password: password || undefined }).promise;
        return { doc, bytes: rawBytes, password };
      } catch (err) {
        if (err && err.name === "PasswordException") {
          const entered = await window.FilenestCore.promptPassword(
            "Encrypted PDF",
            password ? "Incorrect password. Please try again." : "This PDF is password protected. Enter its password to continue."
          );
          if (entered === null) throw new Error("Password entry cancelled.");
          password = entered;
        } else {
          throw err;
        }
      }
    }
  }

  async function renderThumbnails({ doc, container, mode = "select", onChange }) {
    container.innerHTML = "";
    const pages = [];
    for (let i = 1; i <= doc.numPages; i += 1) {
      pages.push({ pageIndex: i - 1, selected: mode === "trim" });
    }

    let dragIndex = null;
    let tapMoveIndex = null;

    function sync() {
      if (onChange) onChange(pages);
    }

    function movePage(fromIdx, toIdx) {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= pages.length || toIdx >= pages.length) return;
      const [moved] = pages.splice(fromIdx, 1);
      pages.splice(toIdx, 0, moved);
      tapMoveIndex = null;
      renderGrid();
      sync();
    }

    function renderGrid() {
      container.innerHTML = "";
      pages.forEach((item, idx) => {
        const card = document.createElement("div");
        const isRearrange = mode === "rearrange";
        const isTapActive = isRearrange && tapMoveIndex === idx;
        card.className = [
          "page-card",
          !isRearrange && item.selected ? "is-selected" : "",
          !isRearrange && !item.selected ? "is-unselected" : "",
          isTapActive ? "is-move-source" : ""
        ].filter(Boolean).join(" ");
        card.draggable = isRearrange;
        card.setAttribute("role", isRearrange ? "listitem" : "checkbox");
        if (!isRearrange) {
          card.setAttribute("aria-checked", item.selected ? "true" : "false");
        }

        // Top badge row (clear selected/unselected or position indicator)
        const badgeRow = document.createElement("div");
        badgeRow.className = "page-card-badges";
        if (isRearrange) {
          badgeRow.innerHTML = `
            <span class="page-pos-badge">#${idx + 1}</span>
            <span class="page-status-pill ${isTapActive ? "active" : ""}">
              <span class="material-symbols-rounded" aria-hidden="true">${isTapActive ? "open_with" : "drag_indicator"}</span>
              ${isTapActive ? "Tap target" : "Drag / Tap"}
            </span>
          `;
        } else {
          badgeRow.innerHTML = `
            <span class="page-pos-badge">P.${item.pageIndex + 1}</span>
            <span class="page-status-pill ${item.selected ? "selected" : "unselected"}">
              <span class="material-symbols-rounded" aria-hidden="true">${item.selected ? "check_circle" : "radio_button_unchecked"}</span>
              ${item.selected ? "Selected" : "Unselected"}
            </span>
          `;
        }
        card.appendChild(badgeRow);

        if (isRearrange) {
          card.addEventListener("dragstart", (e) => {
            dragIndex = idx;
            tapMoveIndex = null;
            card.classList.add("is-dragging");
            if (e.dataTransfer) {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(idx));
            }
          });
          card.addEventListener("dragend", () => {
            dragIndex = null;
            card.classList.remove("is-dragging");
            container.querySelectorAll(".page-card.is-drag-over").forEach((el) => el.classList.remove("is-drag-over"));
          });
          card.addEventListener("dragenter", (e) => {
            e.preventDefault();
            if (dragIndex !== null && dragIndex !== idx) {
              card.classList.add("is-drag-over");
            }
          });
          card.addEventListener("dragleave", () => {
            card.classList.remove("is-drag-over");
          });
          card.addEventListener("dragover", (e) => {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
          });
          card.addEventListener("drop", (e) => {
            e.preventDefault();
            card.classList.remove("is-drag-over");
            if (dragIndex === null || dragIndex === idx) return;
            movePage(dragIndex, idx);
          });

          // Convenient tap-to-move: tap source card, then tap destination card
          card.addEventListener("click", () => {
            if (tapMoveIndex === null) {
              tapMoveIndex = idx;
              renderGrid();
            } else if (tapMoveIndex === idx) {
              tapMoveIndex = null;
              renderGrid();
            } else {
              movePage(tapMoveIndex, idx);
            }
          });
        } else {
          card.addEventListener("click", () => {
            item.selected = !item.selected;
            renderGrid();
            sync();
          });
        }

        const thumbWrap = document.createElement("div");
        thumbWrap.className = "page-thumb-wrap";
        if (item.canvas) {
          thumbWrap.appendChild(item.canvas);
        } else {
          thumbWrap.innerHTML = `<span style="font-size:12px;color:var(--muted);">Loading...</span>`;
        }
        card.appendChild(thumbWrap);

        const foot = document.createElement("div");
        foot.className = "page-card-foot";
        foot.innerHTML = `<span class="page-orig-label">${isRearrange ? `Original p.${item.pageIndex + 1}` : `Page ${item.pageIndex + 1}`}</span>`;
        if (isRearrange) {
          const actions = document.createElement("div");
          actions.className = "page-move-actions";

          const left = document.createElement("button");
          left.type = "button";
          left.className = "page-move-btn";
          left.title = "Move earlier";
          left.setAttribute("aria-label", `Move page ${item.pageIndex + 1} earlier`);
          left.innerHTML = `<span class="material-symbols-rounded">chevron_left</span>`;
          left.disabled = idx === 0;
          left.addEventListener("click", (e) => {
            e.stopPropagation();
            movePage(idx, idx - 1);
          });

          const right = document.createElement("button");
          right.type = "button";
          right.className = "page-move-btn";
          right.title = "Move later";
          right.setAttribute("aria-label", `Move page ${item.pageIndex + 1} later`);
          right.innerHTML = `<span class="material-symbols-rounded">chevron_right</span>`;
          right.disabled = idx === pages.length - 1;
          right.addEventListener("click", (e) => {
            e.stopPropagation();
            movePage(idx, idx + 1);
          });

          actions.appendChild(left);
          actions.appendChild(right);
          foot.appendChild(actions);
        }
        card.appendChild(foot);
        container.appendChild(card);
      });
    }

    renderGrid();

    for (let i = 0; i < pages.length; i += 1) {
      const page = await doc.getPage(pages[i].pageIndex + 1);
      const viewport = page.getViewport({ scale: 0.45 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      pages[i].canvas = canvas;
      const card = container.children[i];
      if (card) {
        const wrap = card.querySelector(".page-thumb-wrap");
        if (wrap) {
          wrap.innerHTML = "";
          wrap.appendChild(canvas);
        }
      }
    }

    return {
      getPages: () => pages,
      setSelectedIndices: (set) => {
        pages.forEach((p) => {
          p.selected = set.has(p.pageIndex);
        });
        renderGrid();
        sync();
      }
    };
  }

  window.FilenestPdfOrganizer = {
    parsePageFormula,
    loadPdfWithPrompt,
    renderThumbnails
  };
})();
