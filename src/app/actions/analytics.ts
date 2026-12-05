"use server";

import { prisma } from "@/lib/prisma";
import { ensureUserExists } from "@/lib/auth";
import { getPktDateKey, getPktStartOfDay } from "@/lib/timezone";

export async function getAnalyticsData() {
  const user = await ensureUserExists();
  
  const todayStart = getPktStartOfDay();
  const thirtyDaysAgo = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);

  const [taskCompletions, habitCompletions, pomodoroSessions] = await Promise.all([
    prisma.task.findMany({
      where: { userId: user.id, status: "COMPLETED", completedAt: { gte: thirtyDaysAgo } }
    }),
    prisma.habitCompletion.findMany({
      where: { habit: { userId: user.id }, completedAt: { gte: thirtyDaysAgo } }
    }),
    prisma.pomodoroSession.findMany({
      where: { userId: user.id, completedAt: { gte: thirtyDaysAgo } }
    })
  ]);

  // Aggregate by PKT day
  const dailyData: Record<string, { tasks: number, habits: number, focusMinutes: number }> = {};

  // Initialize last 30 PKT days with 0
  for (let i = 29; i >= 0; i--) {
    const d = new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000);
    const dateStr = getPktDateKey(d);
    dailyData[dateStr] = { tasks: 0, habits: 0, focusMinutes: 0 };
  }

  taskCompletions.forEach(tc => {
    if (tc.completedAt) {
      const d = getPktDateKey(tc.completedAt);
      if (dailyData[d]) dailyData[d].tasks += 1;
    }
  });

  habitCompletions.forEach(hc => {
    const d = getPktDateKey(hc.completedAt);
    if (dailyData[d]) dailyData[d].habits += 1;
  });

  pomodoroSessions.forEach(ps => {
    const d = getPktDateKey(ps.completedAt);
    if (dailyData[d]) dailyData[d].focusMinutes += ps.duration;
  });

  // Format array for recharts
  const chartData = Object.entries(dailyData).map(([date, data]) => ({
    date: date.substring(5), // MM-DD
    fullDate: date,
    tasks: data.tasks,
    habits: data.habits,
    focusHours: parseFloat((data.focusMinutes / 60).toFixed(1)),
    // Estimate XP earned per day based on historical actions
    // (Tasks = 20, Habits = 10, Focus = 5 per 25 min -> ~12 per hour)
    estimatedXp: (data.tasks * 20) + (data.habits * 10) + Math.round((data.focusMinutes / 60) * 12)
  }));

  return chartData;
}
