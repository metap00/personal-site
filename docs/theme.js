// Runs before first paint. Applies a saved theme choice so the page never flashes the wrong one.
// Without a saved choice the page follows the system setting through CSS alone.
(function () {
  try {
    var saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") {
      document.documentElement.setAttribute("data-theme", saved);
    }
  } catch (e) {
    // Storage is blocked: keep following the system setting.
  }
})();
