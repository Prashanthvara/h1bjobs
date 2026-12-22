import type { MetadataRoute } from "next";
import { SITE_NAME } from "@/lib/copy";

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: SITE_NAME,
		short_name: "H1B Jobs",
		description:
			"Discover visa-sponsored roles at cap-exempt universities, research institutes, and non-profits.",
		start_url: "/",
		display: "standalone",
		theme_color: "#0F172A",
		background_color: "#FFFFFF",
		icons: ["light", "dark"].flatMap((theme) =>
			[192, 512].map((size) => ({
				src: `/favicons/favicon-${theme}-${size}.png`,
				sizes: `${size}x${size}`,
				type: "image/png",
			}))
		),
	};
}
