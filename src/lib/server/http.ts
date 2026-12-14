// Small cookie and redirect helpers shared by SvelteKit routes and the Hono API.
export function parseCookies(header: string | null | undefined): Record<string, string> {
	const out: Record<string, string> = {};
	if (!header) return out;
	for (const part of header.split(';')) {
		const i = part.indexOf('=');
		if (i < 0) continue;
		const name = part.slice(0, i).trim();
		if (!name || name in out) continue;
		const raw = part.slice(i + 1).trim();
		// A stray "%" in any cookie on the domain must not take the whole site down.
		try {
			out[name] = decodeURIComponent(raw);
		} catch {
			out[name] = raw;
		}
	}
	return out;
}

/** __Host- cookies: Secure, Path=/, no Domain. HttpOnly and SameSite=Lax always. */
export function setCookie(name: string, value: string, maxAgeSeconds: number): string {
	return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function clearCookie(name: string): string {
	return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function redirect(location: string, cookies: string[] = []): Response {
	const headers = new Headers({ location, 'cache-control': 'no-store' });
	for (const c of cookies) headers.append('set-cookie', c);
	return new Response(null, { status: 302, headers });
}

/** Only same-site relative paths survive `?next=`; everything else becomes "/". */
export function safeNext(next: string | null | undefined): string {
	if (!next || next.length > 512) return '/';
	if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
	// eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
	if (/[\u0000-\u001f\\]/.test(next)) return '/';
	try {
		const u = new URL(next, 'https://x.invalid');
		if (u.origin !== 'https://x.invalid') return '/';
		// The URL parser normalises "/.//evil.com" and "/a/..//evil.com" to "//evil.com", which a
		// browser then treats as another host. Check the normalised path, not only the input.
		if (u.pathname.startsWith('//') || u.pathname.startsWith('/\\')) return '/';
		return u.pathname + u.search + u.hash;
	} catch {
		return '/';
	}
}

export function clientIp(request: Request): string {
	return request.headers.get('cf-connecting-ip') ?? 'unknown';
}

/** "Chrome on Android" style label from the user agent; nothing more precise is kept. */
export function deviceLabel(ua: string | null): string {
	if (!ua) return 'Unknown device';
	const browser = /Edg\//.test(ua)
		? 'Edge'
		: /Firefox\//.test(ua)
			? 'Firefox'
			: /Chrome\//.test(ua)
				? 'Chrome'
				: /Safari\//.test(ua)
					? 'Safari'
					: 'Browser';
	const os = /Android/.test(ua)
		? 'Android'
		: /iPhone|iPad|iPod/.test(ua)
			? 'iOS'
			: /Windows/.test(ua)
				? 'Windows'
				: /Mac OS X/.test(ua)
					? 'macOS'
					: /Linux/.test(ua)
						? 'Linux'
						: 'unknown OS';
	return `${browser} on ${os}`;
}
