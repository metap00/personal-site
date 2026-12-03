(function () {
  "use strict";
  var root = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // 1. Runtime email assembly + clipboard copy affordance
  var mailAddr = "";
  var mailLinks = document.querySelectorAll("a[data-mail-user]");
  for (var i = 0; i < mailLinks.length; i++) {
    var a = mailLinks[i];
    mailAddr = a.getAttribute("data-mail-user") + "@" + a.getAttribute("data-mail-domain");
    a.setAttribute("href", "mailto:" + mailAddr);
    if (a.hasAttribute("data-mail-text")) a.textContent = mailAddr;
  }

  var copyBtn = document.getElementById("copy-email");
  var copyStatus = document.getElementById("copy-status");
  if (copyBtn && mailAddr && navigator.clipboard) {
    copyBtn.hidden = false;
    copyBtn.addEventListener("click", function () {
      navigator.clipboard.writeText(mailAddr).then(function () {
        copyStatus.textContent = "Copied " + mailAddr + " to clipboard.";
        setTimeout(function () { copyStatus.textContent = ""; }, 3500);
      }, function () {
        copyStatus.textContent = "Copy unavailable. Use the email link directly.";
      });
    });
  }

  // 2. Theme Toggle with radial View Transition spread (respecting reduced-motion)
  var themeToggle = document.getElementById("theme-toggle");
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  function getTheme() {
    return root.getAttribute("data-theme") || (darkQuery.matches ? "dark" : "light");
  }
  function syncThemeLabel() {
    if (!themeToggle) return;
    themeToggle.setAttribute("aria-label", getTheme() === "dark" ? "Switch to daylight chart theme" : "Switch to night instrument theme");
  }
  function commitTheme(next) {
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("mp-theme", next); } catch (e) {}
    syncThemeLabel();
  }
  if (themeToggle) {
    themeToggle.hidden = false;
    syncThemeLabel();
    themeToggle.addEventListener("click", function () {
      var next = getTheme() === "dark" ? "light" : "dark";
      root.classList.add("theme-switching");
      var cleanup = function () {
        requestAnimationFrame(function () {
          root.classList.remove("theme-switching");
        });
      };
      if (document.startViewTransition && !reduceMotion.matches) {
        var r = themeToggle.getBoundingClientRect();
        var cx = r.left + r.width / 2;
        var cy = r.top + r.height / 2;
        var rad = Math.ceil(Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy)));
        root.style.setProperty("--tx", cx + "px");
        root.style.setProperty("--ty", cy + "px");
        root.style.setProperty("--tr", rad + "px");
        var transition = document.startViewTransition(function () { commitTheme(next); });
        // A second press skips the running transition and rejects "ready". Nothing needs to happen then.
        transition.ready.catch(function () {});
        transition.finished.then(cleanup, cleanup);
      } else {
        commitTheme(next);
        cleanup();
      }
    });
  }

  // 3. Scroll Course Progress & Active Section Scrollspy
  var progressBar = document.getElementById("course-progress-bar");
  var ticking = false;
  function updateScroll() {
    ticking = false;
    var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var p = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    if (progressBar) progressBar.style.setProperty("--scroll-p", p.toFixed(4));
  }
  window.addEventListener("scroll", function () {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateScroll);
    }
  }, { passive: true });
  updateScroll();

  var navLinks = document.querySelectorAll(".nav-list a");
  var sections = document.querySelectorAll("main section[id]");
  if (window.IntersectionObserver && sections.length) {
    var owner = { about: "projects", education: "experience", labs: "credentials" };
    var visibleMap = {};
    var spy = new IntersectionObserver(function (entries) {
      for (var k = 0; k < entries.length; k++) visibleMap[entries[k].target.id] = entries[k].isIntersecting;
      var activeId = null;
      for (var s = 0; s < sections.length; s++) {
        if (visibleMap[sections[s].id]) activeId = owner[sections[s].id] || sections[s].id;
      }
      for (var n = 0; n < navLinks.length; n++) {
        if (navLinks[n].getAttribute("href") === "#" + activeId) navLinks[n].setAttribute("aria-current", "location");
        else navLinks[n].removeAttribute("aria-current");
      }
    }, { rootMargin: "-30% 0px -55% 0px" });
    for (var s = 0; s < sections.length; s++) spy.observe(sections[s]);
  }

  // 4. Interactive 2.5D Flight Profile: Smooth spline flight + subtle topographic parallax + Arrow keys
  var WAYPOINTS = [
    {
      t: 0.03, x: 66, y: 214,
      kicker: "WP01 · Reached · 2022 to 2026",
      desc: "BSc in Aerospace Engineering (Aeronautical Design), University POLITEHNICA of Bucharest.",
      href: "#education", cta: "View Education →"
    },
    {
      t: 0.22, x: 168, y: 186,
      kicker: "WP02 · Reached · June to September 2025",
      desc: "Air traffic management intern at ROMATSA. Studied monitoring systems, communication protocols, and redundancy in safety-critical airspace.",
      href: "#experience", cta: "View Experience →"
    },
    {
      t: 0.42, x: 272, y: 152,
      kicker: "WP03 · Reached · April 2026",
      desc: "CompTIA Security+ (SY0-701) certified, complemented by Microsoft SC-900, AI-900, and AZ-900.",
      href: "#credentials", cta: "View Certifications →"
    },
    {
      t: 0.63, x: 378, y: 118,
      kicker: "WP04 · Reached · Since September 2026",
      desc: "Technical Support Engineer at Microsoft: Power BI & Microsoft Fabric support, data-security cases, root-cause trace analysis.",
      href: "#experience", cta: "Inspect Role →"
    },
    {
      t: 0.83, x: 484, y: 84,
      kicker: "WP05 · In Progress · 2026 to 2028 (expected)",
      desc: "MSc in Cybersecurity Management and Data Sovereignty at POLITEHNICA Bucharest. The self-hosted OpenClaw platform is the testbed for my proposed MSc project.",
      href: "#education", cta: "View MSc Details →"
    },
    {
      t: 0.99, x: 580, y: 50,
      kicker: "DEST · Heading · Security Operations & AI Security",
      desc: "Building towards SOC operations and AI security: prompt-injection defenses, least-privilege multi-agent systems, and MITRE ATT&CK workflows.",
      href: "#projects", cta: "Explore Projects →"
    }
  ];

  var activeWp = 3;
  var plate = document.getElementById("flight-plate");
  var plateStage = document.getElementById("plate-stage");
  var masterRoute = document.getElementById("master-route");
  var aircraftRig = document.getElementById("aircraft-rig");
  var activeBeam = document.getElementById("active-beam");
  var svgGroups = document.querySelectorAll(".svg-wp-group");
  var wpButtons = document.querySelectorAll("[data-wp-btn]");
  var readoutK = document.getElementById("wp-readout-k");
  var readoutDesc = document.getElementById("wp-readout-desc");
  var readoutJump = document.getElementById("wp-readout-jump");

  var routeLen = masterRoute && masterRoute.getTotalLength ? masterRoute.getTotalLength() : 540;
  var flightT = WAYPOINTS[activeWp].t;
  var flightGoalT = flightT;
  var flightRaf = 0;

  function placeAircraftAt(t) {
    if (!masterRoute || !aircraftRig || !masterRoute.getPointAtLength) return;
    var dist = Math.max(0, Math.min(routeLen, t * routeLen));
    var p = masterRoute.getPointAtLength(dist);
    var p2 = masterRoute.getPointAtLength(Math.min(routeLen, dist + 6));
    var angle = Math.atan2(p2.y - p.y, p2.x - p.x) * (180 / Math.PI);
    // Offset slightly perpendicular above the spline so waypoint markers remain completely unobstructed
    aircraftRig.setAttribute("transform", "translate(" + (p.x + 12).toFixed(1) + " " + (p.y - 12).toFixed(1) + ") rotate(" + angle.toFixed(1) + ")");
  }

  function stepFlight() {
    flightRaf = 0;
    var diff = flightGoalT - flightT;
    if (Math.abs(diff) < 0.002 || reduceMotion.matches || plate.getAttribute("data-motion") === "paused") {
      flightT = flightGoalT;
      placeAircraftAt(flightT);
      return;
    }
    flightT += diff * 0.16;
    placeAircraftAt(flightT);
    flightRaf = requestAnimationFrame(stepFlight);
  }

  function selectWaypoint(idx, focusBtn) {
    activeWp = (idx + WAYPOINTS.length) % WAYPOINTS.length;
    var wp = WAYPOINTS[activeWp];
    flightGoalT = wp.t;
    if (!flightRaf) flightRaf = requestAnimationFrame(stepFlight);
    if (activeBeam) {
      activeBeam.setAttribute("x1", wp.x);
      activeBeam.setAttribute("x2", wp.x);
    }
    for (var j = 0; j < svgGroups.length; j++) svgGroups[j].classList.toggle("is-active", j === activeWp);
    for (var b = 0; b < wpButtons.length; b++) wpButtons[b].setAttribute("aria-pressed", b === activeWp ? "true" : "false");
    if (readoutK) readoutK.textContent = wp.kicker;
    if (readoutDesc) readoutDesc.textContent = wp.desc;
    if (readoutJump) {
      readoutJump.setAttribute("href", wp.href);
      readoutJump.textContent = wp.cta;
    }
    if (focusBtn && wpButtons[activeWp]) wpButtons[activeWp].focus();
  }

  placeAircraftAt(flightT);

  for (var g = 0; g < svgGroups.length; g++) {
    (function (index) {
      svgGroups[index].addEventListener("click", function () { selectWaypoint(index, false); });
    })(g);
  }
  for (var w = 0; w < wpButtons.length; w++) {
    (function (index) {
      wpButtons[index].addEventListener("click", function () { selectWaypoint(index, false); });
      wpButtons[index].addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowRight") { ev.preventDefault(); selectWaypoint(index + 1, true); }
        else if (ev.key === "ArrowLeft") { ev.preventDefault(); selectWaypoint(index - 1, true); }
        else if (ev.key === "Home") { ev.preventDefault(); selectWaypoint(0, true); }
        else if (ev.key === "End") { ev.preventDefault(); selectWaypoint(WAYPOINTS.length - 1, true); }
      });
    })(w);
  }

  var prevBtn = document.getElementById("wp-prev");
  var nextBtn = document.getElementById("wp-next");
  if (prevBtn) prevBtn.addEventListener("click", function () { selectWaypoint(activeWp - 1, false); });
  if (nextBtn) nextBtn.addEventListener("click", function () { selectWaypoint(activeWp + 1, false); });

  // Subtle GPU-composited parallax on desktop hover (respects pause & reduced motion)
  if (plateStage) {
    plateStage.addEventListener("pointermove", function (ev) {
      if (ev.pointerType !== "mouse" || reduceMotion.matches || plate.getAttribute("data-motion") === "paused") return;
      var rect = plateStage.getBoundingClientRect();
      var nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      var ny = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      plateStage.style.setProperty("--px", nx.toFixed(3));
      plateStage.style.setProperty("--py", ny.toFixed(3));
    });
    plateStage.addEventListener("pointerleave", function () {
      plateStage.style.setProperty("--px", "0");
      plateStage.style.setProperty("--py", "0");
    });
  }

  var motionToggle = document.getElementById("motion-toggle");
  function setMotionPaused(paused) {
    if (!plate || !motionToggle) return;
    plate.setAttribute("data-motion", paused ? "paused" : "playing");
    motionToggle.setAttribute("data-state", paused ? "paused" : "playing");
    motionToggle.textContent = paused ? "Play" : "Pause";
    motionToggle.setAttribute("aria-label", paused ? "Play instrument motion" : "Pause instrument motion");
    if (paused && plateStage) {
      plateStage.style.setProperty("--px", "0");
      plateStage.style.setProperty("--py", "0");
    }
  }
  if (motionToggle) {
    setMotionPaused(reduceMotion.matches);
    motionToggle.addEventListener("click", function () {
      setMotionPaused(plate.getAttribute("data-motion") !== "paused");
    });
    reduceMotion.addEventListener("change", function () {
      if (reduceMotion.matches) setMotionPaused(true);
    });
  }

  // 5. Project 1: Rokhan Severity Filter
  var SEV_NOTES = {
    all: "Published defenses: link-provenance checks, per-hop SSRF redirect resolution & connection pinning, and client + server Romanian CNP blocking.",
    high: "2 high findings, both fixed. Each fix has a regression test that failed before the fix.",
    medium: "5 medium findings, all fixed. Each fix has a regression test that failed before the fix.",
    low: "12 low findings, all fixed. Each fix has a regression test that failed before the fix."
  };
  var sevBtns = document.querySelectorAll("[data-sev]");
  var sevRows = document.querySelectorAll("[data-row-sev]");
  var sevNote = document.getElementById("findings-note");
  for (var f = 0; f < sevBtns.length; f++) {
    sevBtns[f].addEventListener("click", function () {
      var target = this.getAttribute("data-sev");
      for (var x = 0; x < sevBtns.length; x++) sevBtns[x].setAttribute("aria-pressed", sevBtns[x] === this ? "true" : "false");
      for (var r = 0; r < sevRows.length; r++) {
        var match = target === "all" || sevRows[r].getAttribute("data-row-sev") === target;
        sevRows[r].classList.toggle("is-dim", !match);
      }
      if (sevNote) sevNote.textContent = SEV_NOTES[target] || SEV_NOTES.all;
    });
  }

  // 6. Project 2: Morning Brief Pipeline Stage Inspector
  var PIPE_DETAILS = [
    ["Stage 1 · Deterministic Code Boundary", "Ingests 17 RSS feeds plus CISA KEV, deduplicates across 14 days of history, ranks sources by tier, and treats all feed text as untrusted input."],
    ["Stage 2 · Tool-Free Triage (Claude Haiku)", "Scores candidate stories against a reader profile with zero tool access so untrusted feed payloads cannot trigger side effects."],
    ["Stage 3 · Structured Drafting (Claude Sonnet)", "Writes concise summaries within enforced word budgets and maps each story to MITRE ATT&CK techniques. Never composes URLs."],
    ["Stage 4 · Independent Verification (Claude Opus)", "Audits every drafted sentence against its source record to catch hallucinations or drift before publication."],
    ["Stage 5 · Deterministic Delivery (Code)", "Copies every link strictly from the original feed record (preventing link injection) and delivers the Telegram brief with 3 quiz polls and streak tracking."]
  ];
  var pipeBtns = document.querySelectorAll("[data-pipe]");
  var pipeDetail = document.getElementById("pipe-detail");
  for (var p = 0; p < pipeBtns.length; p++) {
    pipeBtns[p].addEventListener("click", function () {
      var idx = Number(this.getAttribute("data-pipe"));
      for (var y = 0; y < pipeBtns.length; y++) pipeBtns[y].setAttribute("aria-pressed", pipeBtns[y] === this ? "true" : "false");
      if (pipeDetail && PIPE_DETAILS[idx]) {
        pipeDetail.innerHTML = "<strong>" + PIPE_DETAILS[idx][0] + "</strong>" + PIPE_DETAILS[idx][1];
      }
    });
  }

  // 7. Project 3: OpenClaw Topology Layer Inspector
  var TOPO_DETAILS = {
    ingress: "Multi-channel ingress (Telegram, WhatsApp, and web) routes all user requests into a single controlled gateway surface.",
    gateway: "Hardened Linux VPS inside a private Tailscale tailnet with ACL-restricted access, monitoring/alerting, upgrade and recovery runbooks, and post-incident notes.",
    orch: "Central orchestrator delegates tasks across specialist roles. The platform also runs scheduled automations and custom plugins.",
    agents: "Four specialist agents (Research, Build, Review, Monitoring) with per-agent tool policies, canary tests, and SHA-256 artifact manifests around code review."
  };
  var topoBtns = document.querySelectorAll("[data-topo-btn]");
  var topoNodes = document.querySelectorAll(".topo-node");
  var topoWires = document.querySelectorAll(".topo-wire");
  var topoDetail = document.getElementById("topo-detail");
  function selectTopo(key) {
    for (var i = 0; i < topoBtns.length; i++) topoBtns[i].setAttribute("aria-pressed", topoBtns[i].getAttribute("data-topo-btn") === key ? "true" : "false");
    for (var n = 0; n < topoNodes.length; n++) topoNodes[n].classList.toggle("is-active", topoNodes[n].getAttribute("data-topo") === key);
    for (var w = 0; w < topoWires.length; w++) topoWires[w].classList.toggle("is-hot", topoWires[w].getAttribute("data-wire") === key);
    if (topoDetail && TOPO_DETAILS[key]) topoDetail.textContent = TOPO_DETAILS[key];
  }
  for (var tb = 0; tb < topoBtns.length; tb++) {
    topoBtns[tb].addEventListener("click", function () { selectTopo(this.getAttribute("data-topo-btn")); });
  }
  for (var tn = 0; tn < topoNodes.length; tn++) {
    topoNodes[tn].addEventListener("click", function () { selectTopo(this.getAttribute("data-topo")); });
  }

  // 8. Skills Domain Highlighter
  var skillBtns = document.querySelectorAll("[data-skill-filter]");
  var skillGroups = document.querySelectorAll("[data-skill-group]");
  for (var sb = 0; sb < skillBtns.length; sb++) {
    skillBtns[sb].addEventListener("click", function () {
      var k = this.getAttribute("data-skill-filter");
      for (var i = 0; i < skillBtns.length; i++) skillBtns[i].setAttribute("aria-pressed", skillBtns[i] === this ? "true" : "false");
      for (var g = 0; g < skillGroups.length; g++) {
        var match = k === "all" || skillGroups[g].getAttribute("data-skill-group") === k;
        skillGroups[g].classList.toggle("is-muted", !match);
      }
    });
  }

  // 9. Print: auto-expand all <details> when printing, then restore
  var openedForPrint = [];
  window.addEventListener("beforeprint", function () {
    var closed = document.querySelectorAll("details:not([open])");
    for (var k = 0; k < closed.length; k++) {
      closed[k].open = true;
      openedForPrint.push(closed[k]);
    }
  });
  window.addEventListener("afterprint", function () {
    while (openedForPrint.length) openedForPrint.pop().open = false;
  });
})();
