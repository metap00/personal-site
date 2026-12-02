// Small progressive enhancements. The page reads and works without this file.
(function () {
  "use strict";
  var root = document.documentElement;

  // 1. Email: assembled at runtime so the address is not in the page source as plain text.
  var mailLinks = document.querySelectorAll("a[data-mail-user]");
  for (var i = 0; i < mailLinks.length; i++) {
    var a = mailLinks[i];
    var addr = a.getAttribute("data-mail-user") + "@" + a.getAttribute("data-mail-domain");
    a.setAttribute("href", "mailto:" + addr);
    if (a.hasAttribute("data-mail-text")) {
      a.textContent = addr;
    }
  }

  // 2. Theme toggle. No saved choice means "follow the system".
  var PAPER = { light: "#f7fbfc", dark: "#021019" }; // the page color of each theme, for the browser's own bars
  var toggle = document.querySelector(".theme-toggle");
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  var canSwitch = !!(window.CSS && CSS.supports && CSS.supports("color", "light-dark(#000, #fff)"));

  function systemTheme() {
    return darkQuery.matches ? "dark" : "light";
  }
  function currentTheme() {
    return root.getAttribute("data-theme") || systemTheme();
  }
  function store(value) {
    try {
      if (value) {
        localStorage.setItem("theme", value);
      } else {
        localStorage.removeItem("theme");
      }
    } catch (e) {
      // Storage is blocked: the choice lasts for this page view only.
    }
  }
  function sync() {
    var forced = root.getAttribute("data-theme");
    toggle.setAttribute("aria-label", currentTheme() === "dark" ? "Switch to light theme" : "Switch to dark theme");
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var j = 0; j < metas.length; j++) {
      var own = metas[j].media.indexOf("dark") !== -1 ? "dark" : "light";
      metas[j].setAttribute("content", PAPER[forced || own]);
    }
  }
  function apply(next) {
    if (next === systemTheme()) {
      root.removeAttribute("data-theme");
      store(null);
    } else {
      root.setAttribute("data-theme", next);
      store(next);
    }
    sync();
  }
  function switchTheme() {
    var next = currentTheme() === "dark" ? "light" : "dark";
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.classList.add("theme-switching");
    var done = function () {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          root.classList.remove("theme-switching");
        });
      });
    };
    if (document.startViewTransition && !reduce) {
      // Where the change spreads from, and how far it has to reach.
      var box = toggle.getBoundingClientRect();
      var cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      root.style.setProperty("--spread-x", cx + "px");
      root.style.setProperty("--spread-y", cy + "px");
      root.style.setProperty("--spread-r", Math.ceil(Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy))) + "px");
      document.startViewTransition(function () {
        apply(next);
      }).finished.then(done, done);
    } else {
      apply(next);
      void root.offsetHeight;
      done();
    }
  }

  if (toggle && canSwitch) {
    toggle.hidden = false;
    toggle.addEventListener("click", switchTheme);
    darkQuery.addEventListener("change", function () {
      if (root.getAttribute("data-theme") === systemTheme()) {
        root.removeAttribute("data-theme");
        store(null);
      }
      sync();
    });
    sync();
  }

  // 3. Figures draw themselves once, the first time they scroll into view.
  var figures = document.querySelectorAll(".reveal");
  if (figures.length && window.IntersectionObserver && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("anim");
    var seen = new IntersectionObserver(function (entries) {
      for (var n = 0; n < entries.length; n++) {
        if (entries[n].isIntersecting) {
          entries[n].target.classList.add("is-in");
          seen.unobserve(entries[n].target);
        }
      }
    }, { threshold: 0.45 });
    for (var f = 0; f < figures.length; f++) seen.observe(figures[f]);
  }

  // 4. More motion below the route (root class "more"): section rules draw in once,
  // and the navigation shows which section is on screen.
  var bands = document.querySelectorAll(".band");
  if (root.classList.contains("more") && bands.length && window.IntersectionObserver) {
    if (root.classList.contains("anim")) {
      var ruled = new IntersectionObserver(function (entries) {
        for (var n = 0; n < entries.length; n++) {
          if (entries[n].isIntersecting) {
            entries[n].target.classList.add("is-in");
            ruled.unobserve(entries[n].target);
          }
        }
      }, { rootMargin: "0px 0px -8% 0px" });
      for (var b = 0; b < bands.length; b++) ruled.observe(bands[b]);
    }
    // Sections without their own link count towards the one before them.
    var OWNER = { education: "experience", labs: "skills" };
    var onScreen = {};
    var spy = new IntersectionObserver(function (entries) {
      var n, current = null;
      for (n = 0; n < entries.length; n++) onScreen[entries[n].target.id] = entries[n].isIntersecting;
      for (n = 0; n < bands.length; n++) if (onScreen[bands[n].id]) current = OWNER[bands[n].id] || bands[n].id;
      var links = document.querySelectorAll(".masthead nav a");
      for (n = 0; n < links.length; n++) {
        if (links[n].getAttribute("href") === "#" + current) links[n].setAttribute("aria-current", "location");
        else links[n].removeAttribute("aria-current");
      }
    }, { rootMargin: "-38% 0px -58% 0px" });
    for (var s = 0; s < bands.length; s++) spy.observe(bands[s]);
  }

  // 5. Print: open the "More detail" sections on paper, then put them back.
  var openedForPrint = [];
  window.addEventListener("beforeprint", function () {
    var closed = document.querySelectorAll("details:not([open])");
    for (var k = 0; k < closed.length; k++) {
      closed[k].open = true;
      openedForPrint.push(closed[k]);
    }
  });
  window.addEventListener("afterprint", function () {
    while (openedForPrint.length) {
      openedForPrint.pop().open = false;
    }
  });
})();
