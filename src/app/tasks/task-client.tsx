"use client";

import { Clock, Brain, ExternalLink, Lock, CheckCircle2, BookOpen, Loader2 } from "lucide-react";
import { toggleTask } from "@/app/actions/tasks";
import { generateRevisionNote } from "@/app/actions/revision";
import { useState, useTransition } from "react";
import { format } from "date-fns";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Task = {
  id: string;
  title: string;
  category: string;
  status: string;
  dueDate: Date | null;
  url?: string | null;
  quizResult?: { score: number } | null;
};

type CatchupGroup = {
  dayKey: string;
  label: string;
  tasks: Task[];
  firstTaskId: string;
  quizScore: number | null;
  hasCornellNotes: boolean;
  allCompleted: boolean;
};

export function TaskClient({
  tasks,
  todayKey,
  hasTodayCornellNotes = false,
  catchupGroups = [],
}: {
  tasks: Task[];
  todayKey: string;
  hasTodayCornellNotes?: boolean;
  catchupGroups?: CatchupGroup[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [generatingDay, setGeneratingDay] = useState<string | null>(null);
  const [noteStatus, setNoteStatus] = useState<Record<string, { msg?: string; err?: string }>>({});

  const handleToggle = (id: string, status: string) => {
    startTransition(() => {
      toggleTask(id, status);
    });
  };

  const handleGenerateNotesForDay = async (dayKey: string) => {
    setGeneratingDay(dayKey);
    setNoteStatus((prev) => ({ ...prev, [dayKey]: {} }));
    try {
      const res = await generateRevisionNote("daily", dayKey);
      if (res.success) {
        setNoteStatus((prev) => ({
          ...prev,
          [dayKey]: { msg: `Generated ${res.count} ${res.count === 1 ? "note" : "notes"} (+${res.earnedXp} XP)` },
        }));
        router.refresh();
      } else {
        setNoteStatus((prev) => ({
          ...prev,
          [dayKey]: { err: res.error || "Failed to generate notes." },
        }));
      }
    } catch (e: any) {
      setNoteStatus((prev) => ({
        ...prev,
        [dayKey]: { err: e?.message || "Failed to generate notes." },
      }));
    } finally {
      setGeneratingDay(null);
    }
  };

  const completedCount = tasks.filter(t => t.status === "COMPLETED").length;
  const allCompleted = tasks.length > 0 && completedCount === tasks.length;
  const completedQuizTask = tasks.find(t => t.quizResult != null);
  const firstTask = tasks[0];

  const renderTaskRow = (task: Task) => (
    <div key={task.id} className={`flex items-center gap-4 p-4 hover:bg-muted/30 transition-colors group ${isPending ? "opacity-50" : ""}`}>
      <input
        type="checkbox"
        checked={task.status === "COMPLETED"}
        onChange={() => handleToggle(task.id, task.status)}
        disabled={isPending}
        className="w-5 h-5 rounded border-muted-foreground/30 text-primary focus:ring-primary/50 cursor-pointer"
      />
      <div className="flex-1">
        <p className={`font-medium ${task.status === "COMPLETED" ? "text-muted-foreground line-through" : "text-foreground"}`}>
          {task.title}
        </p>
        <div className="flex items-center gap-3 mt-1">
          {task.dueDate && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="w-3 h-3" />
              {format(new Date(task.dueDate), "MMM d, yyyy")}
            </span>
          )}
          <span className="text-[10px] uppercase tracking-wider bg-muted px-2 py-0.5 rounded text-muted-foreground font-medium">
            {task.category}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        {task.url && (
          <a
            href={task.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 rounded-md transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Resource
          </a>
        )}
        <span className={`text-xs font-semibold px-2 py-1.5 rounded-md ${
          task.status === "COMPLETED" ? "bg-green-500/10 text-green-500" : "bg-blue-500/10 text-blue-500"
        }`}>
          {task.status}
        </span>
      </div>
    </div>
  );

  return (
    <div>
      {tasks.length > 0 && (
        <div className="p-4 border-b border-border/40 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-lg mt-0.5 ${allCompleted ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
              {completedQuizTask ? (
                <CheckCircle2 className="w-5 h-5 text-green-500" />
              ) : allCompleted ? (
                <Brain className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Daily Synthesis Quiz (10 Questions)
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {completedQuizTask
                  ? `Completed for today — Score: ${completedQuizTask.quizResult?.score}/10 (+50 XP)`
                  : allCompleted
                  ? "All daily objectives completed. Your combined 10-question daily review quiz is unlocked."
                  : `Check off all of today's tasks (${completedCount}/${tasks.length} completed) to unlock your daily quiz (+50 XP).`}
              </p>
              {noteStatus[todayKey]?.msg && (
                <p className="text-xs text-green-500 font-medium mt-1">{noteStatus[todayKey].msg}</p>
              )}
              {noteStatus[todayKey]?.err && (
                <p className="text-xs text-destructive font-medium mt-1">{noteStatus[todayKey].err}</p>
              )}
            </div>
          </div>

          {allCompleted && firstTask && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!completedQuizTask && (
                <Link
                  href={`/tasks/${firstTask.id}/quiz?day=${todayKey}`}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 rounded-md transition-colors"
                >
                  <Brain className="w-3.5 h-3.5" />
                  Take Daily Quiz (10 Qs)
                </Link>
              )}
              {hasTodayCornellNotes ? (
                <Link
                  href="/learning/revision?tab=cornell"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground border border-border/60 rounded-md transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5 text-purple-400" />
                  View Notes
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => handleGenerateNotesForDay(todayKey)}
                  disabled={generatingDay === todayKey}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground border border-border/60 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {generatingDay === todayKey ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <BookOpen className="w-3.5 h-3.5 text-purple-400" />
                  )}
                  Generate Today&apos;s Notes (+15 XP)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="divide-y divide-border/40">
        {tasks.length === 0 && catchupGroups.length === 0 && (
          <div className="p-8 text-center text-muted-foreground">
            No tasks found. Add a task to get started.
          </div>
        )}

        {tasks.map(renderTaskRow)}
      </div>

      {catchupGroups.map((group) => {
        const doneCount = group.tasks.filter((t) => t.status === "COMPLETED").length;
        const statusInfo = noteStatus[group.dayKey];
        return (
          <div key={group.dayKey} className="border-t border-border/60">
            <div className="p-4 border-b border-border/40 bg-amber-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-lg mt-0.5 ${group.allCompleted ? "bg-amber-500/15 text-amber-400" : "bg-muted text-muted-foreground"}`}>
                  {group.quizScore != null && group.hasCornellNotes ? (
                    <CheckCircle2 className="w-5 h-5 text-green-500" />
                  ) : group.allCompleted ? (
                    <Brain className="w-5 h-5" />
                  ) : (
                    <Lock className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Catch-Up: {group.label} ({doneCount}/{group.tasks.length} completed)
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {!group.allCompleted
                      ? `Finish the remaining task(s) from ${group.label} to unlock its separate 10-question quiz & Cornell notes.`
                      : group.quizScore != null
                      ? `Quiz completed (${group.quizScore}/10).`
                      : `All ${group.label} tasks completed — its 10-question quiz and notes review are unlocked.`}
                  </p>
                  {statusInfo?.msg && (
                    <p className="text-xs text-green-500 font-medium mt-1">{statusInfo.msg}</p>
                  )}
                  {statusInfo?.err && (
                    <p className="text-xs text-destructive font-medium mt-1">{statusInfo.err}</p>
                  )}
                </div>
              </div>

              {group.allCompleted && group.firstTaskId && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {group.quizScore == null ? (
                    <Link
                      href={`/tasks/${group.firstTaskId}/quiz?day=${group.dayKey}`}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500 text-black hover:bg-amber-400 rounded-md transition-colors"
                    >
                      <Brain className="w-3.5 h-3.5" />
                      Take {group.label} Quiz (10 Qs)
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-green-500/10 text-green-500">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Quiz: {group.quizScore}/10
                    </span>
                  )}
                  {group.hasCornellNotes ? (
                    <Link
                      href="/learning/revision?tab=cornell"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground border border-border/60 rounded-md transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-purple-400" />
                      View {group.label} Notes
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleGenerateNotesForDay(group.dayKey)}
                      disabled={generatingDay === group.dayKey}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground border border-border/60 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {generatingDay === group.dayKey ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BookOpen className="w-3.5 h-3.5 text-purple-400" />
                      )}
                      Generate {group.label} Notes (+15 XP)
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="divide-y divide-border/40">
              {group.tasks.map(renderTaskRow)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
