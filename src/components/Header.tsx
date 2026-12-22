import Link from "next/link";
import { Container } from "@/components/Container";
import { NavLink } from "@/components/NavLink";
import { cn } from "@/lib/utils";
import { SITE_NAME, TERMS } from "@/lib/copy";

// Full height, so the bar under the current page sits on the header's bottom edge.
const LINK = "inline-flex h-full items-center text-sm font-medium text-ink-muted transition-colors hover:text-ink aria-[current]:font-semibold aria-[current]:text-ink aria-[current]:shadow-[inset_0_-2px_0_var(--color-ink)]";

export function Header() {
	return (
		<header className="sticky top-0 z-50 w-full border-b bg-white/95 backdrop-blur-sm">
			<Container className="flex h-14 items-center justify-between gap-3">
				<Link href="/" className="inline-flex min-h-11 items-center whitespace-nowrap text-sm font-bold tracking-tight min-[360px]:text-base min-[375px]:text-lg md:text-xl">
					{SITE_NAME}
				</Link>
				<nav aria-label="Main" className="flex h-full gap-3 min-[360px]:gap-4 md:gap-8">
					<NavLink href="/" className={LINK}>Jobs</NavLink>
					<NavLink href="/companies" className={LINK}>{TERMS.employers}</NavLink>
					{/* Phones have no room for a third link. It is in the footer too. */}
					<NavLink href="/about" className={cn(LINK, "hidden sm:inline-flex")}>About</NavLink>
				</nav>
			</Container>
		</header>
	);
}
