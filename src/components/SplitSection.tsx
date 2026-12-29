import type { ReactNode } from "react";
import { Container } from "@/components/Container";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";

export function SplitSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="border-t">
            <Container className="grid gap-x-12 gap-y-6 py-10 xl:grid-cols-[292px_minmax(0,1fr)] xl:py-18">
                <h2 className="text-2xl font-bold tracking-tight xl:text-4xl"><UnbrokenTerms>{title}</UnbrokenTerms></h2>
                {children}
            </Container>
        </section>
    );
}
