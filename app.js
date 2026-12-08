const STORAGE_KEY = "squadup-prototype-v1";
const sports = [
  { name: "All sports", emoji: "⚡" },
  { name: "Basketball", emoji: "🏀" },
  { name: "Soccer", emoji: "⚽" },
  { name: "Padel", emoji: "🎾" },
  { name: "Volleyball", emoji: "🏐" },
];
const starterPeople = [
  { name: "Marcus Vance", initials: "MV" },
  { name: "Alex Chen", initials: "AC" },
  { name: "Sam Rivera", initials: "SR" },
  { name: "Jordan Lee", initials: "JL" },
  { name: "Tariq Moore", initials: "TM" },
  { name: "Casey Park", initials: "CP" },
];

function atOffset(days, hour, minute = 0) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function nextSaturday() {
  const now = new Date();
  const days = ((6 - now.getDay() + 7) % 7) || 7;
  return days;
}

function createStarterEvents() {
  return [
    {
      id: "mission-bay-run",
      title: "Mission Bay Run & Gun",
      subtitle: "Sunset 5v5 pickup match",
      sport: "Basketball",
      format: "5v5 Full Court",
      startsAt: new Date(Date.now() + 2.25 * 60 * 60 * 1000).toISOString(),
      venue: "Mission Bay Courts",
      address: "945 4th St, San Francisco",
      distance: "0.8 mi",
      capacity: 8,
      joined: 6,
      fee: 800,
      courtShare: 650,
      extras: 150,
      host: "Marcus Vance",
      hostInitials: "MV",
      verified: true,
      rating: "4.9",
      rules: ["Non-marking shoes required", "Arrive 10 minutes before tip-off", "Keep it competitive, keep it respectful", "Indoor court — game is on, rain or shine"],
      roster: starterPeople.slice(0, 6),
      featured: true,
    },
    {
      id: "soma-lights",
      title: "SoMa Under-the-Lights",
      subtitle: "Co-ed turf pickup",
      sport: "Soccer",
      format: "7v7 Co-ed",
      startsAt: atOffset(1, 19, 30),
      venue: "SoMa Turf Fields",
      address: "700 Folsom St, San Francisco",
      distance: "1.2 mi",
      capacity: 16,
      joined: 12,
      fee: 1200,
      courtShare: 1000,
      extras: 200,
      host: "Alex Chen",
      hostInitials: "AC",
      verified: true,
      rating: "4.8",
      rules: ["Bring light and dark jerseys", "Shin guards recommended", "Respect the referee"],
      roster: starterPeople.slice(0, 6),
    },
    {
      id: "weekend-padel",
      title: "Weekend Padel Social",
      subtitle: "Doubles, all levels",
      sport: "Padel",
      format: "Doubles",
      startsAt: atOffset(nextSaturday(), 10, 0),
      venue: "Bay Club South San Francisco",
      address: "501 Carter St, South San Francisco",
      distance: "3.4 mi",
      capacity: 4,
      joined: 2,
      fee: 1800,
      courtShare: 1500,
      extras: 300,
      host: "Sam Rivera",
      hostInitials: "SR",
      verified: true,
      rating: "5.0",
      rules: ["Paddles available to borrow", "Arrive 10 minutes early", "Water provided"],
      roster: starterPeople.slice(0, 2),
    },
  ];
}

function freshState() {
  return {
    screen: "explore",
    eventId: "mission-bay-run",
    sport: "All sports",
    dateFilter: "Today",
    search: "",
    authTab: "signup",
    skill: "Intermediate",
    user: null,
    events: createStarterEvents(),
    messages: [
      { name: "Marcus", initials: "MV", text: "Bring dark & light jerseys! Court 2 is reserved under my name.", time: "4:05 PM" },
      { name: "Alex", initials: "AC", text: "I can bring a spare ball 🏀", time: "4:12 PM" },
      { name: "Sam", initials: "SR", text: "On my way — see everyone soon!", time: "4:18 PM" },
    ],
    teams: {
      light: ["Alex", "Tariq", "Sam"],
      dark: ["Marcus", "Jordan", "You"],
    },
  };
}

function loadState() {
  const initial = freshState();
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return initial;
    const parsed = JSON.parse(saved);
    if (!parsed || !Array.isArray(parsed.events) || !Array.isArray(parsed.messages)) return initial;
    return { ...initial, ...parsed };
  } catch (error) {
    console.error("Could not load saved SquadUp prototype data.", error);
    return initial;
  }
}

const state = loadState();
const view = document.querySelector("#view");
const overlayRoot = document.querySelector("#overlay-root");
let toastTimer;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Could not save SquadUp prototype data.", error);
    showToast("Your browser could not save this change.", true);
  }
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function money(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function displayDate(value) {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(new Date(value));
}

function displayTime(value) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function dayKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function weekendDate(value) {
  return [0, 6].includes(new Date(value).getDay());
}

function dateMatches(event) {
  const date = new Date(event.startsAt);
  const now = new Date();
  if (state.dateFilter === "Today") return dayKey(event.startsAt) === dayKey(now);
  if (state.dateFilter === "Tomorrow") {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return dayKey(event.startsAt) === dayKey(tomorrow);
  }
  return weekendDate(date);
}

function currentEvent() {
  return state.events.find((event) => event.id === state.eventId) || state.events[0];
}

function updateProfile() {
  const avatar = document.querySelector("#profile-avatar");
  if (avatar) avatar.textContent = state.user?.name?.trim()?.slice(0, 1).toUpperCase() || "?";
}

function setScreen(screen) {
  state.screen = screen;
  overlayRoot.innerHTML = "";
  persist();
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showToast(message, isError = false) {
  const root = document.querySelector("#toast-root");
  root.innerHTML = `<div class="toast${isError ? " error" : ""}" role="status">${escapeHTML(message)}</div>`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { root.innerHTML = ""; }, 2800);
}

function pageHeading(eyebrow, title, copy, action = "") {
  return `<div class="page-heading"><div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1><p class="subheading">${copy}</p></div>${action}</div>`;
}

function eventCard(event) {
  const percent = Math.min(100, (event.joined / event.capacity) * 100);
  const artClass = event.sport.toLowerCase();
  return `<article class="event-card" data-action="details" data-id="${escapeHTML(event.id)}" tabindex="0" role="button" aria-label="View ${escapeHTML(event.title)}">
    <div class="event-art ${artClass}"><span class="pill">${escapeHTML(event.sport)} · ${escapeHTML(event.format)}</span><span class="art-symbol" aria-hidden="true">${sports.find((sport) => sport.name === event.sport)?.emoji || "🏆"}</span></div>
    <div class="event-info"><span class="eyebrow">${escapeHTML(displayDate(event.startsAt))} · ${escapeHTML(displayTime(event.startsAt))} · ${escapeHTML(event.distance)}</span><h3>${escapeHTML(event.title)}</h3><p class="event-venue">⌖ ${escapeHTML(event.venue)}</p>
      <div class="event-card-bottom"><div style="flex:1"><div class="roster-text">${event.joined} / ${event.capacity} players confirmed</div><div class="roster-bar"><span style="width:${percent}%"></span></div></div><span class="fee">${money(event.fee)}</span></div>
    </div></article>`;
}

function renderExplore() {
  const featured = state.events.find((event) => event.featured) || state.events[0];
  const filtered = state.events.filter((event) => {
    const sportMatches = state.sport === "All sports" || event.sport === state.sport;
    const query = state.search.trim().toLowerCase();
    const textMatches = !query || `${event.title} ${event.sport} ${event.venue} ${event.format}`.toLowerCase().includes(query);
    return sportMatches && textMatches && dateMatches(event);
  });
  const dates = ["Today", "Tomorrow", "Weekend"];
  view.innerHTML = `${pageHeading("Your next game is out there", "Find your people. <span class='accent'>Play more.</span>", "Pick a game, split the court, and meet your next favorite teammates.")}
    <div class="search-row"><label class="search-field"><span aria-hidden="true">⌕</span><input id="event-search" type="search" value="${escapeHTML(state.search)}" placeholder="Search games, sports, or venues" aria-label="Search events"></label><button class="filter-button" type="button" data-action="filters" aria-label="Event filters">☷</button></div>
    <div class="chip-row" aria-label="Filter by sport">${sports.map((sport) => `<button class="chip${state.sport === sport.name ? " active" : ""}" type="button" data-action="sport" data-value="${escapeHTML(sport.name)}">${sport.emoji} ${escapeHTML(sport.name)}</button>`).join("")}</div>
    <div class="date-filter" aria-label="Filter by date">${dates.map((date) => `<button class="chip${state.dateFilter === date ? " active" : ""}" type="button" data-action="date" data-value="${date}">${date}</button>`).join("")}</div>
    <article class="featured-card" data-action="details" data-id="${escapeHTML(featured.id)}" tabindex="0" role="button" aria-label="Featured game: ${escapeHTML(featured.title)}">
      <div class="featured-content"><div class="featured-top"><span class="pill amber">🔥 ${Math.max(1, featured.capacity - featured.joined)} spots left · Filling fast</span><span class="pill blue">${escapeHTML(featured.sport)}</span></div>
        <div class="featured-main"><div><span class="eyebrow">${escapeHTML(featured.subtitle)}</span><h2 class="featured-title">${escapeHTML(featured.title)}</h2><div class="featured-meta"><span>◷ ${escapeHTML(displayTime(featured.startsAt))} today</span><span>⌖ ${escapeHTML(featured.distance)} · ${escapeHTML(featured.venue)}</span><span>✓ ${featured.joined} of ${featured.capacity} filled</span></div></div><span class="featured-price">${money(featured.fee)} <small>/ player</small></span></div>
      </div></article>
    <div class="section-head"><h2>Games near you <span class="pill neutral">${filtered.length}</span></h2><button class="text-link" type="button" data-action="clear-filters">Reset filters</button></div>
    <section id="event-results" class="event-grid">${filtered.length ? filtered.map(eventCard).join("") : `<div class="empty-state">No games match these filters. Try another day or sport.</div>`}</section>`;
  syncNav();
}

function rosterMarkup(event) {
  const roster = Array.isArray(event.roster) ? event.roster : [];
  const rosterItems = roster.map((person) => `<div class="roster-person"><span class="person-avatar">${escapeHTML(person.initials || person.name.slice(0, 1))}</span><span>${escapeHTML(person.name)}</span></div>`);
  const openSlots = Math.max(0, Math.min(event.capacity - roster.length, event.capacity - event.joined));
  for (let index = 0; index < openSlots; index += 1) rosterItems.push(`<div class="roster-person"><span class="person-avatar" style="background:#192337;border-style:dashed;color:#8694a8">+</span><span style="color:var(--muted)">Open spot</span></div>`);
  return rosterItems.join("");
}

function renderDetails() {
  const event = currentEvent();
  if (!event) {
    setScreen("explore");
    return;
  }
  const spots = Math.max(0, event.capacity - event.joined);
  const registered = state.user && event.roster?.some((person) => person.name === state.user.name);
  view.innerHTML = `<div class="page-heading"><div><button class="text-link" type="button" data-action="back">← Back to games</button></div><span class="pill">${escapeHTML(event.sport)} · ${escapeHTML(event.format)}</span></div>
    <section class="details-hero"><div class="details-hero-content"><span class="pill amber">${spots ? `${spots} spots left` : "Roster full"}</span><h1>${escapeHTML(event.title)}</h1><div class="detail-meta"><span>◷ ${escapeHTML(displayDate(event.startsAt))} · ${escapeHTML(displayTime(event.startsAt))}</span><span>⌖ ${escapeHTML(event.venue)}</span></div></div></section>
    <div class="details-layout"><div class="stack">
      <section class="panel"><div class="panel-heading"><h2>Hosted by</h2><span class="pill">${event.verified ? "✓ Verified host" : "Community host"}</span></div><div class="host-row"><span class="person-avatar">${escapeHTML(event.hostInitials)}</span><div><div class="host-name">${escapeHTML(event.host)}</div><div class="host-detail">★ ${escapeHTML(event.rating)} · 42 games hosted</div></div><button class="button ghost small" type="button" data-action="chat">Message host</button></div></section>
      <section class="panel"><div class="panel-heading"><h2>Where we're playing</h2><span class="pill blue">${escapeHTML(event.distance)} away</span></div><div class="map-preview"><span class="map-pin">⌖</span></div><p class="map-caption">${escapeHTML(event.address)} · ${escapeHTML(event.venue)} <button class="text-link" type="button" data-action="directions">Get directions ↗</button></p></section>
      <section class="panel"><div class="panel-heading"><h2>House rules</h2><span class="pill neutral">${event.rules.length} rules</span></div><ul class="rules-list">${event.rules.map((rule) => `<li><span class="rule-check">✓</span><span>${escapeHTML(rule)}</span></li>`).join("")}</ul></section>
    </div><aside class="stack">
      <section class="panel"><div class="panel-heading"><h2>Cost per player</h2><span class="pill neutral">Secure split</span></div><div class="fee-row"><span>Court rental share</span><strong>${money(event.courtShare)}</strong></div><div class="fee-row"><span>Equipment &amp; referee</span><strong>${money(event.extras)}</strong></div><div class="fee-row total"><span>Total · per player</span><strong>${money(event.fee)}</strong></div><p class="map-caption">Covered by our 24-hour refund guarantee if the game is cancelled.</p></section>
      <section class="panel"><div class="panel-heading"><h2>Squad</h2><span class="pill">${event.joined}/${event.capacity} joined</span></div><div class="roster-list">${rosterMarkup(event)}</div></section>
    </aside></div>
    <div class="sticky-join"><div><small>${spots ? `${spots} spots left · payment at confirmation` : "This game is full"}</small><strong>${money(event.fee)} <small>/ player</small></strong></div><button class="button" type="button" data-action="join" ${(!spots || registered) ? "disabled" : ""}>${registered ? "You're in ✓" : spots ? "Join this game →" : "Game full"}</button></div>`;
  syncNav();
}

function renderCreate() {
  const formEvent = state.draft || {};
  const sport = formEvent.sport || "Basketball";
  const format = formEvent.format || "Pickup";
  const capacity = Number(formEvent.capacity || 10);
  const fee = Number(formEvent.fee || 800);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dateValue = formEvent.date || `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
  view.innerHTML = `${pageHeading("Make it a game", "Bring the squad together.", "Set the details, choose your court, and let nearby players fill the roster.", `<button class="button ghost" type="button" data-action="navigate" data-screen="explore">Cancel</button>`)}
    <form id="create-event-form" class="form-layout">
      <div class="form-stack">
        <section class="panel"><div class="panel-heading"><h2>01 · Sport &amp; format</h2><span class="pill">Event basics</span></div><div class="field-grid">
          <div class="field"><label for="create-sport">Sport</label><select id="create-sport" name="sport">${sports.slice(1).map((item) => `<option value="${item.name}"${sport === item.name ? " selected" : ""}>${item.emoji} ${item.name}</option>`).join("")}</select></div>
          <div class="field"><label for="create-format">Game format</label><select id="create-format" name="format">${["Pickup", "Tournament", "League"].map((item) => `<option${format === item ? " selected" : ""}>${item}</option>`).join("")}</select></div>
          <div class="field full"><label for="create-title">Event name</label><input id="create-title" name="title" required maxlength="70" placeholder="e.g. Friday Night Hoops" value="${escapeHTML(formEvent.title || "")}"></div>
        </div></section>
        <section class="panel"><div class="panel-heading"><h2>02 · Time &amp; place</h2><span class="pill blue">Choose a verified court</span></div><div class="field-grid">
          <div class="field"><label for="create-date">Date</label><input id="create-date" name="date" type="date" required value="${dateValue}"></div>
          <div class="field"><label for="create-time">Start time</label><input id="create-time" name="time" type="time" required value="${escapeHTML(formEvent.time || "18:30")}"></div>
          <div class="field full"><label for="create-venue">Venue</label><input id="create-venue" name="venue" required maxlength="100" placeholder="Search for a court or field" value="${escapeHTML(formEvent.venue || "")}"></div>
          <div class="field full"><label for="create-address">Street address</label><input id="create-address" name="address" required maxlength="140" placeholder="Street address, city" value="${escapeHTML(formEvent.address || "")}"></div>
        </div></section>
        <section class="panel"><div class="panel-heading"><h2>03 · Squad &amp; cost</h2><span class="pill neutral">Transparent split</span></div><div class="field-grid">
          <div class="field"><label for="create-capacity">Player limit</label><div class="stepper"><button type="button" data-action="capacity" data-delta="-1" aria-label="Decrease player limit">−</button><strong id="capacity-value">${capacity}</strong><button type="button" data-action="capacity" data-delta="1" aria-label="Increase player limit">+</button><input type="hidden" id="create-capacity" name="capacity" value="${capacity}"></div></div>
          <div class="field"><label for="create-fee">Entry fee / player (₹)</label><input id="create-fee" name="fee" type="number" min="0" max="500000" step="50" value="${fee}" required></div>
          <div class="field"><label for="create-skill">Skill level</label><select id="create-skill" name="skill"><option>Any level</option><option>Casual</option><option>Intermediate</option><option>Competitive</option></select></div>
          <div class="field"><label for="create-refund">Cancellation</label><select id="create-refund" name="refund"><option value="24">24-hour refund</option><option value="48">48-hour refund</option></select></div>
        </div></section>
        <section class="panel"><div class="panel-heading"><h2>04 · House rules &amp; gear</h2><button class="text-link" type="button" data-action="add-rule">＋ Add a rule</button></div><div class="rule-tags">${["Non-marking shoes", "Bring a jersey", "Bring water", "Arrive 10 min early", "Fair play"].map((rule) => `<label class="chip"><input type="checkbox" name="rules" value="${rule}"${(formEvent.rules || ["Non-marking shoes", "Arrive 10 min early", "Fair play"]).includes(rule) ? " checked" : ""}> ${rule}</label>`).join("")}</div><div class="field" style="margin-top:13px"><label for="create-custom-rule">Add a custom rule (optional)</label><input id="create-custom-rule" name="customRule" maxlength="100" placeholder="Any other expectations for players?"></div></section>
      </div>
      <aside class="panel form-summary"><span class="eyebrow">Your event preview</span><h2>Clear costs build trust.</h2><p class="summary-note">Players see the full fee before they join. Payments stay protected until game day.</p><div class="summary-price" id="fee-preview">${money(fee)}</div><div class="summary-note">per player · refundable up to 24 hours before kickoff</div><div style="height:1px;background:var(--line);margin:18px 0"></div><div class="info-row"><span>Players</span><strong id="summary-capacity">${capacity} spots</strong></div><div class="info-row"><span>Platform fee</span><strong>Included</strong></div><button class="button wide" type="submit">Publish event →</button><p class="summary-note" style="margin:11px 0 0">Your event will appear in Explore right away.</p></aside>
    </form>`;
  syncNav();
}

function countdown(event) {
  const remaining = Math.max(0, new Date(event.startsAt).getTime() - Date.now());
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  return remaining ? `Game in ${hours}h ${String(minutes).padStart(2, "0")}m` : "Game is live";
}

function renderChat() {
  const event = currentEvent();
  if (!event) {
    view.innerHTML = `${pageHeading("Your community", "Your squad starts here.", "Join a game to unlock the player lobby and chat.")}`;
    syncNav();
    return;
  }
  const people = state.teams || { light: [], dark: [] };
  view.innerHTML = `${pageHeading("The pre-game lobby", "Squad chat.", "Everything your team needs before game time.", `<button class="button ghost" type="button" data-action="details" data-id="${escapeHTML(event.id)}">Event details ↗</button>`)}
    <section class="chat-banner"><div><span class="pill" id="countdown">${escapeHTML(countdown(event))}</span><h2>${escapeHTML(event.title)}</h2><p>${escapeHTML(event.venue)} · ${escapeHTML(event.address)}</p></div><button class="button ghost small" type="button" data-action="directions">⌖ Map</button></section>
    <div class="chat-columns">
      <section class="panel chat-feed"><div class="panel-heading"><h2>Game chat</h2><span class="pill neutral">${event.joined} players</span></div>
        <div class="announcement"><strong>📣 Host announcement · ${escapeHTML(event.host)}</strong>Bring dark &amp; light jerseys! Court 2 is reserved under Marcus. Check in when you arrive.</div>
        <div id="chat-messages">${state.messages.map((message) => `<div class="message${message.name === (state.user?.name || "You") ? " mine" : ""}"><span class="person-avatar">${escapeHTML(message.initials)}</span><div class="message-body"><div class="message-meta"><strong>${escapeHTML(message.name)}</strong> · ${escapeHTML(message.time)}</div><div class="message-bubble">${escapeHTML(message.text)}</div></div></div>`).join("")}</div>
        <form id="chat-form" class="chat-form"><label class="sr-only" for="chat-input">Write a message</label><input id="chat-input" name="message" maxlength="500" placeholder="Message the squad…" autocomplete="off" required><button aria-label="Send message" type="submit">➤</button></form>
      </section>
      <div class="stack">
        <section class="panel"><div class="panel-heading"><h2>Team balance</h2><span class="pill blue">Auto split</span></div><div class="team-card"><div class="team-head"><span class="team-color"><i class="team-dot"></i> Team Light</span><span>${people.light.length} players</span></div><div class="team-names">${people.light.map(escapeHTML).join(" · ") || "Waiting for players"}</div></div><div class="team-card"><div class="team-head"><span class="team-color"><i class="team-dot dark"></i> Team Dark</span><span>${people.dark.length} players</span></div><div class="team-names">${people.dark.map(escapeHTML).join(" · ") || "Waiting for players"}</div></div><button class="button secondary wide balance-button" type="button" data-action="balance">⇄ Balance teams</button></section>
        <section class="panel"><div class="panel-heading"><h2>Quick links</h2></div><button class="button ghost wide" type="button" data-action="details">View event rules</button><button class="button ghost wide" style="margin-top:8px" type="button" data-action="directions">Get directions ↗</button></section>
      </div>
    </div>`;
  syncNav();
}

function render() {
  updateProfile();
  if (state.screen === "details") renderDetails();
  else if (state.screen === "create") renderCreate();
  else if (state.screen === "chat") renderChat();
  else renderExplore();
}

function syncNav() {
  document.querySelectorAll(".nav-item").forEach((button) => {
    const isActive = button.dataset.screen === state.screen || (button.dataset.action === "auth" && overlayRoot.innerHTML);
    button.classList.toggle("active", Boolean(isActive));
  });
}

function openAuth() {
  if (state.user) state.authTab = "profile";
  else if (state.authTab === "profile") state.authTab = "signup";
  overlayRoot.innerHTML = `<div class="overlay" data-action="close-overlay"><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="auth-title"><div class="sheet-handle"></div><button class="sheet-close" type="button" data-action="close-overlay" aria-label="Close">×</button>
    <span class="eyebrow" style="text-align:center">Welcome to the squad</span><h2 id="auth-title">${state.user ? `Hey, ${escapeHTML(state.user.name)} 👋` : "Join the Squad 🏆"}</h2><p class="sheet-copy">${state.user ? "Your game profile is ready. Keep finding good runs." : "Find pickup games, split court fees, and play anytime."}</p>
    ${state.user ? `<div class="panel"><div class="host-row"><span class="person-avatar">${escapeHTML(state.user.name.slice(0,1).toUpperCase())}</span><div><div class="host-name">${escapeHTML(state.user.name)}</div><div class="host-detail">${escapeHTML(state.user.email || state.user.phone || "SquadUp player")} · ${escapeHTML(state.user.skill || "Intermediate")}</div></div></div><button class="button secondary wide" style="margin-top:16px" type="button" data-action="signout">Sign out</button></div>` : `<div class="auth-tabs"><button class="active" type="button" data-action="auth-tab" data-value="signup">Sign up</button><button type="button" data-action="auth-tab" data-value="login">Log in</button></div>
      <form id="auth-form" class="auth-fields">${state.authTab === "signup" ? `<div class="field"><label for="auth-name">Your name</label><input id="auth-name" name="name" autocomplete="name" required placeholder="Alex Morgan"></div>` : ""}
        <div class="field"><label for="auth-contact">Email or phone number</label><input id="auth-contact" name="contact" autocomplete="email" required placeholder="you@example.com"></div>
        ${state.authTab === "signup" ? `<div class="field"><label class="field-label">Pick your level</label><div class="skill-options">${["Casual", "Intermediate", "Competitive"].map((skill) => `<button type="button" class="chip${state.skill === skill ? " active" : ""}" data-action="skill" data-value="${skill}">${skill}</button>`).join("")}</div></div>` : ""}
        <button class="button wide" type="submit">${state.authTab === "signup" ? "Create my free account →" : "Continue →"}</button></form>
      <div class="auth-divider">OR CONTINUE WITH</div><button class="button secondary auth-provider" type="button" data-action="provider" data-value="Apple">&nbsp; Apple</button><button class="button secondary auth-provider" type="button" data-action="provider" data-value="Google">G&nbsp; Google</button><p class="sheet-copy" style="margin:14px 0 0">By continuing, you agree to our Terms and Privacy Policy.</p>`}
    </section></div>`;
  syncNav();
}

function submitEvent(form) {
  const data = new FormData(form);
  const start = new Date(`${data.get("date")}T${data.get("time")}`);
  if (Number.isNaN(start.getTime()) || start <= new Date()) {
    showToast("Choose a start time in the future.", true);
    return;
  }
  const name = String(data.get("title") || "").trim();
  const venue = String(data.get("venue") || "").trim();
  const address = String(data.get("address") || "").trim();
  const fee = Number(data.get("fee"));
  const capacity = Number(data.get("capacity"));
  if (!name || !venue || !address || !Number.isFinite(fee) || fee < 0 || !Number.isInteger(capacity) || capacity < 2) {
    showToast("Please check the event details and try again.", true);
    return;
  }
  const pickedRules = data.getAll("rules").map(String);
  const customRule = String(data.get("customRule") || "").trim();
  if (customRule) pickedRules.push(customRule);
  const newEvent = {
    id: `event-${Date.now()}`,
    title: name,
    subtitle: String(data.get("format")),
    sport: String(data.get("sport")),
    format: String(data.get("format")),
    startsAt: start.toISOString(),
    venue,
    address,
    distance: "Nearby",
    capacity,
    joined: 1,
    fee,
    courtShare: fee,
    extras: 0,
    host: state.user?.name || "You",
    hostInitials: (state.user?.name || "You").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase(),
    verified: Boolean(state.user),
    rating: "New host",
    rules: pickedRules.length ? pickedRules : ["Respect the venue and other players", "Arrive 10 minutes early"],
    roster: [{ name: state.user?.name || "You", initials: (state.user?.name || "You").slice(0, 1).toUpperCase() }],
  };
  state.events.unshift(newEvent);
  state.eventId = newEvent.id;
  state.screen = "details";
  delete state.draft;
  persist();
  render();
  showToast("Your event is live. Let the squad roll in!");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function submitChat(form) {
  const data = new FormData(form);
  const text = String(data.get("message") || "").trim();
  if (!text) return;
  const name = state.user?.name || "You";
  state.messages.push({
    name,
    initials: name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase(),
    text,
    time: new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date()),
  });
  persist();
  renderChat();
  document.querySelector("#chat-input")?.focus();
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const { action, id, screen, value } = target.dataset;
  if (action === "navigate") setScreen(screen);
  else if (action === "details") {
    state.eventId = id || state.eventId;
    setScreen("details");
  } else if (action === "back") setScreen("explore");
  else if (action === "sport") {
    state.sport = value;
    persist();
    renderExplore();
  } else if (action === "date") {
    state.dateFilter = value;
    persist();
    renderExplore();
  } else if (action === "clear-filters") {
    state.sport = "All sports";
    state.dateFilter = "Today";
    state.search = "";
    persist();
    renderExplore();
  } else if (action === "auth") openAuth();
  else if (action === "close-overlay") {
    if ((target.classList.contains("overlay") && event.target === target) || target.classList.contains("sheet-close")) {
      overlayRoot.innerHTML = "";
      syncNav();
    }
  } else if (action === "auth-tab") {
    state.authTab = value;
    openAuth();
  } else if (action === "skill") {
    state.skill = value;
    openAuth();
  } else if (action === "provider") showToast(`${value} sign-in will be enabled when authentication is connected.`);
  else if (action === "signout") {
    state.user = null;
    persist();
    overlayRoot.innerHTML = "";
    render();
    showToast("You have signed out.");
  } else if (action === "join") {
    const selected = currentEvent();
    if (!state.user) {
      openAuth();
      showToast("Create a player profile before joining this game.");
    } else if (selected && selected.joined < selected.capacity) {
      selected.joined += 1;
      selected.roster.push({ name: state.user.name, initials: state.user.name.slice(0, 1).toUpperCase() });
      persist();
      renderDetails();
      showToast("You're in! Your spot is confirmed.");
    }
  } else if (action === "directions") showToast("Directions are ready once a maps provider is connected.");
  else if (action === "chat") setScreen("chat");
  else if (action === "balance") {
    const { light, dark } = state.teams;
    if (light.length > dark.length) dark.push(light.pop());
    else if (dark.length > light.length) light.push(dark.pop());
    else [state.teams.light, state.teams.dark] = [dark, light];
    persist();
    renderChat();
    showToast("Teams balanced for a fair game.");
  } else if (action === "capacity") {
    const input = document.querySelector("#create-capacity");
    const updated = Math.min(30, Math.max(2, Number(input.value) + Number(target.dataset.delta)));
    input.value = String(updated);
    document.querySelector("#capacity-value").textContent = String(updated);
    document.querySelector("#summary-capacity").textContent = `${updated} spots`;
  } else if (action === "add-rule") {
    const input = document.querySelector("#create-custom-rule");
    input?.focus();
    input?.scrollIntoView({ behavior: "smooth", block: "center" });
  } else if (action === "filters" || action === "notifications" || action === "location") {
    showToast(action === "filters" ? "Choose a sport or day to filter the games." : action === "location" ? "Location is set to San Francisco, CA." : "You're all caught up.");
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "event-search") {
    state.search = event.target.value;
    persist();
    const filtered = state.events.filter((item) => {
      const sportMatches = state.sport === "All sports" || item.sport === state.sport;
      const text = `${item.title} ${item.sport} ${item.venue} ${item.format}`.toLowerCase();
      return sportMatches && dateMatches(item) && text.includes(state.search.trim().toLowerCase());
    });
    const results = document.querySelector("#event-results");
    if (results) results.innerHTML = filtered.length ? filtered.map(eventCard).join("") : `<div class="empty-state">No games match these filters. Try another day or sport.</div>`;
  } else if (event.target.id === "create-fee") {
    const fee = Math.max(0, Number(event.target.value) || 0);
    document.querySelector("#fee-preview").textContent = money(fee);
  }
});

document.addEventListener("change", (event) => {
  if (event.target.matches("#create-event-form input, #create-event-form select, #create-event-form textarea")) {
    const form = document.querySelector("#create-event-form");
    if (!form) return;
    const data = new FormData(form);
    state.draft = {
      ...(state.draft || {}),
      sport: String(data.get("sport") || "Basketball"),
      format: String(data.get("format") || "Pickup"),
      title: String(data.get("title") || ""),
      date: String(data.get("date") || ""),
      time: String(data.get("time") || ""),
      venue: String(data.get("venue") || ""),
      address: String(data.get("address") || ""),
      capacity: Number(data.get("capacity") || 10),
      fee: Number(data.get("fee") || 0),
      rules: data.getAll("rules").map(String),
    };
    persist();
  }
});

document.addEventListener("submit", (event) => {
  if (event.target.id === "create-event-form") {
    event.preventDefault();
    submitEvent(event.target);
  } else if (event.target.id === "chat-form") {
    event.preventDefault();
    submitChat(event.target);
  } else if (event.target.id === "auth-form") {
    event.preventDefault();
    const data = new FormData(event.target);
    const contact = String(data.get("contact") || "").trim();
    const name = String(data.get("name") || state.user?.name || contact.split("@")[0]).trim();
    if (!contact || !name) {
      showToast("Add your name and email or phone number to continue.", true);
      return;
    }
    state.user = { name, email: contact, skill: state.skill };
    persist();
    overlayRoot.innerHTML = "";
    render();
    showToast("Welcome to SquadUp. Your player profile is ready!");
  }
});

document.addEventListener("keydown", (event) => {
  if ((event.key === "Enter" || event.key === " ") && event.target.matches('[role="button"][data-action]')) {
    event.preventDefault();
    event.target.click();
  }
  if (event.key === "Escape") {
    overlayRoot.innerHTML = "";
    syncNav();
  }
});

window.setInterval(() => {
  if (state.screen === "chat") {
    const counter = document.querySelector("#countdown");
    if (counter) counter.textContent = countdown(currentEvent());
  }
}, 60_000);

render();
