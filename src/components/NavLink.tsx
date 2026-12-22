"use client"

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavLinkProps {
	href: string;
	className: string;
	children: string;
}

/** A client component only because the page address isn't known to shared server components. */
export function NavLink({ href, className, children }: NavLinkProps) {
	const pathname = usePathname();
	// Field, state and employer pages belong to Jobs, but Jobs links to the home page rather than to them.
	const inSection = href === "/" && pathname.startsWith("/jobs/");
	return (
		// eslint-disable-next-line no-restricted-syntax -- always one of our own pages
		<Link href={href} aria-current={pathname === href ? "page" : inSection ? "true" : undefined} className={className}>
			{children}
		</Link>
	);
}
