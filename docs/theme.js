// Pre-paint setup: saved theme + progressive JS class, zero layout shift.
(function () {
  var r = document.documentElement;
  r.classList.add("js");
  try {
    var saved = localStorage.getItem("mp-theme");
    if (saved === "light" || saved === "dark") r.setAttribute("data-theme", saved);
  } catch (e) {}
})();
