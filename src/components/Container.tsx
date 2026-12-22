import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ContainerProps {
	/** "text" keeps lines short enough to read, starting from the same left edge as "wide". */
	width?: "wide" | "text";
	className?: string;
	children: ReactNode;
}

/** The site's side margins. Nothing else should set them. */
export function Container({ width = "wide", className, children }: ContainerProps) {
	const isText = width === "text";
	return (
		<div className={cn("mx-auto w-full max-w-7xl px-7 md:px-10 lg:px-[150px]", !isText && className)}>
			{isText ? <div className={cn("max-w-2xl", className)}>{children}</div> : children}
		</div>
	);
}
