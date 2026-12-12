const encoder = new TextEncoder();

export function generateRandomHex(byteLength = 32): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
	const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
	const buffer = new ArrayBuffer(clean.length / 2);
	const out = new Uint8Array(buffer);
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
	}
	return out;
}

function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const b of bytes) {
		binary += String.fromCharCode(b);
	}
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
	const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
	const binary = atob(padded);
	const buffer = new ArrayBuffer(binary.length);
	const bytes = new Uint8Array(buffer);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

export async function timingSafeEqualStrings(provided: string, expected: string): Promise<boolean> {
	const [providedHash, expectedHash] = await Promise.all([
		crypto.subtle.digest("SHA-256", encoder.encode(provided)),
		crypto.subtle.digest("SHA-256", encoder.encode(expected)),
	]);
	return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}

export async function hashPasswordPBKDF2(password: string, saltHex: string): Promise<string> {
	const keyMaterial = await crypto.subtle.importKey(
		"raw",
		encoder.encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	const derivedBits = await crypto.subtle.deriveBits(
		{
			name: "PBKDF2",
			salt: hexToBytes(saltHex),
			iterations: 100_000,
			hash: "SHA-256",
		},
		keyMaterial,
		256,
	);
	return Array.from(new Uint8Array(derivedBits), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyPasswordPBKDF2(
	password: string,
	saltHex: string,
	expectedHashHex: string,
): Promise<boolean> {
	const actualHashHex = await hashPasswordPBKDF2(password, saltHex);
	return timingSafeEqualStrings(actualHashHex, expectedHashHex);
}

export async function createSessionToken(
	secretHex: string,
	ttlSeconds = 60 * 60 * 24 * 14,
): Promise<string> {
	const payload = JSON.stringify({
		exp: Date.now() + ttlSeconds * 1000,
		jti: crypto.randomUUID(),
	});
	const payloadB64 = toBase64Url(encoder.encode(payload));
	const key = await crypto.subtle.importKey(
		"raw",
		hexToBytes(secretHex),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
	return `${payloadB64}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifySessionToken(token: string, secretHex: string): Promise<boolean> {
	const parts = token.split(".");
	if (parts.length !== 2 || !parts[0] || !parts[1]) {
		return false;
	}
	try {
		const key = await crypto.subtle.importKey(
			"raw",
			hexToBytes(secretHex),
			{ name: "HMAC", hash: "SHA-256" },
			false,
			["verify"],
		);
		const sigBytes = fromBase64Url(parts[1]);
		const validSig = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(parts[0]));
		if (!validSig) {
			return false;
		}
		const decodedJson = new TextDecoder().decode(fromBase64Url(parts[0]));
		const parsed = JSON.parse(decodedJson) as { exp?: number };
		return typeof parsed.exp === "number" && parsed.exp > Date.now();
	} catch {
		return false;
	}
}
