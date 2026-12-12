const PRESET_CITIES = [
	{ name: "東京都", lat: 35.6895, lon: 139.6917 },
	{ name: "横浜市", lat: 35.4437, lon: 139.638 },
	{ name: "大阪市", lat: 34.6937, lon: 135.5023 },
	{ name: "名古屋市", lat: 35.1815, lon: 136.9066 },
	{ name: "札幌市", lat: 43.0618, lon: 141.3545 },
	{ name: "福岡市", lat: 33.5902, lon: 130.4017 },
	{ name: "仙台市", lat: 38.2682, lon: 140.8694 },
	{ name: "那覇市", lat: 26.2124, lon: 127.6809 },
];

const LOCAL_DRAFT_KEY = "tactical_portal_note_draft_v2";

const state = {
	settings: {
		displayName: "マイポータル",
		portalSubtitle: "PERSONAL // PORTAL",
		cityName: "東京都",
		latitude: 35.6895,
		longitude: 139.6917,
	},
	todos: [],
	notes: [],
	activeNoteId: null,
	noteDirty: false,
	noteSaveTimer: null,
	feeds: [],
	feedItems: [],
	feedFilter: "all",
	feedsLoaded: false,
	quickLinks: [],
	calYear: new Date().getFullYear(),
	calMonth: new Date().getMonth(),
	selectedDateStr: formatLocalYMD(new Date()),
	calcExpr: "",
};

function $(id) {
	return document.getElementById(id);
}

function formatLocalYMD(d) {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

function escapeHtml(str) {
	return String(str ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

let toastTimer = null;
function showToast(msg) {
	const el = $("toast");
	el.textContent = msg;
	el.classList.remove("hidden");
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => el.classList.add("hidden"), 2500);
}

async function apiFetch(path, options = {}) {
	const res = await fetch(path, {
		...options,
		headers: {
			"Content-Type": "application/json",
			...(options.headers || {}),
		},
	});
	if (res.status === 401) {
		window.location.reload();
		throw new Error("認証が必要です");
	}
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(data.error || `HTTP ${res.status}`);
	}
	return data;
}

/* 1. Header & Clock */
function renderHeader() {
	const rawName = state.settings.displayName || "マイポータル";
	// Space out short Japanese titles nicely like "マ イ ポ ー タ ル"
	const spaced =
		rawName.length <= 7 && !rawName.includes(" ") ? rawName.split("").join(" ") : rawName;
	$("portal-title").textContent = spaced;
	$("portal-subtitle").textContent = state.settings.portalSubtitle || "PERSONAL // PORTAL";
	document.title = `${rawName} // PORTAL`;
}

function updateClock() {
	const now = new Date();
	const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
	$("clock-date").textContent =
		`${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 (${weekdays[now.getDay()]})`;
	$("clock-time").textContent = now.toLocaleTimeString("ja-JP", {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	});

	// Update 20-block pixel seconds gauge
	const gauge = $("sec-gauge");
	if (gauge) {
		if (!gauge.children.length) {
			for (let i = 0; i < 20; i++) {
				const seg = document.createElement("span");
				seg.className = "sec-tick";
				gauge.appendChild(seg);
			}
		}
		const activeBlocks = Math.floor((now.getSeconds() / 60) * 20);
		Array.from(gauge.children).forEach((el, idx) => {
			el.classList.toggle("on", idx < activeBlocks);
			el.classList.toggle("head", idx === activeBlocks);
		});
	}
}

function updateCardBadges() {
	const activePlans = state.todos.filter((t) => !t.completed).length;
	const memoEl = $("badge-memo-count");
	const calEl = $("badge-cal-count");
	const rssEl = $("badge-rss-count");
	const linkEl = $("badge-links-count");
	if (memoEl) memoEl.textContent = `${state.notes.length} NOTES`;
	if (calEl) calEl.textContent = `${activePlans} PLANS`;
	if (rssEl) rssEl.textContent = `${state.feeds.length} FEEDS`;
	if (linkEl) linkEl.textContent = `${state.quickLinks.length} LINKS`;
}

/* 2. 16x16 Pixel-Art Weather SVG & Accordion */
function getWeatherSvg(code) {
	// Sun (Warm Neon Amber + Gold core)
	if (code <= 1) {
		return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges">
			<path fill="#ffb020" d="M7 1h2v2H7zM7 13h2v2H7zM1 7h2v2H1zM13 7h2v2h-2zM3 3h2v2H3zM11 3h2v2h-2zM3 11h2v2H3zM11 11h2v2h-2zM6 4h4v1H6zM6 11h4v1H6zM4 6h1v4H4zM11 6h1v4h-1z"/>
			<rect x="6" y="6" width="4" height="4" fill="#ffe066"/>
		</svg>`;
	}
	// Cloud / Fog (Neon Cyan rim + Slate-Ice fill)
	if (code <= 3 || code === 45 || code === 48) {
		return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges">
			<path fill="#00e5ff" d="M6 4h4v1H6zM5 5h1v1H5zM10 5h2v1h-2zM3 6h2v1H3zM12 6h1v2h-1zM2 7h1v4H2zM13 8h1v3h-1zM3 11h10v1H3z"/>
			<path fill="#3b6e96" d="M6 5h4v1H6zM5 6h7v2H5zM3 7h10v4H3z"/>
		</svg>`;
	}
	// Rain / Drizzle / Showers
	if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
		return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges">
			<path fill="#7dd3fc" d="M6 2h4v1H6zM4 3h2v1H4zM10 3h2v1h-2zM3 4h1v4H3zM12 4h1v4h-1zM4 8h8v1H4z"/>
			<path fill="#00e5ff" d="M5 10h1v2H5zM4 12h1v2H4zM8 10h1v2H8zM7 12h1v2H7zM11 10h1v2h-1zM10 12h1v2h-1z"/>
		</svg>`;
	}
	// Snow / Storm
	return `<svg viewBox="0 0 16 16" shape-rendering="crispEdges">
		<path fill="#ffb020" d="M8 2h3v1H8zM7 3h3v2H7zM6 5h3v2H6zM5 7h6v2H5zM7 9h3v2H7zM6 11h2v2H6zM5 13h2v1H5z"/>
	</svg>`;
}

async function loadWeather() {
	$("weather-city").textContent = state.settings.cityName;
	renderPresetCities();
	try {
		const w = await apiFetch("/api/weather");
		$("weather-city").textContent = w.cityName;
		$("weather-icon-wrap").innerHTML = getWeatherSvg(w.current.code);
		$("weather-label").textContent = w.current.label;
		$("weather-temp").textContent = `${w.current.temperature.toFixed(1)}°`;
		$("weather-hum").textContent = String(w.current.humidity);

		$("weather-sub-metrics").innerHTML = `
			<span>◆ 体感気温: <strong>${w.current.apparentTemperature.toFixed(1)}°C</strong></span>
			<span>◆ 風速: <strong>${w.current.windSpeed} km/h</strong></span>
		`;

		const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
		$("weather-forecast-list").innerHTML = w.daily
			.map((d, i) => {
				const dt = new Date(`${d.date}T00:00:00`);
				const lbl = i === 0 ? "今日" : `${dt.getDate()}(${weekdays[dt.getDay()]})`;
				return `<div class="fc-cell">
					<div class="fc-day">${lbl}</div>
					<div class="fc-ico">${getWeatherSvg(d.code)}</div>
					<div class="fc-temp">${Math.round(d.tempMax)}° <span class="fc-min">${Math.round(d.tempMin)}°</span></div>
					<div class="fc-rain">${d.precipProb}%</div>
				</div>`;
			})
			.join("");
	} catch {
		$("weather-label").textContent = "取得失敗";
	}
}

function renderPresetCities() {
	const wrap = $("preset-city-chips");
	wrap.innerHTML = "";
	for (const c of PRESET_CITIES) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = `mini-chip-btn${state.settings.cityName === c.name ? " active" : ""}`;
		btn.textContent = c.name;
		btn.addEventListener("click", () => changeCity(c.name, c.lat, c.lon));
		wrap.appendChild(btn);
	}
}

async function changeCity(cityName, latitude, longitude) {
	const res = await apiFetch("/api/settings", {
		method: "PUT",
		body: JSON.stringify({ cityName, latitude, longitude }),
	});
	state.settings = res.settings;
	showToast(`天気地域を「${cityName}」に設定しました`);
	await loadWeather();
}

/* 3. Schedule / ToDo Bar & Calendar */
function renderScheduleSummaryAndList() {
	const active = state.todos
		.filter((t) => !t.completed)
		.sort((a, b) => {
			if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
			if (a.dueDate) return -1;
			if (b.dueDate) return 1;
			return 0;
		});

	$("schedule-count-box").textContent = `${active.length}件`;

	if (active.length === 0) {
		$("schedule-headline").textContent = "これからの予定はありません";
	} else {
		const next = active[0];
		const prefix = next.dueDate ? `[${next.dueDate.slice(5).replace("-", "/")}] ` : "";
		$("schedule-headline").textContent = `${prefix}${next.title}`;
	}

	renderTodoItemsInto($("inline-todo-list"), state.todos);
	renderCalendar();
	updateCardBadges();
}

function renderTodoItemsInto(ul, items) {
	ul.innerHTML = "";
	if (items.length === 0) {
		ul.innerHTML = `<li class="empty-hint">登録されている予定・タスクはありません</li>`;
		return;
	}
	for (const item of items) {
		const li = document.createElement("li");
		li.className = `tac-todo-item${item.completed ? " done" : ""}`;

		const left = document.createElement("label");
		left.className = "todo-check-wrap";

		const cb = document.createElement("input");
		cb.type = "checkbox";
		cb.checked = item.completed;
		cb.addEventListener("change", async () => {
			item.completed = cb.checked;
			renderScheduleSummaryAndList();
			await apiFetch(`/api/todos/${item.id}`, {
				method: "PATCH",
				body: JSON.stringify({ completed: cb.checked }),
			});
		});

		const span = document.createElement("span");
		span.className = "todo-txt truncate";
		span.textContent = item.title;
		left.append(cb, span);

		const right = document.createElement("div");
		right.className = "todo-meta-right";
		if (item.dueDate) {
			const dc = document.createElement("span");
			dc.className = "date-chip";
			dc.textContent = item.dueDate;
			right.appendChild(dc);
		}
		const del = document.createElement("button");
		del.type = "button";
		del.className = "del-x";
		del.textContent = "✕";
		del.addEventListener("click", async () => {
			await apiFetch(`/api/todos/${item.id}`, { method: "DELETE" });
			state.todos = state.todos.filter((t) => t.id !== item.id);
			renderScheduleSummaryAndList();
		});
		right.appendChild(del);

		li.append(left, right);
		ul.appendChild(li);
	}
}

function renderCalendar() {
	const y = state.calYear;
	const m = state.calMonth;
	$("cal-month-label").textContent = `${y}年 ${m + 1}月`;

	const firstDay = new Date(y, m, 1).getDay();
	const daysInMonth = new Date(y, m + 1, 0).getDate();
	const todayStr = formatLocalYMD(new Date());
	const datesWithPlans = new Set(
		state.todos.filter((t) => !t.completed && t.dueDate).map((t) => t.dueDate),
	);

	const grid = $("cal-days-grid");
	grid.innerHTML = "";

	for (let i = 0; i < firstDay; i++) {
		const empty = document.createElement("div");
		empty.className = "cal-day empty";
		grid.appendChild(empty);
	}

	for (let day = 1; day <= daysInMonth; day++) {
		const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
		const btn = document.createElement("button");
		btn.type = "button";
		const classes = ["cal-day"];
		if (dateStr === todayStr) classes.push("today");
		if (dateStr === state.selectedDateStr) classes.push("selected");
		if (datesWithPlans.has(dateStr)) classes.push("has-plan");
		btn.className = classes.join(" ");
		btn.textContent = String(day);
		btn.addEventListener("click", () => {
			state.selectedDateStr = dateStr;
			renderCalendar();
		});
		grid.appendChild(btn);
	}

	$("cal-selected-label").textContent = `◆ ${state.selectedDateStr} の予定・未日付タスク`;
	const dayItems = state.todos.filter((t) => t.dueDate === state.selectedDateStr || !t.dueDate);
	renderTodoItemsInto($("cal-todo-list"), dayItems);
}

/* 4. Cloud Memo Module */
function getActiveNote() {
	return state.notes.find((n) => n.id === state.activeNoteId) || null;
}

function renderNotesSidebar() {
	updateCardBadges();
	const q = $("note-search-input").value.trim().toLowerCase();
	const ul = $("notes-list");
	ul.innerHTML = "";

	const sorted = [...state.notes].sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
	});

	for (const n of sorted) {
		if (q && !n.title.toLowerCase().includes(q) && !n.content.toLowerCase().includes(q)) continue;
		const li = document.createElement("li");
		li.className = `memo-item${n.id === state.activeNoteId ? " active" : ""}`;
		li.innerHTML = `
			<div class="memo-item-title">${n.pinned ? "📌 " : ""}${escapeHtml(n.title || "無題のメモ")}</div>
			<div class="memo-item-sub">${escapeHtml(n.content.replace(/\s+/g, " ").slice(0, 50) || "（本文なし）")}</div>
		`;
		li.addEventListener("click", async () => {
			if (state.noteDirty) await flushNoteSave();
			selectNote(n.id);
		});
		ul.appendChild(li);
	}
}

function selectNote(id) {
	state.activeNoteId = id;
	const n = getActiveNote();
	if (!n) {
		$("note-title-input").value = "";
		$("note-content-input").value = "";
		$("note-updated-label").textContent = "新規メモ";
		$("note-char-count").textContent = "0 文字";
	} else {
		$("note-title-input").value = n.title;
		$("note-content-input").value = n.content;
		$("note-updated-label").textContent = `更新: ${new Date(n.updatedAt).toLocaleString("ja-JP")}`;
		$("note-char-count").textContent = `${n.content.length} 文字`;
	}
	renderNotesSidebar();
}

async function flushNoteSave() {
	clearTimeout(state.noteSaveTimer);
	const current = getActiveNote();
	const title = $("note-title-input").value.trim() || "無題のメモ";
	const content = $("note-content-input").value;
	$("note-save-badge").textContent = "SAVING...";
	try {
		const res = await apiFetch("/api/notes", {
			method: "POST",
			body: JSON.stringify({
				id: current ? current.id : null,
				title,
				content,
				pinned: current ? current.pinned : false,
			}),
		});
		const saved = res.note;
		const idx = state.notes.findIndex((x) => x.id === saved.id);
		if (idx >= 0) state.notes[idx] = saved;
		else state.notes.unshift(saved);
		state.activeNoteId = saved.id;
		state.noteDirty = false;
		localStorage.removeItem(LOCAL_DRAFT_KEY);
		$("note-save-badge").textContent = "SYNCED";
		$("note-updated-label").textContent =
			`更新: ${new Date(saved.updatedAt).toLocaleString("ja-JP")}`;
		renderNotesSidebar();
	} catch {
		localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify({ title, content }));
		$("note-save-badge").textContent = "LOCAL DRAFT";
	}
}

/* 5. News & RSS Module */
async function loadFeeds() {
	$("rss-articles-list").innerHTML = `<div class="empty-hint">RSSフィードを取得中...</div>`;
	try {
		const res = await apiFetch("/api/feeds");
		state.feedItems = res.items || [];
		state.feedsLoaded = true;
		renderFeedTabs();
		renderFeedArticles();
		renderRegisteredFeeds();
	} catch (err) {
		$("rss-articles-list").innerHTML =
			`<div class="empty-hint">取得失敗: ${escapeHtml(err.message)}</div>`;
	}
}

function renderFeedTabs() {
	const wrap = $("feed-tabs");
	wrap.innerHTML = "";
	const cats = Array.from(new Set(state.feeds.map((f) => f.category)));

	const makeTab = (key, label) => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = `tac-tab${state.feedFilter === key ? " active" : ""}`;
		btn.textContent = label;
		btn.addEventListener("click", () => {
			state.feedFilter = key;
			renderFeedTabs();
			renderFeedArticles();
		});
		wrap.appendChild(btn);
	};

	makeTab("all", "すべて");
	for (const c of cats) makeTab(`cat:${c}`, c);
}

function renderFeedArticles() {
	const q = $("feed-search-input").value.trim().toLowerCase();
	const items = state.feedItems.filter((it) => {
		if (state.feedFilter.startsWith("cat:") && it.category !== state.feedFilter.slice(4)) {
			return false;
		}
		if (q && !it.title.toLowerCase().includes(q) && !it.summary.toLowerCase().includes(q)) {
			return false;
		}
		return true;
	});

	const container = $("rss-articles-list");
	if (!items.length) {
		container.innerHTML = `<div class="empty-hint">該当する記事がありません</div>`;
		return;
	}

	container.innerHTML = items
		.map((it) => {
			const timeStr = it.publishedAt
				? new Date(it.publishedAt).toLocaleDateString("ja-JP", {
						month: "numeric",
						day: "numeric",
						hour: "2-digit",
						minute: "2-digit",
					})
				: "";
			return `<a class="rss-card" href="${escapeHtml(it.link)}" target="_blank" rel="noopener noreferrer">
				<div>
					<div class="rss-meta">
						<span>${escapeHtml(it.feedTitle)}</span>
						<span>${escapeHtml(timeStr)}</span>
					</div>
					<div class="rss-title" style="margin-top:0.25rem">${escapeHtml(it.title)}</div>
				</div>
				${it.summary ? `<div class="rss-desc">${escapeHtml(it.summary)}</div>` : ""}
			</a>`;
		})
		.join("");
}

function renderRegisteredFeeds() {
	updateCardBadges();
	const ul = $("registered-feeds-list");
	ul.innerHTML = "";
	for (const f of state.feeds) {
		const li = document.createElement("li");
		li.className = "compact-manage-item";
		li.innerHTML = `<span><strong>${escapeHtml(f.title)}</strong> [${escapeHtml(f.category)}]</span>`;
		const del = document.createElement("button");
		del.type = "button";
		del.className = "tac-btn tac-btn-danger";
		del.textContent = "削除";
		del.addEventListener("click", async () => {
			await apiFetch(`/api/feeds/${f.id}`, { method: "DELETE" });
			state.feeds = state.feeds.filter((x) => x.id !== f.id);
			await loadFeeds();
		});
		li.appendChild(del);
		ul.appendChild(li);
	}
}

/* 6. Quick Links Module */
function renderQuickLinks() {
	updateCardBadges();
	const grid = $("links-grid");
	grid.innerHTML = "";
	for (const link of state.quickLinks) {
		const div = document.createElement("div");
		div.className = "link-tile";
		const a = document.createElement("a");
		a.href = link.url;
		a.target = "_blank";
		a.rel = "noopener noreferrer";
		a.innerHTML = `<span>${escapeHtml(link.icon)}</span><span class="truncate">${escapeHtml(link.title)}</span>`;

		const del = document.createElement("button");
		del.type = "button";
		del.className = "del-x";
		del.textContent = "✕";
		del.title = "削除";
		del.addEventListener("click", async () => {
			await apiFetch(`/api/links/${link.id}`, { method: "DELETE" });
			state.quickLinks = state.quickLinks.filter((l) => l.id !== link.id);
			renderQuickLinks();
		});

		div.append(a, del);
		grid.appendChild(div);
	}
}

/* 7. Scientific Calculator (safe recursive descent parser, no eval) */
function evalMathExpression(raw) {
	const expr = raw.replace(/\s+/g, "").replace(/π|pi/gi, String(Math.PI));
	if (!expr) return 0;
	let pos = 0;

	function parseAddSub() {
		let val = parseMulDiv();
		while (pos < expr.length && (expr[pos] === "+" || expr[pos] === "-")) {
			const op = expr[pos++];
			const right = parseMulDiv();
			val = op === "+" ? val + right : val - right;
		}
		return val;
	}

	function parseMulDiv() {
		let val = parsePower();
		while (pos < expr.length && (expr[pos] === "*" || expr[pos] === "/")) {
			const op = expr[pos++];
			const right = parsePower();
			val = op === "*" ? val * right : val / right;
		}
		return val;
	}

	function parsePower() {
		let base = parseUnary();
		if (pos < expr.length && expr[pos] === "^") {
			pos++;
			base = Math.pow(base, parsePower());
		}
		return base;
	}

	function parseUnary() {
		if (expr[pos] === "-") {
			pos++;
			return -parseUnary();
		}
		if (expr[pos] === "+") {
			pos++;
			return parseUnary();
		}
		return parsePrimary();
	}

	function parsePrimary() {
		for (const fn of ["sin", "cos", "tan", "sqrt", "log", "ln"]) {
			if (expr.startsWith(`${fn}(`, pos)) {
				pos += fn.length + 1;
				const arg = parseAddSub();
				if (expr[pos] === ")") pos++;
				if (fn === "sin") return Math.sin((arg * Math.PI) / 180);
				if (fn === "cos") return Math.cos((arg * Math.PI) / 180);
				if (fn === "tan") return Math.tan((arg * Math.PI) / 180);
				if (fn === "sqrt") return Math.sqrt(arg);
				if (fn === "log") return Math.log10(arg);
				if (fn === "ln") return Math.log(arg);
			}
		}
		if (expr[pos] === "(") {
			pos++;
			const val = parseAddSub();
			if (expr[pos] === ")") pos++;
			return val;
		}
		const start = pos;
		while (pos < expr.length && /[0-9.]/.test(expr[pos])) pos++;
		if (start === pos) throw new Error("Syntax");
		return Number.parseFloat(expr.slice(start, pos));
	}

	const result = parseAddSub();
	if (pos !== expr.length || !Number.isFinite(result)) throw new Error("Error");
	return Math.round(result * 1e10) / 1e10;
}

function handleCalcKey(key) {
	if (key === "AC") {
		state.calcExpr = "";
		$("calc-expr").textContent = "";
		$("calc-result").textContent = "0";
		return;
	}
	if (key === "DEL") {
		state.calcExpr = state.calcExpr.slice(0, -1);
		$("calc-expr").textContent = state.calcExpr;
		return;
	}
	if (key === "=") {
		try {
			const val = evalMathExpression(state.calcExpr);
			$("calc-expr").textContent = `${state.calcExpr} =`;
			$("calc-result").textContent = String(val);
			state.calcExpr = String(val);
		} catch {
			$("calc-result").textContent = "ERROR";
		}
		return;
	}
	state.calcExpr += key;
	$("calc-expr").textContent = state.calcExpr;
}

/* Modal Management & Bootstrap */
function openModule(name) {
	if (name === "settings") {
		$("input-portal-title").value = state.settings.displayName;
		$("input-portal-sub").value = state.settings.portalSubtitle;
	}
	if (name === "rss" && !state.feedsLoaded) {
		loadFeeds();
	}
	$(`modal-${name}`).classList.remove("hidden");
}

async function init() {
	updateClock();
	setInterval(updateClock, 1000);

	// Accordions
	const setupAccordion = (btnId, drawerId) => {
		const btn = $(btnId);
		const drawer = $(drawerId);
		btn.addEventListener("click", () => {
			const expanded = btn.getAttribute("aria-expanded") === "true";
			btn.setAttribute("aria-expanded", String(!expanded));
			drawer.classList.toggle("hidden", expanded);
		});
	};
	setupAccordion("toggle-weather-btn", "weather-drawer");
	setupAccordion("toggle-schedule-btn", "schedule-drawer");

	$("open-city-picker-btn").addEventListener("click", () => {
		const btn = $("toggle-weather-btn");
		btn.setAttribute("aria-expanded", "true");
		$("weather-drawer").classList.remove("hidden");
	});

	$("open-city-modal-btn").addEventListener("click", () => {
		openModule("settings");
		$("city-search-input").focus();
	});

	// App cards -> open module modal
	document.querySelectorAll("[data-open-module]").forEach((card) => {
		card.addEventListener("click", () => openModule(card.dataset.openModule));
	});

	document.querySelectorAll("[data-close-modal]").forEach((btn) => {
		btn.addEventListener("click", () => $(btn.dataset.closeModal).classList.add("hidden"));
	});

	document.querySelectorAll(".tac-modal").forEach((backdrop) => {
		backdrop.addEventListener("click", (e) => {
			if (e.target === backdrop) backdrop.classList.add("hidden");
		});
	});

	// Quick ToDo add (top accordion)
	$("quick-todo-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const title = $("quick-todo-title").value.trim();
		if (!title) return;
		const res = await apiFetch("/api/todos", {
			method: "POST",
			body: JSON.stringify({
				title,
				dueDate: $("quick-todo-date").value || null,
				priority: "medium",
			}),
		});
		state.todos.unshift(res.item);
		$("quick-todo-title").value = "";
		renderScheduleSummaryAndList();
		showToast("予定を追加しました");
	});

	// Calendar controls
	$("cal-prev-btn").addEventListener("click", () => {
		state.calMonth--;
		if (state.calMonth < 0) {
			state.calMonth = 11;
			state.calYear--;
		}
		renderCalendar();
	});
	$("cal-next-btn").addEventListener("click", () => {
		state.calMonth++;
		if (state.calMonth > 11) {
			state.calMonth = 0;
			state.calYear++;
		}
		renderCalendar();
	});
	$("cal-add-todo-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const title = $("cal-todo-title").value.trim();
		if (!title) return;
		const res = await apiFetch("/api/todos", {
			method: "POST",
			body: JSON.stringify({
				title,
				dueDate: state.selectedDateStr,
				priority: $("cal-todo-priority").value,
			}),
		});
		state.todos.unshift(res.item);
		$("cal-todo-title").value = "";
		renderScheduleSummaryAndList();
		showToast(`${state.selectedDateStr} の予定を登録しました`);
	});
	$("clear-done-todos-btn").addEventListener("click", async () => {
		const res = await apiFetch("/api/todos/clear-completed", { method: "POST" });
		state.todos = state.todos.filter((t) => !t.completed);
		renderScheduleSummaryAndList();
		showToast(`完了済み ${res.removed} 件を削除しました`);
	});

	// Cloud Memo events
	const scheduleSave = () => {
		state.noteDirty = true;
		$("note-char-count").textContent = `${$("note-content-input").value.length} 文字`;
		$("note-save-badge").textContent = "EDITING...";
		clearTimeout(state.noteSaveTimer);
		state.noteSaveTimer = setTimeout(flushNoteSave, 800);
	};
	$("note-title-input").addEventListener("input", scheduleSave);
	$("note-content-input").addEventListener("input", scheduleSave);
	$("note-search-input").addEventListener("input", renderNotesSidebar);
	$("save-note-btn").addEventListener("click", flushNoteSave);
	$("new-note-btn").addEventListener("click", async () => {
		if (state.noteDirty) await flushNoteSave();
		const res = await apiFetch("/api/notes", {
			method: "POST",
			body: JSON.stringify({ title: "新規メモ", content: "", pinned: false }),
		});
		state.notes.unshift(res.note);
		selectNote(res.note.id);
	});
	$("pin-note-btn").addEventListener("click", async () => {
		const cur = getActiveNote();
		if (!cur) return;
		cur.pinned = !cur.pinned;
		await flushNoteSave();
		showToast(cur.pinned ? "ピン留めしました" : "ピン留めを解除しました");
	});
	$("delete-note-btn").addEventListener("click", async () => {
		const cur = getActiveNote();
		if (!cur || !window.confirm(`「${cur.title}」を削除しますか？`)) return;
		await apiFetch(`/api/notes/${cur.id}`, { method: "DELETE" });
		state.notes = state.notes.filter((n) => n.id !== cur.id);
		selectNote(state.notes[0]?.id ?? null);
		showToast("メモを削除しました");
	});

	document.addEventListener("keydown", (e) => {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
			if (!$("modal-memo").classList.contains("hidden")) {
				e.preventDefault();
				flushNoteSave();
			}
		}
	});

	// RSS events
	$("refresh-feeds-btn").addEventListener("click", loadFeeds);
	$("toggle-feed-mgr-btn").addEventListener("click", () => {
		$("feed-mgr-box").classList.toggle("hidden");
	});
	$("feed-search-input").addEventListener("input", renderFeedArticles);
	$("add-feed-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		try {
			const res = await apiFetch("/api/feeds", {
				method: "POST",
				body: JSON.stringify({
					title: $("feed-title-input").value,
					category: $("feed-cat-input").value,
					url: $("feed-url-input").value,
				}),
			});
			state.feeds.push(res.feed);
			e.target.reset();
			$("feed-cat-input").value = "テック";
			showToast("RSSフィードを追加しました");
			await loadFeeds();
		} catch (err) {
			showToast(err.message);
		}
	});

	// Quick Links events
	$("add-link-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		try {
			const res = await apiFetch("/api/links", {
				method: "POST",
				body: JSON.stringify({
					icon: $("link-icon-input").value,
					title: $("link-title-input").value,
					url: $("link-url-input").value,
				}),
			});
			state.quickLinks.push(res.link);
			renderQuickLinks();
			e.target.reset();
			$("link-icon-input").value = "🌐";
			showToast("ブックマークを追加しました");
		} catch (err) {
			showToast(err.message);
		}
	});

	// Calculator events
	document.querySelectorAll("[data-calc]").forEach((btn) => {
		btn.addEventListener("click", () => handleCalcKey(btn.dataset.calc));
	});

	// Settings events
	$("portal-name-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const res = await apiFetch("/api/settings", {
			method: "PUT",
			body: JSON.stringify({
				displayName: $("input-portal-title").value,
				portalSubtitle: $("input-portal-sub").value,
			}),
		});
		state.settings = res.settings;
		renderHeader();
		showToast("ポータルタイトルを更新しました");
	});

	$("city-search-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const q = $("city-search-input").value.trim();
		if (!q) return;
		const ul = $("city-search-results");
		ul.innerHTML = `<li class="empty-hint">検索中...</li>`;
		try {
			const res = await apiFetch(`/api/weather/search?q=${encodeURIComponent(q)}`);
			ul.innerHTML = "";
			if (!res.results.length) {
				ul.innerHTML = `<li class="empty-hint">該当する都市が見つかりません</li>`;
				return;
			}
			for (const r of res.results) {
				const li = document.createElement("li");
				li.className = "compact-manage-item";
				const sub = [r.admin1, r.country].filter(Boolean).join(" / ");
				li.innerHTML = `<span><strong>${escapeHtml(r.name)}</strong> <small>${escapeHtml(sub)}</small></span>`;
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = "tac-btn tac-btn-primary";
				btn.textContent = "設定";
				btn.addEventListener("click", async () => {
					await changeCity(r.name, r.latitude, r.longitude);
					$("modal-settings").classList.add("hidden");
				});
				li.appendChild(btn);
				ul.appendChild(li);
			}
		} catch (err) {
			ul.innerHTML = `<li class="empty-hint">${escapeHtml(err.message)}</li>`;
		}
	});

	$("pin-change-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		try {
			await apiFetch("/api/auth/change-password", {
				method: "POST",
				body: JSON.stringify({
					currentPassword: $("current-pin-input").value,
					newPassword: $("new-pin-input").value,
				}),
			});
			e.target.reset();
			showToast("ログインPINを変更しました");
		} catch (err) {
			showToast(err.message);
		}
	});

	const doLogout = async () => {
		await apiFetch("/api/auth/logout", { method: "POST" });
		window.location.replace("/");
	};
	$("logout-btn").addEventListener("click", doLogout);
	$("quick-lock-btn").addEventListener("click", doLogout);

	$("revoke-all-btn").addEventListener("click", async () => {
		if (!window.confirm("すべての端末からログアウトしますか？")) return;
		await apiFetch("/api/auth/revoke-sessions", { method: "POST" });
		window.location.reload();
	});

	// Bootstrap load
	const data = await apiFetch("/api/bootstrap");
	state.settings = data.settings;
	state.todos = data.todos;
	state.notes = data.notes;
	state.feeds = data.feeds;
	state.quickLinks = data.quickLinks;

	renderHeader();
	renderScheduleSummaryAndList();
	selectNote(state.notes[0]?.id ?? null);
	renderQuickLinks();
	await loadWeather();
}

init();
