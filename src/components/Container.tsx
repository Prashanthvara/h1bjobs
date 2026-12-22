import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ContainerProps {
	width?: "wide" | "text";
	className?: string;
	children: ReactNode;
}

export function Container({ width = "wide", className, children }: ContainerProps) {
	const isText = width === "text";
	return (
		<div className={cn("mx-auto w-full max-w-7xl px-7 md:px-10 lg:px-[150px]", !isText && className)}>
			{isText ? <div className={cn("max-w-2xl", className)}>{children}</div> : children}
		</div>
	);
}
