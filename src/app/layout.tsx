import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { getSiteUrl } from "@/lib/siteUrl";
import { CloudflareAnalytics } from "@/components/CloudflareAnalytics";
import { PageShell } from "@/components/PageShell";
import { SITE_NAME, TAGLINE } from "@/lib/copy";
import { previewImage } from "@/lib/linkPreview";

const normalizedSiteUrl = getSiteUrl();

const TITLE = `${SITE_NAME} — ${TAGLINE}`;
const DESCRIPTION =
	"Discover visa-sponsored roles at cap-exempt universities, research institutes, and non-profits. Get your H-1B sponsored while making a real-world impact.";

const THEMES = ["light", "dark"].map((theme) => ({ theme, media: `(prefers-color-scheme: ${theme})` }));

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export function generateMetadata(): Metadata {
	const image = previewImage("home", SITE_NAME);
	return {
		metadataBase: new URL(normalizedSiteUrl),
		title: TITLE,
		description: DESCRIPTION,
		icons: {
			icon: THEMES.flatMap(({ theme, media }) =>
				["16x16", "32x32"].map((sizes) => ({
					url: `/favicons/favicon-${theme}-${sizes.split("x")[0]}.png`,
					sizes,
					type: "image/png",
					media,
				}))
			),
			apple: THEMES.map(({ theme, media }) => ({ url: `/favicons/favicon-${theme}-192.png`, sizes: "192x192", media })),
		},
		openGraph: {
			title: TAGLINE,
			description: DESCRIPTION,
			url: normalizedSiteUrl,
			siteName: SITE_NAME,
			images: [image],
			type: "website",
		},
		twitter: {
			card: "summary_large_image",
			title: TAGLINE,
			description: DESCRIPTION,
			images: [image],
		},
	};
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // Keeps page changes from animating the scroll to top, given the smooth scrolling in globals.css.
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <head />
      <body className={`${outfit.variable} font-sans antialiased`}>
        <PageShell>{children}</PageShell>
        <CloudflareAnalytics />
      </body>
    </html>
  );
}
