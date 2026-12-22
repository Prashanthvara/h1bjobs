import { Container } from "@/components/Container";
import { UnbrokenTerms } from "@/components/UnbrokenTerms";

const QUESTIONS = [
    {
        question: "Why is there no lottery?",
        answer: "The yearly H-1B cap doesn't apply to universities, the nonprofits tied to them, or nonprofit research organizations. They can file for you in any month.",
    },
    {
        question: "Does every job here come with sponsorship?",
        answer: "No. Every employer here has sponsored H-1Bs before, and we take out jobs that say they won't. The final decision is theirs, so ask early.",
    },
    {
        question: "Can I move to a private company later?",
        answer: "Usually only by going through the lottery at that point, unless you've already been counted against the cap.",
    },
];

export function SponsorshipFaq() {
    return (
        <section className="border-t">
            <Container className="grid gap-x-12 gap-y-6 py-10 xl:grid-cols-[292px_minmax(0,1fr)] xl:py-18">
                <h2 className="text-2xl font-bold tracking-tight xl:text-4xl">
                    <UnbrokenTerms>How cap-exempt sponsorship works</UnbrokenTerms>
                </h2>
                <dl className="flex flex-col gap-6 xl:gap-8">
                    {QUESTIONS.map(({ question, answer }) => (
                        <div key={question}>
                            <dt className="text-lg font-semibold">{question}</dt>
                            <dd className="mt-1.5 text-base text-ink-muted"><UnbrokenTerms>{answer}</UnbrokenTerms></dd>
                        </div>
                    ))}
                </dl>
            </Container>
        </section>
    );
}
