import { env, exports } from "cloudflare:workers";
import { renderAuthPage } from "./login-page.ts";
import { type FeedItem, parseFeedXml, readBoundedText } from "./rss.ts";
import { DashboardStore, type FeedSource } from "./store.ts";
import { fetchWeatherForecast, searchCities } from "./weather.ts";

export { DashboardStore };

const SESSION_COOKIE_NAME = "hub_session";

const SECURITY_HEADERS: Record<string, string> = {
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
	"Referrer-Policy": "same-origin",
};

function withSecurityHeaders(response: Response): Response {
	const headers = new Headers(response.headers);
	for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
		if (!headers.has(k)) {
			headers.set(k, v);
		}
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

function jsonResponse(
	body: unknown,
	status = 200,
	extraHeaders?: Record<string, string>,
): Response {
	const headers = new Headers({
		"Content-Type": "application/json; charset=utf-8",
		"Cache-Control": "no-store",
		...SECURITY_HEADERS,
		...extraHeaders,
	});
	return new Response(JSON.stringify(body), { status, headers });
}

function getCookie(request: Request, name: string): string | null {
	const raw = request.headers.get("Cookie");
	if (!raw) return null;
	for (const part of raw.split(";")) {
		const idx = part.indexOf("=");
		if (idx === -1) continue;
		const k = part.slice(0, idx).trim();
		if (k === name) {
			return decodeURIComponent(part.slice(idx + 1).trim());
		}
	}
	return null;
}

function buildSessionCookie(token: string, isHttps: boolean, clear = false): string {
	const attrs = [
		`${SESSION_COOKIE_NAME}=${clear ? "" : encodeURIComponent(token)}`,
		"Path=/",
		"HttpOnly",
		"SameSite=Lax",
	];
	if (clear) {
		attrs.push("Max-Age=0");
	}
	if (isHttps) {
		attrs.push("Secure");
	}
	return attrs.join("; ");
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
	try {
		const parsed = new URL(rawUrl);
		if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
			return false;
		}
		const host = parsed.hostname.toLowerCase();
		if (
			host === "localhost" ||
			host.endsWith(".localhost") ||
			host.endsWith(".local") ||
			host === "127.0.0.1" ||
			host === "0.0.0.0" ||
			host === "[::1]" ||
			host === "::1"
		) {
			return false;
		}
		// Reject private/link-local IPv4 ranges
		const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
		if (ipv4Match) {
			const a = Number(ipv4Match[1]);
			const b = Number(ipv4Match[2]);
			if (
				a === 10 ||
				a === 127 ||
				a === 0 ||
				(a === 169 && b === 254) ||
				(a === 172 && b >= 16 && b <= 31) ||
				(a === 192 && b === 168)
			) {
				return false;
			}
		}
		return true;
	} catch {
		return false;
	}
}

async function fetchSingleFeed(source: FeedSource): Promise<{
	feedId: number;
	title: string;
	category: string;
	items: FeedItem[];
	error?: string;
}> {
	if (!isSafePublicHttpUrl(source.url)) {
		return {
			feedId: source.id,
			title: source.title,
			category: source.category,
			items: [],
			error: "無効なURLです",
		};
	}
	try {
		const res = await fetch(source.url, {
			headers: {
				"User-Agent": "MyPersonalHub-RSSReader/1.0 (+CloudflareWorkers)",
				Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
			},
			cf: { cacheTtl: 600, cacheEverything: true },
		});
		if (!res.ok) {
			return {
				feedId: source.id,
				title: source.title,
				category: source.category,
				items: [],
				error: `HTTP ${res.status}`,
			};
		}
		const xml = await readBoundedText(res);
		const items = parseFeedXml(xml, source.title, 10);
		return {
			feedId: source.id,
			title: source.title,
			category: source.category,
			items,
		};
	} catch (err) {
		return {
			feedId: source.id,
			title: source.title,
			category: source.category,
			items: [],
			error: err instanceof Error ? err.message : "取得失敗",
		};
	}
}

function getStore() {
	return exports.DashboardStore.getByName("owner");
}

async function handlePublicAuthRoutes(request: Request, url: URL): Promise<Response | null> {
	const store = getStore();
	const isHttps = url.protocol === "https:";
	const cfAccessActive = Boolean(request.headers.get("Cf-Access-Jwt-Assertion"));

	if (url.pathname === "/api/auth/status" && request.method === "GET") {
		const status = await store.getAuthStatus();
		const token = getCookie(request, SESSION_COOKIE_NAME);
		const authenticated = token ? await store.verifySession(token) : false;
		return jsonResponse({
			...status,
			authenticated,
			cfAccessActive,
		});
	}

	if (url.pathname === "/api/auth/setup" && request.method === "POST") {
		const body = (await request.json().catch(() => ({}))) as { password?: string };
		if (typeof body.password !== "string") {
			return jsonResponse({ ok: false, error: "パスワードを入力してください。" }, 400);
		}
		const result = await store.setupInitialPassword(body.password);
		if (!result.ok || !result.token) {
			return jsonResponse({ ok: false, error: result.error }, 400);
		}
		console.log(JSON.stringify({ event: "auth.initial_password_configured" }));
		return jsonResponse({ ok: true }, 200, {
			"Set-Cookie": buildSessionCookie(result.token, isHttps),
		});
	}

	if (url.pathname === "/api/auth/login" && request.method === "POST") {
		const body = (await request.json().catch(() => ({}))) as { password?: string };
		if (typeof body.password !== "string") {
			return jsonResponse({ ok: false, error: "パスワードを入力してください。" }, 400);
		}
		const clientIp = request.headers.get("CF-Connecting-IP") ?? "local";
		const result = await store.loginWithPassword(body.password, clientIp);
		if (!result.ok || !result.token) {
			const status = result.retryAfterSeconds ? 429 : 401;
			console.log(JSON.stringify({ event: "auth.login_failed", status }));
			return jsonResponse({ ok: false, error: result.error }, status);
		}
		console.log(JSON.stringify({ event: "auth.login_succeeded" }));
		return jsonResponse({ ok: true }, 200, {
			"Set-Cookie": buildSessionCookie(result.token, isHttps),
		});
	}

	if (url.pathname === "/api/auth/logout" && request.method === "POST") {
		return jsonResponse({ ok: true }, 200, { "Set-Cookie": buildSessionCookie("", isHttps, true) });
	}

	return null;
}

async function handleProtectedApiRoutes(request: Request, url: URL): Promise<Response> {
	const store = getStore();
	const { pathname } = url;
	const method = request.method;

	if (pathname === "/api/bootstrap" && method === "GET") {
		const data = await store.getBootstrapData();
		const authStatus = await store.getAuthStatus();
		return jsonResponse({
			...data,
			auth: {
				usesEnvSecret: authStatus.usesEnvSecret,
				cfAccessActive: Boolean(request.headers.get("Cf-Access-Jwt-Assertion")),
			},
		});
	}

	if (pathname === "/api/auth/change-password" && method === "POST") {
		const body = (await request.json().catch(() => ({}))) as {
			currentPassword?: string;
			newPassword?: string;
		};
		if (typeof body.currentPassword !== "string" || typeof body.newPassword !== "string") {
			return jsonResponse(
				{ ok: false, error: "現在のパスワードと新しいパスワードを入力してください。" },
				400,
			);
		}
		const result = await store.changePassword(body.currentPassword, body.newPassword);
		if (!result.ok || !result.token) {
			return jsonResponse({ ok: false, error: result.error }, 400);
		}
		return jsonResponse({ ok: true }, 200, {
			"Set-Cookie": buildSessionCookie(result.token, url.protocol === "https:"),
		});
	}

	if (pathname === "/api/auth/revoke-sessions" && method === "POST") {
		await store.revokeAllSessions();
		return jsonResponse({ ok: true }, 200, {
			"Set-Cookie": buildSessionCookie("", url.protocol === "https:", true),
		});
	}

	if (pathname === "/api/settings" && method === "PUT") {
		const body = (await request.json().catch(() => ({}))) as {
			displayName?: string;
			portalSubtitle?: string;
			cityName?: string;
			latitude?: number;
			longitude?: number;
			theme?: "washi" | "sumi";
		};
		const settings = await store.updateSettings(body);
		return jsonResponse({ ok: true, settings });
	}

	if (pathname === "/api/weather" && method === "GET") {
		const data = await store.getBootstrapData();
		const city = url.searchParams.get("city") ?? data.settings.cityName;
		const lat = Number.parseFloat(url.searchParams.get("lat") ?? String(data.settings.latitude));
		const lon = Number.parseFloat(url.searchParams.get("lon") ?? String(data.settings.longitude));
		if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
			return jsonResponse({ error: "無効な緯度・経度です。" }, 400);
		}
		const weather = await fetchWeatherForecast(city, lat, lon);
		return jsonResponse(weather);
	}

	if (pathname === "/api/weather/search" && method === "GET") {
		const q = url.searchParams.get("q") ?? "";
		const results = await searchCities(q);
		return jsonResponse({ results });
	}

	if (pathname === "/api/todos" && method === "POST") {
		const body = (await request.json().catch(() => ({}))) as {
			title?: string;
			priority?: "low" | "medium" | "high";
			category?: string;
			dueDate?: string | null;
		};
		if (!body.title?.trim()) {
			return jsonResponse({ error: "ToDoのタイトルを入力してください。" }, 400);
		}
		const item = await store.addTodo({
			title: body.title,
			priority: body.priority,
			category: body.category,
			dueDate: body.dueDate,
		});
		return jsonResponse({ ok: true, item }, 201);
	}

	if (pathname === "/api/todos/clear-completed" && method === "POST") {
		const removed = await store.clearCompletedTodos();
		return jsonResponse({ ok: true, removed });
	}

	const todoMatch = /^\/api\/todos\/(\d+)$/.exec(pathname);
	if (todoMatch) {
		const id = Number(todoMatch[1]);
		if (method === "PATCH") {
			const patch = (await request.json().catch(() => ({}))) as {
				title?: string;
				completed?: boolean;
				priority?: "low" | "medium" | "high";
				dueDate?: string | null;
			};
			const updated = await store.updateTodo(id, patch);
			if (!updated) return jsonResponse({ error: "ToDoが見つかりません。" }, 404);
			return jsonResponse({ ok: true });
		}
		if (method === "DELETE") {
			await store.deleteTodo(id);
			return jsonResponse({ ok: true });
		}
	}

	if (pathname === "/api/notes" && method === "POST") {
		const body = (await request.json().catch(() => ({}))) as {
			id?: number | null;
			title?: string;
			content?: string;
			pinned?: boolean;
		};
		const note = await store.saveNote({
			id: body.id,
			title: body.title ?? "無題のメモ",
			content: body.content ?? "",
			pinned: body.pinned,
		});
		return jsonResponse({ ok: true, note });
	}

	const noteMatch = /^\/api\/notes\/(\d+)$/.exec(pathname);
	if (noteMatch && method === "DELETE") {
		await store.deleteNote(Number(noteMatch[1]));
		return jsonResponse({ ok: true });
	}

	if (pathname === "/api/feeds" && method === "GET") {
		const data = await store.getBootstrapData();
		const settled = await Promise.all(data.feeds.slice(0, 12).map((f) => fetchSingleFeed(f)));
		const merged: Array<FeedItem & { feedId: number; category: string }> = [];
		for (const feedResult of settled) {
			for (const item of feedResult.items) {
				merged.push({
					...item,
					feedId: feedResult.feedId,
					category: feedResult.category,
				});
			}
		}
		merged.sort((a, b) => {
			const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
			const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
			return tb - ta;
		});
		return jsonResponse({
			feeds: settled.map((s) => ({
				feedId: s.feedId,
				title: s.title,
				category: s.category,
				count: s.items.length,
				error: s.error ?? null,
			})),
			items: merged.slice(0, 60),
		});
	}

	if (pathname === "/api/feeds" && method === "POST") {
		const body = (await request.json().catch(() => ({}))) as {
			title?: string;
			url?: string;
			category?: string;
		};
		if (!body.url || !isSafePublicHttpUrl(body.url)) {
			return jsonResponse({ error: "有効な公開URL (https://...) を入力してください。" }, 400);
		}
		try {
			const feed = await store.addFeed({
				title: body.title || new URL(body.url).hostname,
				url: body.url,
				category: body.category,
			});
			return jsonResponse({ ok: true, feed }, 201);
		} catch {
			return jsonResponse({ error: "このRSSフィードURLは既に登録されています。" }, 409);
		}
	}

	const feedMatch = /^\/api\/feeds\/(\d+)$/.exec(pathname);
	if (feedMatch && method === "DELETE") {
		await store.deleteFeed(Number(feedMatch[1]));
		return jsonResponse({ ok: true });
	}

	if (pathname === "/api/links" && method === "POST") {
		const body = (await request.json().catch(() => ({}))) as {
			title?: string;
			url?: string;
			icon?: string;
		};
		if (!body.title?.trim() || !body.url || !isSafePublicHttpUrl(body.url)) {
			return jsonResponse({ error: "タイトルと有効なURL (https://...) を入力してください。" }, 400);
		}
		const link = await store.addQuickLink({
			title: body.title,
			url: body.url,
			icon: body.icon,
		});
		return jsonResponse({ ok: true, link }, 201);
	}

	const linkMatch = /^\/api\/links\/(\d+)$/.exec(pathname);
	if (linkMatch && method === "DELETE") {
		await store.deleteQuickLink(Number(linkMatch[1]));
		return jsonResponse({ ok: true });
	}

	if (pathname === "/api/habits" && method === "POST") {
		const body = (await request.json().catch(() => ({}))) as {
			title?: string;
			stamp?: string;
		};
		if (!body.title?.trim()) {
			return jsonResponse({ error: "日課名を入力してください。" }, 400);
		}
		const habit = await store.addHabit({ title: body.title, stamp: body.stamp });
		return jsonResponse({ ok: true, habit }, 201);
	}

	const habitToggleMatch = /^\/api\/habits\/(\d+)\/toggle$/.exec(pathname);
	if (habitToggleMatch && method === "POST") {
		const body = (await request.json().catch(() => ({}))) as { date?: string };
		if (!body.date) {
			return jsonResponse({ error: "日付を指定してください。" }, 400);
		}
		try {
			const res = await store.toggleHabitDate(Number(habitToggleMatch[1]), body.date);
			return jsonResponse({ ok: true, ...res });
		} catch (err) {
			return jsonResponse({ error: err instanceof Error ? err.message : "更新失敗" }, 400);
		}
	}

	const habitDeleteMatch = /^\/api\/habits\/(\d+)$/.exec(pathname);
	if (habitDeleteMatch && method === "DELETE") {
		await store.deleteHabit(Number(habitDeleteMatch[1]));
		return jsonResponse({ ok: true });
	}

	if (pathname === "/api/daily-log" && method === "PUT") {
		const body = (await request.json().catch(() => ({}))) as {
			date?: string;
			mood?: string;
			line?: string;
		};
		if (!body.date) {
			return jsonResponse({ error: "日付を指定してください。" }, 400);
		}
		try {
			const entry = await store.upsertDailyLog({
				date: body.date,
				mood: body.mood,
				line: body.line,
			});
			return jsonResponse({ ok: true, entry });
		} catch (err) {
			return jsonResponse({ error: err instanceof Error ? err.message : "保存失敗" }, 400);
		}
	}

	return jsonResponse({ error: "Not found" }, 404);
}

export default {
	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		try {
			// Public authentication endpoints
			if (
				url.pathname.startsWith("/api/auth/") &&
				url.pathname !== "/api/auth/change-password" &&
				url.pathname !== "/api/auth/revoke-sessions"
			) {
				const publicResp = await handlePublicAuthRoutes(request, url);
				if (publicResp) return publicResp;
			}

			// Verify session before serving any protected API or dashboard asset
			const store = getStore();
			const token = getCookie(request, SESSION_COOKIE_NAME);
			const authenticated = token ? await store.verifySession(token) : false;

			if (!authenticated) {
				if (url.pathname.startsWith("/api/")) {
					return jsonResponse({ error: "認証が必要です。" }, 401);
				}
				const status = await store.getAuthStatus();
				const cfAccessActive = Boolean(request.headers.get("Cf-Access-Jwt-Assertion"));
				return new Response(renderAuthPage({ configured: status.configured, cfAccessActive }), {
					status: 200,
					headers: {
						"Content-Type": "text/html; charset=utf-8",
						"Cache-Control": "no-store",
						...SECURITY_HEADERS,
					},
				});
			}

			// Authenticated API routes
			if (url.pathname.startsWith("/api/")) {
				return await handleProtectedApiRoutes(request, url);
			}

			// Authenticated static assets (Personal Dashboard SPA)
			let assetResponse = await env.ASSETS.fetch(request);
			if (assetResponse.status === 404 && !url.pathname.includes(".")) {
				assetResponse = await env.ASSETS.fetch(new URL("/index.html", request.url));
			}
			const secured = withSecurityHeaders(assetResponse);
			if (url.pathname === "/" || url.pathname.endsWith(".html")) {
				secured.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
			}
			return secured;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			console.error(
				JSON.stringify({
					message: "unhandled worker error",
					error: message,
					method: request.method,
					path: url.pathname,
				}),
			);
			return jsonResponse({ error: "サーバー内部エラーが発生しました。" }, 500);
		}
	},
} satisfies ExportedHandler;
