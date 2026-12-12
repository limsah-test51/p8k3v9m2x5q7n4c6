export function renderAuthPage(options: { configured: boolean; cfAccessActive: boolean }): string {
	const heading = options.configured ? "LOG IN" : "SET PIN";

	// 4-step pixel staircase corner SVGs (crispEdges)
	const pixelCornerCyan = `data:image/svg+xml;utf8,${encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 4 4" shape-rendering="crispEdges"><path fill="#00e5ff" d="M3 0h1v4H3zM2 1h1v3H2zM1 2h1v2H1zM0 3h1v1H0z"/></svg>',
	)}`;

	const pixelDiamond = `<svg class="px-diamond-svg" viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true">
		<path class="px-border" fill="#3a668c" d="M4 0h1v1H4zM3 1h1v1H3zM5 1h1v1H5zM2 2h1v1H2zM6 2h1v1H6zM1 3h1v1H1zM7 3h1v1H7zM0 4h1v1H0zM8 4h1v1H8zM1 5h1v1H1zM7 5h1v1H7zM2 6h1v1H2zM6 6h1v1H6zM3 7h1v1H3zM5 7h1v1H5zM4 8h1v1H4z"/>
		<path class="px-fill" fill="#091220" d="M4 1h1v7H4zM3 2h3v5H3zM2 3h5v3H2zM1 4h7v1H1z"/>
	</svg>`;

	const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]
		.map(
			(d) =>
				`<button class="key-btn${d === "0" ? " key-zero" : ""}" data-digit="${d}" type="button">
				<span class="key-idx">0${d}</span>
				<span class="key-num">${d}</span>
			</button>`,
		)
		.join("\n\t\t\t");

	return `<!DOCTYPE html>
<html lang="ja">
<head>
	<meta charset="UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
	<meta name="robots" content="noindex, nofollow" />
	<title>ACCESS // VERIFY</title>
	<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
	<link href="https://fonts.googleapis.com/css2?family=DotGothic16&family=Silkscreen:wght@400;700&display=swap" rel="stylesheet" />
	<style>
		:root {
			color-scheme: dark;
			--bg: #060b14;
			--panel: #0c1526;
			--panel-hi: #122038;
			--key-bg: #101c31;
			--key-hover: #162846;
			--border: #25466b;
			--cyan: #00e5ff;
			--cyan-dim: rgba(0, 229, 255, 0.22);
			--amber: #ffb020;
			--text: #e6f4ff;
			--muted: #6487a8;
			--danger: #ff3b6b;
		}
		* {
			box-sizing: border-box;
			margin: 0;
			padding: 0;
			-webkit-tap-highlight-color: transparent;
			user-select: none;
			image-rendering: pixelated;
			-webkit-font-smoothing: none;
			font-smooth: never;
		}
		body {
			min-height: 100vh;
			display: grid;
			place-items: center;
			padding: 1.5rem;
			background-color: var(--bg);
			background-image:
				radial-gradient(circle at 50% 25%, rgba(0, 229, 255, 0.12), transparent 52%),
				radial-gradient(circle at 80% 85%, rgba(99, 102, 241, 0.1), transparent 45%),
				linear-gradient(45deg, rgba(0, 229, 255, 0.045) 1px, transparent 1px),
				linear-gradient(-45deg, rgba(0, 229, 255, 0.045) 1px, transparent 1px),
				radial-gradient(rgba(0, 229, 255, 0.14) 1px, transparent 1px);
			background-size: 100% 100%, 100% 100%, 48px 48px, 48px 48px, 16px 16px;
			font-family: "DotGothic16", "Silkscreen", monospace;
			color: var(--text);
			position: relative;
			overflow: hidden;
		}
		/* Subtle CRT scanline overlay */
		body::before {
			content: "";
			position: fixed;
			inset: 0;
			background: repeating-linear-gradient(
				0deg,
				rgba(0, 0, 0, 0) 0px,
				rgba(0, 0, 0, 0) 2px,
				rgba(0, 0, 0, 0.22) 3px,
				rgba(0, 0, 0, 0.22) 4px
			);
			pointer-events: none;
			z-index: 10;
		}
		.hud-wrapper {
			position: relative;
			width: 100%;
			max-width: 406px;
			z-index: 2;
		}
		.hud-telemetry-top {
			display: flex;
			justify-content: space-between;
			align-items: center;
			font-family: "Silkscreen", monospace;
			font-size: 0.62rem;
			color: var(--muted);
			margin-bottom: 0.9rem;
			padding: 0 2px;
			letter-spacing: 0.06em;
		}
		.led-dot {
			display: inline-block;
			width: 6px;
			height: 6px;
			background: var(--cyan);
			box-shadow: 0 0 8px var(--cyan);
			margin-right: 6px;
			animation: blink 2.2s steps(2) infinite;
		}
		@keyframes blink {
			0%, 80%, 100% { opacity: 1; }
			85%, 95% { opacity: 0.25; }
		}
		.verify-frame {
			position: relative;
			background: linear-gradient(180deg, var(--panel-hi) 0%, var(--panel) 100%);
			border: 2px solid var(--border);
			box-shadow:
				0 0 0 1px rgba(0, 229, 255, 0.08),
				inset 0 1px 0 rgba(0, 229, 255, 0.18),
				10px 10px 0 rgba(0, 0, 0, 0.65),
				0 0 38px rgba(0, 229, 255, 0.08);
			padding: 2.65rem 2rem 2.2rem;
		}
		/* Glowing HUD corner reticles */
		.verify-frame::before {
			content: "";
			position: absolute;
			inset: -2px;
			background:
				linear-gradient(var(--cyan), var(--cyan)) top left / 14px 2px no-repeat,
				linear-gradient(var(--cyan), var(--cyan)) top left / 2px 14px no-repeat,
				linear-gradient(var(--cyan), var(--cyan)) top right / 14px 2px no-repeat,
				linear-gradient(var(--cyan), var(--cyan)) top right / 2px 14px no-repeat,
				linear-gradient(var(--cyan), var(--cyan)) bottom left / 14px 2px no-repeat,
				linear-gradient(var(--cyan), var(--cyan)) bottom left / 2px 14px no-repeat;
			pointer-events: none;
		}
		.verify-frame::after {
			content: "";
			position: absolute;
			right: 0;
			bottom: 0;
			width: 22px;
			height: 22px;
			background-image: url("${pixelCornerCyan}");
			background-size: 100% 100%;
			filter: drop-shadow(0 0 6px rgba(0, 229, 255, 0.55));
			pointer-events: none;
		}
		.top-tag {
			position: absolute;
			top: -14px;
			left: 16px;
			background: #050a12;
			color: var(--cyan);
			font-family: "Silkscreen", "DotGothic16", monospace;
			font-size: 0.72rem;
			letter-spacing: 0.1em;
			padding: 3px 11px 4px;
			border: 2px solid var(--cyan);
			box-shadow: 0 0 12px rgba(0, 229, 255, 0.35), 4px 4px 0 rgba(0, 0, 0, 0.6);
		}
		.frame-slashes {
			position: absolute;
			top: 10px;
			right: 14px;
			font-family: "Silkscreen", monospace;
			font-size: 0.65rem;
			color: #2f547a;
			letter-spacing: 0.08em;
		}
		h1 {
			text-align: center;
			font-family: "Silkscreen", "DotGothic16", monospace;
			font-size: 1.9rem;
			font-weight: 400;
			letter-spacing: 0.2em;
			padding-left: 0.2em;
			color: #ffffff;
			text-shadow:
				0 0 16px rgba(0, 229, 255, 0.45),
				-2px 0 0 rgba(0, 229, 255, 0.55),
				2px 0 0 rgba(255, 59, 107, 0.35);
			margin-bottom: 1.35rem;
		}
		.diamonds {
			display: flex;
			justify-content: center;
			align-items: center;
			gap: 1.25rem;
			margin-bottom: 1.7rem;
			cursor: pointer;
			min-height: 28px;
			padding: 0.35rem 0;
			border-top: 1px dashed rgba(0, 229, 255, 0.16);
			border-bottom: 1px dashed rgba(0, 229, 255, 0.16);
			background: rgba(5, 10, 18, 0.45);
		}
		.px-diamond-svg {
			width: 19px;
			height: 19px;
			transition: transform 0.08s steps(2), filter 0.12s;
		}
		.px-diamond.filled .px-fill {
			fill: var(--cyan);
		}
		.px-diamond.filled .px-border {
			fill: #ffffff;
		}
		.px-diamond.filled .px-diamond-svg {
			transform: scale(1.16);
			filter: drop-shadow(0 0 8px var(--cyan));
		}
		.px-diamond.error .px-fill,
		.px-diamond.error .px-border {
			fill: var(--danger);
		}
		.px-diamond.error .px-diamond-svg {
			filter: drop-shadow(0 0 8px var(--danger));
		}
		@keyframes px-shake {
			0%, 100% { transform: translateX(0); }
			25% { transform: translateX(-7px); }
			50% { transform: translateX(7px); }
			75% { transform: translateX(-4px); }
		}
		.diamonds.shake {
			animation: px-shake 0.28s steps(2);
		}
		.status-msg {
			text-align: center;
			font-family: "DotGothic16", monospace;
			font-size: 0.8rem;
			color: var(--danger);
			text-shadow: 0 0 8px rgba(255, 59, 107, 0.45);
			min-height: 1.2rem;
			margin-top: -0.95rem;
			margin-bottom: 0.85rem;
		}
		.keypad {
			display: grid;
			grid-template-columns: repeat(3, 1fr);
			gap: 0.75rem;
		}
		.key-btn {
			position: relative;
			height: 56px;
			background: linear-gradient(180deg, #13223b 0%, var(--key-bg) 100%);
			border: 2px solid #284b73;
			box-shadow:
				inset 0 1px 0 rgba(0, 229, 255, 0.14),
				4px 4px 0 rgba(0, 0, 0, 0.6);
			font-family: "DotGothic16", "Silkscreen", monospace;
			color: var(--text);
			cursor: pointer;
			display: grid;
			place-items: center;
			transition: border-color 0.1s, background 0.1s;
		}
		.key-idx {
			position: absolute;
			top: 4px;
			left: 6px;
			font-family: "Silkscreen", monospace;
			font-size: 0.52rem;
			color: #365f87;
			pointer-events: none;
		}
		.key-num {
			font-size: 1.48rem;
			text-shadow: 0 0 10px rgba(0, 229, 255, 0.25);
		}
		.key-btn::after {
			content: "";
			position: absolute;
			right: 0;
			bottom: 0;
			width: 15px;
			height: 15px;
			background-image: url("${pixelCornerCyan}");
			background-size: 100% 100%;
			opacity: 0.88;
			pointer-events: none;
		}
		.key-btn:hover {
			background: var(--key-hover);
			border-color: var(--cyan);
			box-shadow:
				0 0 14px rgba(0, 229, 255, 0.22),
				4px 4px 0 rgba(0, 0, 0, 0.6);
		}
		.key-btn:active,
		.key-btn.pressed {
			transform: translate(2px, 2px);
			box-shadow: 1px 1px 0 rgba(0, 0, 0, 0.6);
			background: rgba(0, 229, 255, 0.2);
			border-color: var(--cyan);
		}
		.key-zero {
			grid-column: 2;
		}
		.hint-bar {
			margin-top: 1.35rem;
			display: flex;
			justify-content: space-between;
			align-items: center;
			font-size: 0.72rem;
			color: var(--muted);
			padding-top: 0.7rem;
			border-top: 1px solid rgba(37, 70, 107, 0.55);
		}
		.hint-tag {
			font-family: "Silkscreen", monospace;
			font-size: 0.6rem;
			color: var(--amber);
		}
	</style>
</head>
<body>
	<div class="hud-wrapper">
		<div class="hud-telemetry-top">
			<span><span class="led-dot"></span>SYS.AUTH // EDGE</span>
			<span>SEC.LV // 04</span>
		</div>

		<main class="verify-frame" aria-label="PIN認証">
			<div class="top-tag">ACCESS // VERIFY${options.cfAccessActive ? " + ZT" : ""}</div>
			<span class="frame-slashes" aria-hidden="true">////</span>
			<h1>${heading}</h1>

			<div id="diamonds" class="diamonds" title="タップで1文字消去">
				<span class="px-diamond">${pixelDiamond}</span>
				<span class="px-diamond">${pixelDiamond}</span>
				<span class="px-diamond">${pixelDiamond}</span>
				<span class="px-diamond">${pixelDiamond}</span>
			</div>

			<div id="status-msg" class="status-msg" role="alert"></div>

			<div class="keypad">
				${keys}
			</div>

			<div class="hint-bar">
				<span>4桁PINを入力 [◇タップ/BS: 消去]</span>
				<span class="hint-tag">ENCRYPTED</span>
			</div>
		</main>
	</div>

	<script>
		const configured = ${options.configured ? "true" : "false"};
		const diamondsWrap = document.getElementById("diamonds");
		const diamonds = Array.from(diamondsWrap.querySelectorAll(".px-diamond"));
		const statusMsg = document.getElementById("status-msg");
		let pin = "";
		let busy = false;
		let audioCtx = null;

		function playKeyBlip(freq = 880, dur = 0.035) {
			try {
				if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
				if (audioCtx.state === "suspended") audioCtx.resume();
				const osc = audioCtx.createOscillator();
				const gain = audioCtx.createGain();
				osc.type = "square";
				osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
				gain.gain.setValueAtTime(0.022, audioCtx.currentTime);
				gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
				osc.connect(gain);
				gain.connect(audioCtx.destination);
				osc.start();
				osc.stop(audioCtx.currentTime + dur);
			} catch {}
		}

		function renderPin(isError = false) {
			diamonds.forEach((d, idx) => {
				d.classList.toggle("filled", idx < pin.length && !isError);
				d.classList.toggle("error", isError);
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
					playKeyBlip(220, 0.14);
					renderPin(true);
					diamondsWrap.classList.remove("shake");
					void diamondsWrap.offsetWidth;
					diamondsWrap.classList.add("shake");
					statusMsg.textContent = data.error || "ACCESS DENIED";
					setTimeout(() => {
						pin = "";
						renderPin(false);
						busy = false;
					}, 440);
					return;
				}
				playKeyBlip(1320, 0.08);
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
			playKeyBlip(740 + Number(d) * 35, 0.03);
			statusMsg.textContent = "";
			pin += d;
			renderPin(false);
			if (pin.length === 4) {
				submitPin();
			}
		}

		function popDigit() {
			if (busy || pin.length === 0) return;
			playKeyBlip(440, 0.03);
			pin = pin.slice(0, -1);
			statusMsg.textContent = "";
			renderPin(false);
		}

		document.querySelectorAll(".key-btn").forEach((btn) => {
			btn.addEventListener("click", () => pushDigit(btn.dataset.digit));
		});

		diamondsWrap.addEventListener("click", popDigit);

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
