import type { Metadata } from "next";
import { Card, CardContent } from "@/components/ui/card";
import { getTasks } from "@/app/actions/tasks";
import { TaskClient } from "./task-client";
import { TaskDialog } from "@/app/calendar/task-dialog";
import { prisma } from "@/lib/prisma";
import { ensureUserExists } from "@/lib/auth";
import { formatPktDayKey, getPktDateKey, getPktEndOfDay, isSamePktDay } from "@/lib/timezone";
import { INTERNAL_REVISION_CATEGORIES } from "@/lib/tkrs";

export const maxDuration = 60;

export const metadata: Metadata = {
  title: "Daily Tasks & Objectives — Action Tracker",
  description:
    "Track and execute daily cybersecurity and programming learning objectives with automated quiz verification and XP rewards.",
  alternates: { canonical: "/tasks" },
};

export default async function TasksPage() {
  const user = await ensureUserExists();
  const [allTasks, cornellNotes] = await Promise.all([
    getTasks(),
    prisma.revisionNote.findMany({
      where: {
        userId: user.id,
        category: { notIn: [...INTERNAL_REVISION_CATEGORIES] },
      },
      select: { date: true },
    }),
  ]);

  const endOfToday = getPktEndOfDay();
  const todayKey = getPktDateKey();
  const cornellDayKeys = new Set(cornellNotes.map((n) => getPktDateKey(new Date(n.date))));

  // Today's tasks: DAILY tasks due today, plus unscheduled tasks due today/pending or completed today
  const tasks = allTasks.filter((t) => {
    if (t.scope !== "DAILY") return false;
    if (!t.dueDate) {
      const completedToday =
        t.status === "COMPLETED" && t.completedAt && isSamePktDay(new Date(t.completedAt), new Date());
      return t.status === "PENDING" || Boolean(completedToday);
    }
    return getPktDateKey(new Date(t.dueDate)) === todayKey;
  });

  // Group past-due DAILY tasks by their scheduled PKT due date so missed days unlock their own quiz & notes once finished
  const pastByDay = new Map<string, typeof allTasks>();
  for (const t of allTasks) {
    if (t.scope !== "DAILY" || !t.dueDate) continue;
    const due = new Date(t.dueDate);
    if (due > endOfToday) continue;
    const dayKey = getPktDateKey(due);
    if (dayKey >= todayKey) continue;
    const bucket = pastByDay.get(dayKey) || [];
    bucket.push(t);
    pastByDay.set(dayKey, bucket);
  }

  const catchupGroups = Array.from(pastByDay.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dayKey, dayTasks]) => {
      const hasPending = dayTasks.some((t) => t.status === "PENDING");
      const hasCompletedToday = dayTasks.some(
        (t) =>
          t.status === "COMPLETED" &&
          t.completedAt &&
          isSamePktDay(new Date(t.completedAt), new Date())
      );
      const quizTask = dayTasks.find((t) => t.quizResult != null);
      const hasCornellNotes = cornellDayKeys.has(dayKey);
      const allCompleted = dayTasks.length > 0 && dayTasks.every((t) => t.status === "COMPLETED");
      return {
        dayKey,
        label: formatPktDayKey(dayKey),
        tasks: dayTasks,
        firstTaskId: dayTasks[0]?.id || "",
        quizScore: quizTask?.quizResult?.score ?? null,
        hasCornellNotes,
        allCompleted,
        shouldShow: hasPending || hasCompletedToday || (allCompleted && (!quizTask || !hasCornellNotes)),
      };
    })
    .filter((g) => g.shouldShow);

  return (
    <div className="flex flex-col h-full w-full bg-background/50">
      <header className="h-16 flex items-center justify-between px-4 sm:px-6 lg:px-8 border-b border-border/40 bg-card/30 backdrop-blur-md sticky top-0 z-20 shrink-0">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-muted-foreground font-medium">
          <span className="text-foreground">Cyber Journey</span>
          <span aria-hidden="true">/</span>
          <span className="text-foreground/90 font-semibold">Today's Tasks</span>
        </nav>
        <TaskDialog />
      </header>

      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 lg:p-8 min-h-[0px]">
        <div className="max-w-4xl mx-auto space-y-8">
          <div>
            <h1 className="text-3xl font-heading font-bold tracking-tight mb-2">Today's Tasks</h1>
            <p className="text-muted-foreground">Prioritize and execute your daily objectives.</p>
          </div>

          <Card className="border-border/40 bg-card/50">
            <CardContent className="p-0">
              <TaskClient
                tasks={tasks}
                todayKey={todayKey}
                hasTodayCornellNotes={cornellDayKeys.has(todayKey)}
                catchupGroups={catchupGroups}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
