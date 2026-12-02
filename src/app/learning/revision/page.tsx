import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { ensureUserExists } from "@/lib/auth";
import { getTkrsState } from "@/app/actions/tkrs";
import { TkrsWorkspace } from "@/components/revision/tkrs-workspace";
import { getPktDateKey } from "@/lib/timezone";
import { INTERNAL_REVISION_CATEGORIES } from "@/lib/tkrs";

export const maxDuration = 60; // Allow AI generation to run up to 60s

export const metadata: Metadata = {
  title: "Technical Knowledge Retention System (TKRS) & Cornell Revisions",
  description:
    "Long-term technical knowledge retention system featuring R0–R7 spaced repetition, 8-mode active recall testing, 5-stage programming lab, and AI Cornell revision notes.",
  alternates: { canonical: "/learning/revision" },
};

export default async function RevisionPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const user = await ensureUserExists();
  const isYesterdayCatchupDay = getPktDateKey() === "2026-12-02";

  const [notes, tkrsState] = await Promise.all([
    prisma.revisionNote.findMany({
      where: {
        userId: user.id,
        category: { notIn: [...INTERNAL_REVISION_CATEGORIES] },
      },
      orderBy: { createdAt: "desc" },
    }),
    getTkrsState(),
  ]);

  return (
    <div className="flex flex-col h-full w-full bg-background/50">
      <header className="h-16 flex items-center px-4 sm:px-6 lg:px-8 border-b border-border/40 bg-card/30 backdrop-blur-md sticky top-0 z-20 shrink-0">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-muted-foreground font-medium">
          <span className="text-foreground">Learning</span>
          <span aria-hidden="true">/</span>
          <span className="text-foreground/90 font-semibold">Revisions (TKRS)</span>
        </nav>
      </header>

      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8 min-h-[0px]">
        <div className="max-w-6xl mx-auto space-y-8">
          <div>
            <h1 className="text-3xl font-heading font-bold mb-2">
              Technical Knowledge Retention &amp; Cornell Revisions
            </h1>
            <p className="text-muted-foreground">
              Combat the forgetting curve with adaptive R0–R7 spaced repetition, active recall testing, technical knowledge cards, 5-stage programming retention, mistake tracking, and Cornell notes.
            </p>
          </div>

          <TkrsWorkspace
            tkrsState={tkrsState}
            initialCornellNotes={notes}
            initialTab={tab}
            isYesterdayCatchupDay={isYesterdayCatchupDay}
          />
        </div>
      </div>
    </div>
  );
}
