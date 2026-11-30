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
  var PAPER = { light: "#f9fafc", dark: "#0b101e" };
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

  // 3. Print: open the "More detail" sections on paper, then put them back.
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
