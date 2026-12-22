import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "./button";
import { Combobox } from "./combobox";
import { Command, CommandInput, CommandItem, CommandList } from "./command";
import { Input } from "./input";
import { Select, SelectTrigger } from "./select";

const classesOf = (markup: string) => markup.match(/class="([^"]*)"/)![1].split(" ");

describe("buttonVariants", () => {
    for (const variant of ["primary", "outline", "text"] as const) {
        for (const size of ["default", "icon"] as const) {
            it(`${variant} ${size} is at least 44px tall with control corners`, () => {
                const classes = buttonVariants({ variant, size }).split(" ");
                expect(classes).toEqual(expect.arrayContaining(["min-h-11", "rounded-control"]));
            });
        }
    }

    it("is primary, ink on white text, unless told otherwise", () => {
        expect(buttonVariants()).toBe(buttonVariants({ variant: "primary", size: "default" }));
        expect(buttonVariants().split(" ")).toEqual(expect.arrayContaining(["bg-ink", "text-white"]));
    });

    it("gives the text style no border or fill", () => {
        const classes = buttonVariants({ variant: "text" }).split(" ");
        expect(classes.filter((name) => /^(border|bg-|hover:bg-)/.test(name))).toEqual([]);
    });

    it("keeps the focus ring and disabled state", () => {
        expect(renderToStaticMarkup(<Button disabled>Apply</Button>)).toContain("disabled=\"\"");
        expect(buttonVariants().split(" ")).toEqual(
            expect.arrayContaining(["focus-visible:ring-2", "disabled:opacity-50", "disabled:pointer-events-none"])
        );
    });
});

describe("cn with the shared names", () => {
    it("keeps a colour and a size together", () => {
        for (const colour of ["text-ink", "text-ink-muted", "text-success"]) {
            expect(cn(colour, "text-sm")).toBe(`${colour} text-sm`);
        }
    });

    it("lets a later colour or corner replace an earlier one", () => {
        expect(cn("text-ink-muted", "text-success")).toBe("text-success");
        expect(cn("rounded-md", "rounded-control")).toBe("rounded-control");
        expect(cn("rounded-control", "rounded-card")).toBe("rounded-card");
        expect(cn("rounded-card", "rounded-full")).toBe("rounded-full");
    });
});

describe("fields", () => {
    const fields = {
        input: () => renderToStaticMarkup(<Input />),
        select: () => renderToStaticMarkup(<Select><SelectTrigger /></Select>),
        combobox: () => renderToStaticMarkup(<Combobox placeholder="Skills" noun="skill" selected={[]} onChange={() => {}} />),
    };

    for (const [name, render] of Object.entries(fields)) {
        it(`${name} is 44px tall with control corners and 16px text on phones`, () => {
            expect(classesOf(render())).toEqual(
                expect.arrayContaining(["min-h-11", "rounded-control", "text-base", "md:text-sm"])
            );
        });
    }
});

describe("the open dropdown", () => {
    const markup = renderToStaticMarkup(
        <Command label="Search skills">
            <CommandInput placeholder="Search skills..." />
            <CommandList><CommandItem>Python</CommandItem></CommandList>
        </Command>
    );

    it("has a search box 44px tall with 16px text on phones", () => {
        const input = markup.match(/<input[^>]*>/)![0];
        expect(classesOf(input)).toEqual(expect.arrayContaining(["min-h-11", "text-base", "md:text-sm"]));
    });

    it("has options 44px tall", () => {
        expect(classesOf(markup.match(/<div[^>]*cmdk-item[^>]*>/)![0])).toContain("min-h-11");
    });
});
