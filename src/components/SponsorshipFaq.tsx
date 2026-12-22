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
        <section className="border-t border-[#E8E8E8]">
            <div className="mx-auto grid max-w-7xl gap-x-12 gap-y-6 px-7 py-10 md:px-10 lg:px-[150px] xl:grid-cols-[292px_minmax(0,1fr)] xl:py-[72px]">
                <h2 className="text-[28px] font-bold leading-8 tracking-[-0.025em] text-[#0A0A0A] xl:text-4xl xl:leading-10">
                    How cap-exempt sponsorship works
                </h2>
                <dl className="flex flex-col gap-6 xl:gap-8">
                    {QUESTIONS.map(({ question, answer }) => (
                        <div key={question}>
                            <dt className="text-lg font-semibold leading-6 text-[#0A0A0A] xl:text-[19px]">{question}</dt>
                            <dd className="mt-1.5 text-base leading-[25px] text-gray-600 xl:text-[17px] xl:leading-[27px]">{answer}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
}
