// Runs before first paint, so the page never flashes the wrong theme or layout.
(function () {
  var root = document.documentElement;
  // Tells the stylesheet that the 3D route can run here, so its space is reserved from the start.
  if (window.WebGL2RenderingContext) root.classList.add("gl");
  // Switches on the small motion below the route: the course line under the header, the section
  // rules that draw in, the figures that tilt with the scroll. Without this line the page is calm.
  root.classList.add("more");
  // A saved theme choice wins. Without one the page follows the system setting through CSS alone.
  try {
    var saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  } catch (e) {
    // Storage is blocked: keep following the system setting.
  }
  // If the 3D scene has not started once the page has loaded, show the flat chart.
  window.addEventListener("load", function () {
    var stage = document.querySelector('.stage[data-scene="pending"]');
    if (stage) stage.setAttribute("data-scene", "static");
  });
})();
