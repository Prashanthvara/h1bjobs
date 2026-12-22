import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";

export const metadata: Metadata = { title: "Page not found | H1B Cap Exempt Jobs" };

export default function NotFound() {
	return (
		<div className="flex min-h-screen flex-col bg-white font-sans text-[#0A0A0A]">
			<Header />
			<main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-7 py-20 text-center">
				<h1 className="text-3xl font-extrabold tracking-tight md:text-5xl">We can&apos;t find that page</h1>
				<p className="mt-4 text-base md:text-lg">The job or page may have been removed. Current openings are on the home page.</p>
				<Link href="/" className="mt-8 inline-flex min-h-11 items-center rounded-lg bg-[#0A0A0A] px-6 font-bold text-white hover:bg-gray-800">See all jobs</Link>
			</main>
			<Footer />
		</div>
	);
}
