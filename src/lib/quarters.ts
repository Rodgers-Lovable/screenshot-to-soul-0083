// Pure dashboard rules for the quarter cards. No React, no clock: today is passed in.
import { daysBetween, eventFigures } from "@/lib/calc";
import {
  effectiveDate,
  isOffPlan,
  normalizeQuarters,
  quarterOf,
  quarterRanges,
  type Quarter,
  type QuarterRange,
} from "@/lib/workplan";
import type { Activity, BudgetEvent, BudgetLine, BudgetPeriod, Delivery } from "@/lib/types";

export type QuarterState = "current" | "ended" | "upcoming";

export interface QuarterCounts {
  /** Activities tagged with the quarter. */
  planned: number;
  done: number;
  ongoing: number;
  notStarted: number;
}

export interface QuarterSummary {
  quarter: Quarter;
  range: QuarterRange;
  state: QuarterState;
  /** Days from today to the end of the quarter, only while it is current. */
  daysLeft?: number;
  counts: QuarterCounts;
  spending: { actualCents: number; plannedCents: number };
  attention: {
    behind: { activityId: string; quarters: Quarter[] }[];
    offPlan: { activityId: string; quarters: Quarter[] }[];
    nextQuarter?: Quarter;
    nextNotReady: string[];
    noQuarters: number;
    unscheduled: { count: number; plannedCents: number };
  };
}

export interface QuarterInput {
  year: Pick<BudgetPeriod, "startDate" | "endDate">;
  today: string;
  activities: Pick<Activity, "id" | "quarters">[];
  deliveries: Pick<Delivery, "activityId" | "status" | "plannedDate" | "actualDate">[];
  lines: Pick<BudgetLine, "id" | "quantity" | "unitCostCents" | "duration">[];
  events: BudgetEvent[];
}

/**
 * The quarter to show. Today's quarter when today is in the year. Otherwise the last
 * quarter when the year has ended, or Q1 when it has not started.
 */
export function shownQuarter(
  year: QuarterInput["year"],
  today: string,
): { range: QuarterRange; state: QuarterState } | undefined {
  const ranges = quarterRanges(year);
  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  if (!first || !last) return undefined;
  if (today < first.start) return { range: first, state: "upcoming" };
  if (today > last.end) return { range: last, state: "ended" };
  const range = ranges.find((r) => r.start <= today && today <= r.end) ?? last;
  return { range, state: "current" };
}

/**
 * Activity status in a quarter, for an activity tagged with it.
 * Done: a round completed with an actual date in the quarter, and no round whose own
 * date (actual, else planned) is in the quarter still open, and none in progress.
 * Ongoing: any round in progress, or some completed in the quarter but not all.
 * Not started: the rest, including activities with no rounds.
 */
export function quarterActivityStatus(
  rounds: QuarterInput["deliveries"],
  range: QuarterRange,
  year: QuarterInput["year"],
): "done" | "ongoing" | "notStarted" {
  const inQ = (d: string | undefined | null) => quarterOf(d, year) === range.quarter;
  const completed = rounds.filter((r) => r.status === "completed" && inQ(r.actualDate)).length;
  const inProgress = rounds.some((r) => r.status === "in_progress");
  const open = rounds.some(
    (r) => r.status !== "completed" && inQ(effectiveDate(r.actualDate, r.plannedDate)),
  );
  if (completed > 0 && !open && !inProgress) return "done";
  if (inProgress || completed > 0) return "ongoing";
  return "notStarted";
}

export function quarterSummary(input: QuarterInput): QuarterSummary | undefined {
  const { year, today, activities, deliveries, lines, events } = input;
  const shown = shownQuarter(year, today);
  if (!shown) return undefined;
  const { range, state } = shown;
  const ranges = quarterRanges(year);
  const q = range.quarter;
  const inQ = (d: string | undefined | null) => quarterOf(d, year) === q;

  const rounds = new Map<string, QuarterInput["deliveries"]>();
  for (const d of deliveries) rounds.set(d.activityId, [...(rounds.get(d.activityId) ?? []), d]);
  const roundsOf = (id: string) => rounds.get(id) ?? [];
  const tagged = (a: Pick<Activity, "quarters">) => normalizeQuarters(a.quarters);

  const counts: QuarterCounts = { planned: 0, done: 0, ongoing: 0, notStarted: 0 };
  for (const a of activities) {
    if (!tagged(a).includes(q)) continue;
    counts.planned++;
    counts[quarterActivityStatus(roundsOf(a.id), range, year)]++;
  }

  const lineById = new Map(lines.map((l) => [l.id, l]));
  let actualCents = 0;
  let plannedCents = 0;
  let unscheduledCount = 0;
  let unscheduledCents = 0;
  for (const e of events) {
    const line = lineById.get(e.lineId);
    if (!line || e.status === "cancelled") continue;
    const f = eventFigures(line as BudgetLine, e);
    if (e.status === "done" && inQ(e.actualDate)) actualCents += f.actual;
    if (inQ(e.plannedDate)) plannedCents += f.planned;
    if (!e.plannedDate && !e.actualDate) {
      unscheduledCount++;
      unscheduledCents += f.planned;
    }
  }

  const behind: QuarterSummary["attention"]["behind"] = [];
  const offPlan: QuarterSummary["attention"]["offPlan"] = [];
  for (const a of activities) {
    const own = roundsOf(a.id);
    const missed = tagged(a).filter(
      (n) =>
        (ranges.find((r) => r.quarter === n)?.end ?? today) < today &&
        !own.some((r) => r.status === "completed" && quarterOf(r.actualDate, year) === n),
    );
    if (missed.length) behind.push({ activityId: a.id, quarters: missed });
    const off = new Set<Quarter>();
    for (const r of own) {
      if (r.status !== "completed" || !isOffPlan(a.quarters, r.actualDate, year)) continue;
      const n = quarterOf(r.actualDate, year);
      if (n) off.add(n);
    }
    if (off.size) offPlan.push({ activityId: a.id, quarters: [...off].sort() });
  }

  const nextQuarter = ranges.find((r) => r.quarter === q + 1)?.quarter;
  const nextNotReady = nextQuarter
    ? activities
        .filter(
          (a) =>
            tagged(a).includes(nextQuarter) &&
            !roundsOf(a.id).some(
              (r) => quarterOf(effectiveDate(r.actualDate, r.plannedDate), year) === nextQuarter,
            ),
        )
        .map((a) => a.id)
    : [];

  return {
    quarter: q,
    range,
    state,
    daysLeft: state === "current" ? daysBetween(today, range.end) : undefined,
    counts,
    spending: { actualCents, plannedCents },
    attention: {
      behind,
      offPlan,
      nextQuarter,
      nextNotReady,
      noQuarters: activities.filter((a) => !tagged(a).length).length,
      unscheduled: { count: unscheduledCount, plannedCents: unscheduledCents },
    },
  };
}
