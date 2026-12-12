export interface FeedItem {
	title: string;
	link: string;
	publishedAt: string | null;
	summary: string;
	feedTitle: string;
}

const MAX_FEED_BYTES = 512 * 1024; // 512 KB safety cap per RSS/Atom response

export async function readBoundedText(
	response: Response,
	maxBytes = MAX_FEED_BYTES,
): Promise<string> {
	if (!response.body) {
		return "";
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder("utf-8");
	let total = 0;
	let result = "";
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (value) {
				if (total + value.byteLength > maxBytes) {
					const remaining = maxBytes - total;
					if (remaining > 0) {
						result += decoder.decode(value.subarray(0, remaining), { stream: false });
					}
					await reader.cancel();
					break;
				}
				total += value.byteLength;
				result += decoder.decode(value, { stream: true });
			}
		}
		result += decoder.decode();
	} finally {
		reader.releaseLock();
	}
	return result;
}

function decodeEntities(raw: string): string {
	const withoutCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
	return withoutCdata
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;|&#39;/g, "'")
		.replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
			const code = Number.parseInt(hex, 16);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		})
		.replace(/&#(\d+);/g, (_, dec: string) => {
			const code = Number.parseInt(dec, 10);
			return Number.isFinite(code) ? String.fromCodePoint(code) : "";
		});
}

function stripHtml(input: string): string {
	return decodeEntities(input)
		.replace(/<script[\s\S]*?<\/script>/gi, "")
		.replace(/<style[\s\S]*?<\/style>/gi, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function extractTag(block: string, tagNames: string[]): string {
	for (const tag of tagNames) {
		const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
		const match = regex.exec(block);
		if (match?.[1] !== undefined) {
			return match[1].trim();
		}
	}
	return "";
}

function sanitizeHttpUrl(candidate: string): string | null {
	const cleaned = decodeEntities(candidate).trim();
	if (!cleaned) return null;
	try {
		const parsed = new URL(cleaned);
		if (parsed.protocol === "http:" || parsed.protocol === "https:") {
			return parsed.toString();
		}
		return null;
	} catch {
		return null;
	}
}

function extractAtomLink(entryBlock: string): string {
	const altMatch =
		/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(entryBlock) ??
		/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["'][^>]*\/?>/i.exec(entryBlock) ??
		/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(entryBlock);
	return altMatch?.[1] ?? "";
}

function normalizeDate(raw: string): string | null {
	if (!raw) return null;
	const cleaned = stripHtml(raw);
	const ts = Date.parse(cleaned);
	return Number.isNaN(ts) ? null : new Date(ts).toISOString();
}

export function parseFeedXml(xml: string, fallbackTitle: string, limit = 12): FeedItem[] {
	const items: FeedItem[] = [];

	// Determine channel/feed title before first <item> or <entry>
	const headerEnd = xml.search(/<(?:item|entry)\b/i);
	const headerSlice = headerEnd > 0 ? xml.slice(0, headerEnd) : xml.slice(0, 2000);
	const detectedFeedTitle = stripHtml(extractTag(headerSlice, ["title"])) || fallbackTitle;

	const isAtom = /<feed\b/i.test(headerSlice) && /<entry\b/i.test(xml);

	if (isAtom) {
		const entryRegex = /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi;
		let match: RegExpExecArray | null;
		while ((match = entryRegex.exec(xml)) !== null && items.length < limit) {
			const block = match[1];
			const title = stripHtml(extractTag(block, ["title"])) || "(無題)";
			const rawLink = extractAtomLink(block) || extractTag(block, ["id"]);
			const link = sanitizeHttpUrl(rawLink);
			if (!link) continue;
			const publishedAt = normalizeDate(extractTag(block, ["published", "updated", "dc:date"]));
			const summary = stripHtml(extractTag(block, ["summary", "content"])).slice(0, 180);
			items.push({
				title,
				link,
				publishedAt,
				summary,
				feedTitle: detectedFeedTitle,
			});
		}
	} else {
		const itemRegex = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
		let match: RegExpExecArray | null;
		while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
			const block = match[1];
			const title = stripHtml(extractTag(block, ["title"])) || "(無題)";
			const rawLink = extractTag(block, ["link", "guid"]);
			const link = sanitizeHttpUrl(rawLink);
			if (!link) continue;
			const publishedAt = normalizeDate(
				extractTag(block, ["pubDate", "dc:date", "published", "updated"]),
			);
			const summary = stripHtml(extractTag(block, ["description", "content:encoded"])).slice(
				0,
				180,
			);
			items.push({
				title,
				link,
				publishedAt,
				summary,
				feedTitle: detectedFeedTitle,
			});
		}
	}

	return items;
}
