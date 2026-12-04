import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import manual from "../../docs/user-manual/README.md?raw";

// The manual in docs/ is the single source; its images are bundled from there too.
const IMAGES = import.meta.glob<string>("../../docs/user-manual/images/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});
const imageUrl = (src: string) =>
  IMAGES[`../../docs/user-manual/${src.replace(/^\.\//, "")}`] ?? src;

const MANUAL_VERSION = /\|\s*Manual version\s*\|\s*([^|\s]+)\s*\|/.exec(manual)?.[1] ?? "";
const PDF_NAME = `Study-Budget-Tracker-User-Manual-v${MANUAL_VERSION}.pdf`;

/** GitHub-style heading ids, so the manual's contents links work here too. */
function slug(children: ReactNode) {
  const text = Array.isArray(children) ? children.join("") : String(children ?? "");
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s/g, "-");
}

// The inline "Contents" list stays for small screens; large screens use the side nav.
const CONTENTS_RE = /^## Contents\n[\s\S]*?\n---\n/m;
const inlineContents = CONTENTS_RE.exec(manual)?.[0] ?? "";
const [manualHead = "", manualRest = ""] = inlineContents
  ? manual.split(inlineContents)
  : [manual, ""];

type TocItem = { id: string; text: string; level: 2 | 3 };

// Side nav entries come from the manual's own ## and ### headings.
const TOC: TocItem[] = manual
  .split("\n")
  .map((line) => /^(#{2,3}) (.+)$/.exec(line))
  .flatMap((m) =>
    m?.[1] && m[2] && m[2] !== "Contents"
      ? [{ id: slug(m[2]), text: m[2], level: m[1].length === 2 ? (2 as const) : (3 as const) }]
      : [],
  );

const components: Components = {
  h2: ({ children }) => (
    <h2 id={slug(children)} className="scroll-mt-20">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 id={slug(children)} className="scroll-mt-20">
      {children}
    </h3>
  ),
  img: ({ src, alt }) => <img src={imageUrl(String(src ?? ""))} alt={alt ?? ""} loading="lazy" />,
  a: ({ href, children }) => (
    <a href={href} {...(href?.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  ),
};

export const Route = createFileRoute("/help")({
  head: () => ({
    meta: [
      { title: "User manual · Project Budget Tracker" },
      { name: "description", content: "How to use the Study Budget Tracker, step by step." },
      { property: "og:title", content: "User manual · Project Budget Tracker" },
      {
        property: "og:description",
        content: "How to use the Study Budget Tracker, step by step.",
      },
    ],
  }),
  component: HelpPage,
});

function SideNav({ items, activeId }: { items: TocItem[]; activeId: string }) {
  const go = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  };
  return (
    <nav
      aria-label="Manual contents"
      className="sticky top-18 hidden max-h-[calc(100vh-6rem)] w-64 shrink-0 self-start overflow-y-auto pr-2 text-sm lg:block print:hidden"
    >
      <p className="mb-2 font-semibold">Contents</p>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id} className={item.level === 3 ? "pl-4" : undefined}>
            <a
              href={`#${item.id}`}
              onClick={(e) => go(e, item.id)}
              aria-current={item.id === activeId ? "location" : undefined}
              className={`block rounded px-2 py-1 hover:bg-muted ${
                item.id === activeId
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function HelpPage() {
  const [activeId, setActiveId] = useState("");

  useEffect(() => {
    const heads = Array.from(
      document.querySelectorAll<HTMLElement>(".manual h2[id], .manual h3[id]"),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((e) => e.isIntersecting);
        if (hit) setActiveId(hit.target.id);
      },
      { rootMargin: "-80px 0px -70% 0px" },
    );
    heads.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur sm:px-6 print:hidden">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/">
            <ArrowLeft className="h-4 w-4" />
            Back to the app
          </Link>
        </Button>
        <span className="ml-auto hidden text-sm text-muted-foreground sm:inline">
          Manual version {MANUAL_VERSION}
        </span>
        <Button size="sm" asChild>
          <a href="/user-manual.pdf" download={PDF_NAME}>
            <Download className="h-4 w-4" />
            Download PDF
          </a>
        </Button>
      </header>
      <main className="mx-auto flex max-w-6xl gap-10 px-4 py-8 sm:px-6">
        <SideNav items={TOC} activeId={activeId} />
        <article className="manual min-w-0 max-w-4xl flex-1">
          <Markdown remarkPlugins={[remarkGfm]} components={components}>
            {manualHead}
          </Markdown>
          {inlineContents && (
            <div className="lg:hidden print:block">
              <Markdown remarkPlugins={[remarkGfm]} components={components}>
                {inlineContents}
              </Markdown>
            </div>
          )}
          <Markdown remarkPlugins={[remarkGfm]} components={components}>
            {manualRest}
          </Markdown>
        </article>
      </main>
    </div>
  );
}
