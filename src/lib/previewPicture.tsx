import { ImageResponse } from "next/og";
import { HOOK, SITE_NAME } from "./copy";
import { PREVIEW_SIZE, type Preview } from "./linkPreview";
import { readPublicFile } from "./publicFile";

const WEIGHTS = [500, 600, 700] as const;

const loadFonts = () =>
	Promise.all(WEIGHTS.map(async (weight) => ({ name: "Outfit", weight, data: await readPublicFile(`/fonts/outfit-${weight}.ttf`) })));

/** Read from the file's first bytes: most of our ".png" logos are really JPEGs, which the generator would leave blank. */
export function imageType(data: Buffer): "png" | "jpeg" | null {
	if (data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
	if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
	return null;
}

/** A logo that can't be read is left out, rather than losing the whole picture. */
async function loadLogo(file: string): Promise<string[]> {
	try {
		const data = await readPublicFile(file);
		const type = imageType(data);
		if (!type) throw new Error(`${file} is not a PNG or JPEG`);
		return [`data:image/${type};base64,${data.toString("base64")}`];
	} catch (error) {
		console.error("link preview logo failed:", error);
		return [];
	}
}

/** [columns, tile size] */
function logoGrid(count: number): [number, number] {
	if (count === 1) return [1, 264];
	if (count === 2) return [1, 200];
	if (count === 3) return [1, 148];
	if (count <= 6) return [2, 148];
	return [3, 120];
}

const GAP = 18;

/** One box per word, because the generator spaces words unevenly in this font. */
function Words({ children, size, weight, tracking = 0 }: { children: string; size: number; weight: number; tracking?: number }) {
	return (
		<div style={{ display: "flex", flexWrap: "wrap", columnGap: size * (tracking ? 0.16 : 0.23), fontSize: size, fontWeight: weight, lineHeight: 1.1, letterSpacing: `${tracking}em` }}>
			{children.split(" ").map((word, index) => <div key={index} style={{ whiteSpace: "nowrap" }}>{word}</div>)}
		</div>
	);
}

// The generator supports a small part of CSS: every element with several children must be display: flex.
export async function drawPreview({ name, count, figure, logos, background, dark }: Preview): Promise<ImageResponse> {
	const [fonts, images] = await Promise.all([loadFonts(), Promise.all(logos.map(loadLogo)).then((all) => all.flat())]);
	const [columns, tile] = logoGrid(images.length);
	const picture = images.length === 1 ? 200 : Math.round(tile * 0.72);

	return new ImageResponse(
		(
			<div
				style={{
					display: "flex", width: "100%", height: "100%", padding: "56px 64px", gap: 40, alignItems: "center",
					justifyContent: "space-between", fontFamily: "Outfit", background, color: dark ? "#FFFFFF" : "#0A0A0A",
				}}
			>
				<div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", flex: 1 }}>
					<div style={{ fontSize: 34, fontWeight: 600 }}>{SITE_NAME}</div>
					<div style={{ display: "flex", flexDirection: "column" }}>
						{name && <div style={{ display: "flex", marginBottom: 6 }}><Words size={44} weight={500}>{name}</Words></div>}
						{/* "21 employers." is too wide beside the logos at full size. */}
						{count && <Words size={count.length > 12 ? 100 : 128} weight={700} tracking={-0.04}>{count}</Words>}
						<Words size={80} weight={700} tracking={-0.035}>{HOOK}</Words>
					</div>
					{figure ? (
						<div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
							<div style={{ fontSize: 56, fontWeight: 700, lineHeight: 1 }}>{figure.value}</div>
							<div style={{ fontSize: 34, fontWeight: 500 }}>{figure.label}</div>
						</div>
					) : (
						<div style={{ fontSize: 34, fontWeight: 500 }}>Universities, hospitals and non-profits</div>
					)}
				</div>
				{images.length > 0 && (
					<div style={{ display: "flex", flexWrap: "wrap", gap: GAP, width: columns * tile + (columns - 1) * GAP }}>
						{images.map((image, index) => (
							<div
								key={index}
								style={{
									display: "flex", width: tile, height: tile, alignItems: "center", justifyContent: "center",
									background: "#FFFFFF", borderRadius: images.length === 1 ? 36 : 24,
								}}
							>
								{/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
								<img src={image} width={picture} height={picture} style={{ objectFit: "contain" }} />
							</div>
						))}
					</div>
				)}
			</div>
		),
		{ ...PREVIEW_SIZE, fonts, headers: { "Cache-Control": "public, max-age=3600" } }
	);
}
