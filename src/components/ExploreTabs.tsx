"use client"

import Link, { useLinkStatus } from "next/link";

/** useLinkStatus only works inside the <Link> it reports on. */
function PendingHint() {
	const { pending } = useLinkStatus();
	return <span aria-hidden className={`nav-hint${pending ? " is-pending" : ""}`} />;
}

interface ExploreTabsProps {
	active: "jobs" | "companies";
	/** Null hides the number. */
	jobCount: number | null;
	companyCount: number | null;
}

const TAB_BASE =
	"flex-auto md:flex-none px-3 md:px-4 py-2.5 md:py-2 whitespace-nowrap text-sm font-bold rounded-full transition-colors inline-flex items-center justify-center";

/** Links rather than buttons, so search engines can find /companies. */
export function ExploreTabs({ active, jobCount, companyCount }: ExploreTabsProps) {
	const tabs = [
		{ key: "jobs" as const, href: "/", label: "Jobs", count: jobCount },
		{ key: "companies" as const, href: "/companies", label: "Companies", count: companyCount },
	];

	return (
		<nav
			aria-label="Explore"
			className="flex w-full md:w-auto rounded-full border border-gray-200 bg-white p-1 shadow-sm"
		>
			{tabs.map((tab) => {
				const isActive = tab.key === active;
				return (
					<Link
						key={tab.key}
						// eslint-disable-next-line no-restricted-syntax -- always "/" or "/companies"
						href={tab.href}
						aria-current={isActive ? "page" : undefined}
						// Clicking the current tab would only scroll the reader back to the top.
						onClick={isActive ? (event) => event.preventDefault() : undefined}
						className={`${TAB_BASE} ${isActive ? "bg-black text-white shadow-sm" : "text-black hover:text-black"}`}
					>
						{/* Narrow phones have no room for the first word. */}
						<span className="hidden min-[390px]:inline">Explore&nbsp;</span>
						{tab.label}
						{tab.count !== null && (
							<span className={`ml-2 text-xs ${isActive ? "text-white/70" : "text-gray-400"}`}>
								{/* Fixed locale: the server and browser must format this the same way. */}
								{tab.count.toLocaleString("en-US")}
							</span>
						)}
						<PendingHint />
					</Link>
				);
			})}
		</nav>
	);
}
