import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { isSafePublicHttpUrl } from "../src/index.ts";
import { parseFeedXml } from "../src/rss.ts";

function extractCookieValue(setCookieHeader: string | null): string {
	if (!setCookieHeader) return "";
	return setCookieHeader.split(";")[0] ?? "";
}

describe("Tactical Info Portal Worker", () => {
	it("authenticates with 4-digit PIN 1111 and persists portal data", async () => {
		// 1. Unauthenticated API returns 401
		const unauthApi = await exports.default.fetch("https://hub.example.com/api/bootstrap");
		expect(unauthApi.status).toBe(401);

		// 2. Unauthenticated root serves ACCESS // VERIFY 10-key LOG IN page
		const rootHtmlResp = await exports.default.fetch("https://hub.example.com/");
		expect(rootHtmlResp.status).toBe(200);
		const html = await rootHtmlResp.text();
		expect(html).toContain("ACCESS // VERIFY");
		expect(html).toContain("LOG IN");

		// 3. Wrong PIN returns 401
		const badLogin = await exports.default.fetch("https://hub.example.com/api/auth/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ password: "9999" }),
		});
		expect(badLogin.status).toBe(401);

		// 4. Correct PIN 1111 succeeds and issues session cookie
		const loginResp = await exports.default.fetch("https://hub.example.com/api/auth/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ password: "1111" }),
		});
		expect(loginResp.status).toBe(200);
		const cookie = extractCookieValue(loginResp.headers.get("Set-Cookie"));
		expect(cookie).toContain("hub_session=");

		// 5. Authenticated bootstrap returns portal settings & seeded items
		const bootResp = await exports.default.fetch("https://hub.example.com/api/bootstrap", {
			headers: { Cookie: cookie },
		});
		expect(bootResp.status).toBe(200);
		const boot = (await bootResp.json()) as {
			settings: { displayName: string; portalSubtitle: string; cityName: string };
			notes: Array<{ id: number; title: string }>;
			feeds: Array<{ title: string }>;
		};
		expect(boot.settings.displayName).toBe("マイポータル");
		expect(boot.settings.portalSubtitle).toBe("PERSONAL // PORTAL");
		expect(boot.notes.length).toBeGreaterThanOrEqual(1);
		expect(boot.feeds.length).toBeGreaterThanOrEqual(3);

		// 6. Add scheduled item & update portal title
		const addTodoResp = await exports.default.fetch("https://hub.example.com/api/todos", {
			method: "POST",
			headers: { "Content-Type": "application/json", Cookie: cookie },
			body: JSON.stringify({ title: "定期メンテナンス", dueDate: "2026-12-20", priority: "high" }),
		});
		expect(addTodoResp.status).toBe(201);

		const settingsResp = await exports.default.fetch("https://hub.example.com/api/settings", {
			method: "PUT",
			headers: { "Content-Type": "application/json", Cookie: cookie },
			body: JSON.stringify({ displayName: "カスタムポータル", portalSubtitle: "CUSTOM // PORTAL" }),
		});
		expect(settingsResp.status).toBe(200);
	});

	it("parses RSS 2.0 and Atom feeds and blocks unsafe URLs", () => {
		expect(isSafePublicHttpUrl("https://zenn.dev/feed")).toBe(true);
		expect(isSafePublicHttpUrl("http://localhost:8080/feed")).toBe(false);
		expect(isSafePublicHttpUrl("http://192.168.1.1/admin")).toBe(false);

		const rssItems = parseFeedXml(
			`<?xml version="1.0"?><rss version="2.0"><channel><title>Sample News</title><item><title><![CDATA[記事1]]></title><link>https://example.com/a1</link><description><p>要約テキスト</p></description></item></channel></rss>`,
			"Fallback",
		);
		expect(rssItems).toHaveLength(1);
		expect(rssItems[0]?.title).toBe("記事1");
	});
});
