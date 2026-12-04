import { Link } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useBudgetData } from "@/data/hooks";
import { activityLabel } from "@/lib/budget-tree";
import { Money } from "@/components/app/currency";
import type { QuarterSummary } from "@/lib/quarters";

const day = (iso: string) => format(parseISO(iso), "d MMM");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const qs = (list: number[]) => list.map((n) => `Q${n}`).join(", ");
const MAX_ROWS = 5;

function header(s: QuarterSummary) {
  const dates = `${day(s.range.start)} – ${day(s.range.end)}`;
  if (s.state === "ended") return `Q${s.quarter} · ended · ${dates}`;
  if (s.state === "upcoming") return `Q${s.quarter} · starts ${day(s.range.start)} · ${dates}`;
  const left = s.daysLeft ?? 0;
  return `Q${s.quarter} · ${dates} · ${plural(left, "day")} left`;
}

export function ThisQuarterCard({ s }: { s: QuarterSummary }) {
  const { counts, spending, quarter } = s;
  const pctDone = counts.planned ? (counts.done / counts.planned) * 100 : 0;
  return (
    <Card data-tour="dash-quarter">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base">This quarter</CardTitle>
        <p className="text-sm text-muted-foreground">{header(s)}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {counts.planned ? (
          <div className="space-y-2">
            <p className="text-sm">
              {counts.done} of {counts.planned} planned{" "}
              {counts.planned === 1 ? "activity" : "activities"} done
            </p>
            <div
              className="h-2 rounded-full bg-muted"
              role="progressbar"
              aria-label="Activities done this quarter"
              aria-valuenow={Math.round(pctDone)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-2 rounded-full bg-primary" style={{ width: `${pctDone}%` }} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Count label="Done" n={counts.done} search={{ quarter, status: "completed" }} />
              <Count
                label="Ongoing"
                n={counts.ongoing}
                search={{ quarter, status: "in_progress" }}
              />
              <Count
                label="Not started"
                n={counts.notStarted}
                search={{ quarter, status: "planned" }}
              />
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No activities are planned for this quarter.{" "}
            <Link to="/activities" search={{ quarter }} className="text-primary hover:underline">
              Open activities
            </Link>
          </p>
        )}
        <div className="border-t pt-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Spending
            </p>
            <Link
              to="/spending"
              search={{ quarter }}
              className="text-sm text-primary hover:underline"
            >
              View spending
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Spent</p>
              <Money cents={spending.actualCents} className="!items-start" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Planned</p>
              <Money cents={spending.plannedCents} className="!items-start" />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Count({
  label,
  n,
  search,
}: {
  label: string;
  n: number;
  search: { quarter: 1 | 2 | 3 | 4; status: "planned" | "in_progress" | "completed" };
}) {
  return (
    <Link to="/activities" search={search} className="rounded-md bg-muted/50 p-2 hover:bg-muted">
      <span className="block text-lg font-semibold tabular-nums">{n}</span>
      <span className="block text-xs text-muted-foreground">{label}</span>
    </Link>
  );
}

export function NeedsAttentionCard({ s }: { s: QuarterSummary }) {
  const d = useBudgetData();
  const { attention: a } = s;
  const byId = new Map(d.activities.map((x) => [x.id, x]));
  const name = (id: string) => {
    const act = byId.get(id);
    return act ? activityLabel(act) : "Activity";
  };
  const gaps = a.noQuarters > 0 || a.unscheduled.count > 0;
  const empty = !a.behind.length && !a.offPlan.length && !a.nextNotReady.length && !gaps;

  return (
    <Card data-tour="dash-attention">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Needs attention</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {empty && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            All on plan. Nothing needs attention.
          </p>
        )}
        <Group
          title="Behind plan"
          hint="Planned quarter ended with no round done in it"
          items={a.behind.map((x) => ({
            id: x.activityId,
            text: name(x.activityId),
            meta: qs(x.quarters),
          }))}
        />
        <Group
          title="Off plan"
          hint="Done in a quarter the activity is not planned for"
          items={a.offPlan.map((x) => ({
            id: x.activityId,
            text: name(x.activityId),
            meta: qs(x.quarters),
          }))}
        />
        {a.nextQuarter && (
          <Group
            title={`Q${a.nextQuarter} not ready`}
            hint={`Planned for Q${a.nextQuarter} with no round dated in it`}
            items={a.nextNotReady.map((id) => ({ id, text: name(id) }))}
          />
        )}
        {gaps && (
          <div className="space-y-1">
            <p className="text-sm font-medium">Data gaps</p>
            {a.noQuarters > 0 && (
              <p className="px-2 text-sm text-muted-foreground">
                {a.noQuarters} {a.noQuarters === 1 ? "activity" : "activities"} with no quarter
                planned
              </p>
            )}
            {a.unscheduled.count > 0 && (
              <p className="flex flex-wrap items-center gap-x-2 px-2 text-sm text-muted-foreground">
                <Link
                  to="/spending"
                  search={{ flag: "no-date" }}
                  className="text-primary hover:underline"
                >
                  {plural(a.unscheduled.count, "spending record")} with no date
                </Link>
                <Money cents={a.unscheduled.plannedCents} className="!items-start" />
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Group({
  title,
  hint,
  items,
}: {
  title: string;
  hint: string;
  items: { id: string; text: string; meta?: string }[];
}) {
  if (!items.length) return null;
  return (
    <div className="space-y-0.5">
      <p className="flex items-center gap-2 text-sm font-medium">
        {title}
        <Badge variant="secondary">{items.length}</Badge>
      </p>
      <p className="px-2 text-xs text-muted-foreground">{hint}</p>
      {items.slice(0, MAX_ROWS).map((x) => (
        <Link
          key={x.id}
          to="/activities/$id"
          params={{ id: x.id }}
          className="flex items-center gap-2 rounded px-2 py-2 hover:bg-muted"
        >
          <span className="min-w-0 flex-1 truncate text-sm">{x.text}</span>
          {x.meta && <span className="text-xs tabular-nums text-muted-foreground">{x.meta}</span>}
        </Link>
      ))}
      {items.length > MAX_ROWS && (
        <p className="px-2 text-xs text-muted-foreground">+{items.length - MAX_ROWS} more</p>
      )}
    </div>
  );
}
