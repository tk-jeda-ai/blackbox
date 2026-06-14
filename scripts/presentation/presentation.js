/* ============================================================
   BlackBox Launch Video — presentation.js
   Single timeline controller. Scenes scheduled by storyboard
   durations. Web Animations API for GPU-friendly motion.
   ============================================================ */
(function () {
  "use strict";

  // ---------- speed control ----------
  var params = new URLSearchParams(location.search);
  var SPEED = parseFloat(params.get("speed")) || 1;
  if (!(SPEED > 0)) SPEED = 1;

  var EASE = "cubic-bezier(0.16,1,0.3,1)";
  var EASE_OUT = "cubic-bezier(0.22,1,0.36,1)";

  // ---------- stage scaling (letterbox) ----------
  var viewport = document.getElementById("viewport");
  var stage = document.getElementById("stage");
  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = "scale(" + s + ")";
  }
  window.addEventListener("resize", fit);
  fit();

  // ---------- helpers ----------
  var timers = [];
  function at(ms, fn) { timers.push(setTimeout(fn, ms / SPEED)); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // animate via WAAPI, returns Animation. Auto-applies speed to duration.
  function anim(el, keyframes, opts) {
    if (!el) return null;
    opts = opts || {};
    var o = {
      duration: (opts.duration != null ? opts.duration : 500) / SPEED,
      delay: (opts.delay || 0) / SPEED,
      easing: opts.easing || EASE,
      fill: opts.fill || "forwards"
    };
    if (opts.iterations) o.iterations = opts.iterations;
    return el.animate(keyframes, o);
  }

  // scenes
  var scenes = $all(".scene");
  function showScene(n) {
    scenes.forEach(function (s) {
      s.classList.toggle("active", +s.getAttribute("data-scene") === n);
    });
  }

  // background ambient spill
  var spill = document.getElementById("bgSpill");
  function setSpill(color, opacity) {
    spill.style.background = "radial-gradient(ellipse 70% 60% at 50% 55%, " + color + " 0%, transparent 70%)";
    spill.style.opacity = opacity;
  }
  function clearSpill() { spill.style.opacity = 0; }

  var glow = document.getElementById("bgGlow");
  var glowDrift = 0.6;

  // ============================================================
  // SCENE DEFINITIONS (each returns nothing; schedules with `at`)
  // Times are LOCAL to the scene (ms from scene start).
  // ============================================================

  // ---- SCENE 1: SPLASH (5s) ----
  function scene1() {
    showScene(1);
    var glyph = $('.scene[data-scene="1"] .glyph-rect');
    var glyphFill = $('.scene[data-scene="1"] .glyph-fill');
    var wm = document.getElementById("wordmark1");
    var mask = $('.scene[data-scene="1"] .wm-mask');
    var sweep = $('.scene[data-scene="1"] .light-sweep');
    var tag = document.getElementById("splashTag1");
    var foot = document.getElementById("splashFoot1");
    var lockup = document.getElementById("splashLockup1");

    // glyph self-draw
    anim(glyph, [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 650, easing: EASE_OUT });
    at(620, function () { anim(glyphFill, [{ opacity: 0 }, { opacity: 0.12 }], { duration: 400 }); });

    // wordmark mask reveal L→R
    mask.style.clipPath = "inset(0 100% 0 0)";
    at(380, function () {
      anim(mask, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }],
        { duration: 700, easing: EASE_OUT });
    });

    // tagline fade up +12px
    tag.style.transform = "translateY(12px)";
    tag.style.opacity = "0";
    at(700, function () {
      anim(tag, [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 600 });
    });

    // footer fade in last at 30%
    at(1200, function () { anim(foot, [{ opacity: 0 }, { opacity: 0.5 }], { duration: 600 }); });

    // light-sweep at 2.0s
    at(2000, function () {
      anim(sweep, [{ transform: "translateX(-140%)" }, { transform: "translateX(140%)" }],
        { duration: 850, easing: "cubic-bezier(0.4,0,0.2,1)" });
    });

    // at 4.6s scale down + dim
    at(4600, function () {
      anim(lockup, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.96)", opacity: 0.0 }],
        { duration: 400 });
    });
  }

  // ---- SCENE 2: THE PROBLEM (8s) ----
  function scene2() {
    showScene(2);
    var head = document.getElementById("s2Head");
    var cols = document.getElementById("s2Cols");
    var left = $('.scene[data-scene="2"] .s2-left');
    var right = $('.scene[data-scene="2"] .s2-right');
    var divider = document.getElementById("s2Divider");
    var flicker = document.getElementById("s2Flicker");
    var fault = document.getElementById("faultLine");
    var punch = document.getElementById("s2Punch");

    // headline slam
    anim(head, [
      { opacity: 0, transform: "translate(-50%,-50%) scale(1.06)" },
      { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }
    ], { duration: 300, easing: EASE_OUT });

    // fault line
    at(300, function () {
      fault.style.opacity = "1";
      anim(fault, [{ transform: "translateX(-50%) rotate(6deg) scaleY(0)" },
      { transform: "translateX(-50%) rotate(6deg) scaleY(1)" }], { duration: 700 });
    });

    // headline shrinks to top kicker at 1.5s
    at(1500, function () {
      anim(head, [
        { transform: "translate(-50%,-50%) scale(1)", top: "50%", fontSize: "120px", opacity: 1 },
        { transform: "translate(-50%,-50%) scale(1)", top: "16%", fontSize: "40px", opacity: 0.75 }
      ], { duration: 600 });
    });

    // columns slide in + collide
    at(1700, function () {
      cols.style.opacity = "1";
      anim(left, [{ opacity: 0, transform: "translateX(-120px)" }, { opacity: 1, transform: "translateX(0)" }],
        { duration: 600, easing: EASE_OUT });
      anim(right, [{ opacity: 0, transform: "translateX(120px)" }, { opacity: 1, transform: "translateX(0)" }],
        { duration: 600, easing: EASE_OUT });
    });
    // divider draws top→bottom
    at(2000, function () {
      anim(divider, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: 600, easing: EASE_OUT });
    });
    // brittle flicker
    at(2600, function () {
      flicker.animate([
        { color: "#b7bcc7" }, { color: "#F87171" }, { color: "#b7bcc7" }, { color: "#F87171" }, { color: "#F87171" }
      ], { duration: 600 / SPEED, fill: "forwards" });
    });

    // 5.5s — both columns desaturate+fade, divider dissolves, punchline rises
    at(5500, function () {
      anim(cols, [{ opacity: 1, filter: "saturate(1)" }, { opacity: 0.2, filter: "saturate(0)" }], { duration: 600 });
      anim(divider, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 });
      anim(fault, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 });
    });
    at(5900, function () {
      anim(punch, [
        { opacity: 0, transform: "translate(-50%,-30%)" },
        { opacity: 1, transform: "translate(-50%,-50%)" }
      ], { duration: 700, easing: EASE_OUT });
    });
  }

  // ---- SCENE 3: WHAT BLACKBOX IS (7s) ----
  function scene3() {
    showScene(3);
    var frame = document.getElementById("s3Frame");
    var head = document.getElementById("s3Head");
    var sub = document.getElementById("s3Sub");
    setSpill("rgba(129,140,248,0.10)", 0.7);

    // board rises + parallax tilt settles
    anim(frame, [
      { opacity: 0, transform: "translate(-50%,-50%) translateY(40px) scale(0.96) perspective(1600px) rotateY(3deg)" },
      { opacity: 1, transform: "translate(-50%,-50%) translateY(0) scale(1) perspective(1600px) rotateY(2deg)" }
    ], { duration: 900, easing: EASE_OUT });

    at(400, function () {
      anim(head, [{ opacity: 0, transform: "translateY(20px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 600 });
    });
    at(700, function () {
      anim(sub, [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 600 });
    });

    // status pills pulse in sequence
    function pulseRing(el, t) {
      at(t, function () {
        el.animate([
          { opacity: 0, transform: "scale(1.25)" },
          { opacity: 1, transform: "scale(1.0)" },
          { opacity: 0.9, transform: "scale(1.0)" },
          { opacity: 0, transform: "scale(1.12)" }
        ], { duration: 1100 / SPEED, easing: EASE_OUT, fill: "forwards" });
      });
    }
    pulseRing(document.getElementById("ring3Pass"), 1700);
    pulseRing(document.getElementById("ring3Fail"), 2100);
    pulseRing(document.getElementById("ring3Need"), 2500);

    // chips glow
    function glowChip(el, t) {
      at(t, function () {
        el.animate([{ opacity: 0 }, { opacity: 0.85 }, { opacity: 0 }],
          { duration: 1200 / SPEED, easing: "ease-in-out", fill: "forwards" });
      });
    }
    glowChip(document.getElementById("chip3Ai"), 3200);
    glowChip(document.getElementById("chip3Hu"), 3600);
  }

  // ---- SCENE 4: DISCOVER → PLAN → TEST (8s) ----
  function scene4() {
    showScene(4);
    var head = document.getElementById("s4Head");
    var path = document.getElementById("flowPath");
    var dot = document.getElementById("flowDot");
    var nodes = $all('.scene[data-scene="4"] .s4-node');
    setSpill("rgba(34,211,238,0.06)", 0.6);

    anim(head, [{ opacity: 0, transform: "translateX(-50%) translateY(16px)" },
    { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 600 });

    // line draws progressively as dot travels; ignite each node
    var len = path.getTotalLength();
    function ignite(node, t) {
      at(t, function () {
        node.classList.add("lit");
        var thumb = $(".s4-thumb", node);
        var title = $(".s4-node-title", node);
        var sub = $(".s4-node-sub", node);
        // flip/reveal thumbnail
        anim(thumb, [
          { opacity: 0, transform: "translateY(14px) scale(0.92) rotateX(35deg)" },
          { opacity: 1, transform: "translateY(0) scale(1) rotateX(0deg)" }
        ], { duration: 600, easing: EASE_OUT });
        anim(title, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 400, delay: 120 });
        anim(sub, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 400, delay: 280 });
      });
    }

    // dot reveal
    at(500, function () { dot.style.opacity = 1; });
    // segment 1: start → node1 (already near start). Ignite node1.
    ignite(nodes[0], 600);

    // draw path + move dot in segments
    // Node positions along the path: ~ 0%, 50%, 100% (path is 3-point horizontal)
    function moveDot(fromPct, toPct, t, dur) {
      at(t, function () {
        var a = path.getPointAtLength(len * fromPct);
        var b = path.getPointAtLength(len * toPct);
        dot.animate([
          { transform: "translate(" + a.x + "px," + a.y + "px)" },
          { transform: "translate(" + b.x + "px," + b.y + "px)" }
        ], { duration: dur / SPEED, easing: EASE, fill: "forwards" });
        // grow the lit stroke portion
        anim(path, [
          { strokeDashoffset: 100 - fromPct * 100 },
          { strokeDashoffset: 100 - toPct * 100 }
        ], { duration: dur / SPEED, easing: EASE });
      });
    }
    // place dot at node1 start
    var p0 = path.getPointAtLength(0);
    dot.style.transform = "translate(" + p0.x + "px," + p0.y + "px)";

    moveDot(0, 0.5, 1200, 1400);
    ignite(nodes[1], 2600);
    moveDot(0.5, 1.0, 3200, 1400);
    ignite(nodes[2], 4600);
  }

  // ---- SCENE 5: WOW LIVE RUN (7s) ----
  function scene5() {
    showScene(5);
    var kicker = document.getElementById("s5Kicker");
    var frame = document.getElementById("s5Frame");
    var head = document.getElementById("s5Head");
    var callout = document.getElementById("s5Callout");
    var logRows = $all("#s5Log .ov-log-row");
    var chip = document.getElementById("s5Chip");
    var chipState = document.getElementById("s5ChipState");
    var conf = document.getElementById("s5Conf");
    var confFill = document.getElementById("s5ConfFill");
    var confNum = document.getElementById("s5ConfNum");
    var cursor = document.getElementById("s5Cursor");
    setSpill("rgba(52,211,153,0.05)", 0.5);

    // hard punch-in (no fade), then Ken Burns push toward right rail
    anim(frame, [{ opacity: 0, transform: "translate(-50%,-50%) scale(1.0)" },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1.04)" }], { duration: 120, easing: "ease-out" });
    at(120, function () {
      anim(frame, [{ transform: "translate(-50%,-50%) scale(1.04)" },
      { transform: "translate(-50%,-50%) scale(1.10)" }], { duration: 6800, easing: "linear" });
    });

    at(200, function () {
      anim(kicker, [{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 400 });
    });

    // overlays appear
    at(500, function () { conf.style.opacity = 1; chip.style.opacity = 1; });

    // cursor ring trace
    at(600, function () {
      cursor.style.opacity = 1;
      cursor.animate([
        { left: "40%", top: "50%", opacity: 1 },
        { left: "30%", top: "44%", opacity: 0.8 },
        { left: "40%", top: "50%", opacity: 1 }
      ], { duration: 2200 / SPEED, easing: "ease-in-out", fill: "forwards" });
    });

    // action log rows stamp in one-by-one
    logRows.forEach(function (row, i) {
      at(700 + i * 700, function () {
        anim(row, [{ opacity: 0, transform: "translateX(10px)" }, { opacity: 1, transform: "translateX(0)" }],
          { duration: 320, easing: EASE_OUT });
      });
    });

    // queue chip Queued → Running → Passed
    at(1000, function () { chipState.textContent = "Running"; });
    at(2600, function () {
      chipState.textContent = "Passed";
      chipState.classList.add("passed");
      anim(chip, [{ transform: "scale(1)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }],
        { duration: 360, easing: EASE_OUT });
    });

    // confidence bar wipe + count 0→91
    at(1000, function () {
      anim(confFill, [{ width: "0%" }, { width: "91%" }], { duration: 1800, easing: EASE_OUT });
      countUp(confNum, 0, 91, 1800, "%");
    });

    // headline + callout
    at(2000, function () {
      anim(head, [{ opacity: 0, transform: "translateX(-50%) translateY(20px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 600 });
    });
    at(3000, function () {
      anim(callout, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 500 });
    });
  }

  // ---- SCENE 6: THE BUG (5s) ----
  function scene6() {
    showScene(6);
    var head = document.getElementById("s6Head");
    var frame = document.getElementById("s6Frame");
    var mask = document.getElementById("s6RowMask");
    var pulse = document.getElementById("s6FailPulse");
    var underline = document.getElementById("s6Underline");
    var callout = document.getElementById("s6Callout");
    setSpill("rgba(248,113,113,0.06)", 0.55);

    // cross-dissolve in + fast push-in
    anim(frame, [{ opacity: 0, transform: "translate(-50%,-50%) scale(1.0)" },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1.02)" }], { duration: 350 });
    at(350, function () {
      anim(frame, [{ transform: "translate(-50%,-50%) scale(1.02)" },
      { transform: "translate(-50%,-50%) scale(1.16)" }], { duration: 1300, easing: EASE_OUT });
    });

    at(250, function () {
      anim(head, [{ opacity: 0, transform: "translateX(-50%) translateY(16px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 500 });
    });

    // dim non-fail rows
    at(900, function () { anim(mask, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 }); });

    // fail pulse
    at(1100, function () {
      pulse.style.opacity = 1;
      pulse.animate([
        { opacity: 0, transform: "scale(1.15)" },
        { opacity: 1, transform: "scale(1)" },
        { opacity: 0.85, transform: "scale(1)" }
      ], { duration: 450 / SPEED, easing: EASE_OUT, fill: "forwards" });
    });
    // underline sweep
    at(1300, function () {
      underline.style.opacity = 1;
      anim(underline, [{ width: "0%" }, { width: "66%" }], { duration: 500, easing: EASE_OUT });
    });

    // callout from right
    at(1500, function () {
      anim(callout, [{ opacity: 0, transform: "translate(40px,-50%)" }, { opacity: 1, transform: "translate(0,-50%)" }],
        { duration: 500, easing: EASE_OUT });
    });
  }

  // ---- SCENE 7: JUDGMENT-CALL SETUP (5s) ----
  function scene7() {
    showScene(7);
    var kicker = document.getElementById("s7Kicker");
    var frame = document.getElementById("s7Frame");
    var shot = document.getElementById("s7Shot");
    var banner = document.getElementById("s7Banner");
    var focus = document.getElementById("s7Focus");
    var logRow = document.getElementById("s7LogRow");
    var amb = document.getElementById("s7Amb");
    var head = document.getElementById("s7Head");
    var sub = document.getElementById("s7Sub");
    setSpill("rgba(251,191,36,0.04)", 0.45);

    // push-in
    anim(frame, [{ opacity: 0, transform: "translate(-50%,-50%) scale(1.04)" },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1.0)" }], { duration: 700, easing: EASE_OUT });

    at(150, function () {
      anim(kicker, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
    });

    // banner pops (bounce-settle)
    at(900, function () {
      banner.style.opacity = 1;
      banner.animate([
        { opacity: 0, transform: "translate(-50%,-50%) scale(0.6)" },
        { opacity: 1, transform: "translate(-50%,-50%) scale(1.12)" },
        { opacity: 1, transform: "translate(-50%,-50%) scale(1.0)" }
      ], { duration: 600 / SPEED, easing: EASE_OUT, fill: "forwards" });
    });

    // depth-of-field blur to isolate banner + focus ring
    at(1500, function () {
      shot.classList.add("dof");
      focus.style.opacity = 1;
      focus.animate([
        { opacity: 0, transform: "translate(-50%,-50%) scale(1.4)" },
        { opacity: 1, transform: "translate(-50%,-50%) scale(1.0)" }
      ], { duration: 500 / SPEED, easing: EASE_OUT, fill: "forwards" });
    });

    // log row types in, ambiguous flickers amber
    at(2200, function () {
      anim(logRow, [{ opacity: 0, transform: "translateX(10px)" }, { opacity: 1, transform: "translateX(0)" }],
        { duration: 400 });
    });
    at(2900, function () {
      amb.classList.add("flicker");
      amb.animate([{ opacity: 0.4 }, { opacity: 1 }, { opacity: 0.5 }, { opacity: 1 }],
        { duration: 500 / SPEED, fill: "forwards" });
    });

    // headline + sub (decelerated entrances)
    at(2400, function () {
      anim(head, [{ opacity: 0, transform: "translateX(-50%) translateY(18px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 800, easing: EASE_OUT });
    });
    at(3200, function () {
      anim(sub, [{ opacity: 0, transform: "translateX(-50%) translateY(14px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 800, easing: EASE_OUT });
    });
  }

  // ---- SCENE 8: CONFIDENCE → 42% (8s) — THE SLOW BEAT ----
  function scene8() {
    showScene(8);
    var kicker = document.getElementById("s8Kicker");
    var wrap = document.getElementById("s8MeterWrap");
    var arc = document.getElementById("s8Arc");
    var num = document.getElementById("s8Num");
    var threshLabel = document.getElementById("s8ThreshLabel");
    var ripple = document.getElementById("s8Ripple");
    var verdict = document.getElementById("s8Verdict");
    var logs = $all("#s8Logs .s8-logrow");

    // arc fill is via stroke-dashoffset: 100 (empty) → offset for given pct.
    // pct of arc shown = pct value /100; offset = 100 - pct.
    function setArc(pct) {
      arc.style.strokeDashoffset = (100 - pct);
    }
    setArc(0);

    // big meter enters
    anim(wrap, [{ opacity: 0, transform: "translate(-50%,-50%) scale(0.94)" },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }], { duration: 600, easing: EASE_OUT });
    at(150, function () { anim(kicker, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 }); });
    at(400, function () { anim(threshLabel, [{ opacity: 0 }, { opacity: 1 }], { duration: 500 }); });

    // fill up to 91 quickly first (establish), then the DRAIN DOWN
    at(700, function () {
      animateArc(91, 700);
      setNumColor("#34D399");
      countUpNoPct(num, 0, 91, 700);
    });

    // THE DRAIN: 91 → 72 → 58 → 42 over ~3.5s, hesitating near threshold
    // color green → amber → red. Crossing 80% tick triggers ripple.
    at(1700, function () {
      // 91 -> 72
      animateArc(72, 800);
      countDownStep(num, 91, 72, 800);
      colorShift(num, "#34D399", "#FBBF24", 800);
      shiftSpill("rgba(52,211,153,0.10)", "rgba(251,191,36,0.12)", 800);
    });
    // crossing 80% threshold → ripple + tick flash (happens during 91→72)
    at(2050, function () { triggerRipple(); });

    at(2600, function () {
      // 72 -> 58 (hesitate)
      animateArc(58, 1100);
      countDownStep(num, 72, 58, 1100);
      colorShift(num, "#FBBF24", "#F97362", 1100);
      shiftSpill("rgba(251,191,36,0.12)", "rgba(248,113,113,0.12)", 1100);
    });
    at(3900, function () {
      // 58 -> 42 settle with quiver
      animateArc(42, 900);
      countDownStep(num, 58, 42, 900);
      colorShift(num, "#F97362", "#F87171", 900);
    });
    // quiver settle
    at(4900, function () {
      num.animate([
        { transform: "translate(-50%,-50%) translateX(0)" },
        { transform: "translate(-50%,-50%) translateX(-3px)" },
        { transform: "translate(-50%,-50%) translateX(3px)" },
        { transform: "translate(-50%,-50%) translateX(-1px)" },
        { transform: "translate(-50%,-50%) translateX(0)" }
      ], { duration: 400 / SPEED, fill: "forwards" });
    });

    // verdict line fades up, hold stillness
    at(5300, function () {
      anim(verdict, [{ opacity: 0, transform: "translateX(-50%) translateY(16px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 700, easing: EASE_OUT });
    });

    // escalate log rows stamp in
    logs.forEach(function (row, i) {
      at(6300 + i * 400, function () {
        anim(row, [{ opacity: 0, transform: "translateX(12px)" }, { opacity: 1, transform: "translateX(0)" }],
          { duration: 450, easing: EASE_OUT });
      });
    });

    // ---- locals ----
    function animateArc(toPct, dur) {
      var from = 100 - parseFloat(arc.style.strokeDashoffset || 100);
      anim(arc, [{ strokeDashoffset: 100 - from }, { strokeDashoffset: 100 - toPct }],
        { duration: dur, easing: "cubic-bezier(0.5,0,0.3,1)" });
    }
    function setNumColor(c) { num.style.color = c; }
    function colorShift(el, from, to, dur) {
      anim(el, [{ color: from }, { color: to }], { duration: dur, easing: "linear" });
    }
    function triggerRipple() {
      ripple.style.opacity = 1;
      // flash white tick
      var tick = document.getElementById("s8Tick");
      tick.animate([{ filter: "drop-shadow(0 0 0 #fff)" }, { filter: "drop-shadow(0 0 10px #fff)" }, { filter: "none" }],
        { duration: 500 / SPEED, fill: "forwards" });
      ripple.animate([
        { opacity: 0.9, transform: "translate(-50%,-50%) scale(0.4)" },
        { opacity: 0, transform: "translate(-50%,-50%) scale(3.2)" }
      ], { duration: 800 / SPEED, easing: EASE_OUT, fill: "forwards" });
    }
    function shiftSpill(from, to, dur) {
      // smooth ambient color change
      spill.style.transition = "none";
      setSpill(to, 0.5);
    }
  }

  // ---- SCENE 9: AGENT PAUSES & ASKS (8s) — THE HOLD ----
  function scene9() {
    showScene(9);
    var frame = document.getElementById("s9Frame");
    var pausedChip = document.getElementById("s9PausedChip");
    var dim = document.getElementById("s9Dim");
    var spot = document.getElementById("s9PanelSpot");
    var badgeRing = document.getElementById("s9BadgeRing");
    var thesis = document.getElementById("s9Thesis");
    // warm indigo+amber glow — the most alive frame
    setSpill("rgba(251,191,36,0.07)", 0.6);
    glow.style.opacity = "0.85";

    anim(frame, [{ opacity: 0, transform: "translate(-50%,-50%) scale(1.0)" },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1.0)" }], { duration: 400 });

    // paused chip drops onto browser frame; freeze
    at(300, function () {
      pausedChip.style.opacity = 1;
      pausedChip.animate([
        { opacity: 0, transform: "translate(-50%,-50%) translateY(-20px) scale(0.85)" },
        { opacity: 1, transform: "translate(-50%,-50%) translateY(0) scale(1)" }
      ], { duration: 400 / SPEED, easing: EASE_OUT, fill: "forwards" });
    });

    // dim rest + panel slide-in feel (panel already in screenshot, we light its ring)
    at(600, function () { anim(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 }); });
    at(800, function () {
      spot.style.opacity = 1;
      anim(spot, [{ opacity: 0, transform: "translateX(40px)" }, { opacity: 1, transform: "translateX(0)" }],
        { duration: 400, easing: EASE_OUT });
    });

    // badge pulsing ring — the ONLY motion during the hold
    at(1000, function () {
      badgeRing.style.opacity = 1;
      badgeRing.classList.add("pulsing");
    });

    // thesis overlay at 1.5s
    at(1500, function () {
      anim(thesis, [{ opacity: 0, transform: "translateX(-50%) translateY(20px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 700, easing: EASE_OUT });
    });

    // HOLD ~3s of stillness (nothing else scheduled until scene end)
  }

  // ---- SCENE 10: HUMAN RESOLVES (6s) ----
  function scene10() {
    showScene(10);
    var panel = document.getElementById("s10Panel");
    var replyText = document.getElementById("s10ReplyText");
    var caret = document.getElementById("s10Caret");
    var btnFail = document.getElementById("s10BtnFail");
    var head = document.getElementById("s10Head");
    var toast = document.getElementById("s10Toast");
    setSpill("rgba(251,191,36,0.06)", 0.5);
    glow.style.opacity = "0.7";

    anim(panel, [
      { opacity: 0, transform: "translate(-50%,-50%) translateX(60px) scale(0.98)" },
      { opacity: 1, transform: "translate(-50%,-50%) translateX(60px) scale(1)" }
    ], { duration: 500, easing: EASE_OUT });
    at(300, function () {
      anim(head, [{ opacity: 0, transform: "translateX(-50%) translateY(18px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 600 });
    });

    // type reply at readable pace
    var msg = "Too terse — rejecting. Confirmation needs to name what they signed up for.";
    at(700, function () {
      caret.classList.add("on");
      typeText(replyText, msg, 38);
    });

    // cursor to fail button + click depress at ~4.3s
    at(4100, function () { caret.classList.remove("on"); });
    at(4300, function () {
      btnFail.classList.add("depress");
      btnFail.animate([{ transform: "scale(1)" }, { transform: "scale(0.94)" }, { transform: "scale(1)" }],
        { duration: 260 / SPEED, fill: "forwards" });
    });

    // panel collapses, toast slides up
    at(4700, function () {
      anim(panel, [{ opacity: 1, transform: "translate(-50%,-50%) translateX(60px) scale(1)" },
      { opacity: 0, transform: "translate(-50%,-50%) translateX(60px) scale(0.95)" }], { duration: 450 });
    });
    at(4900, function () {
      anim(toast, [{ opacity: 0, transform: "translateY(20px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 500, easing: EASE_OUT });
    });
  }

  // ---- SCENE 11: EVERYTHING LOGGED (6s) ----
  function scene11() {
    showScene(11);
    var head = document.getElementById("s11Head");
    var frame = document.getElementById("s11Frame");
    var t1 = document.getElementById("s11Tile1");
    var t2 = document.getElementById("s11Tile2");
    var events = document.getElementById("s11Events");
    var callout = document.getElementById("s11Callout");
    var conf = document.getElementById("s11Conf");
    setSpill("rgba(129,140,248,0.04)", 0.4);
    glow.style.opacity = "0.6";

    // cross-dissolve in
    anim(frame, [{ opacity: 0, transform: "translate(-50%,-50%) scale(0.99)" },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1.0)" }], { duration: 600, easing: EASE_OUT });
    at(250, function () {
      anim(head, [{ opacity: 0, transform: "translateX(-50%) translateY(16px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 500 });
    });

    // tiles + events highlight
    at(1200, function () {
      events.style.opacity = 1;
      events.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, fill: "forwards" });
    });

    // push-in to audit area + callout with amber underline
    at(2000, function () {
      anim(frame, [{ transform: "translate(-50%,-50%) scale(1.0)" },
      { transform: "translate(-50%,-50%) scale(1.08)" }], { duration: 1400, easing: EASE_OUT });
    });
    at(2400, function () {
      anim(callout, [{ opacity: 0, transform: "translateX(-50%) translateY(16px)" },
      { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 600, easing: EASE_OUT });
    });
    at(3200, function () {
      conf.animate([{}, {}], { duration: 1 }); // noop to ensure ref
      var after = conf;
      // animate underline via pseudo using width on a child span trick: use box-shadow scale
      anim(after, [{ textShadow: "0 0 0 transparent" }, { textShadow: "0 0 12px rgba(251,191,36,0.7)" }],
        { duration: 600 });
      // expand underline by animating a CSS var-like width through inline style on ::after isn't possible;
      // simulate by toggling a class with width transition
      conf.style.setProperty("--u", "100%");
      conf.classList.add("u-on");
    });
  }

  // ---- SCENE 12: BENEFITS (6s) ----
  function scene12() {
    showScene(12);
    var head = document.getElementById("s12Head");
    var accent = document.getElementById("s12Accent");
    var items = $all("#s12List .s12-item");
    setSpill("rgba(129,140,248,0.03)", 0.35);
    glow.style.opacity = "0.55";

    anim(head, [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "translateY(0)" }],
      { duration: 600 });

    at(500, function () {
      anim(accent, [{ height: "0px" }, { height: "300px" }], { duration: 1800, easing: EASE_OUT });
    });

    items.forEach(function (item, i) {
      var diff = item.classList.contains("s12-diff");
      at(700 + i * 240, function () {
        item.classList.add("in");
        anim(item, [{ opacity: 0, transform: "translateX(-20px)" },
        { opacity: 1, transform: "translateX(0)" }],
          { duration: diff ? 600 : 450, easing: EASE_OUT });
        if (diff) {
          // stronger entrance for differentiator
          at(50, function () {
            item.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.3)" }, { filter: "brightness(1)" }],
              { duration: 600 / SPEED });
          });
        }
      });
    });
  }

  // ---- SCENE 13: HOW TO USE (6s) ----
  function scene13() {
    showScene(13);
    var head = document.getElementById("s13Head");
    var progress = document.getElementById("s13Progress");
    var steps = $all("#s13 .s13-step");
    steps = $all('.scene[data-scene="13"] .s13-step');
    setSpill("rgba(34,211,238,0.03)", 0.35);
    glow.style.opacity = "0.55";

    anim(head, [{ opacity: 0, transform: "translateX(-50%) translateY(16px)" },
    { opacity: 1, transform: "translateX(-50%) translateY(0)" }], { duration: 500 });

    var fullW = 1320; // px between first and last step roughly
    steps.forEach(function (step, i) {
      var roll = $(".s13-num-roll", step);
      var label = $(".s13-label", step);
      at(500 + i * 600, function () {
        // numeral rolls up like odometer
        anim(roll, [{ opacity: 0, transform: "translateY(100%)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 500, easing: EASE_OUT });
        anim(label, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "translateY(0)" }],
          { duration: 400, delay: 200 });
        // progress line ticks across
        anim(progress, [{ width: progress.style.width || "0px" }, { width: (i * (fullW / 3)) + "px" }],
          { duration: 500, easing: EASE });
        progress.style.width = (i * (fullW / 3)) + "px";
      });
    });
  }

  // ---- SCENE 14: OUTRO (7s) ----
  function scene14() {
    showScene(14);
    var lockup = document.getElementById("splashLockup14");
    var sweep = document.getElementById("sweep14");
    var foot = document.getElementById("splashFoot14");
    var blackout = document.getElementById("blackout");
    setSpill("rgba(129,140,248,0.06)", 0.6);

    foot.style.opacity = 0;
    anim(lockup, [{ opacity: 0, transform: "scale(0.98)" }, { opacity: 1, transform: "scale(1)" }],
      { duration: 800, easing: EASE_OUT });

    at(700, function () { anim(foot, [{ opacity: 0 }, { opacity: 0.55 }], { duration: 600 }); });

    // final light-sweep at 2.0s
    at(2000, function () {
      anim(sweep, [{ transform: "translateX(-140%)" }, { transform: "translateX(140%)" }],
        { duration: 900, easing: "cubic-bezier(0.4,0,0.2,1)" });
    });

    // glow swells once
    at(2200, function () {
      glow.animate([{ opacity: 0.6 }, { opacity: 1.0 }, { opacity: 0.7 }],
        { duration: 2000 / SPEED, easing: "ease-in-out", fill: "forwards" });
    });

    // slow 3% push-in over hold
    at(800, function () {
      anim(lockup, [{ transform: "scale(1)" }, { transform: "scale(1.03)" }],
        { duration: 6000, easing: "linear" });
    });

    // cut to black at end
    at(6400, function () { anim(blackout, [{ opacity: 0 }, { opacity: 1 }], { duration: 500 }); });
  }

  // ============================================================
  // UTILITIES
  // ============================================================
  function countUp(el, from, to, dur, suffix) {
    suffix = suffix || "";
    var start = performance.now();
    dur = dur / SPEED;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      var v = Math.round(from + (to - from) * easeOutCubic(p));
      el.textContent = v + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function countUpNoPct(el, from, to, dur) {
    var pct = $(".s8-pct", el);
    var start = performance.now(); dur = dur / SPEED;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      var v = Math.round(from + (to - from) * easeOutCubic(p));
      el.firstChild.nodeValue = String(v);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function countDownStep(el, from, to, dur) {
    var start = performance.now(); dur = dur / SPEED;
    function step(now) {
      var p = Math.min(1, (now - start) / dur);
      // hesitating ease near threshold
      var v = Math.round(from + (to - from) * easeInOutHesitate(p));
      el.firstChild.nodeValue = String(v);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutHesitate(t) {
    // ease that lingers in the middle (near the threshold)
    return t < 0.5
      ? 2 * t * t * (1.5 - t)
      : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
  function typeText(el, text, cps) {
    var i = 0;
    var interval = (1000 / cps) / SPEED;
    (function tick() {
      if (i <= text.length) {
        el.textContent = text.slice(0, i);
        i++;
        timers.push(setTimeout(tick, interval));
      }
    })();
  }

  // ============================================================
  // TIMELINE — schedule scenes by storyboard durations
  // ============================================================
  var SCENE_DEFS = [
    { fn: scene1, dur: 5000 },
    { fn: scene2, dur: 8000 },
    { fn: scene3, dur: 7000 },
    { fn: scene4, dur: 8000 },
    { fn: scene5, dur: 7000 },
    { fn: scene6, dur: 5000 },
    { fn: scene7, dur: 5000 },
    { fn: scene8, dur: 8000 },
    { fn: scene9, dur: 8000 },
    { fn: scene10, dur: 6000 },
    { fn: scene11, dur: 6000 },
    { fn: scene12, dur: 6000 },
    { fn: scene13, dur: 6000 },
    { fn: scene14, dur: 7000 }
  ];

  var TOTAL = SCENE_DEFS.reduce(function (a, s) { return a + s.dur; }, 0);
  window.__DURATION_MS = Math.round(TOTAL / SPEED);
  window.__DONE = false;

  function run() {
    var t = 0;
    SCENE_DEFS.forEach(function (def) {
      at(t, def.fn);
      t += def.dur;
    });
    // mark done after last scene completes
    at(t, function () { window.__DONE = true; });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
})();
