(function () {
  function createFilePicker({
    dropZone,
    input,
    fileListEl,
    acceptExtensions = [],
    acceptMimePrefixes = [],
    multiple = false,
    maxFileSizeBytes = 250 * 1024 * 1024,
    allowReorder = false,
    onChange
  }) {
    let files = [];

    function isValidFile(file) {
      const name = (file.name || "").toLowerCase();
      const type = (file.type || "").toLowerCase();
      const extOk = acceptExtensions.length === 0 || acceptExtensions.some((ext) => name.endsWith(ext));
      const mimeOk = acceptMimePrefixes.length === 0 || acceptMimePrefixes.some((p) => type.startsWith(p) || type === p);
      if (!extOk && !mimeOk) {
        return `Unsupported file type: ${file.name}`;
      }
      if (maxFileSizeBytes && file.size > maxFileSizeBytes) {
        return `File too large (${window.FilenestCore.formatBytes(file.size)}): ${file.name}`;
      }
      return null;
    }

    function addFiles(incoming) {
      const list = Array.from(incoming || []);
      if (!list.length) return;
      const valid = [];
      for (const f of list) {
        const err = isValidFile(f);
        if (err) {
          window.FilenestCore.toast(err, "error");
        } else {
          valid.push(f);
        }
      }
      if (!valid.length) return;
      files = multiple ? [...files, ...valid] : [valid[0]];
      render();
      if (onChange) onChange(files);
    }

    function moveFile(from, to) {
      if (to < 0 || to >= files.length) return;
      const [item] = files.splice(from, 1);
      files.splice(to, 0, item);
      render();
      if (onChange) onChange(files);
    }

    function removeFile(index) {
      files.splice(index, 1);
      render();
      if (onChange) onChange(files);
    }

    function render() {
      if (!fileListEl) return;
      fileListEl.innerHTML = "";
      files.forEach((file, index) => {
        const item = document.createElement("div");
        item.className = "file-item";

        const isImage = (file.type || "").startsWith("image/");
        if (isImage) {
          const thumb = document.createElement("img");
          thumb.className = "file-thumb";
          thumb.alt = "";
          const objUrl = URL.createObjectURL(file);
          thumb.src = objUrl;
          thumb.onload = () => URL.revokeObjectURL(objUrl);
          item.appendChild(thumb);
        } else {
          const icon = document.createElement("span");
          icon.className = "material-symbols-rounded";
          icon.setAttribute("aria-hidden", "true");
          icon.textContent = "picture_as_pdf";
          item.appendChild(icon);
        }

        const meta = document.createElement("span");
        meta.className = "file-meta";
        meta.innerHTML = `<strong>${window.FilenestCore.escapeHtml(file.name)}</strong><small>${window.FilenestCore.formatBytes(file.size)} &bull; ${window.FilenestCore.escapeHtml(file.type || "Document")}</small>`;
        item.appendChild(meta);

        const controls = document.createElement("div");
        controls.className = "file-controls";

        if (allowReorder && files.length > 1) {
          const up = document.createElement("button");
          up.type = "button";
          up.className = "remove-file material-symbols-rounded";
          up.title = "Move up";
          up.textContent = "arrow_upward";
          up.disabled = index === 0;
          up.addEventListener("click", () => moveFile(index, index - 1));
          controls.appendChild(up);

          const down = document.createElement("button");
          down.type = "button";
          down.className = "remove-file material-symbols-rounded";
          down.title = "Move down";
          down.textContent = "arrow_downward";
          down.disabled = index === files.length - 1;
          down.addEventListener("click", () => moveFile(index, index + 1));
          controls.appendChild(down);
        }

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-file material-symbols-rounded";
        remove.title = "Remove file";
        remove.setAttribute("aria-label", `Remove ${file.name}`);
        remove.textContent = "close";
        remove.addEventListener("click", () => removeFile(index));
        controls.appendChild(remove);

        item.appendChild(controls);
        fileListEl.appendChild(item);
      });
    }

    if (input) {
      input.addEventListener("change", () => {
        addFiles(input.files);
        input.value = "";
      });
    }

    if (dropZone) {
      ["dragenter", "dragover"].forEach((evt) => {
        dropZone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropZone.classList.add("drag-over");
        });
      });
      ["dragleave", "drop"].forEach((evt) => {
        dropZone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropZone.classList.remove("drag-over");
        });
      });
      dropZone.addEventListener("drop", (e) => {
        if (e.dataTransfer && e.dataTransfer.files) {
          addFiles(e.dataTransfer.files);
        }
      });
    }

    return {
      getFiles: () => [...files],
      clear: () => {
        files = [];
        render();
        if (onChange) onChange(files);
      }
    };
  }

  window.FilenestFileDrop = { createFilePicker };
})();
