import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { getSiteUrl } from "@/lib/siteUrl";
import { CloudflareAnalytics } from "@/components/CloudflareAnalytics";
import { OG_IMAGE, OG_SITE_NAME } from "@/lib/sharedMetadata";

const normalizedSiteUrl = getSiteUrl();

const TITLE = "H1B Cap Exempt Jobs — Your Alternative Path to H1B Sponsorship";
const DESCRIPTION =
	"Discover visa-sponsored roles at cap-exempt universities, research institutes, and non-profits. Get your H1B sponsored while making a real-world impact.";

const THEMES = ["light", "dark"].map((theme) => ({ theme, media: `(prefers-color-scheme: ${theme})` }));

// Outfit is a variable font: one file covers all weights.
const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata: Metadata = {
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
		title: TITLE,
		description: DESCRIPTION,
		url: normalizedSiteUrl,
		siteName: OG_SITE_NAME,
		images: [OG_IMAGE],
		type: "website",
	},
	twitter: {
		card: "summary_large_image",
		title: TITLE,
		description: DESCRIPTION,
		images: [OG_IMAGE.url],
	},
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-scroll-behavior is required because globals.css sets
    // `scroll-behavior: smooth` on <html>. Next currently disables smooth
    // scrolling during route transitions automatically, but warns that future
    // versions will not — without it, the tab navigation added with /companies
    // would eventually animate the scroll reset instead of jumping.
    // https://nextjs.org/docs/messages/missing-data-scroll-behavior
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <head />
      <body className={`${outfit.variable} antialiased`}>

        {children}
        <CloudflareAnalytics />
      </body>
    </html>
  );
}
