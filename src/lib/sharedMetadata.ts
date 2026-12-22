import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/copy";

export const OG_IMAGE = {
	url: "/og-image.png",
	width: 1200,
	height: 630,
	alt: `${SITE_NAME} — Visa-Sponsored Jobs & Cap-Exempt Employers`,
} as const satisfies NonNullable<NonNullable<Metadata["openGraph"]>["images"]>;

interface RouteMetadataInput {
	title: string;
	description: string;
	path: string;
	/** Shorter title for social cards. */
	socialTitle?: string;
}

/**
 * Use this instead of writing `openGraph` by hand: Next replaces the root layout's object rather than
 * merging it, so a page that forgets the image silently loses its social preview.
 */
export function routeMetadata({
	title,
	description,
	path,
	socialTitle,
}: RouteMetadataInput): Metadata {
	const social = socialTitle ?? title;

	return {
		title,
		description,
		alternates: {
			canonical: path,
		},
		openGraph: {
			title: social,
			description,
			url: path,
			siteName: SITE_NAME,
			images: [OG_IMAGE],
			type: "website",
		},
		twitter: {
			card: "summary_large_image",
			title: social,
			description,
			images: [OG_IMAGE.url],
		},
	};
}
