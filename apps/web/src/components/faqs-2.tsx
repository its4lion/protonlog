import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@protonlog/ui/components/accordion";
import { NavLink } from "../lib/api";

const sections = [
  {
    id: "finding-games",
    title: "Finding games",
    description: "Search, reports and compatibility ratings",
    questions: [
      {
        id: "reports",
        question: "How do I find reports for my setup?",
        answer: "Search by game title or Steam App ID, open a game, then narrow reports by device, hardware, Proton build and test date. A recent report with a similar setup can be a useful starting point.",
        href: "/explore",
        label: "Explore games",
      },
      {
        id: "ratings",
        question: "What do the compatibility badges mean?",
        answer: "Community badges summarize published reports. Steam’s native Linux support and Steam Deck status are separate from the community rating.",
        href: "/about#ratings",
        label: "See how ratings work",
      },
    ],
  },
  {
    id: "writing-reports",
    title: "Writing reports",
    description: "Share your experience with a game",
    questions: [
      {
        id: "contribute",
        question: "How do I submit a report?",
        answer: "Sign in with Steam, find a game and choose Submit a report. Select a saved device, describe your setup and answer the questions about your experience. New reports are published immediately.",
        href: "/contribute",
        label: "Submit a report",
      },
      {
        id: "pending-report",
        question: "Why isn’t my report on the game page yet?",
        answer: "New reports appear on the game page and your public profile immediately. Older reports submitted for review may still be awaiting a moderator's decision.",
        href: "/explore",
        label: "Explore games",
      },
      {
        id: "details",
        question: "What makes a useful report?",
        answer: "Include the device and compatibility tool you tested, the date, and what happened in game. If you changed launch options or used a workaround, describe it so others can understand your setup.",
        href: "/settings",
        label: "Manage your devices",
      },
    ],
  },
  {
    id: "troubleshooting",
    title: "Game troubleshooting",
    description: "Proton and game issues",
    questions: [
      {
        id: "game-issues",
        question: "Where should I start if a game doesn’t work?",
        answer: "Look for recent reports from people using a similar device and Proton version. They may describe a workaround or a known issue. Check your system and graphics driver updates, and consult the game’s support resources if the issue continues.",
        href: "/explore",
        label: "Find a game",
      },
      {
        id: "choose-proton",
        question: "How do I try a different Proton version?",
        answer: "In your Steam library, open the game’s Properties, select Compatibility, and enable the option to force a specific compatibility tool. Choose a Proton version and launch the game again. You can disable that option to return to Steam’s default choice.",
        externalHref: "https://github.com/ValveSoftware/Proton",
        label: "Proton documentation",
      },
      {
        id: "proton-log",
        question: "How do I create a Proton log?",
        answer: "In Steam, open the game’s Properties and add PROTON_LOG=1 %command% to its launch options, then run the game. By default, Proton saves steam-<App ID>.log in your home directory. Remove the option when you’re done; a new log may overwrite the previous one.",
        externalHref: "https://github.com/ValveSoftware/Proton#runtime-config-options",
        label: "Valve’s runtime options",
      },
      {
        id: "performance",
        question: "What can I try if a game stutters or runs slowly?",
        answer: "Check recent reports for the same game and similar hardware, and make sure your system and graphics drivers are up to date. Try changing the game’s graphics settings or a different Proton version one step at a time so you can tell what helps.",
        href: "/explore",
        label: "Find community reports",
      },
      {
        id: "controller",
        question: "What if my controller doesn’t work?",
        answer: "Check that Steam recognizes your controller, then review the game’s controller settings and layout in Steam. Game reports may mention layouts or settings that worked for other players.",
        href: "/explore",
        label: "Find community reports",
      },
      {
        id: "proton",
        question: "What is Proton?",
        answer: "Proton is Valve’s compatibility tool for running Windows games on Linux through Steam. Compatibility can vary by game, device and Proton version.",
        externalHref: "https://github.com/ValveSoftware/Proton",
        label: "Read Valve’s Proton documentation",
      },
    ],
  },
  {
    id: "steam-library",
    title: "Steam library",
    description: "Connect your account and troubleshoot access",
    questions: [
      {
        id: "library",
        question: "How do I browse my Steam library?",
        answer: "Sign in with Steam and open Library. Your Steam profile and game details need to be public for ProtonLog to retrieve your owned games.",
        href: "/library",
        label: "Open your library",
      },
      {
        id: "library-troubleshooting",
        question: "Why can’t ProtonLog load my Steam list?",
        answer: "Check that you’re signed in to the right Steam account. In Steam, open your profile, choose Edit Profile, then Privacy Settings and check your profile and game details visibility. Return to Library and try again. A temporary Steam connection problem or the instance’s Steam API configuration can also prevent loading.",
        externalHref: "https://help.steampowered.com/en/faqs/view/588C-C67D-0251-C276",
        label: "Steam privacy settings guide",
      },
    ],
  },
];

export function HelpFaq() {
  return (
    <div className="grid gap-6 pb-8">
      <h1 className="sr-only">Help</h1>
      <div className="grid">
        {sections.map((section) => <section id={section.id} key={section.id} className="-mx-4 min-w-0 scroll-mt-20 border-b border-border px-4 py-5 md:-mx-6 md:px-6">
          <div className="mb-2">
            <h2 className="text-sm font-semibold">{section.title}</h2>
          </div>
          <Accordion className="rounded-none border-0 border-t border-border">
            {section.questions.map((item) => <AccordionItem key={item.id} value={item.id}>
              <AccordionTrigger className="min-h-12 cursor-pointer text-left text-base focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">{item.question}</AccordionTrigger>
              <AccordionContent className="motion-reduce:animate-none">
                <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
                {"externalHref" in item ? <a className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline" href={item.externalHref}>{item.label} ↗</a> : <NavLink className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline" href={item.href}>{item.label} →</NavLink>}
              </AccordionContent>
            </AccordionItem>)}
          </Accordion>
        </section>)}
      </div>
      <div className="text-sm text-muted-foreground">Want to learn more about ProtonLog? <NavLink className="text-foreground underline underline-offset-4" href="/about">About</NavLink></div>
    </div>
  );
}
