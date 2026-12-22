import { Container } from "@/components/Container";
import { NavLink } from "@/components/NavLink";
import { SITE_NAME, TERMS } from "@/lib/copy";

const LINK = "inline-flex min-h-11 items-center transition-colors hover:text-ink aria-[current]:text-ink";

export function Footer() {
	return (
		<footer className="w-full border-t bg-white text-sm text-ink-muted">
			<Container className="flex flex-col items-start justify-between gap-x-6 gap-y-2 py-6 md:flex-row md:items-center">
				<nav aria-label="Footer" className="flex flex-wrap gap-x-6 md:order-last">
					<NavLink href="/" className={LINK}>Jobs</NavLink>
					<NavLink href="/companies" className={LINK}>{TERMS.employers}</NavLink>
					<NavLink href="/about" className={LINK}>About</NavLink>
					<NavLink href="/privacy" className={LINK}>Privacy</NavLink>
				</nav>
				{/* A cached page can outlive the year it was rendered in. */}
				<p suppressHydrationWarning>
					&copy; {new Date().getFullYear()} {SITE_NAME}
				</p>
			</Container>
		</footer>
	);
}
