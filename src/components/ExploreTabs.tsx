"use client"

import Link, { useLinkStatus } from "next/link";
import { TERMS } from "@/lib/copy";

function PendingHint() {
	const { pending } = useLinkStatus();
	return <span aria-hidden className={`nav-hint${pending ? " is-pending" : ""}`} />;
}

interface ExploreTabsProps {
	active: "jobs" | "companies";
	jobCount: number | null;
	companyCount: number | null;
}

const TAB_BASE =
	"flex-auto md:flex-none min-h-11 px-3 md:px-4 whitespace-nowrap text-sm font-bold rounded-full transition-colors inline-flex items-center justify-center";

export function ExploreTabs({ active, jobCount, companyCount }: ExploreTabsProps) {
	const tabs = [
		{ key: "jobs" as const, href: "/", label: "Jobs", count: jobCount },
		{ key: "companies" as const, href: "/companies", label: TERMS.employers, count: companyCount },
	];

	return (
		<nav
			aria-label="Explore"
			className="flex w-full md:w-fit rounded-full border bg-white p-1 shadow-sm"
		>
			{tabs.map((tab) => {
				const isActive = tab.key === active;
				return (
					<Link
						key={tab.key}
						// eslint-disable-next-line no-restricted-syntax -- always "/" or "/companies"
						href={tab.href}
						aria-current={isActive ? "page" : undefined}
						onClick={isActive ? (event) => event.preventDefault() : undefined}
						className={`${TAB_BASE} ${isActive ? "bg-ink text-white shadow-sm" : "text-ink"}`}
					>
						<span className="hidden min-[390px]:inline">Explore&nbsp;</span>
						{tab.label}
						{tab.count !== null && (
							<span className={`ml-2 text-xs ${isActive ? "text-white" : "text-ink-muted"}`}>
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
