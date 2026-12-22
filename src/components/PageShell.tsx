import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";

/** The frame around every page. The root layout adds it, so pages return only their own content. */
export function PageShell({ children }: { children: ReactNode }) {
	return (
		<div className="flex min-h-screen flex-col bg-white font-sans text-ink">
			<Header />
			<main className="w-full flex-1">{children}</main>
			<Footer />
		</div>
	);
}
