const PRESET_CITIES = [
	{ name: "東京都", lat: 35.6895, lon: 139.6917 },
	{ name: "京都市", lat: 35.0116, lon: 135.7681 },
	{ name: "横浜市", lat: 35.4437, lon: 139.638 },
	{ name: "大阪市", lat: 34.6937, lon: 135.5023 },
	{ name: "札幌市", lat: 43.0618, lon: 141.3545 },
	{ name: "仙台市", lat: 38.2682, lon: 140.8694 },
	{ name: "福岡市", lat: 33.5902, lon: 130.4017 },
	{ name: "那覇市", lat: 26.2124, lon: 127.6809 },
];

const SEKKI_LIST = [
	[1, 5, "小寒", "寒気が極まり始める頃"],
	[1, 20, "大寒", "一年で最も凛と冷え込む頃"],
	[2, 4, "立春", "冬の奥に春の気配が立つ頃"],
	[2, 19, "雨水", "雪が雨へと解け始める頃"],
	[3, 5, "啓蟄", "大地が温まり虫が動き出す頃"],
	[3, 20, "春分", "昼夜の長さが等しくなる頃"],
	[4, 4, "清明", "万物が清らかに明るく輝く頃"],
	[4, 20, "穀雨", "百穀を潤す春雨が降る頃"],
	[5, 5, "立夏", "新緑が薫り夏の気配が立つ頃"],
	[5, 21, "小満", "草木が茂り天地に満ち始める頃"],
	[6, 5, "芒種", "穂のある穀物の種を蒔く頃"],
	[6, 21, "夏至", "一年で最も昼が長くなる頃"],
	[7, 7, "小暑", "梅雨明けが近づき暑さ増す頃"],
	[7, 22, "大暑", "盛夏の陽射しが最も強まる頃"],
	[8, 7, "立秋", "風の中に秋の気配が混じる頃"],
	[8, 23, "処暑", "厳しい暑さが峠を越える頃"],
	[9, 7, "白露", "草花に朝露が白く宿る頃"],
	[9, 23, "秋分", "昼夜が再び等しくなる頃"],
	[10, 8, "寒露", "秋が深まり冷たい露が結ぶ頃"],
	[10, 23, "霜降", "朝夕に冷え込み初霜が降りる頃"],
	[11, 7, "立冬", "木枯らしが吹き冬の気配立つ頃"],
	[11, 22, "小雪", "遠くの峰に初雪が舞い始める頃"],
	[12, 7, "大雪", "空気が澄みわたり冬の深まる頃"],
	[12, 21, "冬至", "一年で最も夜が長く静かな頃"],
];

const LOCAL_DRAFT_KEY = "atelier_portal_note_draft_v3";
const RING_CIRCUMFERENCE = 2 * Math.PI * 52;

const state = {
	activeTab: "overview",
	settings: {
		displayName: "マイポータル",
		portalSubtitle: "PERSONAL // PORTAL",
		cityName: "東京都",
		latitude: 35.6895,
		longitude: 139.6917,
		theme: "washi",
	},
	todos: [],
	notes: [],
	habits: [],
	dailyLogs: [],
	selectedMood: "凪",
	activeNoteId: null,
	noteDirty: false,
	noteSaveTimer: null,
	mdPreview: false,
	feeds: [],
	feedItems: [],
	feedFilter: "all",
	feedsLoaded: false,
	quickLinks: [],
	calYear: new Date().getFullYear(),
	calMonth: new Date().getMonth(),
	selectedDateStr: formatLocalYMD(new Date()),
	calcExpr: "",
	calcTape: [],
	timerTotalSec: 25 * 60,
	timerRemainSec: 25 * 60,
	timerLabel: "集中 25分",
	timerRunning: false,
	timerInterval: null,
	activeSound: null,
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
	toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
}

async function apiFetch(path, options = {}) {
	const headers = { "Content-Type": "application/json" };
	if (options.headers) {
		Object.assign(headers, options.headers);
	}
	const res = await fetch(path, { ...options, headers });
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

/* ================= 1. THEME, HEADER & HOROLOGICAL ALMANAC ================= */

function applyTheme(theme, persist = false) {
	const next = theme === "sumi" ? "sumi" : "washi";
	state.settings.theme = next;
	document.documentElement.dataset.theme = next;
	localStorage.setItem("atelier_theme", next);
	$("theme-toggle-label").textContent = next === "sumi" ? "昼の和紙" : "夜の墨";
	if (persist) {
		void apiFetch("/api/settings", {
			method: "PUT",
			body: JSON.stringify({ theme: next }),
		}).catch(() => {});
	}
}

function renderHeader() {
	const rawName = state.settings.displayName || "マイポータル";
	$("portal-title").textContent = rawName;
	$("portal-subtitle").textContent = state.settings.portalSubtitle || "PERSONAL // PORTAL";
	const sealChar = Array.from(rawName.replace(/\s+/g, ""))[0] || "書";
	$("brand-seal").textContent = sealChar;
	document.title = `${rawName} — 書斎デスク`;
}

function getSekkiForDate(d) {
	const m = d.getMonth() + 1;
	const day = d.getDate();
	let current = SEKKI_LIST[SEKKI_LIST.length - 1];
	for (const entry of SEKKI_LIST) {
		if (m > entry[0] || (m === entry[0] && day >= entry[1])) {
			current = entry;
		}
	}
	return { name: current[2], desc: current[3] };
}

function computeLunarInfo(date) {
	const SYNODIC_DAYS = 29.530588853;
	const REF_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
	const elapsedDays = (date.getTime() - REF_NEW_MOON_MS) / 86400000;
	const age = ((elapsedDays % SYNODIC_DAYS) + SYNODIC_DAYS) % SYNODIC_DAYS;
	const phase = age / SYNODIC_DAYS; // 0..1

	let name = "新月";
	if (age < 1.2 || age > 28.4) name = "新月";
	else if (age < 6.4) name = "三日月";
	else if (age < 8.4) name = "上弦の月";
	else if (age < 13.8) name = "十三夜月";
	else if (age < 15.8) name = "満月";
	else if (age < 17.5) name = "居待月";
	else if (age < 21.2) name = "更待月";
	else if (age < 23.2) name = "下弦の月";
	else name = "有明月";

	const r = 14;
	const cx = 18;
	const cy = 18;
	let litPath = "";
	if (phase > 0.02 && phase < 0.98) {
		const waxing = phase <= 0.5;
		const cosP = Math.cos(phase * 2 * Math.PI);
		const rx = Math.max(0.4, Math.abs(cosP) * r);
		const outerSweep = waxing ? 1 : 0;
		const innerSweep = waxing ? (phase < 0.25 ? 0 : 1) : phase < 0.75 ? 0 : 1;
		litPath = `<path d="M ${cx} ${cy - r} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z" fill="var(--brass)" opacity="0.92"/>`;
	}

	const svg = `<svg viewBox="0 0 36 36" width="36" height="36">
		<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--bg-subtle)" stroke="var(--line-strong)" stroke-width="1.2"/>
		${litPath}
	</svg>`;

	return { age, name, svg };
}

function setHand(id, deg, length, tail = 0) {
	const el = $(id);
	if (!el) return;
	const rad = ((deg - 90) * Math.PI) / 180;
	const x2 = 40 + Math.cos(rad) * length;
	const y2 = 40 + Math.sin(rad) * length;
	el.setAttribute("x2", x2.toFixed(2));
	el.setAttribute("y2", y2.toFixed(2));
	if (tail > 0) {
		const x1 = 40 - Math.cos(rad) * tail;
		const y1 = 40 - Math.sin(rad) * tail;
		el.setAttribute("x1", x1.toFixed(2));
		el.setAttribute("y1", y1.toFixed(2));
	}
}

let lastAlmanacDay = "";
function updateHorology() {
	const now = new Date();
	const sec = now.getSeconds();
	const min = now.getMinutes();
	const hr = now.getHours();

	setHand("watch-sec", sec * 6, 29, 5);
	setHand("watch-min", min * 6 + sec * 0.1, 26);
	setHand("watch-hour", (hr % 12) * 30 + min * 0.5, 18);

	$("clock-time").textContent = now.toLocaleTimeString("ja-JP", {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	});

	const dayKey = formatLocalYMD(now);
	if (dayKey !== lastAlmanacDay) {
		lastAlmanacDay = dayKey;
		const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
		$("clock-date").textContent =
			`${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（${weekdays[now.getDay()]}）`;
		const reiwa = now.getFullYear() - 2018;
		$("wareki-label").textContent = reiwa > 0 ? `REIWA ${reiwa} · ALMANAC` : "ALMANAC";

		const sekki = getSekkiForDate(now);
		$("sekki-name").textContent = sekki.name;
		$("sekki-desc").textContent = sekki.desc;

		const lunar = computeLunarInfo(now);
		$("moon-svg-wrap").innerHTML = lunar.svg;
		$("moon-phase-name").textContent = lunar.name;
		$("moon-age-num").textContent = `月齢 ${lunar.age.toFixed(1)}`;
	}
}

/* ================= 2. WEATHER & 7-DAY SVG TEMPERATURE SPARKLINE ================= */

function getEditorialWeatherSvg(code) {
	if (code <= 1) {
		return `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
			<circle cx="18" cy="18" r="7" fill="var(--brass-soft)" />
			<line x1="18" y1="4" x2="18" y2="7.5" /><line x1="18" y1="28.5" x2="18" y2="32" />
			<line x1="4" y1="18" x2="7.5" y2="18" /><line x1="28.5" y1="18" x2="32" y2="18" />
			<line x1="8.1" y1="8.1" x2="10.6" y2="10.6" /><line x1="25.4" y1="25.4" x2="27.9" y2="27.9" />
			<line x1="27.9" y1="8.1" x2="25.4" y2="10.6" /><line x1="10.6" y1="25.4" x2="8.1" y2="27.9" />
		</svg>`;
	}
	if (code <= 3 || code === 45 || code === 48) {
		return `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
			<path d="M10 26h16.5a5.5 5.5 0 0 0 .6-10.96A7.5 7.5 0 0 0 12.4 13.5 5 5 0 0 0 10 26Z" fill="var(--sheet-alt)"/>
		</svg>`;
	}
	if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
		return `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
			<path d="M10 22h16a5 5 0 0 0 .5-9.97A7 7 0 0 0 12.6 10.6 4.6 4.6 0 0 0 10 22Z" fill="var(--sheet-alt)"/>
			<line x1="13" y1="26" x2="11.5" y2="30" stroke="var(--vermilion)"/>
			<line x1="18.5" y1="26" x2="17" y2="30" stroke="var(--vermilion)"/>
			<line x1="24" y1="26" x2="22.5" y2="30" stroke="var(--vermilion)"/>
		</svg>`;
	}
	return `<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
		<path d="M10 21h16a5 5 0 0 0 .5-9.97A7 7 0 0 0 12.6 9.6 4.6 4.6 0 0 0 10 21Z" fill="var(--sheet-alt)"/>
		<circle cx="13" cy="27" r="1.3" fill="currentColor"/><circle cx="18.5" cy="29" r="1.3" fill="currentColor"/><circle cx="24" cy="27" r="1.3" fill="currentColor"/>
	</svg>`;
}

function buildTempSparklineSvg(daily) {
	if (!daily || daily.length < 2) return "";
	const w = 350;
	const h = 44;
	const padX = 24;
	const padY = 7;
	const highs = daily.map((d) => d.tempMax);
	const lows = daily.map((d) => d.tempMin);
	const minT = Math.min(...lows);
	const maxT = Math.max(...highs);
	const span = Math.max(1, maxT - minT);

	const xAt = (i) => padX + (i / (daily.length - 1)) * (w - padX * 2);
	const yAt = (t) => h - padY - ((t - minT) / span) * (h - padY * 2);

	const highPts = highs.map((t, i) => `${xAt(i).toFixed(1)},${yAt(t).toFixed(1)}`);
	const lowPts = lows.map((t, i) => `${xAt(i).toFixed(1)},${yAt(t).toFixed(1)}`);
	const areaPts = [...highPts, ...[...lowPts].reverse()].join(" ");

	const dots = highs
		.map(
			(t, i) =>
				`<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(t).toFixed(1)}" r="2.2" fill="var(--vermilion)"/>`,
		)
		.join("");

	return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="44" preserveAspectRatio="none" style="display:block">
		<polygon points="${areaPts}" fill="var(--vermilion-soft)" />
		<polyline points="${lowPts.join(" ")}" fill="none" stroke="var(--line-strong)" stroke-width="1.3" stroke-dasharray="3 2" />
		<polyline points="${highPts.join(" ")}" fill="none" stroke="var(--vermilion)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
		${dots}
	</svg>`;
}

async function loadWeather() {
	$("weather-city").textContent = state.settings.cityName;
	renderPresetCities();
	try {
		const w = await apiFetch("/api/weather");
		$("weather-city").textContent = w.cityName;
		$("weather-icon-wrap").innerHTML = getEditorialWeatherSvg(w.current.code);
		$("weather-label").textContent = w.current.label;
		$("weather-temp").textContent = w.current.temperature.toFixed(1);
		$("weather-hum").textContent = String(w.current.humidity);
		$("weather-sub-metrics").textContent =
			`体感 ${w.current.apparentTemperature.toFixed(1)}°C · 風速 ${w.current.windSpeed} km/h`;

		const days = (w.daily || []).slice(0, 7);
		$("weather-sparkline").innerHTML = buildTempSparklineSvg(days);

		const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
		$("weather-forecast-list").innerHTML = days
			.map((d, i) => {
				const dt = new Date(`${d.date}T00:00:00`);
				const lbl = i === 0 ? "今日" : `${dt.getDate()}${weekdays[dt.getDay()]}`;
				return `<div class="fc-col">
					<div class="fc-d">${lbl}</div>
					<div class="fc-t">${Math.round(d.tempMax)}°<span>/${Math.round(d.tempMin)}°</span></div>
				</div>`;
			})
			.join("");
	} catch {
		$("weather-label").textContent = "気象データ取得失敗";
	}
}

function renderPresetCities() {
	const wrap = $("preset-city-chips");
	wrap.innerHTML = "";
	for (const c of PRESET_CITIES) {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = `city-chip${state.settings.cityName === c.name ? " active" : ""}`;
		btn.textContent = c.name;
		btn.addEventListener("click", () => {
			void changeCity(c.name, c.lat, c.lon);
		});
		wrap.appendChild(btn);
	}
}

async function changeCity(cityName, latitude, longitude) {
	const res = await apiFetch("/api/settings", {
		method: "PUT",
		body: JSON.stringify({ cityName, latitude, longitude }),
	});
	state.settings = res.settings;
	$("city-drawer").classList.add("hidden");
	showToast(`観測地を「${cityName}」に切り替えました`);
	await loadWeather();
}

/* ================= 3. DAILY CHRONICLE (今日の一行日乗) ================= */

function renderChronicle() {
	const today = formatLocalYMD(new Date());
	const todayEntry = state.dailyLogs.find((x) => x.date === today);
	if (todayEntry && !$("chronicle-line-input").dataset.edited) {
		$("chronicle-line-input").value = todayEntry.line;
		state.selectedMood = todayEntry.mood || "凪";
	}

	document.querySelectorAll(".mood-btn").forEach((btn) => {
		btn.classList.toggle("active", btn.dataset.mood === state.selectedMood);
	});

	const container = $("chronicle-history");
	const entries = state.dailyLogs.filter((e) => e.line.trim().length > 0);
	if (entries.length === 0) {
		container.innerHTML = `<div class="empty-hint" style="padding:0.2rem 0">まだ記帳がありません。今日の一言を残してみましょう。</div>`;
		return;
	}

	container.innerHTML = entries
		.slice(0, 8)
		.map(
			(e) => `<div class="chronicle-entry">
				<span class="chronicle-date">${escapeHtml(e.date.slice(5).replace("-", "/"))}</span>
				<span class="chronicle-mood-seal">${escapeHtml(e.mood)}</span>
				<span class="chronicle-line-txt">${escapeHtml(e.line)}</span>
			</div>`,
		)
		.join("");
}

/* ================= 4. 7-DAY HANKO HABIT STAMP LEDGER (日課朱印帳) ================= */

function getLast7Dates() {
	const list = [];
	const base = new Date();
	const wdays = ["日", "月", "火", "水", "木", "金", "土"];
	for (let offset = 6; offset >= 0; offset--) {
		const d = new Date(base);
		d.setDate(base.getDate() - offset);
		list.push({
			ymd: formatLocalYMD(d),
			label: `${d.getDate()}`,
			wday: wdays[d.getDay()],
			isToday: offset === 0,
		});
	}
	return list;
}

function calcStreak(completedDates) {
	const set = new Set(completedDates);
	let streak = 0;
	const cursor = new Date();
	const todayStr = formatLocalYMD(cursor);
	if (!set.has(todayStr)) {
		cursor.setDate(cursor.getDate() - 1);
	}
	while (set.has(formatLocalYMD(cursor))) {
		streak++;
		cursor.setDate(cursor.getDate() - 1);
	}
	return streak;
}

function renderHabitsLedger() {
	const days = getLast7Dates();
	const thead = $("habit-thead");
	const tbody = $("habit-tbody");

	thead.innerHTML = `<tr>
		<th class="habit-name-col">日課項目</th>
		${days.map((d) => `<th class="${d.isToday ? "is-today" : ""}">${d.label}<br/><span>${d.wday}</span></th>`).join("")}
		<th style="width:28px"></th>
	</tr>`;

	tbody.innerHTML = "";
	if (state.habits.length === 0) {
		tbody.innerHTML = `<tr><td colspan="9" class="empty-hint">下の欄から日課を追加してください</td></tr>`;
		return;
	}

	for (const habit of state.habits) {
		const doneSet = new Set(habit.completedDates || []);
		const streak = calcStreak(habit.completedDates || []);
		const tr = document.createElement("tr");

		const titleTd = document.createElement("td");
		titleTd.innerHTML = `<div class="habit-row-title">
			<span>${escapeHtml(habit.title)}</span>
			${streak > 0 ? `<span class="habit-streak">${streak}日連続</span>` : ""}
		</div>`;
		tr.appendChild(titleTd);

		days.forEach((d, idx) => {
			const td = document.createElement("td");
			const btn = document.createElement("button");
			btn.type = "button";
			const stamped = doneSet.has(d.ymd);
			btn.className = `stamp-cell-btn${stamped ? " stamped" : ""}`;
			btn.title = `${habit.title} (${d.ymd})`;
			if (stamped) {
				const angle = ((habit.id * 7 + idx * 5) % 11) - 5;
				btn.innerHTML = `<span class="hanko-circle" style="transform:rotate(${angle}deg)">${escapeHtml(habit.stamp)}</span>`;
			}
			btn.addEventListener("click", async () => {
				playSoftBell(stamped ? 360 : 660, 0.08);
				const res = await apiFetch(`/api/habits/${habit.id}/toggle`, {
					method: "POST",
					body: JSON.stringify({ date: d.ymd }),
				});
				if (res.completed) {
					if (!habit.completedDates.includes(d.ymd)) habit.completedDates.push(d.ymd);
				} else {
					habit.completedDates = habit.completedDates.filter((x) => x !== d.ymd);
				}
				renderHabitsLedger();
			});
			td.appendChild(btn);
			tr.appendChild(td);
		});

		const delTd = document.createElement("td");
		const delBtn = document.createElement("button");
		delBtn.type = "button";
		delBtn.className = "icon-del-btn";
		delBtn.textContent = "✕";
		delBtn.title = "日課を削除";
		delBtn.addEventListener("click", async () => {
			if (!window.confirm(`日課「${habit.title}」を削除しますか？`)) return;
			await apiFetch(`/api/habits/${habit.id}`, { method: "DELETE" });
			state.habits = state.habits.filter((h) => h.id !== habit.id);
			renderHabitsLedger();
		});
		delTd.appendChild(delBtn);
		tr.appendChild(delTd);

		tbody.appendChild(tr);
	}
}

/* ================= 5. FOCUS CHRONOMETER & WEB AUDIO SOUNDSCAPE ================= */

let sharedAudioCtx = null;
function getAudioCtx() {
	if (!sharedAudioCtx) {
		const Ctx = window.AudioContext || window.webkitAudioContext;
		sharedAudioCtx = new Ctx();
	}
	if (sharedAudioCtx.state === "suspended") {
		void sharedAudioCtx.resume();
	}
	return sharedAudioCtx;
}

function playSoftBell(freq = 528, dur = 0.25) {
	try {
		const ctx = getAudioCtx();
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = "sine";
		osc.frequency.setValueAtTime(freq, ctx.currentTime);
		gain.gain.setValueAtTime(0.035, ctx.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start();
		osc.stop(ctx.currentTime + dur);
	} catch {}
}

let soundEngine = null;

function stopSoundscape() {
	if (soundEngine) {
		try {
			const ctx = sharedAudioCtx;
			soundEngine.masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
			const toStop = soundEngine;
			setTimeout(() => {
				try {
					toStop.source.stop();
					if (toStop.crackleTimer) clearInterval(toStop.crackleTimer);
					toStop.masterGain.disconnect();
				} catch {}
			}, 220);
		} catch {}
		soundEngine = null;
	}
	state.activeSound = null;
	document.querySelectorAll(".sound-btn").forEach((b) => b.classList.remove("playing"));
}

function startSoundscape(kind) {
	if (state.activeSound === kind) {
		stopSoundscape();
		return;
	}
	stopSoundscape();

	const ctx = getAudioCtx();
	const seconds = 4;
	const length = ctx.sampleRate * seconds;
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);

	if (kind === "rain") {
		// Paul Kellet pink noise approximation
		let b0 = 0,
			b1 = 0,
			b2 = 0,
			b3 = 0,
			b4 = 0,
			b5 = 0,
			b6 = 0;
		for (let i = 0; i < length; i++) {
			const white = Math.random() * 2 - 1;
			b0 = 0.99886 * b0 + white * 0.0555179;
			b1 = 0.99332 * b1 + white * 0.0750759;
			b2 = 0.969 * b2 + white * 0.153852;
			b3 = 0.8665 * b3 + white * 0.3104856;
			b4 = 0.55 * b4 + white * 0.5329522;
			b5 = -0.7616 * b5 - white * 0.016898;
			data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
			b6 = white * 0.115926;
		}
	} else {
		// Warm Brownian noise for hearth & study
		let last = 0;
		for (let i = 0; i < length; i++) {
			const white = Math.random() * 2 - 1;
			last = (last + 0.02 * white) / 1.02;
			data[i] = last * 2.4;
		}
	}

	const source = ctx.createBufferSource();
	source.buffer = buffer;
	source.loop = true;

	const filter = ctx.createBiquadFilter();
	if (kind === "rain") {
		filter.type = "bandpass";
		filter.frequency.value = 1150;
		filter.Q.value = 0.55;
	} else if (kind === "hearth") {
		filter.type = "lowpass";
		filter.frequency.value = 340;
	} else {
		filter.type = "lowpass";
		filter.frequency.value = 190;
	}

	const masterGain = ctx.createGain();
	const vol = Number($("sound-vol-slider").value) / 100;
	masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
	masterGain.gain.setTargetAtTime(Math.max(0.001, vol * 0.35), ctx.currentTime, 0.2);

	source.connect(filter);
	filter.connect(masterGain);
	masterGain.connect(ctx.destination);
	source.start();

	let crackleTimer = null;
	if (kind === "hearth") {
		crackleTimer = setInterval(() => {
			if (!soundEngine || state.activeSound !== "hearth") return;
			if (Math.random() < 0.55) {
				const osc = ctx.createOscillator();
				const g = ctx.createGain();
				osc.type = "triangle";
				osc.frequency.setValueAtTime(900 + Math.random() * 1900, ctx.currentTime);
				const v = (Number($("sound-vol-slider").value) / 100) * 0.028;
				g.gain.setValueAtTime(v, ctx.currentTime);
				g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.025);
				osc.connect(g);
				g.connect(ctx.destination);
				osc.start();
				osc.stop(ctx.currentTime + 0.026);
			}
		}, 190);
	}

	soundEngine = { source, masterGain, crackleTimer };
	state.activeSound = kind;
	document.querySelectorAll(".sound-btn").forEach((b) => {
		b.classList.toggle("playing", b.dataset.sound === kind);
	});
}

function renderTimerDisplay() {
	const m = String(Math.floor(state.timerRemainSec / 60)).padStart(2, "0");
	const s = String(state.timerRemainSec % 60).padStart(2, "0");
	$("timer-digits").textContent = `${m}:${s}`;
	$("timer-mode-lbl").textContent = state.timerLabel;

	const ratio = state.timerTotalSec > 0 ? state.timerRemainSec / state.timerTotalSec : 0;
	const offset = RING_CIRCUMFERENCE * (1 - ratio);
	$("timer-ring-fg").setAttribute("stroke-dashoffset", offset.toFixed(2));
	$("timer-start-btn").textContent = state.timerRunning ? "一時停止" : "開始";
}

function toggleTimer() {
	if (state.timerRunning) {
		clearInterval(state.timerInterval);
		state.timerRunning = false;
		renderTimerDisplay();
		return;
	}
	if (state.timerRemainSec <= 0) {
		state.timerRemainSec = state.timerTotalSec;
	}
	state.timerRunning = true;
	playSoftBell(587.33, 0.18);
	renderTimerDisplay();
	state.timerInterval = setInterval(() => {
		state.timerRemainSec--;
		if (state.timerRemainSec <= 0) {
			state.timerRemainSec = 0;
			clearInterval(state.timerInterval);
			state.timerRunning = false;
			playSoftBell(523.25, 0.55);
			setTimeout(() => playSoftBell(783.99, 0.7), 180);
			showToast(`「${state.timerLabel}」が完了しました`);
		}
		renderTimerDisplay();
	}, 1000);
}

/* ================= 6. TODOS & CALENDAR ================= */

function updateBadges() {
	const openTodos = state.todos.filter((t) => !t.completed).length;
	$("badge-memo-count").textContent = String(state.notes.length);
	$("badge-cal-count").textContent = String(openTodos);
	$("badge-rss-count").textContent = String(state.feeds.length);
	$("badge-links-count").textContent = String(state.quickLinks.length);
	$("schedule-count-box").textContent = `${openTodos} OPEN`;
}

function renderTodoItemsInto(ul, items, maxItems = 50) {
	ul.innerHTML = "";
	if (items.length === 0) {
		ul.innerHTML = `<li class="empty-hint">予定・タスクはありません</li>`;
		return;
	}
	const prioMap = { high: "急務", medium: "通常", low: "余白" };
	for (const item of items.slice(0, maxItems)) {
		const li = document.createElement("li");
		li.className = `todo-item${item.completed ? " done" : ""}`;

		const left = document.createElement("label");
		left.className = "todo-left";

		const cb = document.createElement("input");
		cb.type = "checkbox";
		cb.checked = item.completed;
		cb.addEventListener("change", () => {
			item.completed = cb.checked;
			renderScheduleAndCalendar();
			void apiFetch(`/api/todos/${item.id}`, {
				method: "PATCH",
				body: JSON.stringify({ completed: cb.checked }),
			});
		});

		const prio = document.createElement("span");
		prio.className = `prio-tag prio-${item.priority || "medium"}`;
		prio.textContent = prioMap[item.priority] || "通常";

		const titleSpan = document.createElement("span");
		titleSpan.className = "todo-title";
		titleSpan.textContent = item.title;

		left.append(cb, prio, titleSpan);

		const right = document.createElement("div");
		right.className = "todo-right";
		if (item.dueDate) {
			const db = document.createElement("span");
			db.className = "date-badge";
			db.textContent = item.dueDate.slice(5).replace("-", "/");
			right.appendChild(db);
		}
		const del = document.createElement("button");
		del.type = "button";
		del.className = "icon-del-btn";
		del.textContent = "✕";
		del.addEventListener("click", async () => {
			await apiFetch(`/api/todos/${item.id}`, { method: "DELETE" });
			state.todos = state.todos.filter((t) => t.id !== item.id);
			renderScheduleAndCalendar();
		});
		right.appendChild(del);

		li.append(left, right);
		ul.appendChild(li);
	}
}

function renderScheduleAndCalendar() {
	renderTodoItemsInto($("inline-todo-list"), state.todos, 7);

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
		empty.className = "cal-cell empty";
		grid.appendChild(empty);
	}

	for (let day = 1; day <= daysInMonth; day++) {
		const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
		const btn = document.createElement("button");
		btn.type = "button";
		const cls = ["cal-cell"];
		if (dateStr === todayStr) cls.push("today");
		if (dateStr === state.selectedDateStr) cls.push("selected");
		if (datesWithPlans.has(dateStr)) cls.push("has-plan");
		btn.className = cls.join(" ");
		btn.textContent = String(day);
		btn.addEventListener("click", () => {
			state.selectedDateStr = dateStr;
			renderScheduleAndCalendar();
		});
		grid.appendChild(btn);
	}

	$("cal-selected-label").textContent = `${state.selectedDateStr} の予定・未日付タスク`;
	const dayItems = state.todos.filter((t) => t.dueDate === state.selectedDateStr || !t.dueDate);
	renderTodoItemsInto($("cal-todo-list"), dayItems);
	updateBadges();
}

/* ================= 7. MANUSCRIPT STUDIO (原稿室) ================= */

function getActiveNote() {
	return state.notes.find((n) => n.id === state.activeNoteId) || null;
}

function renderSimpleMarkdown(md) {
	const lines = String(md ?? "").split("\n");
	const html = [];
	let inList = false;

	const inlineFmt = (s) =>
		escapeHtml(s)
			.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
			.replace(/`([^`]+)`/g, "<code>$1</code>");

	for (const raw of lines) {
		const line = raw.trimEnd();
		if (line.startsWith("- ") || line.startsWith("* ")) {
			if (!inList) {
				html.push("<ul>");
				inList = true;
			}
			html.push(`<li>${inlineFmt(line.slice(2))}</li>`);
			continue;
		}
		if (inList) {
			html.push("</ul>");
			inList = false;
		}
		if (line.startsWith("### ")) html.push(`<h3>${inlineFmt(line.slice(4))}</h3>`);
		else if (line.startsWith("## ")) html.push(`<h2>${inlineFmt(line.slice(3))}</h2>`);
		else if (line.startsWith("# ")) html.push(`<h1>${inlineFmt(line.slice(2))}</h1>`);
		else if (line === "") html.push("<br/>");
		else html.push(`<p>${inlineFmt(line)}</p>`);
	}
	if (inList) html.push("</ul>");
	return html.join("\n");
}

function updateManuscriptMetrics(text) {
	const cleanLen = text.replace(/\s+/g, "").length;
	$("note-char-count").textContent = `${text.length} 字`;
	$("note-genko-count").textContent = `原稿用紙 ${(text.length / 400).toFixed(1)} 枚`;
	$("note-read-time").textContent = `読了 約${Math.max(1, Math.ceil(cleanLen / 500))}分`;
	if (state.mdPreview) {
		$("note-md-preview").innerHTML = renderSimpleMarkdown(text);
	}
}

function renderNotesSidebar() {
	updateBadges();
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
		li.className = `memo-list-item${n.id === state.activeNoteId ? " active" : ""}`;
		li.innerHTML = `
			<div class="memo-item-head">${n.pinned ? "◆ " : ""}${escapeHtml(n.title || "無題の原稿")}</div>
			<div class="memo-item-snippet">${escapeHtml(n.content.replace(/\s+/g, " ").slice(0, 52) || "（本文なし）")}</div>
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
		$("note-updated-label").textContent = "新規原稿";
		updateManuscriptMetrics("");
	} else {
		$("note-title-input").value = n.title;
		$("note-content-input").value = n.content;
		$("note-updated-label").textContent =
			`最終保存 ${new Date(n.updatedAt).toLocaleString("ja-JP")}`;
		$("pin-note-btn").textContent = n.pinned ? "留め置き中" : "留め置き";
		updateManuscriptMetrics(n.content);
	}
	renderNotesSidebar();
}

async function flushNoteSave() {
	clearTimeout(state.noteSaveTimer);
	const current = getActiveNote();
	const title = $("note-title-input").value.trim() || "無題の原稿";
	const content = $("note-content-input").value;
	$("note-save-badge").textContent = "保存中...";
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
		$("note-save-badge").textContent = "同期済";
		$("note-updated-label").textContent =
			`最終保存 ${new Date(saved.updatedAt).toLocaleString("ja-JP")}`;
		$("pin-note-btn").textContent = saved.pinned ? "留め置き中" : "留め置き";
		renderNotesSidebar();
	} catch {
		localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify({ title, content }));
		$("note-save-badge").textContent = "一時退避";
	}
}

/* ================= 8. BROADSHEET RSS READER (購読紙) ================= */

async function loadFeeds() {
	$("rss-articles-list").innerHTML =
		`<div class="empty-hint">購読紙の記事を取り寄せています...</div>`;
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
		btn.className = `preset-pill${state.feedFilter === key ? " active" : ""}`;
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
			return `<a class="article-card" href="${escapeHtml(it.link)}" target="_blank" rel="noopener noreferrer">
				<div>
					<div class="article-meta">
						<span class="article-source">${escapeHtml(it.feedTitle)}</span>
						<span>${escapeHtml(timeStr)}</span>
					</div>
					<div class="article-title">${escapeHtml(it.title)}</div>
				</div>
				${it.summary ? `<div class="article-excerpt">${escapeHtml(it.summary)}</div>` : ""}
			</a>`;
		})
		.join("");
}

function renderRegisteredFeeds() {
	updateBadges();
	const ul = $("registered-feeds-list");
	ul.innerHTML = "";
	for (const f of state.feeds) {
		const li = document.createElement("li");
		li.className = "manage-item";
		li.innerHTML = `<span><strong>${escapeHtml(f.title)}</strong> · ${escapeHtml(f.category)}</span>`;
		const del = document.createElement("button");
		del.type = "button";
		del.className = "ink-btn ink-btn-danger";
		del.style.padding = "0.18rem 0.5rem";
		del.textContent = "解除";
		del.addEventListener("click", async () => {
			await apiFetch(`/api/feeds/${f.id}`, { method: "DELETE" });
			state.feeds = state.feeds.filter((x) => x.id !== f.id);
			await loadFeeds();
		});
		li.appendChild(del);
		ul.appendChild(li);
	}
}

/* ================= 9. BOOKMARK SHELF, TAPE CALC & CONVERTER ================= */

function extractMonogram(link) {
	const raw = (link.icon || "").trim();
	if (raw && raw.length <= 2 && !/^[\u{1F300}-\u{1FAFF}]/u.test(raw)) {
		return raw;
	}
	return Array.from(link.title.trim())[0]?.toUpperCase() || "栞";
}

function renderQuickLinks() {
	updateBadges();
	const renderInto = (container, allowDelete) => {
		container.innerHTML = "";
		for (const link of state.quickLinks) {
			const div = document.createElement("div");
			div.className = "shelf-tile";

			const a = document.createElement("a");
			a.className = "shelf-link";
			a.href = link.url;
			a.target = "_blank";
			a.rel = "noopener noreferrer";
			a.innerHTML = `<span class="shelf-monogram">${escapeHtml(extractMonogram(link))}</span><span class="truncate">${escapeHtml(link.title)}</span>`;
			div.appendChild(a);

			if (allowDelete) {
				const del = document.createElement("button");
				del.type = "button";
				del.className = "icon-del-btn";
				del.textContent = "✕";
				del.addEventListener("click", async () => {
					await apiFetch(`/api/links/${link.id}`, { method: "DELETE" });
					state.quickLinks = state.quickLinks.filter((l) => l.id !== link.id);
					renderQuickLinks();
				});
				div.appendChild(del);
			}
			container.appendChild(div);
		}
	};

	renderInto($("overview-links-grid"), false);
	renderInto($("links-grid"), true);
}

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

function renderCalcTape() {
	const tape = $("calc-tape");
	if (state.calcTape.length === 0) return;
	tape.innerHTML = "";
	for (const item of state.calcTape) {
		const row = document.createElement("div");
		row.className = "tape-line";
		row.innerHTML = `<span>${escapeHtml(item.expr)}</span><strong>= ${escapeHtml(item.val)}</strong>`;
		row.addEventListener("click", () => {
			state.calcExpr = String(item.val);
			$("calc-expr").textContent = state.calcExpr;
			$("calc-result").textContent = String(item.val);
		});
		tape.appendChild(row);
	}
	tape.scrollTop = tape.scrollHeight;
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
		if (!state.calcExpr) return;
		try {
			const rawExpr = state.calcExpr;
			const val = evalMathExpression(rawExpr);
			state.calcTape.push({ expr: rawExpr, val });
			renderCalcTape();
			$("calc-expr").textContent = `${rawExpr} =`;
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

function updateConverters() {
	const v = Number.parseFloat($("conv-val-input").value);
	const mode = $("conv-unit-select").value;
	if (!Number.isFinite(v)) {
		$("conv-output").textContent = "--";
	} else {
		const map = {
			jo_m2: () => `${(v * 1.548).toFixed(2)} m²`,
			tsubo_m2: () => `${(v * 3.305785).toFixed(2)} m²`,
			shaku_cm: () => `${(v * 30.303).toFixed(2)} cm`,
			sun_mm: () => `${(v * 30.303).toFixed(2)} mm`,
			inch_cm: () => `${(v * 2.54).toFixed(2)} cm`,
			px_rem: () => `${(v / 16).toFixed(3)} rem`,
		};
		$("conv-output").textContent = (map[mode] || map.jo_m2)();
	}

	const n = Number.parseInt($("radix-input").value, 10);
	if (!Number.isFinite(n)) {
		$("radix-hex").textContent = "--";
		$("radix-bin").textContent = "--";
		$("radix-oct").textContent = "--";
	} else {
		const sign = n < 0 ? "-" : "";
		const abs = Math.abs(n);
		$("radix-hex").textContent = `${sign}0x${abs.toString(16).toUpperCase()}`;
		$("radix-bin").textContent = `${sign}0b${abs.toString(2)}`;
		$("radix-oct").textContent = `${sign}0o${abs.toString(8)}`;
	}
}

/* ================= 10. VIEW TABS & INITIALIZATION ================= */

function switchTab(tabName) {
	state.activeTab = tabName;
	document.querySelectorAll(".desk-tab").forEach((btn) => {
		btn.classList.toggle("active", btn.dataset.tab === tabName);
	});
	for (const key of ["overview", "manuscript", "schedule", "reader", "toolbox"]) {
		$(`view-${key}`).classList.toggle("hidden", key !== tabName);
	}
	if (tabName === "reader" && !state.feedsLoaded) {
		void loadFeeds();
	}
}

async function init() {
	const savedLocalTheme = localStorage.getItem("atelier_theme");
	if (savedLocalTheme === "sumi" || savedLocalTheme === "washi") {
		applyTheme(savedLocalTheme, false);
	}

	updateHorology();
	setInterval(updateHorology, 1000);
	renderTimerDisplay();
	updateConverters();

	// Navigation tabs
	document.querySelectorAll(".desk-tab").forEach((btn) => {
		btn.addEventListener("click", () => switchTab(btn.dataset.tab));
	});
	document.querySelectorAll("[data-jump-tab]").forEach((btn) => {
		btn.addEventListener("click", () => switchTab(btn.dataset.jumpTab));
	});

	// Theme & Settings modal
	$("theme-toggle-btn").addEventListener("click", () => {
		applyTheme(state.settings.theme === "sumi" ? "washi" : "sumi", true);
	});
	$("open-settings-btn").addEventListener("click", () => {
		$("input-portal-title").value = state.settings.displayName;
		$("input-portal-sub").value = state.settings.portalSubtitle;
		$("modal-settings").classList.remove("hidden");
	});
	$("close-settings-btn").addEventListener("click", () => {
		$("modal-settings").classList.add("hidden");
	});
	$("modal-settings").addEventListener("click", (e) => {
		if (e.target === $("modal-settings")) $("modal-settings").classList.add("hidden");
	});

	// Weather city drawer
	$("toggle-city-drawer-btn").addEventListener("click", () => {
		$("city-drawer").classList.toggle("hidden");
	});
	$("open-city-search-btn").addEventListener("click", () => {
		$("input-portal-title").value = state.settings.displayName;
		$("input-portal-sub").value = state.settings.portalSubtitle;
		$("modal-settings").classList.remove("hidden");
		$("city-search-input").focus();
	});

	// Daily Chronicle events
	document.querySelectorAll(".mood-btn").forEach((btn) => {
		btn.addEventListener("click", () => {
			state.selectedMood = btn.dataset.mood;
			document.querySelectorAll(".mood-btn").forEach((b) => {
				b.classList.toggle("active", b.dataset.mood === state.selectedMood);
			});
		});
	});
	$("chronicle-line-input").addEventListener("input", () => {
		$("chronicle-line-input").dataset.edited = "1";
	});
	$("chronicle-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const today = formatLocalYMD(new Date());
		const line = $("chronicle-line-input").value.trim();
		const res = await apiFetch("/api/daily-log", {
			method: "PUT",
			body: JSON.stringify({ date: today, mood: state.selectedMood, line }),
		});
		const idx = state.dailyLogs.findIndex((x) => x.date === today);
		if (idx >= 0) state.dailyLogs[idx] = res.entry;
		else state.dailyLogs.unshift(res.entry);
		renderChronicle();
		showToast("本日の一行日乗を記帳しました");
	});

	// Habit Stamp Ledger events
	$("habit-add-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		const title = $("habit-title-input").value.trim();
		const stamp = $("habit-stamp-input").value.trim();
		if (!title) return;
		const res = await apiFetch("/api/habits", {
			method: "POST",
			body: JSON.stringify({ title, stamp }),
		});
		state.habits.push(res.habit);
		$("habit-title-input").value = "";
		$("habit-stamp-input").value = "";
		renderHabitsLedger();
		showToast(`日課「${res.habit.title}」を追加しました`);
	});

	// Focus Timer & Soundscape events
	document.querySelectorAll(".preset-pill[data-minutes]").forEach((btn) => {
		btn.addEventListener("click", () => {
			clearInterval(state.timerInterval);
			state.timerRunning = false;
			const mins = Number(btn.dataset.minutes);
			state.timerTotalSec = mins * 60;
			state.timerRemainSec = mins * 60;
			state.timerLabel = btn.dataset.label;
			document.querySelectorAll(".preset-pill[data-minutes]").forEach((b) => {
				b.classList.toggle("active", b === btn);
			});
			renderTimerDisplay();
		});
	});
	$("timer-start-btn").addEventListener("click", toggleTimer);
	$("timer-reset-btn").addEventListener("click", () => {
		clearInterval(state.timerInterval);
		state.timerRunning = false;
		state.timerRemainSec = state.timerTotalSec;
		renderTimerDisplay();
	});
	document.querySelectorAll(".sound-btn").forEach((btn) => {
		btn.addEventListener("click", () => startSoundscape(btn.dataset.sound));
	});
	$("sound-vol-slider").addEventListener("input", () => {
		if (soundEngine && sharedAudioCtx) {
			const vol = Number($("sound-vol-slider").value) / 100;
			soundEngine.masterGain.gain.setTargetAtTime(
				Math.max(0.0001, vol * 0.35),
				sharedAudioCtx.currentTime,
				0.08,
			);
		}
	});

	// Quick ToDo & Calendar events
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
		renderScheduleAndCalendar();
		showToast("予定を追加しました");
	});
	$("cal-prev-btn").addEventListener("click", () => {
		state.calMonth--;
		if (state.calMonth < 0) {
			state.calMonth = 11;
			state.calYear--;
		}
		renderScheduleAndCalendar();
	});
	$("cal-next-btn").addEventListener("click", () => {
		state.calMonth++;
		if (state.calMonth > 11) {
			state.calMonth = 0;
			state.calYear++;
		}
		renderScheduleAndCalendar();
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
		renderScheduleAndCalendar();
		showToast(`${state.selectedDateStr} の予定を登録しました`);
	});
	$("clear-done-todos-btn").addEventListener("click", async () => {
		const res = await apiFetch("/api/todos/clear-completed", { method: "POST" });
		state.todos = state.todos.filter((t) => !t.completed);
		renderScheduleAndCalendar();
		showToast(`完了済み ${res.removed} 件を整理しました`);
	});

	// Manuscript Studio events
	const scheduleSave = () => {
		state.noteDirty = true;
		updateManuscriptMetrics($("note-content-input").value);
		$("note-save-badge").textContent = "執筆中...";
		clearTimeout(state.noteSaveTimer);
		state.noteSaveTimer = setTimeout(() => {
			void flushNoteSave();
		}, 800);
	};
	$("note-title-input").addEventListener("input", scheduleSave);
	$("note-content-input").addEventListener("input", scheduleSave);
	$("note-search-input").addEventListener("input", renderNotesSidebar);
	$("save-note-btn").addEventListener("click", () => {
		void flushNoteSave();
	});
	$("toggle-md-preview-btn").addEventListener("click", () => {
		state.mdPreview = !state.mdPreview;
		$("note-content-input").classList.toggle("hidden", state.mdPreview);
		$("note-md-preview").classList.toggle("hidden", !state.mdPreview);
		$("toggle-md-preview-btn").textContent = state.mdPreview ? "編集に戻る" : "プレビュー";
		if (state.mdPreview) {
			$("note-md-preview").innerHTML = renderSimpleMarkdown($("note-content-input").value);
		}
	});
	$("export-note-btn").addEventListener("click", () => {
		const title = $("note-title-input").value.trim() || "manuscript";
		const content = $("note-content-input").value;
		const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `${title}.md`;
		a.click();
		URL.revokeObjectURL(url);
	});
	$("new-note-btn").addEventListener("click", async () => {
		if (state.noteDirty) await flushNoteSave();
		const res = await apiFetch("/api/notes", {
			method: "POST",
			body: JSON.stringify({ title: "新規原稿", content: "", pinned: false }),
		});
		state.notes.unshift(res.note);
		selectNote(res.note.id);
	});
	$("pin-note-btn").addEventListener("click", async () => {
		const cur = getActiveNote();
		if (!cur) return;
		cur.pinned = !cur.pinned;
		await flushNoteSave();
		showToast(cur.pinned ? "原稿を留め置きしました" : "留め置きを解除しました");
	});
	$("delete-note-btn").addEventListener("click", async () => {
		const cur = getActiveNote();
		if (!cur || !window.confirm(`「${cur.title}」を削除しますか？`)) return;
		await apiFetch(`/api/notes/${cur.id}`, { method: "DELETE" });
		state.notes = state.notes.filter((n) => n.id !== cur.id);
		selectNote(state.notes[0]?.id ?? null);
		showToast("原稿を削除しました");
	});

	document.addEventListener("keydown", (e) => {
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
			if (state.activeTab === "manuscript") {
				e.preventDefault();
				void flushNoteSave();
			}
		}
	});

	// RSS Broadsheet events
	$("refresh-feeds-btn").addEventListener("click", () => {
		void loadFeeds();
	});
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
			showToast("購読元を追加しました");
			await loadFeeds();
		} catch (err) {
			showToast(err.message);
		}
	});

	// Toolbox events
	document.querySelectorAll("[data-calc]").forEach((btn) => {
		btn.addEventListener("click", () => handleCalcKey(btn.dataset.calc));
	});
	$("conv-val-input").addEventListener("input", updateConverters);
	$("conv-unit-select").addEventListener("change", updateConverters);
	$("radix-input").addEventListener("input", updateConverters);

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
			$("link-icon-input").value = "栞";
			showToast("リンク棚に追加しました");
		} catch (err) {
			showToast(err.message);
		}
	});

	// Settings forms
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
		$("modal-settings").classList.add("hidden");
		showToast("書斎の表題を更新しました");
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
				li.className = "manage-item";
				const sub = [r.admin1, r.country].filter(Boolean).join(" / ");
				li.innerHTML = `<span><strong>${escapeHtml(r.name)}</strong> <small>${escapeHtml(sub)}</small></span>`;
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = "ink-btn ink-btn-primary";
				btn.style.padding = "0.2rem 0.6rem";
				btn.textContent = "選択";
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
			showToast("暗証番号を更新しました");
		} catch (err) {
			showToast(err.message);
		}
	});

	const doLogout = async () => {
		stopSoundscape();
		await apiFetch("/api/auth/logout", { method: "POST" });
		window.location.replace("/");
	};
	$("logout-btn").addEventListener("click", () => {
		void doLogout();
	});
	$("quick-lock-btn").addEventListener("click", () => {
		void doLogout();
	});
	$("revoke-all-btn").addEventListener("click", async () => {
		if (!window.confirm("すべての端末からログアウトしますか？")) return;
		stopSoundscape();
		await apiFetch("/api/auth/revoke-sessions", { method: "POST" });
		window.location.reload();
	});

	// Bootstrap data from Durable Object
	const data = await apiFetch("/api/bootstrap");
	state.settings = data.settings;
	state.todos = data.todos || [];
	state.notes = data.notes || [];
	state.feeds = data.feeds || [];
	state.quickLinks = data.quickLinks || [];
	state.habits = data.habits || [];
	state.dailyLogs = data.dailyLogs || [];

	if (!savedLocalTheme && data.settings.theme) {
		applyTheme(data.settings.theme, false);
	}

	renderHeader();
	renderChronicle();
	renderHabitsLedger();
	renderScheduleAndCalendar();
	selectNote(state.notes[0]?.id ?? null);
	renderQuickLinks();
	await loadWeather();
}

void init();
