import { DurableObject } from "cloudflare:workers";
import {
	createSessionToken,
	generateRandomHex,
	hashPasswordPBKDF2,
	timingSafeEqualStrings,
	verifyPasswordPBKDF2,
	verifySessionToken,
} from "./crypto.ts";

export interface TodoItem {
	id: number;
	title: string;
	completed: boolean;
	priority: "low" | "medium" | "high";
	category: string;
	dueDate: string | null;
	createdAt: string;
}

export interface NoteItem {
	id: number;
	title: string;
	content: string;
	pinned: boolean;
	updatedAt: string;
}

export interface FeedSource {
	id: number;
	title: string;
	url: string;
	category: string;
}

export interface QuickLink {
	id: number;
	title: string;
	url: string;
	icon: string;
}

export interface UserSettings {
	displayName: string;
	portalSubtitle: string;
	cityName: string;
	latitude: number;
	longitude: number;
}

export interface BootstrapData {
	settings: UserSettings;
	todos: TodoItem[];
	notes: NoteItem[];
	feeds: FeedSource[];
	quickLinks: QuickLink[];
}

export interface AuthStatusResult {
	configured: boolean;
	usesEnvSecret: boolean;
}

export interface AuthActionResult {
	ok: boolean;
	token?: string;
	error?: string;
	retryAfterSeconds?: number;
}

const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_FAILED_ATTEMPTS = 8;

export class DashboardStore extends DurableObject<Cloudflare.Env> {
	constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
		super(ctx, env);
		ctx.blockConcurrencyWhile(async () => {
			this.initSchemaAndSeed();
		});
	}

	private initSchemaAndSeed(): void {
		const sql = this.ctx.storage.sql;

		sql.exec(`
			CREATE TABLE IF NOT EXISTS kv_meta (
				key TEXT PRIMARY KEY,
				value TEXT NOT NULL
			);

			CREATE TABLE IF NOT EXISTS login_attempts (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				client_key TEXT NOT NULL,
				attempted_at INTEGER NOT NULL
			);

			CREATE TABLE IF NOT EXISTS todos (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				title TEXT NOT NULL,
				completed INTEGER NOT NULL DEFAULT 0,
				priority TEXT NOT NULL DEFAULT 'medium',
				category TEXT NOT NULL DEFAULT '予定',
				due_date TEXT,
				created_at TEXT NOT NULL
			);

			CREATE TABLE IF NOT EXISTS notes (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				title TEXT NOT NULL,
				content TEXT NOT NULL,
				pinned INTEGER NOT NULL DEFAULT 0,
				updated_at TEXT NOT NULL
			);

			CREATE TABLE IF NOT EXISTS feeds (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				title TEXT NOT NULL,
				url TEXT NOT NULL UNIQUE,
				category TEXT NOT NULL DEFAULT 'ニュース'
			);

			CREATE TABLE IF NOT EXISTS quick_links (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				title TEXT NOT NULL,
				url TEXT NOT NULL,
				icon TEXT NOT NULL DEFAULT '🔗'
			);
		`);

		if (!this.getMeta("session_secret") || !this.getMeta("session_rotated_dark_v4")) {
			// Show the new dark-mode pixel PIN screen immediately after upgrade
			this.setMeta("session_secret", generateRandomHex(32));
			this.setMeta("session_rotated_dark_v4", "1");
		}

		const envPwd = this.getEnvPassword();
		if (envPwd && this.getMeta("last_seen_env_pwd") !== envPwd) {
			// When DASHBOARD_PASSWORD secret is newly set or updated, clear custom password override and rotate sessions
			sql.exec("DELETE FROM kv_meta WHERE key IN ('password_salt', 'password_hash')");
			this.setMeta("session_secret", generateRandomHex(32));
			this.setMeta("last_seen_env_pwd", envPwd);
		}

		if (!this.getMeta("seeded_v1")) {
			this.setMeta("display_name", "マイポータル");
			this.setMeta("portal_subtitle", "PERSONAL // PORTAL");
			this.setMeta("city_name", this.env.DEFAULT_CITY_NAME || "東京都");
			this.setMeta("city_lat", this.env.DEFAULT_CITY_LAT || "35.6895");
			this.setMeta("city_lon", this.env.DEFAULT_CITY_LON || "139.6917");

			const now = new Date().toISOString();

			sql.exec(
				`INSERT INTO notes (title, content, pinned, updated_at) VALUES (?, ?, ?, ?)`,
				"ポータルの使い方メモ",
				[
					"・上部の「天気」「予定」バーをタップすると詳細が展開されます。",
					"・各 APP カードからクラウドメモ・カレンダー予定管理・RSSニュース・リンク集・関数電卓・設定を開けます。",
					"・メモと予定は Cloudflare エッジ上に自動保存され、スマホとPCで同期されます。",
				].join("\n"),
				1,
				now,
			);

			const defaultFeeds: Array<[string, string, string]> = [
				["NHK 主要ニュース", "https://www.nhk.or.jp/rss/news/cat0.xml", "ニュース"],
				["Zenn トレンド", "https://zenn.dev/feed", "テック"],
				["Publickey", "https://www.publickey1.jp/atom.xml", "テック"],
				["GIGAZINE", "https://gigazine.net/news/rss_2.0/", "総合"],
			];
			for (const [title, url, cat] of defaultFeeds) {
				sql.exec(
					`INSERT OR IGNORE INTO feeds (title, url, category) VALUES (?, ?, ?)`,
					title,
					url,
					cat,
				);
			}

			const defaultLinks: Array<[string, string, string]> = [
				["Google", "https://www.google.com/", "🔍"],
				["YouTube", "https://www.youtube.com/", "▶️"],
				["GitHub", "https://github.com/", "🐙"],
				["X (Twitter)", "https://x.com/", "𝕏"],
				["Cloudflare", "https://dash.cloudflare.com/", "☁️"],
			];
			for (const [title, url, icon] of defaultLinks) {
				sql.exec(`INSERT INTO quick_links (title, url, icon) VALUES (?, ?, ?)`, title, url, icon);
			}

			this.setMeta("seeded_v1", "1");
		}
	}

	private getMeta(key: string): string | null {
		const rows = this.ctx.storage.sql
			.exec<{ value: string }>("SELECT value FROM kv_meta WHERE key = ?", key)
			.toArray();
		return rows[0]?.value ?? null;
	}

	private setMeta(key: string, value: string): void {
		this.ctx.storage.sql.exec(
			"INSERT INTO kv_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
			key,
			value,
		);
	}

	private getEnvPassword(): string | null {
		const record = this.env as unknown as Record<string, unknown>;
		const val = record.DASHBOARD_PASSWORD;
		return typeof val === "string" && val.length > 0 ? val : null;
	}

	async getAuthStatus(): Promise<AuthStatusResult> {
		const storedHash = this.getMeta("password_hash");
		const envPwd = this.getEnvPassword();
		return {
			configured: Boolean(storedHash || envPwd),
			usesEnvSecret: Boolean(envPwd && !storedHash),
		};
	}

	async verifySession(token: string): Promise<boolean> {
		const secret = this.getMeta("session_secret");
		if (!secret) return false;
		const status = await this.getAuthStatus();
		if (!status.configured) return false;
		return verifySessionToken(token, secret);
	}

	async setupInitialPassword(password: string): Promise<AuthActionResult> {
		const status = await this.getAuthStatus();
		if (status.configured) {
			return { ok: false, error: "PINは既に設定されています。ログインしてください。" };
		}
		if (password.length < 4 || password.length > 64) {
			return { ok: false, error: "PINは4文字以上で設定してください。" };
		}
		const salt = generateRandomHex(16);
		const hash = await hashPasswordPBKDF2(password, salt);
		const sessionSecret = generateRandomHex(32);
		this.setMeta("password_salt", salt);
		this.setMeta("password_hash", hash);
		this.setMeta("session_secret", sessionSecret);

		const token = await createSessionToken(sessionSecret);
		return { ok: true, token };
	}

	async loginWithPassword(password: string, clientKey: string): Promise<AuthActionResult> {
		const now = Date.now();
		const cutoff = now - RATE_LIMIT_WINDOW_MS;
		this.ctx.storage.sql.exec("DELETE FROM login_attempts WHERE attempted_at < ?", cutoff);

		const countRow = this.ctx.storage.sql
			.exec<{ cnt: number }>(
				"SELECT COUNT(*) AS cnt FROM login_attempts WHERE client_key = ?",
				clientKey,
			)
			.one();

		if (countRow.cnt >= MAX_FAILED_ATTEMPTS) {
			return {
				ok: false,
				error: "試行回数の上限に達しました。5分ほど待ってから再度お試しください。",
				retryAfterSeconds: 300,
			};
		}

		const salt = this.getMeta("password_salt");
		const hash = this.getMeta("password_hash");
		const envPwd = this.getEnvPassword();

		let valid = false;
		if (salt && hash) {
			valid = await verifyPasswordPBKDF2(password, salt, hash);
		} else if (envPwd) {
			valid = await timingSafeEqualStrings(password, envPwd);
		} else {
			return { ok: false, error: "PINがまだ設定されていません。" };
		}

		if (!valid) {
			this.ctx.storage.sql.exec(
				"INSERT INTO login_attempts (client_key, attempted_at) VALUES (?, ?)",
				clientKey,
				now,
			);
			return { ok: false, error: "PINコードが正しくありません。" };
		}

		this.ctx.storage.sql.exec("DELETE FROM login_attempts WHERE client_key = ?", clientKey);
		const sessionSecret = this.getMeta("session_secret") ?? generateRandomHex(32);
		this.setMeta("session_secret", sessionSecret);
		const token = await createSessionToken(sessionSecret);
		return { ok: true, token };
	}

	async changePassword(currentPassword: string, newPassword: string): Promise<AuthActionResult> {
		if (!/^\d{4}$/.test(newPassword) && (newPassword.length < 4 || newPassword.length > 64)) {
			return { ok: false, error: "新しいPINは4桁の数字（または4文字以上）で入力してください。" };
		}

		const salt = this.getMeta("password_salt");
		const hash = this.getMeta("password_hash");
		const envPwd = this.getEnvPassword();

		let valid = false;
		if (salt && hash) {
			valid = await verifyPasswordPBKDF2(currentPassword, salt, hash);
		} else if (envPwd) {
			valid = await timingSafeEqualStrings(currentPassword, envPwd);
		}

		if (!valid) {
			return { ok: false, error: "現在のPINが正しくありません。" };
		}

		const newSalt = generateRandomHex(16);
		const newHash = await hashPasswordPBKDF2(newPassword, newSalt);
		const newSessionSecret = generateRandomHex(32);
		this.setMeta("password_salt", newSalt);
		this.setMeta("password_hash", newHash);
		this.setMeta("session_secret", newSessionSecret);

		const token = await createSessionToken(newSessionSecret);
		return { ok: true, token };
	}

	async revokeAllSessions(): Promise<void> {
		this.setMeta("session_secret", generateRandomHex(32));
	}

	async getBootstrapData(): Promise<BootstrapData> {
		const rawDisplayName = this.getMeta("display_name");
		const displayName =
			!rawDisplayName || rawDisplayName === "マイスペース" ? "マイポータル" : rawDisplayName;

		const rawSubtitle = this.getMeta("portal_subtitle");
		const portalSubtitle = rawSubtitle || "PERSONAL // PORTAL";

		const settings: UserSettings = {
			displayName,
			portalSubtitle,
			cityName: this.getMeta("city_name") ?? "東京都",
			latitude: Number.parseFloat(this.getMeta("city_lat") ?? "35.6895"),
			longitude: Number.parseFloat(this.getMeta("city_lon") ?? "139.6917"),
		};

		const todoRows = this.ctx.storage.sql
			.exec<{
				id: number;
				title: string;
				completed: number;
				priority: string;
				category: string;
				due_date: string | null;
				created_at: string;
			}>(
				`SELECT id, title, completed, priority, category, due_date, created_at
				 FROM todos
				 ORDER BY completed ASC,
				          CASE WHEN due_date IS NULL OR due_date = '' THEN 1 ELSE 0 END ASC,
				          due_date ASC,
				          CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC,
				          id DESC`,
			)
			.toArray();

		const todos: TodoItem[] = todoRows.map((r) => ({
			id: r.id,
			title: r.title,
			completed: r.completed === 1,
			priority: r.priority === "high" || r.priority === "low" ? r.priority : "medium",
			category: r.category,
			dueDate: r.due_date,
			createdAt: r.created_at,
		}));

		const noteRows = this.ctx.storage.sql
			.exec<{
				id: number;
				title: string;
				content: string;
				pinned: number;
				updated_at: string;
			}>(
				`SELECT id, title, content, pinned, updated_at
				 FROM notes
				 ORDER BY pinned DESC, updated_at DESC`,
			)
			.toArray();

		const notes: NoteItem[] = noteRows.map((r) => ({
			id: r.id,
			title: r.title,
			content: r.content,
			pinned: r.pinned === 1,
			updatedAt: r.updated_at,
		}));

		const feeds: FeedSource[] = this.ctx.storage.sql
			.exec<{ id: number; title: string; url: string; category: string }>(
				"SELECT id, title, url, category FROM feeds ORDER BY id ASC",
			)
			.toArray();

		const quickLinks: QuickLink[] = this.ctx.storage.sql
			.exec<{ id: number; title: string; url: string; icon: string }>(
				"SELECT id, title, url, icon FROM quick_links ORDER BY id ASC",
			)
			.toArray();

		return { settings, todos, notes, feeds, quickLinks };
	}

	async addTodo(input: {
		title: string;
		priority?: "low" | "medium" | "high";
		category?: string;
		dueDate?: string | null;
	}): Promise<TodoItem> {
		const title = input.title.trim().slice(0, 300);
		if (!title) throw new Error("タイトルを入力してください。");
		const priority =
			input.priority === "high" || input.priority === "low" ? input.priority : "medium";
		const category = (input.category?.trim() || "予定").slice(0, 40);
		const dueDate = input.dueDate?.trim() || null;
		const createdAt = new Date().toISOString();

		const row = this.ctx.storage.sql
			.exec<{ id: number }>(
				`INSERT INTO todos (title, completed, priority, category, due_date, created_at)
				 VALUES (?, 0, ?, ?, ?, ?) RETURNING id`,
				title,
				priority,
				category,
				dueDate,
				createdAt,
			)
			.one();

		return {
			id: row.id,
			title,
			completed: false,
			priority,
			category,
			dueDate,
			createdAt,
		};
	}

	async updateTodo(
		id: number,
		patch: {
			title?: string;
			completed?: boolean;
			priority?: "low" | "medium" | "high";
			dueDate?: string | null;
		},
	): Promise<boolean> {
		const existing = this.ctx.storage.sql
			.exec<{
				id: number;
				title: string;
				completed: number;
				priority: string;
				due_date: string | null;
			}>("SELECT id, title, completed, priority, due_date FROM todos WHERE id = ?", id)
			.toArray()[0];

		if (!existing) return false;

		const nextTitle =
			patch.title !== undefined
				? patch.title.trim().slice(0, 300) || existing.title
				: existing.title;
		const nextCompleted =
			patch.completed !== undefined ? (patch.completed ? 1 : 0) : existing.completed;
		const nextPriority =
			patch.priority === "high" || patch.priority === "medium" || patch.priority === "low"
				? patch.priority
				: existing.priority;
		const nextDue = patch.dueDate !== undefined ? patch.dueDate : existing.due_date;

		this.ctx.storage.sql.exec(
			`UPDATE todos SET title = ?, completed = ?, priority = ?, due_date = ? WHERE id = ?`,
			nextTitle,
			nextCompleted,
			nextPriority,
			nextDue,
			id,
		);
		return true;
	}

	async deleteTodo(id: number): Promise<void> {
		this.ctx.storage.sql.exec("DELETE FROM todos WHERE id = ?", id);
	}

	async clearCompletedTodos(): Promise<number> {
		const rows = this.ctx.storage.sql
			.exec<{ id: number }>("DELETE FROM todos WHERE completed = 1 RETURNING id")
			.toArray();
		return rows.length;
	}

	async saveNote(input: {
		id?: number | null;
		title: string;
		content: string;
		pinned?: boolean;
	}): Promise<NoteItem> {
		const title = (input.title.trim() || "無題のメモ").slice(0, 200);
		const content = input.content.slice(0, 50_000);
		const pinnedInt = input.pinned ? 1 : 0;
		const updatedAt = new Date().toISOString();

		if (input.id) {
			const existing = this.ctx.storage.sql
				.exec<{ id: number; pinned: number }>("SELECT id, pinned FROM notes WHERE id = ?", input.id)
				.toArray()[0];
			if (existing) {
				const finalPinned = input.pinned !== undefined ? pinnedInt : existing.pinned;
				this.ctx.storage.sql.exec(
					`UPDATE notes SET title = ?, content = ?, pinned = ?, updated_at = ? WHERE id = ?`,
					title,
					content,
					finalPinned,
					updatedAt,
					input.id,
				);
				return {
					id: input.id,
					title,
					content,
					pinned: finalPinned === 1,
					updatedAt,
				};
			}
		}

		const row = this.ctx.storage.sql
			.exec<{ id: number }>(
				`INSERT INTO notes (title, content, pinned, updated_at) VALUES (?, ?, ?, ?) RETURNING id`,
				title,
				content,
				pinnedInt,
				updatedAt,
			)
			.one();

		return {
			id: row.id,
			title,
			content,
			pinned: pinnedInt === 1,
			updatedAt,
		};
	}

	async deleteNote(id: number): Promise<void> {
		this.ctx.storage.sql.exec("DELETE FROM notes WHERE id = ?", id);
	}

	async addFeed(input: { title: string; url: string; category?: string }): Promise<FeedSource> {
		const title = (input.title.trim() || "RSSフィード").slice(0, 80);
		const url = input.url.trim();
		const category = (input.category?.trim() || "カスタム").slice(0, 30);

		const row = this.ctx.storage.sql
			.exec<{ id: number }>(
				`INSERT INTO feeds (title, url, category) VALUES (?, ?, ?) RETURNING id`,
				title,
				url,
				category,
			)
			.one();

		return { id: row.id, title, url, category };
	}

	async deleteFeed(id: number): Promise<void> {
		this.ctx.storage.sql.exec("DELETE FROM feeds WHERE id = ?", id);
	}

	async addQuickLink(input: { title: string; url: string; icon?: string }): Promise<QuickLink> {
		const title = input.title.trim().slice(0, 50);
		const url = input.url.trim();
		const icon = (input.icon?.trim() || "🔗").slice(0, 8);

		const row = this.ctx.storage.sql
			.exec<{ id: number }>(
				`INSERT INTO quick_links (title, url, icon) VALUES (?, ?, ?) RETURNING id`,
				title,
				url,
				icon,
			)
			.one();

		return { id: row.id, title, url, icon };
	}

	async deleteQuickLink(id: number): Promise<void> {
		this.ctx.storage.sql.exec("DELETE FROM quick_links WHERE id = ?", id);
	}

	async updateSettings(patch: {
		displayName?: string;
		portalSubtitle?: string;
		cityName?: string;
		latitude?: number;
		longitude?: number;
	}): Promise<UserSettings> {
		if (patch.displayName !== undefined) {
			const clean = patch.displayName.trim().slice(0, 40) || "マイポータル";
			this.setMeta("display_name", clean);
		}
		if (patch.portalSubtitle !== undefined) {
			const cleanSub =
				patch.portalSubtitle.trim().slice(0, 60).toUpperCase() || "PERSONAL // PORTAL";
			this.setMeta("portal_subtitle", cleanSub);
		}
		if (
			patch.cityName !== undefined &&
			typeof patch.latitude === "number" &&
			typeof patch.longitude === "number" &&
			Number.isFinite(patch.latitude) &&
			Number.isFinite(patch.longitude)
		) {
			this.setMeta("city_name", patch.cityName.trim().slice(0, 50) || "東京都");
			this.setMeta("city_lat", String(patch.latitude));
			this.setMeta("city_lon", String(patch.longitude));
		}

		return {
			displayName: this.getMeta("display_name") ?? "マイポータル",
			portalSubtitle: this.getMeta("portal_subtitle") ?? "PERSONAL // PORTAL",
			cityName: this.getMeta("city_name") ?? "東京都",
			latitude: Number.parseFloat(this.getMeta("city_lat") ?? "35.6895"),
			longitude: Number.parseFloat(this.getMeta("city_lon") ?? "139.6917"),
		};
	}
}
