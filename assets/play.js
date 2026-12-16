/* AllezHopp Play – EventQuest page (/fr/jouer/ and its German, Italian and English versions).
   Loads after i18n.js, i18n-play.js, paths.js, place-names.js, common.js and play-core.js (the rules).
   Data, written by the nightly build (operations/game/build_game.py in the app repository):
     /api/game/daily/<YYYY-MM-DD>.json  the day's five events (same for everyone, never changed once written)
     /api/game/pool.json                every event the game can use (practice games)
   Progress stays in this browser (localStorage "allezhopp-play-v1"): the current game, each day's result, statistics.
   Analytics (Umami, common.js track): Game start, Game guess, Game complete, Game event open, Game share, Game error –
   mode, round and score bands only, never where the player clicked. */
(function () {
  const P = PLAY;
  const STORE = "allezhopp-play-v1";
  const SVG_NS = "http://www.w3.org/2000/svg";
  const CAT_KEY = { sport: "catSport", music: "catMusic", culture: "catCulture", community: "catCommunity" };
  const CAT_ICON = { sport: "i-sport", music: "i-music", culture: "i-culture", community: "i-community" };
  /* Reference cities on the map (rank 2 only when zoomed in enough to read them). */
  const CITIES = [
    ["Zürich", 47.3769, 8.5417, 1], ["Genève", 46.2044, 6.1432, 1], ["Basel", 47.5596, 7.5886, 1], ["Bern", 46.948, 7.4474, 1],
    ["Lausanne", 46.5197, 6.6323, 1], ["Luzern", 47.0502, 8.3093, 1], ["St. Gallen", 47.4245, 9.3767, 1], ["Lugano", 46.0037, 8.9511, 1],
    ["Sion", 46.2331, 7.3606, 1], ["Chur", 46.8499, 9.5329, 1], ["Winterthur", 47.4988, 8.7237, 2], ["Biel/Bienne", 47.1368, 7.2468, 2],
    ["Fribourg", 46.8065, 7.1619, 2], ["Neuchâtel", 46.99, 6.9293, 2], ["Thun", 46.758, 7.628, 2], ["Schaffhausen", 47.6973, 8.6349, 2],
    ["Aarau", 47.3925, 8.0444, 2], ["Bellinzona", 46.1946, 9.0244, 2], ["Delémont", 47.3649, 7.3445, 2], ["Zug", 47.1662, 8.5155, 2],
    ["Solothurn", 47.2088, 7.5323, 2], ["Brig", 46.3159, 7.9877, 2], ["Davos", 46.8027, 9.836, 2], ["Interlaken", 46.6863, 7.8632, 2],
  ].map(([name, lat, lon, rank]) => ({ name, lat, lon, rank }));
  const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const $id = id => document.getElementById(id);
  const t = () => T[lang];
  const nf = n => new Intl.NumberFormat(LOCALE[lang]).format(n);
  const kmf = km => new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(km);
  const locName = n => (typeof PLACE_NAMES !== "undefined" && PLACE_NAMES[n] && PLACE_NAMES[n][lang]) || n;
  const cantonName = c => (t().cantons && t().cantons[c]) || c;
  const shareUrl = () => "https://allezhopp.ch" + location.pathname.replace(/index\.html$/, "");   // this page, in its own language
  const eventHref = slug => pageHref(`/evenements/${slug}/`);

  /* ------------------------------------------------------------ saved progress */
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && s.v === 1 && typeof s.daily === "object") return s;
    } catch (e) {}
    return { v: 1, daily: {}, stats: {}, active: null };
  }
  let S = load();
  function save() {
    try {
      const keys = Object.keys(S.daily).sort();
      while (keys.length > 90) delete S.daily[keys.shift()];
      localStorage.setItem(STORE, JSON.stringify(S));
    } catch (e) {}
  }

  /* ------------------------------------------------------------ data */
  let TODAY = P.swissDate();
  let daily = null, dailyStatus = "loading", pool = null, svgText = null;
  async function getJSON(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("http " + r.status);
    return r.json();
  }
  async function loadAll() {
    show("loading");
    try {
      const [svg, d] = await Promise.all([
        svgText ? svgText : fetch("/assets/play/switzerland.svg?v=2").then(r => { if (!r.ok) throw new Error("map"); return r.text(); }),
        getJSON(`/api/game/daily/${TODAY}.json`).catch(() => undefined),
      ]);
      svgText = svg;
      daily = d && Array.isArray(d.events) && d.events.length === P.ROUNDS ? d : null;
      dailyStatus = daily ? "ok" : d === undefined ? "error" : "missing";
      if (dailyStatus !== "ok") track("Game error", { kind: dailyStatus === "error" ? "daily_load" : "daily_missing" });
    } catch (e) {
      track("Game error", { kind: "map_load" });
      show("error");
      return;
    }
    const a = S.active;
    if (a && !a.done && (a.mode === "practice" || a.date === TODAY)) startGame(a, true);
    else renderHome();
  }
  async function getPool() {
    if (pool) return pool;
    const p = await getJSON("/api/game/pool.json");
    if (!p || !Array.isArray(p.events) || p.events.length < P.ROUNDS) throw new Error("pool");
    pool = p.events;
    return pool;
  }

  /* ------------------------------------------------------------ screens */
  function show(name) {
    for (const s of ["loading", "error", "home", "game", "done"]) $id("pl-" + s).hidden = s !== name;
    document.body.dataset.plScreen = name;
  }

  function renderHome() {
    const now = P.swissDate();
    if (now !== TODAY) { TODAY = now; loadAll(); return; }
    const tt = t();
    const rec = S.daily[TODAY];
    const head = $id("pl-daily-title"), txt = $id("pl-daily-text"), btn = $id("pl-daily-btn"), tiles = $id("pl-daily-tiles");
    $id("pl-daily-date").textContent = new Intl.DateTimeFormat(LOCALE[lang], { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(TODAY + "T12:00:00Z"));
    tiles.hidden = true;
    if (dailyStatus !== "ok") {
      head.textContent = tt.plDailyFallbackTitle;
      txt.textContent = dailyStatus === "error" ? tt.plLoadError : tt.plDailyMissing;
      txt.hidden = false;
      btn.hidden = dailyStatus !== "error";
      btn.textContent = tt.plRetry;
      btn.onclick = loadAll;
    } else {
      head.textContent = tt.plDailyTitle(daily.number);
      btn.hidden = false;
      if (rec && rec.done) {
        txt.textContent = tt.plDailyDone; txt.hidden = false;
        tiles.hidden = false;
        tiles.innerHTML = `<span class="pl-tiles" aria-label="${esc(tt.plTilesLabel)}">${rec.rounds.map(r => P.tile(r.pts)).join(" ")}</span>`
          + `<strong>${nf(rec.total)}</strong> / ${nf(25000)}`;
        btn.textContent = tt.plSeeResults;
        btn.onclick = () => renderDone({ mode: "daily", date: TODAY, number: daily.number, scoring: daily.scoring, events: daily.events,
                                          rounds: rec.rounds, step: "reveal", done: true });
      } else if (rec && rec.rounds.length) {
        txt.hidden = true;
        btn.textContent = tt.plResume(Math.min(rec.rounds.length + 1, P.ROUNDS));
        btn.onclick = () => startDaily();
      } else {
        txt.hidden = true;
        btn.textContent = tt.plPlayDaily;
        btn.onclick = () => startDaily();
      }
    }
    $id("pl-practice-btn").onclick = startPractice;
    renderStats();
    show("home");
  }

  function renderStats() {
    const st = S.stats || {};
    const vals = { played: st.played || 0, best: st.best || 0, streak: P.currentStreak(st, TODAY), practice: st.practice || 0 };
    for (const k in vals) $id("pl-stat-" + k).textContent = nf(vals[k]);
    $id("pl-reset").hidden = !(st.played || st.practice);
  }
  $id("pl-reset").addEventListener("click", () => {
    if (!confirm(t().plResetConfirm)) return;
    S = { v: 1, daily: {}, stats: {}, active: null };
    save(); renderHome();
  });

  /* ------------------------------------------------------------ a game */
  let G = null;   // { mode, date, number, scoring, events, rounds: [{lat, lon, km, pts}], step: "guess"|"reveal", done }

  function startDaily() {
    if (!daily) return;
    const rec = S.daily[TODAY];
    const a = S.active && S.active.mode === "daily" && S.active.date === TODAY ? S.active : null;
    const g = a || { mode: "daily", date: TODAY, number: daily.number, scoring: daily.scoring, events: daily.events,
                     rounds: rec ? rec.rounds.slice() : [], step: "guess", done: false };
    startGame(g, !!(a || (rec && rec.rounds.length)));
  }
  async function startPractice() {
    const btn = $id("pl-practice-btn");
    btn.disabled = true;
    try {
      const all = await getPool();
      let seen = [];
      try { seen = JSON.parse(sessionStorage.getItem("allezhopp-play-seen")) || []; } catch (e) {}
      const events = P.practicePick(all, seen, P.ROUNDS);
      try { sessionStorage.setItem("allezhopp-play-seen", JSON.stringify(seen.concat(events.map(e => e.id)).slice(-200))); } catch (e) {}
      startGame({ mode: "practice", scoring: P.DEFAULT_SCORING, events, rounds: [], step: "guess", done: false }, false);
    } catch (e) {
      track("Game error", { kind: "pool_load" });
      alert(t().plLoadError);
    } finally { btn.disabled = false; }
  }

  function startGame(g, resumed) {
    G = g;
    S.active = G; save();
    track("Game start", { mode: G.mode, language: lang, resumed: String(!!resumed) });
    show("game");
    map.init();
    if (G.done) { renderDone(G); return; }
    if (G.step === "reveal" && G.rounds.length) renderReveal(G.rounds.length - 1, false);
    else renderGuess();
  }

  function roundIndex() { return G.step === "reveal" ? G.rounds.length - 1 : G.rounds.length; }
  function scoreSoFar() { return G.rounds.reduce((s, r) => s + r.pts, 0); }
  function renderBar() {
    const tt = t();
    $id("pl-mode").textContent = G.mode === "daily" ? tt.plDailyTitle(G.number) : tt.plModePractice;
    $id("pl-round").textContent = tt.plRound(roundIndex() + 1, P.ROUNDS);
    $id("pl-score").textContent = nf(scoreSoFar());
    $id("pl-progress").innerHTML = G.events.map((e, i) => {
      const r = G.rounds[i];
      const cls = r ? "done" : i === roundIndex() ? "now" : "";
      return `<span class="${cls}">${r ? P.tile(r.pts) : ""}</span>`;
    }).join("");
  }

  function monthText(ev) {
    if (!ev.start) return null;
    return new Intl.DateTimeFormat(LOCALE[lang], { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(ev.start + "T12:00:00Z"));
  }
  function datesText(ev) {
    if (!ev.start) return T[lang].datesTbc || "";
    const z = { timeZone: "UTC" };
    const a = new Date(ev.start + "T12:00:00Z"), b = new Date((ev.end || ev.start) + "T12:00:00Z");
    if (ev.prec === "month") return new Intl.DateTimeFormat(LOCALE[lang], { month: "long", year: "numeric", ...z }).format(a);
    const f = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", year: "numeric", ...z });
    const s = (!ev.end || ev.end === ev.start) ? f.format(a) : f.formatRange(a, b);
    return ev.prec === "approximate" && T[lang].approx ? T[lang].approx + " " + s : s;
  }
  /* A clue must not give the answer away: the town's names (in every language) become "…". */
  function maskTown(ev, s) {
    const names = new Set([ev.town, locName(ev.town), ...((typeof PLACE_NAMES !== "undefined" && PLACE_NAMES[ev.town]) ? Object.values(PLACE_NAMES[ev.town]) : []),
      ...String(ev.town).split(/[\/]/)].filter(n => n && n.length >= 3));
    for (const n of names) s = s.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "…");
    return s;
  }
  /* The volunteer roles as a clue. */
  function rolesClue(ev) {
    const r = ev.roles && (ev.roles[lang] || ev.roles.fr);
    if (!r) return null;
    const s = maskTown(ev, r.replace(/\s*\n+\s*/g, ", "));
    return s.length > 160 ? s.slice(0, 159).replace(/[\s,;:]+\S*$/, "") + "…" : s;
  }
  /* What the event is: its written description (data/game_about.json), else a sentence from its category, frequency and
     organizer (left out when it only repeats the event's name). */
  const simple = x => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  function aboutText(ev, masked) {
    let s = ev.about && (ev.about[lang] || ev.about.fr);
    if (!s) {
      const org = simple(ev.org), name = simple(ev.name);
      const showOrg = org && !name.includes(org) && !org.includes(name) && org.slice(0, 12) !== name.slice(0, 12);
      s = t().plBuilt(ev.category, ev.rec, showOrg ? ev.org : null);
    }
    return masked ? maskTown(ev, s) : s;
  }
  /* The category's colour and icon, with the precise kind of event when known (trail running, Swiss wrestling…). */
  function catChip(ev) {
    const cat = t()[CAT_KEY[ev.category]] || ev.category, type = ev.type && (ev.type[lang] || ev.type.fr);
    return `<span class="cat ${esc(ev.category)}"${type ? ` title="${esc(cat)}"` : ""}><span class="ic"><svg aria-hidden="true"><use href="#${CAT_ICON[ev.category] || "i-star"}"/></svg></span>`
      + `<span class="cat-t">${esc(type || cat)}</span></span>`;
  }
  /* The event's photo as a clue: photos only (a logo often spells out the town), the credit's town hidden too.
     On phones it is a small picture beside the name; a tap shows it full width. */
  function cluePhoto(ev) {
    if (!ev.image || !ev.image.url || ev.image.fit === "contain" || ev.image.clue === false) return "";
    const tt = t(), credit = ev.image.credit ? maskTown(ev, ev.image.credit) : "";
    return `<figure class="pl-img pl-clue-img"><button type="button" class="pl-clue-zoom" aria-expanded="false" aria-label="${esc(tt.plPhotoZoom)}">`
      + `<img src="${esc(ev.image.url)}" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()"></button>`
      + (credit ? `<figcaption>${esc(tt.plPhoto + tt.plSep + credit)}</figcaption>` : "") + "</figure>";
  }

  function renderGuess() {
    const tt = t(), ev = G.events[roundIndex()];
    renderBar();
    const facts = [];
    const m = monthText(ev);
    const roles = rolesClue(ev);
    if (roles) facts.push(`<div><dt>${esc(tt.plVolunteers)}</dt><dd>${esc(roles)}</dd></div>`);
    $id("pl-panel").innerHTML = `
      <div class="pl-clue">
        ${cluePhoto(ev)}
        <div class="pl-chips">${catChip(ev)}${m ? `<span class="pl-when"><svg aria-hidden="true"><use href="#i-cal"/></svg><span class="sr-only">${esc(tt.plWhen + tt.plSep)}</span>${esc(m)}</span>` : ""}</div>
        <h2 class="pl-ev-name" id="pl-ev-name" tabindex="-1">${esc(ev.name)}</h2>
        <p class="pl-about">${esc(aboutText(ev, true))}</p>
        ${facts.length ? `<dl class="pl-facts">${facts.join("")}</dl>` : ""}
        <p class="pl-q">${esc(tt.plQuestion)}</p>
        <p class="pl-q-hint">${esc(tt.plHowNote)}</p>
      </div>`;
    const zoom = $id("pl-panel").querySelector(".pl-clue-zoom");
    if (zoom) zoom.addEventListener("click", () => {
      const fig = zoom.closest("figure"), big = !fig.classList.contains("is-big");
      fig.classList.toggle("is-big", big);
      zoom.setAttribute("aria-expanded", String(big));
    });
    $id("pl-confirm").hidden = false;
    $id("pl-next").hidden = true;
    $id("pl-game").classList.remove("is-reveal");
    map.setGuessMode();
    updateConfirm();
    $id("pl-ev-name").focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: REDUCED ? "auto" : "smooth" });
  }
  function updateConfirm() {
    const b = $id("pl-confirm"), has = !!map.pin;
    b.disabled = !has;
    b.textContent = has ? t().plConfirm : t().plTapMap;
    b.classList.toggle("is-waiting", !has);
  }

  function confirmGuess() {
    if (!G || G.step !== "guess" || !map.pin) return;
    const i = G.rounds.length, ev = G.events[i];
    if (!ev) return;
    const ll = P.fromMap(map.pin.x, map.pin.y);
    const km = P.distanceKm(ll.lat, ll.lon, ev.lat, ev.lon);
    if (!Number.isFinite(km)) return;
    const pts = P.roundScore(km, G.scoring);
    G.rounds.push({ lat: +ll.lat.toFixed(4), lon: +ll.lon.toFixed(4), km: +km.toFixed(2), pts });
    G.step = "reveal";
    if (G.mode === "daily") S.daily[G.date] = { number: G.number, rounds: G.rounds.slice(), done: false };
    save();
    track("Game guess", { mode: G.mode, round: String(i + 1), points: P.band(pts) });
    renderReveal(i, true);
  }
  $id("pl-confirm").addEventListener("click", confirmGuess);

  function renderReveal(i, animate) {
    const tt = t(), ev = G.events[i], r = G.rounds[i];
    renderBar();
    const img = ev.image && ev.image.url
      ? `<figure class="pl-img ${ev.image.fit === "contain" ? "contain" : ""}"><img src="${esc(ev.image.url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()">`
        + (ev.image.credit ? `<figcaption>${esc(tt.plPhoto + tt.plSep + ev.image.credit)}</figcaption>` : "") + "</figure>" : "";
    $id("pl-panel").innerHTML = `
      <div class="pl-result">
        <p class="pl-feedback" id="pl-feedback" tabindex="-1"><span class="pl-emoji" aria-hidden="true">${ROUND_EMOJI[P.roundLevel(r.km)]}</span> ${esc(tt.plFeedbacks[P.roundLevel(r.km)])}</p>
        <p class="pl-pts"><span class="pl-tile" aria-hidden="true">${P.tile(r.pts)}</span><strong id="pl-pts-n">${nf(animate && !REDUCED ? 0 : r.pts)}</strong> ${esc(tt.plPoints)}</p>
        <p class="pl-away">${esc(tt.plAway(kmf(r.km)))}</p>
        <article class="pl-ev">
          ${img}
          <div class="pl-ev-body">
            ${catChip(ev)}
            <h2 class="pl-ev-title">${esc(ev.name)}</h2>
            <p class="pl-about">${esc(aboutText(ev, false))}</p>
            <p class="pl-ev-line"><svg aria-hidden="true"><use href="#i-pin"/></svg><span>${ev.venue ? esc(ev.venue) + ", " : ""}${esc(locName(ev.town))} · ${esc(cantonName(ev.canton))}</span></p>
            <p class="pl-ev-line"><svg aria-hidden="true"><use href="#i-cal"/></svg><span>${esc(tt.plNextEdition + tt.plSep + datesText(ev))}</span></p>
            <a class="btn btn-soft pl-explore" href="${esc(eventHref(ev.slug))}" target="_blank" rel="noopener" data-round="${i + 1}">${esc(tt.plExplore)} <svg aria-hidden="true"><use href="#i-out"/></svg></a>
          </div>
        </article>
      </div>`;
    $id("pl-confirm").hidden = true;
    $id("pl-game").classList.add("is-reveal");
    if (matchMedia("(max-width: 899px)").matches) $id("pl-game").scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
    const next = $id("pl-next");
    next.hidden = false;
    next.textContent = i + 1 >= P.ROUNDS ? tt.plFinish : tt.plNext;
    map.reveal({ lat: r.lat, lon: r.lon }, ev, animate);
    if (animate && !REDUCED) countUp($id("pl-pts-n"), r.pts, 900);
    if (animate && P.roundLevel(r.km) <= 2) confetti([48, 34, 22][P.roundLevel(r.km)]);   // within 40 km
    $id("pl-feedback").focus({ preventScroll: true });
  }
  const ROUND_EMOJI = ["🎯", "🌟", "👏", "🧭", "🏔️", "💡"];   // by P.roundLevel, like tt.plFeedbacks
  const doneEmoji = s => ["🏆", "🎉", "🌟", "🧭", "🎒"][P.totalLevel(s)];
  /* A short burst of confetti for a great round or game (none when the system asks for less motion). */
  function confetti(n) {
    if (REDUCED) return;
    const box = document.createElement("div");
    box.className = "pl-confetti";
    box.setAttribute("aria-hidden", "true");
    const colors = ["#5BB8F5", "#4FD1A5", "#FFC857", "#FF8A5B", "#B38CFF", "#FF6FA1"];
    for (let i = 0; i < n; i++) {
      const c = document.createElement("i");
      c.style.left = (5 + Math.random() * 90) + "%";
      c.style.background = colors[i % colors.length];
      c.style.setProperty("--dx", ((Math.random() - .5) * 160).toFixed(0) + "px");
      c.style.setProperty("--rot", ((Math.random() - .5) * 1080).toFixed(0) + "deg");
      c.style.animationDelay = (Math.random() * 180).toFixed(0) + "ms";
      c.style.animationDuration = (1100 + Math.random() * 700).toFixed(0) + "ms";
      if (i % 3 === 0) c.style.borderRadius = "50%";
      box.appendChild(c);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 2200);
  }
  function countUp(el, to, ms) {
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = nf(Math.round(to * e));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  $id("pl-next").addEventListener("click", () => {
    if (!G || G.step !== "reveal") return;
    if (G.rounds.length >= P.ROUNDS) finish();
    else { G.step = "guess"; save(); renderGuess(); }
  });

  function finish() {
    G.done = true; G.step = "reveal";
    const total = scoreSoFar();
    if (G.mode === "daily") {
      S.daily[G.date] = { number: G.number, rounds: G.rounds.slice(), done: true, total };
      S.stats = P.addDaily(S.stats, G.date, total);
    } else {
      S.stats = Object.assign({}, S.stats, { practice: (S.stats.practice || 0) + 1, practiceBest: Math.max(S.stats.practiceBest || 0, total) });
    }
    save();
    track("Game complete", { mode: G.mode, score: P.totalBand(total) });
    renderDone(G);
    if (P.totalLevel(total) <= 1) confetti(60);   // 22,000 and more
  }

  function renderDone(g) {
    G = g;
    const tt = t(), total = g.rounds.reduce((s, r) => s + r.pts, 0);
    show("done");
    $id("pl-done-mode").textContent = g.mode === "daily" ? tt.plDailyTitle(g.number) : tt.plModePractice;
    $id("pl-done-title-t").textContent = tt.plDoneTitles[P.totalLevel(total)];
    $id("pl-done-emoji").textContent = doneEmoji(total);
    $id("pl-done-total").textContent = nf(total);
    $id("pl-done-max").textContent = nf(25000);
    $id("pl-done-tiles").textContent = g.rounds.map(r => P.tile(r.pts)).join(" ");
    $id("pl-done-tiles").setAttribute("aria-label", tt.plTilesLabel + tt.plSep + g.rounds.map(r => nf(r.pts)).join(", "));
    $id("pl-done-list").innerHTML = g.events.map((ev, i) => {
      const r = g.rounds[i];
      return `<li><span class="pl-tile" aria-hidden="true">${P.tile(r.pts)}</span>
        <span class="pl-dl-main"><a href="${esc(eventHref(ev.slug))}" target="_blank" rel="noopener" data-round="${i + 1}">${esc(ev.name)}</a>
        <span class="pl-dl-about">${esc(aboutText(ev, false))}</span>
        <span class="pl-dl-sub">${esc(locName(ev.town))} · ${esc(cantonName(ev.canton))} · ${esc(datesText(ev))}</span></span>
        <span class="pl-dl-pts"><strong>${nf(r.pts)}</strong><span>${esc(kmf(r.km))} km</span></span></li>`;
    }).join("");
    $id("pl-tomorrow").hidden = g.mode !== "daily";
    $id("pl-share-msg").hidden = true;
    $id("pl-done-title").focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  /* links to event pages: count them (the game stays saved, the link opens in a new tab) */
  document.addEventListener("click", e => {
    const a = e.target.closest("a[data-round]");
    if (a && G) track("Game event open", { mode: G.mode, round: a.dataset.round, from: a.closest("#pl-done") ? "results" : "reveal" });
  });

  $id("pl-quit").addEventListener("click", () => {
    if (G && G.mode === "practice") { S.active = null; save(); }
    renderHome();
  });
  $id("pl-again").addEventListener("click", startPractice);
  $id("pl-home-btn").addEventListener("click", () => { if (G && G.mode === "practice") { S.active = null; save(); } renderHome(); });

  /* ------------------------------------------------------------ share */
  $id("pl-share").addEventListener("click", async () => {
    const tt = t(), g = G, total = g.rounds.reduce((s, r) => s + r.pts, 0);
    const text = tt.plShareText({ n: g.mode === "daily" ? g.number : null, tiles: g.rounds.map(r => P.tile(r.pts)).join(" "), score: nf(total), url: shareUrl() });
    const msg = $id("pl-share-msg");
    if (navigator.share) {
      try { await navigator.share({ text }); track("Game share", { mode: g.mode, method: "share" }); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      showMsg(msg, tt.plCopied);
      track("Game share", { mode: g.mode, method: "copy" });
    } catch (e) {
      showMsg(msg, tt.plShareFail, true);
    }
  });

  /* ------------------------------------------------------------ the map */
  const map = (function () {
    const box = $id("pl-map");
    const live = $id("pl-live");
    let svg = null, gCities, gMarks, vb, base, k = 1, mode = "guess", anim = null;
    const BOUNDS = { x: -6, y: -6, w: 370, h: 244 };
    const MIN_W = 45;   // km across at the closest zoom: the map is drawn at 1:10 million
    const m = { pin: null };

    function el(name, attrs, parent) {
      const n = document.createElementNS(SVG_NS, name);
      for (const a in attrs) n.setAttribute(a, attrs[a]);
      if (parent) parent.appendChild(n);
      return n;
    }
    function init() {
      if (svg) { resize(true); return; }
      box.insertAdjacentHTML("afterbegin", svgText);
      svg = box.querySelector("svg");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("aria-hidden", "true");
      gCities = el("g", { class: "pm-cities" }, svg);
      gMarks = el("g", { class: "pm-marks" }, svg);
      for (const c of CITIES) {
        const p = P.toMap(c.lat, c.lon);
        const g = el("g", { class: "pm-city r" + c.rank, "data-x": p.x, "data-y": p.y }, gCities);
        el("circle", { r: 2.6 }, g);
        const tx = el("text", { x: 5, y: 4 }, g);
        tx.textContent = locName(c.name);
      }
      bind();
      new ResizeObserver(() => resize(false)).observe(box);
      resize(true);
    }
    function resize(reset) {
      const r = box.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const aspect = r.width / r.height;
      base = aspect > BOUNDS.w / BOUNDS.h
        ? { w: BOUNDS.h * aspect, h: BOUNDS.h, x: BOUNDS.x + BOUNDS.w / 2 - BOUNDS.h * aspect / 2, y: BOUNDS.y }
        : { w: BOUNDS.w, h: BOUNDS.w / aspect, x: BOUNDS.x, y: BOUNDS.y + BOUNDS.h / 2 - BOUNDS.w / aspect / 2 };
      if (reset || !vb) vb = Object.assign({}, base);
      else {   // keep the centre and zoom, new shape
        const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2, w = Math.min(vb.w, base.w), h = w / aspect;
        vb = { x: cx - w / 2, y: cy - h / 2, w, h };
      }
      apply();
    }
    function clampVB(v) {
      const aspect = base.w / base.h;
      let w = Math.max(MIN_W, Math.min(base.w, v.w)), h = w / aspect;
      let cx = v.x + v.w / 2, cy = v.y + v.h / 2;
      if (w >= base.w - 1e-6) { cx = base.x + base.w / 2; cy = base.y + base.h / 2; }
      cx = Math.max(BOUNDS.x, Math.min(BOUNDS.x + BOUNDS.w, cx));
      cy = Math.max(BOUNDS.y, Math.min(BOUNDS.y + BOUNDS.h, cy));
      return { x: cx - w / 2, y: cy - h / 2, w, h };
    }
    function apply() {
      vb = clampVB(vb);
      svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
      const r = svg.getBoundingClientRect();
      k = vb.w / (r.width || 1);
      box.classList.toggle("zoomed", k < 0.85);
      box.style.setProperty("--k", k);
      for (const g of gCities.children) g.setAttribute("transform", `translate(${g.dataset.x} ${g.dataset.y}) scale(${k})`);
      for (const g of gMarks.querySelectorAll("[data-x]")) g.setAttribute("transform", `translate(${g.dataset.x} ${g.dataset.y}) scale(${k})`);
      const line = gMarks.querySelector(".pm-line");
      if (line) { line.setAttribute("stroke-width", 3 * k); line.setAttribute("stroke-dasharray", `${7 * k} ${6 * k}`); }
      $id("pl-zoom-out").disabled = vb.w >= base.w - 1e-6;
      $id("pl-zoom-in").disabled = vb.w <= MIN_W + 1e-6;
    }
    function toMapPt(cx, cy) {
      const r = svg.getBoundingClientRect();
      return { x: vb.x + (cx - r.left) / r.width * vb.w, y: vb.y + (cy - r.top) / r.height * vb.h, fx: (cx - r.left) / r.width, fy: (cy - r.top) / r.height };
    }
    function zoomTo(mx, my, fx, fy, w) {
      const h = w * base.h / base.w;
      vb = { x: mx - fx * w, y: my - fy * h, w, h };
      apply();
    }
    function zoomBy(f, cx, cy) {
      stopAnim();
      const p = cx == null ? (m.pin && mode === "guess" && inView(m.pin) ? { x: m.pin.x, y: m.pin.y, fx: (m.pin.x - vb.x) / vb.w, fy: (m.pin.y - vb.y) / vb.h }
        : { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2, fx: .5, fy: .5 }) : toMapPt(cx, cy);
      zoomTo(p.x, p.y, p.fx, p.fy, vb.w / f);
    }
    const inView = p => p.x >= vb.x && p.x <= vb.x + vb.w && p.y >= vb.y && p.y <= vb.y + vb.h;

    /* markers are drawn in screen pixels and scaled by k, so they keep their size at every zoom */
    function marker(cls, x, y, label) {
      let g = gMarks.querySelector("." + cls);
      if (!g) {
        g = el("g", { class: cls }, gMarks);
        const inner = el("g", { class: "pm-pop" }, g);
        if (cls === "pm-guess") {
          el("path", { class: "pm-pin", d: "M0 0C-2.5-6.5-11-11.5-11-20A11 11 0 1 1 11-20C11-11.5 2.5-6.5 0 0Z" }, inner);
          el("circle", { class: "pm-pin-dot", cx: 0, cy: -20, r: 4.2 }, inner);
        } else {
          el("circle", { class: "pm-ans-ring", r: 13 }, inner);
          el("circle", { class: "pm-ans-dot", r: 6.5 }, inner);
        }
        if (label != null) {
          const tx = el("text", { class: "pm-label", x: cls === "pm-guess" ? 14 : 17, y: cls === "pm-guess" ? -16 : 5 }, inner);
          tx.textContent = label;
        }
      }
      g.dataset.x = x; g.dataset.y = y;
      g.setAttribute("transform", `translate(${x} ${y}) scale(${k})`);
      return g;
    }
    function clearMarks() { gMarks.textContent = ""; }

    function setPin(x, y, announce) {
      x = Math.max(BOUNDS.x, Math.min(BOUNDS.x + BOUNDS.w, x));
      y = Math.max(BOUNDS.y, Math.min(BOUNDS.y + BOUNDS.h, y));
      const first = !m.pin;
      m.pin = { x, y };
      const g = marker("pm-guess", x, y, null);
      if (first && !REDUCED) { g.classList.remove("drop"); void g.getBBox(); g.classList.add("drop"); }
      updateConfirm();
      if (announce) say();
    }
    let sayT = null;
    function say() {
      clearTimeout(sayT);
      sayT = setTimeout(() => {
        if (!m.pin) return;
        const ll = P.fromMap(m.pin.x, m.pin.y), n = P.nearest(ll.lat, ll.lon, CITIES);
        if (n) live.textContent = t().plPinNear(Math.round(n.km), t().plDir[n.dir], locName(n.city.name));
      }, 250);
    }

    function setGuessMode() {
      mode = "guess";
      stopAnim();
      clearMarks();
      m.pin = null;
      box.classList.remove("revealed");
      box.classList.add("guessing");
      for (const g of gCities.children) g.classList.remove("near");
      vb = Object.assign({}, base);
      apply();
    }

    function reveal(guess, ev, animate) {
      mode = "reveal";
      box.classList.remove("guessing");
      box.classList.add("revealed");
      clearMarks();
      const a = P.toMap(guess.lat, guess.lon), b = P.toMap(ev.lat, ev.lon);
      m.pin = null;
      const line = el("line", { class: "pm-line", x1: a.x, y1: a.y, x2: b.x, y2: b.y }, gMarks);
      marker("pm-guess", a.x, a.y, null);
      const ans = marker("pm-answer", b.x, b.y, locName(ev.town));
      for (const g of gCities.children) g.classList.toggle("near", Math.hypot(g.dataset.x - b.x, g.dataset.y - b.y) < 6);
      if (animate && !REDUCED) { line.classList.add("draw"); ans.classList.add("drop", "late"); }
      // frame both points
      const pad = 0.42, minW = 110;
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const aspect = base.w / base.h;
      let w = Math.max(minW, (x1 - x0) * (1 + 2 * pad), (y1 - y0) * (1 + 2 * pad) * aspect);
      w = Math.min(w, base.w);
      const h = w / aspect;
      const target = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2 - h * 0.03, w, h };
      if (animate && !REDUCED) animateTo(target, 700); else { vb = target; apply(); }
    }
    function animateTo(target, ms) {
      stopAnim();
      const from = Object.assign({}, vb), t0 = performance.now();
      const step = now => {
        const q = Math.min(1, (now - t0) / ms), e = q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
        vb = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, w: from.w + (target.w - from.w) * e, h: from.h + (target.h - from.h) * e };
        apply();
        anim = q < 1 ? requestAnimationFrame(step) : null;
      };
      anim = requestAnimationFrame(step);
    }
    function stopAnim() { if (anim) cancelAnimationFrame(anim); anim = null; }

    /* pointer: tap = drop the pin, drag = pan (or move the pin when it starts on it), two fingers = zoom */
    function bind() {
      const pts = new Map();
      let start = null, moved = false, dragPin = false, last = null, pinch = null, grab = { x: 0, y: 0 };
      svg.addEventListener("pointerdown", e => {
        if (e.button > 0) return;
        stopAnim();
        svg.setPointerCapture(e.pointerId);
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 1) {
          start = { x: e.clientX, y: e.clientY }; last = start; moved = false;
          dragPin = mode === "guess" && !!m.pin && !!e.target.closest(".pm-guess");
          if (dragPin) { const p = toMapPt(e.clientX, e.clientY); grab = { x: m.pin.x - p.x, y: m.pin.y - p.y }; }
        } else if (pts.size === 2) {
          const [p1, p2] = [...pts.values()];
          pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } };
          moved = true; dragPin = false;
        }
      });
      svg.addEventListener("pointermove", e => {
        if (!pts.has(e.pointerId)) return;
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pts.size === 2 && pinch) {
          const [p1, p2] = [...pts.values()];
          const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
          const before = toMapPt(pinch.mid.x, pinch.mid.y), after = toMapPt(mid.x, mid.y);
          zoomTo(before.x, before.y, after.fx, after.fy, vb.w * pinch.d / (d || 1));
          pinch = { d, mid };
          return;
        }
        if (pts.size !== 1 || !start) return;
        if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) moved = true;
        if (!moved) return;
        if (dragPin) { const p = toMapPt(e.clientX, e.clientY); setPin(p.x + grab.x, p.y + grab.y, false); }
        else {
          const r = svg.getBoundingClientRect();
          vb.x -= (e.clientX - last.x) / r.width * vb.w;
          vb.y -= (e.clientY - last.y) / r.height * vb.h;
          apply();
          box.classList.add("panning");
        }
        last = { x: e.clientX, y: e.clientY };
      });
      const end = e => {
        if (!pts.has(e.pointerId)) return;
        pts.delete(e.pointerId);
        if (pts.size < 2) pinch = null;
        if (pts.size === 0) {
          box.classList.remove("panning");
          if (e.type === "pointerup" && !moved && mode === "guess") { const p = toMapPt(e.clientX, e.clientY); setPin(p.x, p.y, true); }
          else if (dragPin) say();
          start = null; dragPin = false;
        } else if (pts.size === 1) {
          const [p] = [...pts.values()]; start = p; last = p; moved = true;
        }
      };
      svg.addEventListener("pointerup", end);
      svg.addEventListener("pointercancel", end);
      svg.addEventListener("wheel", e => {
        e.preventDefault();
        zoomBy(Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.004), e.clientX, e.clientY);
      }, { passive: false });

      box.addEventListener("keydown", e => {
        if (e.target !== box) return;
        const step = vb.w / 36 * (e.shiftKey ? 5 : 1);
        const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (mv && mode === "guess") {
          e.preventDefault();
          const p = m.pin || { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
          setPin(p.x + mv[0] * (m.pin ? step : 0), p.y + mv[1] * (m.pin ? step : 0), true);
          if (!inView(m.pin)) { vb.x = m.pin.x - vb.w / 2; vb.y = m.pin.y - vb.h / 2; apply(); }
        } else if (mv) {
          e.preventDefault(); vb.x += mv[0] * step; vb.y += mv[1] * step; apply();
        } else if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomBy(1.5); }
        else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomBy(1 / 1.5); }
        else if (e.key === "0") { e.preventDefault(); vb = Object.assign({}, base); apply(); }
        else if (e.key === "Enter" && mode === "guess" && m.pin) { e.preventDefault(); confirmGuess(); }
      });
      $id("pl-zoom-in").addEventListener("click", () => zoomBy(1.6));
      $id("pl-zoom-out").addEventListener("click", () => zoomBy(1 / 1.6));
      $id("pl-zoom-reset").addEventListener("click", () => { stopAnim(); vb = Object.assign({}, base); apply(); });
    }

    return { init, setGuessMode, reveal, get pin() { return m.pin; } };
  })();

  /* ------------------------------------------------------------ start */
  window.onLangChange = () => {};
  initLang();
  $id("pl-retry").addEventListener("click", loadAll);
  loadAll();
})();
