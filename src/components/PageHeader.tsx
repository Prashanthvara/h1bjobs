import type { ReactNode } from "react";
import Link from "next/link";
import { Container } from "@/components/Container";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";

interface PageHeaderProps {
	title: string;
	intro?: ReactNode;
	/** This page's name, shown after a link to all jobs. */
	breadcrumb?: string;
	logo?: string | null;
	/** Background colour. White when omitted. */
	tint?: string;
	children?: ReactNode;
}

/** The top of every page, with its only h1. */
export function PageHeader({ title, intro, breadcrumb, logo, tint, children }: PageHeaderProps) {
	return (
		<div style={{ backgroundColor: tint }}>
			<Container className="py-6 md:py-10">
				{breadcrumb && (
					<nav aria-label="Breadcrumb" className="mb-4 text-sm wrap-anywhere md:mb-6">
						{/* The padding makes the link 44px tall, and the margin stops it from pushing the lines apart. */}
						<Link href="/" className="-my-3 inline-block whitespace-nowrap py-3 font-medium underline underline-offset-4">All jobs</Link>
						{" "}<span aria-hidden>/</span>{" "}
						<span aria-current="page">{breadcrumb}</span>
					</nav>
				)}
				{logo && (
					<div className="mb-4 flex size-16 items-center justify-center overflow-hidden rounded-card bg-white md:size-18">
						{/* eslint-disable-next-line @next/next/no-img-element -- a small local file */}
						<img src={logo} alt="" width={56} height={56} className="size-12 object-contain md:size-14" />
					</div>
				)}
				<h1 className="text-balance text-4xl font-extrabold leading-[1.1] tracking-tight wrap-anywhere md:text-5xl md:leading-[1.1]">
					<UnbrokenTerms>{title}</UnbrokenTerms>
				</h1>
				{intro && (
					<p className="mt-3 max-w-2xl text-base md:mt-4 md:text-lg">
						{typeof intro === "string" ? <UnbrokenTerms>{intro}</UnbrokenTerms> : intro}
					</p>
				)}
				{children && <div className="mt-5 md:mt-8">{children}</div>}
			</Container>
		</div>
	);
}
