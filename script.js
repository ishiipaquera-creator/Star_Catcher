(() => {
  "use strict";

  // ── Constants (same values as the original) ───────────────────────────────
  const GAME_DURATION = 30;
  const STAR_SIZE = 56;
  const PINK_STAR_SIZE = 52;
  const PADDING = 80;
  const PINK_STAR_LIFETIME = 3500; // ms before the pink star disappears
  const PINK_STAR_INTERVAL_MIN = 6000;
  const PINK_STAR_INTERVAL_MAX = 12000;
  const MAX_LEADERBOARD = 8;
  const LB_KEY = "starcatcher_lb";

  // ── State ─────────────────────────────────────────────────────────────────
  let gameState = "idle"; // "idle" | "playing" | "over"
  let score = 0;
  let timeLeft = GAME_DURATION;
  let starPos = { x: 50, y: 50 };
  let pinkPos = null;
  let pinkVisible = false;
  let leaderboard = getLeaderboard();

  let timerId = null;
  let pinkExpireTimeout = null;
  let pinkScheduleTimeout = null;

  // ── DOM ───────────────────────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const area = $("area");
  const hudScore = $("hud-score");
  const hudTime = $("hud-time");
  const hudBest = $("hud-best");
  const idleScreen = $("idle-screen");
  const overScreen = $("over-screen");
  const overScore = $("over-score");
  const overSps = $("over-sps");
  const newHigh = $("new-high");
  const modalHowto = $("modal-howto");
  const modalLb = $("modal-lb");
  const lbContent = $("lb-content");

  let goldenEl = null;
  let pinkEl = null;

  // ── Leaderboard (localStorage) ────────────────────────────────────────────
  function getLeaderboard() {
    try {
      return JSON.parse(localStorage.getItem(LB_KEY) || "[]");
    } catch (e) {
      return [];
    }
  }

  function saveLeaderboard(entries) {
    try {
      localStorage.setItem(LB_KEY, JSON.stringify(entries));
    } catch (e) { /* storage unavailable */ }
  }

  function addToLeaderboard(s) {
    const entries = getLeaderboard();
    entries.push({ score: s, date: new Date().toLocaleDateString() });
    entries.sort((a, b) => b.score - a.score);
    const trimmed = entries.slice(0, MAX_LEADERBOARD);
    saveLeaderboard(trimmed);
    return trimmed;
  }

  // ── Background ────────────────────────────────────────────────────────────
  function buildStarField() {
    const field = $("starfield");
    for (let i = 0; i < 80; i++) {
      const d = document.createElement("div");
      d.className = "dot";
      const size = Math.random() * 2.5 + 0.5;
      const delay = Math.random() * 4;
      const duration = Math.random() * 3 + 2;
      d.style.left = Math.random() * 100 + "%";
      d.style.top = Math.random() * 100 + "%";
      d.style.width = size + "px";
      d.style.height = size + "px";
      d.style.animation = `twinkle ${duration}s ${delay}s ease-in-out infinite`;
      field.appendChild(d);
    }
  }

  function placeNebula(el, cx, cy, r) {
    el.style.left = cx - r + "px";
    el.style.top = cy - r + "px";
    el.style.width = r * 2 + "px";
    el.style.height = r * 2 + "px";
  }

  function layoutNebulas() {
    placeNebula($("nebula-1"), 200, 150, 220);
    placeNebula($("nebula-2"), window.innerWidth - 150, 300, 180);
    placeNebula($("nebula-3"), window.innerWidth / 2, window.innerHeight - 100, 200);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  function starSVG(size, fill) {
    return (
      `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}">` +
      `<polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" />` +
      `</svg>`
    );
  }

  function getRandomPos(size) {
    size = size || STAR_SIZE;
    const rect = area.getBoundingClientRect();
    return {
      x: PADDING + Math.random() * (rect.width - size - PADDING * 2),
      y: PADDING + Math.random() * (rect.height - size - PADDING * 2),
    };
  }

  function spawnFloating(x, y, text, color) {
    const el = document.createElement("div");
    el.className = "float-score";
    el.style.left = x + "px";
    el.style.top = y + "px";
    el.style.color = color;
    el.style.textShadow = `0 0 10px ${color}`;
    el.textContent = text;
    area.appendChild(el);
    setTimeout(() => el.remove(), 800);
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  function renderHUD() {
    hudScore.textContent = score;
    hudTime.textContent = timeLeft + "s";
    hudBest.textContent = leaderboard[0] ? leaderboard[0].score : 0;

    const urgent = timeLeft <= 5 && gameState === "playing";
    if (urgent) {
      hudTime.className = "hud-value timer-urgent";
      hudTime.style.color = "";
    } else {
      hudTime.className = "hud-value timer-glow";
      hudTime.style.color = "#c084fc";
    }
  }

  function renderGolden() {
    removeGolden();
    const btn = document.createElement("button");
    btn.className = "star-btn star-entering";
    btn.setAttribute("aria-label", "Catch the star");
    btn.style.left = starPos.x + "px";
    btn.style.top = starPos.y + "px";
    btn.style.width = STAR_SIZE + "px";
    btn.style.height = STAR_SIZE + "px";
    btn.innerHTML =
      `<div class="star-inner star-glow star-float">${starSVG(STAR_SIZE, "#facc15")}</div>`;
    btn.addEventListener("pointerdown", handleCatch);
    area.appendChild(btn);
    goldenEl = btn;
  }

  function removeGolden() {
    if (goldenEl) { goldenEl.remove(); goldenEl = null; }
  }

  function renderPink() {
    removePink();
    if (!pinkVisible || !pinkPos) return;
    const btn = document.createElement("button");
    btn.className = "star-btn star-entering";
    btn.setAttribute("aria-label", "Catch the pink star");
    btn.style.left = pinkPos.x + "px";
    btn.style.top = pinkPos.y + "px";
    btn.style.width = PINK_STAR_SIZE + "px";
    btn.style.height = PINK_STAR_SIZE + "px";
    btn.innerHTML =
      `<div class="star-inner pink-star-glow star-float">` +
      starSVG(PINK_STAR_SIZE, "#f472b6") +
      `<svg class="countdown-ring" width="${PINK_STAR_SIZE}" height="${PINK_STAR_SIZE}" viewBox="0 0 52 52">` +
      `<circle cx="26" cy="26" r="23" fill="none" stroke="#f9a8d4" stroke-width="2.5" ` +
      `stroke-dasharray="144.5" stroke-dashoffset="0" stroke-linecap="round" ` +
      `style="animation: pinkCountdown ${PINK_STAR_LIFETIME}ms linear forwards"></circle>` +
      `</svg></div>`;
    btn.addEventListener("pointerdown", handlePinkCatch);
    area.appendChild(btn);
    pinkEl = btn;
  }

  function removePink() {
    if (pinkEl) { pinkEl.remove(); pinkEl = null; }
  }

  function renderScreens() {
    idleScreen.classList.toggle("hidden", gameState !== "idle");
    overScreen.classList.toggle("hidden", gameState !== "over");

    if (gameState === "over") {
      overScore.textContent = score;
      overSps.textContent = (score / GAME_DURATION).toFixed(1);
      const isHigh = leaderboard[0] && leaderboard[0].score === score && score > 0;
      newHigh.classList.toggle("hidden", !isHigh);
    }
  }

  // ── Modals ────────────────────────────────────────────────────────────────
  function renderLeaderboardModal() {
    const medals = ["🥇", "🥈", "🥉"];
    if (leaderboard.length === 0) {
      lbContent.innerHTML =
        `<p class="lb-empty">No scores yet. Play to set a record!</p>`;
      return;
    }
    lbContent.innerHTML =
      `<div class="lb-list">` +
      leaderboard.map((e, i) => {
        const bg = i === 0 ? "rgba(250,204,21,0.12)" : "rgba(168,85,247,0.08)";
        const bd = i === 0 ? "rgba(250,204,21,0.3)" : "rgba(168,85,247,0.18)";
        const col = i === 0 ? "#fde68a" : "#e8eeff";
        return (
          `<div class="lb-row" style="background:${bg};border:1px solid ${bd}">` +
          `<span class="lb-rank">${medals[i] || i + 1}</span>` +
          `<span class="font-display lb-score" style="color:${col}">${e.score}</span>` +
          `<span class="lb-date">${e.date}</span>` +
          `</div>`
        );
      }).join("") +
      `</div>`;
  }

  function openModal(which) {
    if (which === "howto") {
      modalHowto.classList.remove("hidden");
    } else if (which === "leaderboard") {
      renderLeaderboardModal();
      modalLb.classList.remove("hidden");
    }
  }

  function closeModals() {
    modalHowto.classList.add("hidden");
    modalLb.classList.add("hidden");
  }

  // Clicking the dark backdrop closes; clicking the panel does not.
  [modalHowto, modalLb].forEach((m) => {
    m.addEventListener("click", closeModals);
    m.querySelector(".modal-panel").addEventListener("click", (e) => e.stopPropagation());
    m.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeModals));
  });

  // ── Pink star lifecycle ───────────────────────────────────────────────────
  function schedulePink() {
    if (pinkScheduleTimeout) clearTimeout(pinkScheduleTimeout);
    const delay =
      PINK_STAR_INTERVAL_MIN + Math.random() * (PINK_STAR_INTERVAL_MAX - PINK_STAR_INTERVAL_MIN);

    pinkScheduleTimeout = setTimeout(() => {
      if (gameState !== "playing") return;

      pinkPos = {
        x: PADDING + Math.random() * (window.innerWidth - PINK_STAR_SIZE - PADDING * 2),
        y: PADDING + Math.random() * (window.innerHeight - PINK_STAR_SIZE - PADDING * 2),
      };
      pinkVisible = true;
      renderPink();

      // Auto-expire: missing the pink star costs 1 second
      if (pinkExpireTimeout) clearTimeout(pinkExpireTimeout);
      pinkExpireTimeout = setTimeout(() => {
        if (pinkVisible) {
          pinkVisible = false;
          pinkPos = null;
          removePink();
          if (gameState === "playing") {
            timeLeft = Math.max(0, timeLeft - 1);
            spawnFloating(window.innerWidth / 2, window.innerHeight / 2, "-1s", "#f87171");
            renderHUD();
          }
        }
        schedulePink();
      }, PINK_STAR_LIFETIME);
    }, delay);
  }

  function stopPink() {
    if (pinkExpireTimeout) clearTimeout(pinkExpireTimeout);
    if (pinkScheduleTimeout) clearTimeout(pinkScheduleTimeout);
    pinkVisible = false;
    pinkPos = null;
    removePink();
  }

  // ── Game flow ─────────────────────────────────────────────────────────────
  function startGame() {
    clearInterval(timerId);
    score = 0;
    timeLeft = GAME_DURATION;
    area.querySelectorAll(".float-score").forEach((el) => el.remove());
    stopPink();
    starPos = getRandomPos();
    closeModals();
    gameState = "playing";

    renderScreens();
    renderHUD();
    renderGolden();

    schedulePink();
    timerId = setInterval(tick, 1000);
  }

  function tick() {
    if (timeLeft <= 1) {
      endGame();
    } else {
      timeLeft -= 1;
      renderHUD();
    }
  }

  function endGame() {
    clearInterval(timerId);
    stopPink();
    removeGolden();
    timeLeft = 0;
    gameState = "over";
    leaderboard = addToLeaderboard(score);
    renderHUD();
    renderScreens();
  }

  function handleCatch() {
    if (gameState !== "playing") return;
    const catchX = starPos.x + STAR_SIZE / 2;
    const catchY = starPos.y;
    starPos = getRandomPos();
    score += 1;
    renderGolden();
    renderHUD();
    spawnFloating(catchX, catchY, "+1", "#facc15");
  }

  function handlePinkCatch() {
    if (gameState !== "playing" || !pinkVisible) return;
    if (pinkExpireTimeout) clearTimeout(pinkExpireTimeout);
    const catchX = (pinkPos ? pinkPos.x : window.innerWidth / 2) + PINK_STAR_SIZE / 2;
    const catchY = pinkPos ? pinkPos.y : window.innerHeight / 2;
    pinkVisible = false;
    pinkPos = null;
    removePink();
    timeLeft += 5;
    renderHUD();
    spawnFloating(catchX, catchY, "+5s", "#f9a8d4");
    schedulePink();
  }

  // ── Wire up buttons ───────────────────────────────────────────────────────
  $("btn-play").addEventListener("click", startGame);
  $("btn-again").addEventListener("click", startGame);
  $("btn-howto").addEventListener("click", () => openModal("howto"));
  $("btn-lb-idle").addEventListener("click", () => openModal("leaderboard"));
  $("btn-lb-over").addEventListener("click", () => openModal("leaderboard"));

  // ── Init ──────────────────────────────────────────────────────────────────
  buildStarField();
  layoutNebulas();
  window.addEventListener("resize", layoutNebulas);
  renderHUD();
  renderScreens();
})();
