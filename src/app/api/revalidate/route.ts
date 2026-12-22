import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { extractSecret } from "@/lib/revalidateSecret";

/** Every cached route that shows Supabase data. */
const PATHS = ["/", "/companies", "/sitemap.xml"];

export async function POST(request: NextRequest) {
    const secret = extractSecret(request.headers, request.nextUrl.searchParams.get("secret"));
    const expected = process.env.REVALIDATE_SECRET;

    if (!expected || secret !== expected) {
        return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    PATHS.forEach((path) => revalidatePath(path));
    revalidatePath("/jobs/[...slug]", "page");
    // "layout" also covers route handlers; "page" does not.
    revalidatePath("/og/[...slug]", "layout");

    return NextResponse.json({ revalidated: true, at: new Date().toISOString() });
}
