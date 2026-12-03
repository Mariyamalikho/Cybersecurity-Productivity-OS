import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { ensureUserExists } from "@/lib/auth";
import { getTkrsState } from "@/app/actions/tkrs";
import { TkrsWorkspace } from "@/components/revision/tkrs-workspace";
import { INTERNAL_REVISION_CATEGORIES } from "@/lib/tkrs";
import { formatPktDayKey, getPktDateKey, getPktEndOfDay } from "@/lib/timezone";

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
  const todayKey = getPktDateKey();
  const endOfToday = getPktEndOfDay();
  const sevenDaysAgo = new Date(endOfToday.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [notes, tkrsState, recentDailyTasks] = await Promise.all([
    prisma.revisionNote.findMany({
      where: {
        userId: user.id,
        category: { notIn: [...INTERNAL_REVISION_CATEGORIES] },
      },
      orderBy: { createdAt: "desc" },
    }),
    getTkrsState(),
    prisma.task.findMany({
      where: {
        userId: user.id,
        scope: "DAILY",
        dueDate: { gte: sevenDaysAgo, lte: endOfToday },
      },
      select: { status: true, dueDate: true },
    }),
  ]);

  const noteDayKeys = new Set(notes.map((n) => getPktDateKey(new Date(n.date))));
  const byDay = new Map<string, { total: number; completed: number }>();
  for (const t of recentDailyTasks) {
    if (!t.dueDate) continue;
    const dk = getPktDateKey(new Date(t.dueDate));
    if (dk >= todayKey) continue;
    const cur = byDay.get(dk) || { total: 0, completed: 0 };
    cur.total += 1;
    if (t.status === "COMPLETED") cur.completed += 1;
    byDay.set(dk, cur);
  }

  const pendingDailyNotes = Array.from(byDay.entries())
    .filter(([dk, counts]) => counts.total > 0 && counts.completed === counts.total && !noteDayKeys.has(dk))
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dayKey, counts]) => ({
      dayKey,
      label: formatPktDayKey(dayKey),
      taskCount: counts.total,
    }));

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
            pendingDailyNotes={pendingDailyNotes}
          />
        </div>
      </div>
    </div>
  );
}
