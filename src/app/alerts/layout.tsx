import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
	title: "Email alerts | H1B Cap Exempt Jobs",
	robots: { index: false, follow: false },
};

export default function AlertsLayout({ children }: { children: React.ReactNode }) {
	return (
		<main className="mx-auto max-w-xl px-5 py-12 sm:py-24">
			<Link href="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight">
				<span aria-hidden className="grid size-8 place-items-center rounded-lg bg-indigo-700 text-white">H</span>
				H1B Cap Exempt Jobs
			</Link>
			<section className="my-6 space-y-4 rounded-2xl border p-6 shadow-sm sm:p-8 [&_h1]:text-2xl [&_h1]:font-bold [&_p]:text-gray-600">
				{children}
			</section>
			<Link href="/" className="inline-flex items-center gap-2 font-medium text-indigo-700 hover:underline">
				<ArrowLeft aria-hidden className="size-4" /> Back to jobs
			</Link>
		</main>
	);
}
