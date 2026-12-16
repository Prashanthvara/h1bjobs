import type { NextConfig } from "next";

const securityHeaders = [
	{ key: "X-Content-Type-Options", value: "nosniff" },
	{ key: "X-Frame-Options", value: "DENY" },
	{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
	{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
	{
		key: "Content-Security-Policy",
		value: [
			"default-src 'self'",
			// 'unsafe-inline' is an accepted risk (reviewed 2026-07-25): nonces would force every page to render per
			// request. safeHref() covers the real threat. Revisit if the site adds login, forms, or user content.
			// React Fast Refresh needs 'unsafe-eval' in dev.
			`script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
			// Radix UI sets inline styles.
			"style-src 'self' 'unsafe-inline'",
			"font-src 'self'",
			"img-src 'self' data:",
			"connect-src 'self' https://cloudflareinsights.com",
			"frame-ancestors 'none'",
			"object-src 'none'",
			"base-uri 'self'",
		].join("; "),
	},
];

const nextConfig: NextConfig = {
	async redirects() {
		return [{ source: "/jobs", destination: "/", permanent: false }];
	},
	async headers() {
		return [
			{
				source: "/(.*)",
				headers: securityHeaders,
			},
		];
	},
};

export default nextConfig;
