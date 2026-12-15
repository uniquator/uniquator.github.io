(function () {
  const storageKey = "filenestTheme";
  const root = document.documentElement;
  const mediaQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function readSavedMode() {
    try {
      return localStorage.getItem(storageKey) || "system";
    } catch {
      return root.dataset.themeModeMemory || "system";
    }
  }

  function saveMode(mode) {
    try {
      localStorage.setItem(storageKey, mode);
    } catch {
      root.dataset.themeModeMemory = mode;
    }
  }

  function resolveEffectiveTheme(mode) {
    if (mode === "dark" || mode === "light") return mode;
    return mediaQuery && mediaQuery.matches ? "dark" : "light";
  }

  function applyMode(mode) {
    const normalized = mode === "dark" || mode === "light" ? mode : "system";
    saveMode(normalized);
    const effective = resolveEffectiveTheme(normalized);
    root.dataset.theme = effective;
    root.dataset.themeMode = normalized;
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      const icon = button.querySelector(".material-symbols-rounded");
      if (icon) icon.textContent = effective === "dark" ? "light_mode" : "dark_mode";
      button.setAttribute("aria-label", effective === "dark" ? "Switch to light mode" : "Switch to dark mode");
      button.setAttribute("title", effective === "dark" ? "Switch to light mode" : "Switch to dark mode");
    });
  }

  applyMode(readSavedMode());

  if (mediaQuery) {
    mediaQuery.addEventListener("change", () => {
      if (readSavedMode() === "system") {
        applyMode("system");
      }
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === storageKey) {
      applyMode(readSavedMode());
    }
  });

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-theme-toggle]");
    if (button) {
      event.preventDefault();
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      applyMode(next);
    }
  });

  window.FilenestTheme = {
    getMode: readSavedMode,
    setMode: applyMode,
    getEffectiveTheme: () => root.dataset.theme || "light"
  };
})();
