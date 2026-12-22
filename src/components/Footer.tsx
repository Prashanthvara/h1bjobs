import Link from "next/link";

export function Footer() {
	return (
		<footer className="w-full border-t border-gray-100 bg-white">
			<div className="max-w-7xl mx-auto px-7 md:px-10 lg:px-[150px] py-8 flex flex-col md:flex-row justify-between items-center gap-4">
				{/* A cached page can outlive the year it was rendered in. */}
				<div className="text-sm text-gray-500" suppressHydrationWarning>
					&copy; {new Date().getFullYear()} H1B Cap Exempt Jobs
				</div>
				<nav className="flex gap-6 text-sm text-gray-500">
					<Link href="/companies" className="hover:text-gray-900 transition-colors">Companies</Link>
					<Link href="/about" className="hover:text-gray-900 transition-colors">About</Link>
				</nav>
			</div>
		</footer>
	);
}
