import { ExternalLink } from "@/components/ExternalLink";
import { SplitSection } from "@/components/SplitSection";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";

const KINDS = [
    {
        name: "Universities and colleges",
        rule: "Public and nonprofit ones. For-profit colleges don't count.",
    },
    {
        name: "Nonprofits tied to a university",
        rule: "Under shared control with a university, run by one, a branch of one, or partnered with one under a written agreement. An agreement counts only if supporting the university's research or teaching is a fundamental part of the nonprofit's work.",
    },
    {
        name: "Nonprofit research organizations",
        rule: "Nonprofits that do research as a fundamental part of their work.",
    },
    {
        name: "Government research organizations",
        rule: "Federal, state or local bodies that carry out or promote research as a fundamental part of their work.",
    },
];

export function CapExemptRules() {
    return (
        <SplitSection title="What makes an employer cap-exempt?">
            <div>
                <p className="text-base md:text-lg">
                    <UnbrokenTerms>
                        The yearly H-1B cap doesn&apos;t apply to four kinds of employer. They can file for you in any month, and you skip the lottery.
                    </UnbrokenTerms>
                </p>
                <dl className="mt-6 border-b xl:mt-8">
                    {KINDS.map(({ name, rule }) => (
                        <div key={name} className="grid gap-x-8 gap-y-1.5 border-t py-4 md:grid-cols-[232px_minmax(0,1fr)]">
                            <dt className="text-lg font-semibold leading-6">{name}</dt>
                            <dd className="text-base text-ink-muted">{rule}</dd>
                        </div>
                    ))}
                </dl>
                <p className="mt-4 text-sm text-ink-muted">
                    The rule is{" "}
                    <ExternalLink href="https://www.ecfr.gov/current/title-8/section-214.2#p-214.2(h)(8)(iii)(F)" className="underline underline-offset-4 wrap-anywhere">
                        8 CFR 214.2(h)(8)(iii)(F)
                    </ExternalLink>
                    . This page is general information, not legal advice.
                </p>
            </div>
        </SplitSection>
    );
}
