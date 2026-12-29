import type { ReactNode } from "react";
import { ExternalLink } from "@/components/ExternalLink";
import { SplitSection } from "@/components/SplitSection";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";

export interface Question {
    question: string;
    answer: ReactNode;
}

export const SPONSORSHIP: Question = {
    question: "Does every job here come with sponsorship?",
    answer: "No. Every employer here has sponsored H-1Bs before, and we take out jobs that say they won't. The final decision is theirs, so ask early.",
};

export const PRIVATE_COMPANY: Question = {
    question: "Can I move to a private company later?",
    answer: (
        <>
            <UnbrokenTerms>Usually only by going through the lottery at that point, unless you&apos;ve already been counted against the cap. If you keep your cap-exempt job, a private company can file for a second job alongside it, without the lottery.</UnbrokenTerms>{" "}
            <ExternalLink href="https://www.uscis.gov/working-in-the-united-states/h-1b-specialty-occupations" className="underline underline-offset-4">See what USCIS says</ExternalLink>.
        </>
    ),
};

const LANDING_QUESTIONS: Question[] = [
    {
        question: "Why is there no lottery?",
        answer: "The yearly H-1B cap doesn't apply to universities, the nonprofits tied to them, or nonprofit research organizations. They can file for you in any month.",
    },
    SPONSORSHIP,
    PRIVATE_COMPANY,
];

interface SponsorshipFaqProps {
    title?: string;
    questions?: Question[];
}

export function SponsorshipFaq({ title = "How cap-exempt sponsorship works", questions = LANDING_QUESTIONS }: SponsorshipFaqProps) {
    return (
        <SplitSection title={title}>
            <dl className="flex flex-col gap-6 xl:gap-8">
                {questions.map(({ question, answer }) => (
                    <div key={question}>
                        <dt className="text-lg font-semibold"><UnbrokenTerms>{question}</UnbrokenTerms></dt>
                        <dd className="mt-1.5 text-base text-ink-muted">{typeof answer === "string" ? <UnbrokenTerms>{answer}</UnbrokenTerms> : answer}</dd>
                    </div>
                ))}
            </dl>
        </SplitSection>
    );
}
