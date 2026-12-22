import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/copy";
import { previewImage } from "@/lib/linkPreview";

interface RouteMetadataInput {
	title: string;
	description: string;
	path: string;
	/** Shorter title for social cards. */
	socialTitle?: string;
	/** Which picture under /og to show. */
	preview: string;
}

/**
 * Use this instead of writing `openGraph` by hand: Next replaces the root layout's object rather than
 * merging it, so a page that forgets the image silently loses its social preview. Call it from generateMetadata,
 * because the picture's address needs today's date.
 */
export function routeMetadata({
	title,
	description,
	path,
	socialTitle,
	preview,
}: RouteMetadataInput): Metadata {
	const social = socialTitle ?? title;
	const image = previewImage(preview, social);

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
			images: [image],
			type: "website",
		},
		twitter: {
			card: "summary_large_image",
			title: social,
			description,
			images: [image],
		},
	};
}
