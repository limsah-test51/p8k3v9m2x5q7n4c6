export function renderAuthPage(options: { configured: boolean; cfAccessActive: boolean }): string {
	const modeEn = options.configured ? "LOG IN" : "SET PIN";
	const modeJp = options.configured ? "書 斎 錠" : "鍵 の 設 定";
	const subCopy = options.configured
		? "4桁の暗証番号で書斎デスクを解錠します"
		: "新しく使用する4桁の暗証番号を入力してください";

	const kanjiNums: Record<string, string> = {
		"1": "壱",
		"2": "弐",
		"3": "参",
		"4": "肆",
		"5": "伍",
		"6": "陸",
		"7": "漆",
		"8": "捌",
		"9": "玖",
		"0": "零",
	};

	const digitBtn = (d: string) => `<button class="key-btn" data-digit="${d}" type="button">
					<span class="key-kanji">${kanjiNums[d]}</span>
					<span class="key-num">${d}</span>
				</button>`;

	const keypadRows = [
		["1", "2", "3"].map(digitBtn).join("\n\t\t\t\t"),
		["4", "5", "6"].map(digitBtn).join("\n\t\t\t\t"),
		["7", "8", "9"].map(digitBtn).join("\n\t\t\t\t"),
		`<button class="key-btn key-aux" id="clear-btn" type="button" aria-label="すべて消去">消去</button>
				${digitBtn("0")}
				<button class="key-btn key-aux" id="back-btn" type="button" aria-label="1文字戻る">⌫</button>`,
	].join("\n\t\t\t\t");

	return `<!DOCTYPE html>
<html lang="ja">
<head>
	<meta charset="UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
	<meta name="robots" content="noindex, nofollow" />
	<title>ACCESS // VERIFY — 書斎デスク</title>
	<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
	<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Shippori+Mincho+B1:wght@500;600;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet" />
	<style>
		:root {
			--bg: #f3ede2;
			--bg-vignette: #e8dfd0;
			--sheet: #faf7f1;
			--sheet-inner: #f5f0e6;
			--ink: #241f1b;
			--ink-soft: #5c534a;
			--ink-muted: #8c8175;
			--line: #dcd3c4;
			--line-strong: #c5b9a6;
			--vermilion: #c54826;
			--vermilion-soft: rgba(197, 72, 38, 0.12);
			--key-bg: #fcfaf5;
			--key-hover: #f2ece0;
			--shadow: 0 22px 50px -18px rgba(36, 31, 27, 0.16), 0 2px 6px rgba(36, 31, 27, 0.05);
		}
		[data-theme="sumi"] {
			--bg: #161412;
			--bg-vignette: #0f0e0c;
			--sheet: #1f1c19;
			--sheet-inner: #191614;
			--ink: #efe9df;
			--ink-soft: #b2a89b;
			--ink-muted: #786f65;
			--line: #312c27;
			--line-strong: #453e37;
			--vermilion: #df6440;
			--vermilion-soft: rgba(223, 100, 64, 0.16);
			--key-bg: #25211e;
			--key-hover: #2f2a26;
			--shadow: 0 26px 60px -18px rgba(0, 0, 0, 0.65), 0 2px 8px rgba(0, 0, 0, 0.35);
		}
		* {
			box-sizing: border-box;
			margin: 0;
			padding: 0;
			-webkit-tap-highlight-color: transparent;
			user-select: none;
		}
		body {
			min-height: 100vh;
			display: grid;
			place-items: center;
			padding: 1.5rem;
			background: radial-gradient(circle at 50% 25%, var(--bg) 0%, var(--bg-vignette) 100%);
			font-family: "Zen Kaku Gothic New", sans-serif;
			color: var(--ink);
			position: relative;
			transition: background 0.25s ease, color 0.25s ease;
		}
		.paper-grain {
			position: fixed;
			inset: 0;
			pointer-events: none;
			opacity: 0.038;
			z-index: 1;
			background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
		}
		.bookplate-wrap {
			position: relative;
			z-index: 2;
			width: 100%;
			max-width: 400px;
		}
		.almanac-top {
			display: flex;
			justify-content: space-between;
			align-items: center;
			margin-bottom: 0.75rem;
			padding: 0 0.25rem;
			font-size: 0.76rem;
			color: var(--ink-soft);
			letter-spacing: 0.06em;
		}
		.theme-pill {
			background: transparent;
			border: 1px solid var(--line-strong);
			color: var(--ink-soft);
			font-family: inherit;
			font-size: 0.72rem;
			padding: 0.2rem 0.6rem;
			border-radius: 999px;
			cursor: pointer;
			transition: background 0.18s, color 0.18s;
		}
		.theme-pill:hover {
			background: var(--key-hover);
			color: var(--ink);
		}
		.bookplate {
			background: var(--sheet);
			border: 1px solid var(--line-strong);
			border-radius: 14px;
			padding: 0.55rem;
			box-shadow: var(--shadow);
		}
		.bookplate-inner {
			border: 1px solid var(--line);
			border-radius: 10px;
			padding: 2rem 1.75rem 1.65rem;
			position: relative;
		}
		.seal-row {
			display: flex;
			justify-content: center;
			align-items: center;
			gap: 0.6rem;
			margin-bottom: 0.8rem;
		}
		.hanko-mark {
			display: inline-grid;
			place-items: center;
			width: 28px;
			height: 28px;
			border: 1.5px solid var(--vermilion);
			border-radius: 5px;
			color: var(--vermilion);
			font-family: "Shippori Mincho B1", serif;
			font-size: 0.92rem;
			font-weight: 700;
			line-height: 1;
			transform: rotate(-3deg);
		}
		.mode-en {
			font-family: "JetBrains Mono", monospace;
			font-size: 0.72rem;
			letter-spacing: 0.22em;
			color: var(--ink-muted);
		}
		h1 {
			text-align: center;
			font-family: "Shippori Mincho B1", serif;
			font-size: 1.75rem;
			font-weight: 600;
			letter-spacing: 0.18em;
			padding-left: 0.18em;
			color: var(--ink);
			margin-bottom: 0.35rem;
		}
		.sub-copy {
			text-align: center;
			font-size: 0.78rem;
			color: var(--ink-soft);
			margin-bottom: 1.35rem;
		}
		.seals-track {
			display: flex;
			justify-content: center;
			align-items: center;
			gap: 1.15rem;
			padding: 0.75rem 0;
			margin-bottom: 1.15rem;
			background: var(--sheet-inner);
			border-top: 1px solid var(--line);
			border-bottom: 1px solid var(--line);
			border-radius: 8px;
			cursor: pointer;
		}
		.seal-slot {
			width: 16px;
			height: 16px;
			border-radius: 50%;
			border: 1.5px solid var(--line-strong);
			background: transparent;
			transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), background 0.16s, border-color 0.16s;
		}
		.seal-slot.filled {
			background: var(--vermilion);
			border-color: var(--vermilion);
			transform: scale(1.18);
			box-shadow: 0 0 0 4px var(--vermilion-soft);
		}
		.seal-slot.error {
			background: #b91c1c;
			border-color: #b91c1c;
		}
		@keyframes head-shake {
			0%, 100% { transform: translateX(0); }
			25% { transform: translateX(-6px); }
			50% { transform: translateX(6px); }
			75% { transform: translateX(-4px); }
		}
		.seals-track.shake {
			animation: head-shake 0.28s ease;
		}
		.status-msg {
			text-align: center;
			font-size: 0.78rem;
			color: var(--vermilion);
			min-height: 1.2rem;
			margin-top: -0.55rem;
			margin-bottom: 0.75rem;
		}
		.keypad {
			display: grid;
			grid-template-columns: repeat(3, 1fr);
			gap: 0.6rem;
		}
		.key-btn {
			position: relative;
			height: 54px;
			background: var(--key-bg);
			border: 1px solid var(--line);
			border-radius: 9px;
			color: var(--ink);
			cursor: pointer;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			transition: background 0.12s ease, transform 0.08s ease, border-color 0.12s ease;
		}
		.key-kanji {
			font-family: "Shippori Mincho B1", serif;
			font-size: 0.6rem;
			color: var(--ink-muted);
			line-height: 1;
			margin-bottom: 2px;
		}
		.key-num {
			font-family: "JetBrains Mono", monospace;
			font-size: 1.18rem;
			font-weight: 500;
			line-height: 1.1;
		}
		.key-aux {
			font-size: 0.78rem;
			color: var(--ink-soft);
			background: transparent;
		}
		.key-btn:hover {
			background: var(--key-hover);
			border-color: var(--line-strong);
		}
		.key-btn:active,
		.key-btn.pressed {
			transform: translateY(1.5px);
			background: var(--vermilion-soft);
			border-color: var(--vermilion);
		}
		.colophon {
			margin-top: 1.35rem;
			padding-top: 0.75rem;
			border-top: 1px solid var(--line);
			display: flex;
			justify-content: space-between;
			align-items: center;
			font-size: 0.7rem;
			color: var(--ink-muted);
		}
		.colophon-mono {
			font-family: "JetBrains Mono", monospace;
			font-size: 0.64rem;
			letter-spacing: 0.08em;
		}
	</style>
</head>
<body>
	<div class="paper-grain" aria-hidden="true"></div>
	<div class="bookplate-wrap">
		<div class="almanac-top">
			<span id="lock-almanac">暦を読み込み中...</span>
			<button id="theme-toggle" class="theme-pill" type="button">夜の墨</button>
		</div>

		<main class="bookplate" aria-label="PIN認証">
			<div class="bookplate-inner">
				<div class="seal-row">
					<span class="hanko-mark" aria-hidden="true">印</span>
					<span class="mode-en">${modeEn}${options.cfAccessActive ? " · ZT" : ""}</span>
				</div>
				<h1>${modeJp}</h1>
				<p class="sub-copy">${subCopy}</p>

				<div id="seals" class="seals-track" title="タップで1文字消去">
					<span class="seal-slot"></span>
					<span class="seal-slot"></span>
					<span class="seal-slot"></span>
					<span class="seal-slot"></span>
				</div>

				<div id="status-msg" class="status-msg" role="alert"></div>

				<div class="keypad">
					${keypadRows}
				</div>

				<div class="colophon">
					<span>キーボード入力対応</span>
					<span class="colophon-mono">ATELIER · EDGE</span>
				</div>
			</div>
		</main>
	</div>

	<script>
		const configured = ${options.configured ? "true" : "false"};
		const sealsWrap = document.getElementById("seals");
		const slots = Array.from(sealsWrap.querySelectorAll(".seal-slot"));
		const statusMsg = document.getElementById("status-msg");
		const themeBtn = document.getElementById("theme-toggle");

		function applyTheme(t) {
			document.documentElement.dataset.theme = t;
			localStorage.setItem("atelier_theme", t);
			themeBtn.textContent = t === "sumi" ? "昼の和紙" : "夜の墨";
		}
		applyTheme(localStorage.getItem("atelier_theme") === "sumi" ? "sumi" : "washi");
		themeBtn.addEventListener("click", () => {
			applyTheme(document.documentElement.dataset.theme === "sumi" ? "washi" : "sumi");
		});

		const SEKKI = [
			[1, 5, "小寒"], [1, 20, "大寒"], [2, 4, "立春"], [2, 19, "雨水"],
			[3, 5, "啓蟄"], [3, 20, "春分"], [4, 4, "清明"], [4, 20, "穀雨"],
			[5, 5, "立夏"], [5, 21, "小満"], [6, 5, "芒種"], [6, 21, "夏至"],
			[7, 7, "小暑"], [7, 22, "大暑"], [8, 7, "立秋"], [8, 23, "処暑"],
			[9, 7, "白露"], [9, 23, "秋分"], [10, 8, "寒露"], [10, 23, "霜降"],
			[11, 7, "立冬"], [11, 22, "小雪"], [12, 7, "大雪"], [12, 21, "冬至"]
		];
		function getSekki(d) {
			const m = d.getMonth() + 1;
			const day = d.getDate();
			let cur = "冬至";
			for (const [sm, sd, name] of SEKKI) {
				if (m > sm || (m === sm && day >= sd)) cur = name;
			}
			return cur;
		}
		const now = new Date();
		const wdays = ["日", "月", "火", "水", "木", "金", "土"];
		document.getElementById("lock-almanac").textContent =
			(now.getMonth() + 1) + "月" + now.getDate() + "日（" + wdays[now.getDay()] + "） · 二十四節気「" + getSekki(now) + "」";

		let pin = "";
		let busy = false;
		let audioCtx = null;

		function playChime(freq = 520, dur = 0.07) {
			try {
				if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
				if (audioCtx.state === "suspended") audioCtx.resume();
				const osc = audioCtx.createOscillator();
				const gain = audioCtx.createGain();
				osc.type = "sine";
				osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
				gain.gain.setValueAtTime(0.03, audioCtx.currentTime);
				gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
				osc.connect(gain);
				gain.connect(audioCtx.destination);
				osc.start();
				osc.stop(audioCtx.currentTime + dur);
			} catch {}
		}

		function renderPin(isError = false) {
			slots.forEach((s, idx) => {
				s.classList.toggle("filled", idx < pin.length && !isError);
				s.classList.toggle("error", isError);
			});
		}

		async function submitPin() {
			busy = true;
			statusMsg.textContent = "";
			try {
				const endpoint = configured ? "/api/auth/login" : "/api/auth/setup";
				const res = await fetch(endpoint, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ password: pin }),
				});
				const data = await res.json().catch(() => ({}));
				if (!res.ok || !data.ok) {
					playChime(210, 0.16);
					renderPin(true);
					sealsWrap.classList.remove("shake");
					void sealsWrap.offsetWidth;
					sealsWrap.classList.add("shake");
					statusMsg.textContent = data.error || "暗証番号が一致しません";
					setTimeout(() => {
						pin = "";
						renderPin(false);
						busy = false;
					}, 440);
					return;
				}
				playChime(784, 0.11);
				window.location.replace("/");
			} catch {
				statusMsg.textContent = "通信エラーが発生しました";
				pin = "";
				renderPin(false);
				busy = false;
			}
		}

		function pushDigit(d) {
			if (busy || pin.length >= 4) return;
			const pentatonic = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
			playChime(pentatonic[Number(d) % pentatonic.length], 0.065);
			statusMsg.textContent = "";
			pin += d;
			renderPin(false);
			if (pin.length === 4) {
				submitPin();
			}
		}

		function popDigit() {
			if (busy || pin.length === 0) return;
			playChime(392, 0.05);
			pin = pin.slice(0, -1);
			statusMsg.textContent = "";
			renderPin(false);
		}

		document.querySelectorAll(".key-btn[data-digit]").forEach((btn) => {
			btn.addEventListener("click", () => pushDigit(btn.dataset.digit));
		});
		document.getElementById("back-btn").addEventListener("click", popDigit);
		document.getElementById("clear-btn").addEventListener("click", () => {
			if (!busy) {
				pin = "";
				statusMsg.textContent = "";
				renderPin(false);
			}
		});
		sealsWrap.addEventListener("click", popDigit);

		document.addEventListener("keydown", (e) => {
			if (e.key >= "0" && e.key <= "9") {
				const btn = document.querySelector('.key-btn[data-digit="' + e.key + '"]');
				if (btn) {
					btn.classList.add("pressed");
					setTimeout(() => btn.classList.remove("pressed"), 100);
				}
				pushDigit(e.key);
			} else if (e.key === "Backspace" || e.key === "Delete") {
				popDigit();
			} else if (e.key === "Escape") {
				if (!busy) {
					pin = "";
					renderPin(false);
				}
			}
		});
	</script>
</body>
</html>`;
}
