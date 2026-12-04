import { useState, type FormEvent } from "react";
import { useOnChange } from "@/hooks/use-on-change";
import { AlertTriangle, CheckCircle2, Circle, CircleDot, Layers, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ActivityKind, DeliveryStatus, RepeatUnit } from "@/lib/types";
import { format, parseISO } from "date-fns";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useYear } from "@/components/app/active-year-context";
import { DELIVERY_STATUS_LABEL } from "@/lib/deliveries";
import {
  activityFormValid,
  blankActivity,
  normalizeQuarters,
  quarterRanges,
  QUARTERS,
  validateRepeat,
  type ActivityFormValue,
} from "@/lib/workplan";
import { cn } from "@/lib/utils";
import { SELECT_NONE, fromSelect } from "@/lib/select";

const rangeText = (start: string, end: string) =>
  `${format(parseISO(start), "d MMM yyyy")} to ${format(parseISO(end), "d MMM yyyy")}`;

/** Small Q1 to Q4 badges for an activity's planned quarters. */
export function QuarterBadges({ quarters }: { quarters: readonly number[] }) {
  const list = normalizeQuarters(quarters);
  if (!list.length) return null;
  return (
    <span
      className="inline-flex items-center gap-1"
      aria-label={`Planned for ${list.map((q) => `Q${q}`).join(", ")}`}
    >
      {list.map((q) => (
        <span key={q} className="rounded border bg-card px-1.5 py-0.5 text-[11px] font-medium">
          Q{q}
        </span>
      ))}
    </span>
  );
}

/** Multi-select Q1 to Q4 chips, each with its short date range from the active year. */
function QuarterPicker({ value, onChange }: { value: number[]; onChange: (q: number[]) => void }) {
  const { year } = useYear();
  const ranges = new Map((year ? quarterRanges(year) : []).map((r) => [r.quarter, r]));
  const short = (iso: string) => format(parseISO(iso), "d MMM");
  return (
    <div className="space-y-1.5">
      <Label id="quarters-label">Planned quarters</Label>
      <ToggleGroup
        type="multiple"
        variant="outline"
        aria-labelledby="quarters-label"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        value={value.map(String)}
        onValueChange={(v) => onChange(normalizeQuarters(v.map(Number)))}
      >
        {QUARTERS.map((q) => {
          const r = ranges.get(q);
          return (
            <ToggleGroupItem
              key={q}
              value={String(q)}
              disabled={!r && !value.includes(q)}
              aria-label={r ? `Q${q}, ${rangeText(r.start, r.end)}` : `Q${q}`}
              title={r ? `Q${q}: ${rangeText(r.start, r.end)}` : `Q${q}: not in this year`}
              className="h-auto w-full flex-col gap-0 px-2 py-1.5 data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary/90 data-[state=on]:hover:text-primary-foreground disabled:border-dashed"
            >
              <span className="text-sm font-semibold">Q{q}</span>
              <span className="text-xs font-normal opacity-80">
                {r ? `${short(r.start)} – ${short(r.end)}` : "No dates"}
              </span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </div>
  );
}

export function KindChip({ kind }: { kind: ActivityKind }) {
  const I = kind === "site" ? MapPin : Layers;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded border bg-card px-1.5 py-0.5 text-[11px] font-medium">
      <I className="h-3 w-3" aria-hidden />
      {kind === "site" ? "Site" : "General"}
    </span>
  );
}

const STATUS_STYLE: Record<DeliveryStatus, { I: typeof Circle; cls: string }> = {
  planned: { I: Circle, cls: "bg-card" },
  in_progress: { I: CircleDot, cls: "border-warning/40 bg-warning-soft text-warning-foreground" },
  completed: { I: CheckCircle2, cls: "border-primary/30 bg-accent text-accent-foreground" },
};

/** Status of an activity or a delivery, with an optional progress count such as "2 of 5". */
export function DeliveryStatusChip({
  status,
  progress,
}: {
  status: DeliveryStatus;
  progress?: string;
}) {
  const { I, cls } = STATUS_STYLE[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium",
        cls,
      )}
    >
      <I className="h-3 w-3" aria-hidden />
      {DELIVERY_STATUS_LABEL[status]}
      {progress && <span className="font-normal tabular-nums opacity-80">· {progress}</span>}
    </span>
  );
}

export function DuplicateCodeWarning({ className }: { className?: string }) {
  return (
    <span
      title="Another item at this level uses the same code"
      className={cn("inline-flex items-center text-warning-foreground", className)}
    >
      <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
      <span className="sr-only">Another item at this level uses the same code</span>
    </span>
  );
}

export function ConfirmDelete({
  open,
  title,
  description,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Code and title, used for both objectives and outcomes. */
export function CodeTitleDialog({
  open,
  heading,
  description,
  initial,
  onClose,
  onSave,
  pending,
}: {
  open: boolean;
  heading: string;
  description?: string;
  initial?: { code: string; title: string };
  onClose: () => void;
  onSave: (v: { code: string; title: string }) => void;
  pending?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{heading}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {open && (
          <CodeTitleForm
            key={initial?.title ?? "new"}
            initial={initial}
            onSave={onSave}
            pending={pending}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
function CodeTitleForm({
  initial,
  onSave,
  pending,
}: {
  initial?: { code: string; title: string };
  onSave: (v: { code: string; title: string }) => void;
  pending?: boolean;
}) {
  const [code, setCode] = useState(initial?.code ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim()) onSave({ code, title });
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="wp-code">Code (optional)</Label>
        <Input id="wp-code" value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="wp-title">Title</Label>
        <Textarea
          id="wp-title"
          rows={3}
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <DialogFooter>
        <Button type="submit" loading={pending} disabled={!title.trim()}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/** All activity fields. Used by the add dialog and the detail page. */
export function ActivityFields({
  value,
  onChange,
  idPrefix,
}: {
  value: ActivityFormValue;
  onChange: (v: ActivityFormValue) => void;
  idPrefix: string;
}) {
  const set = (patch: Partial<ActivityFormValue>) => onChange({ ...value, ...patch });
  const repeatError = validateRepeat(value.repeatEvery, value.repeatUnit);
  const id = (k: string) => `${idPrefix}-${k}`;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={id("code")}>Code (optional)</Label>
          <Input
            id={id("code")}
            value={value.code}
            onChange={(e) => set({ code: e.target.value })}
          />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label>Kind</Label>
          <Select value={value.kind} onValueChange={(k) => set({ kind: k as ActivityKind })}>
            <SelectTrigger aria-label="Kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="general">General</SelectItem>
              <SelectItem value="site">Site: happens at chosen sites</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor={id("title")}>Title</Label>
        <Textarea
          id={id("title")}
          rows={2}
          value={value.title}
          onChange={(e) => set({ title: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id("output")}>Output</Label>
        <Textarea
          id={id("output")}
          rows={2}
          value={value.output}
          onChange={(e) => set({ output: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id("mov")}>Means of verification</Label>
        <Textarea
          id={id("mov")}
          rows={2}
          value={value.meansOfVerification}
          onChange={(e) => set({ meansOfVerification: e.target.value })}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label htmlFor={id("freq")}>Frequency</Label>
          <Input
            id={id("freq")}
            placeholder="Monthly, Ad hoc, Varied"
            value={value.frequencyLabel}
            onChange={(e) => set({ frequencyLabel: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={id("every")}>Repeats every</Label>
          <Input
            id={id("every")}
            type="number"
            min={1}
            step={1}
            value={value.repeatEvery ?? ""}
            onChange={(e) =>
              set({ repeatEvery: e.target.value === "" ? undefined : Number(e.target.value) })
            }
          />
        </div>
        <div className="space-y-1">
          <Label>Unit</Label>
          <Select
            value={value.repeatUnit ?? SELECT_NONE}
            onValueChange={(u) => set({ repeatUnit: fromSelect(u) as RepeatUnit | undefined })}
          >
            <SelectTrigger aria-label="Repeat unit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_NONE}>No repeat rule</SelectItem>
              <SelectItem value="weeks">Weeks</SelectItem>
              <SelectItem value="months">Months</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {repeatError && <p className="text-sm text-destructive">{repeatError}</p>}
      <QuarterPicker value={value.quarters} onChange={(quarters) => set({ quarters })} />
      <div className="space-y-1">
        <Label htmlFor={id("notes")}>Notes</Label>
        <Textarea
          id={id("notes")}
          rows={2}
          value={value.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />
      </div>
    </div>
  );
}

export function ActivityDialog({
  open,
  heading,
  onClose,
  onSave,
  pending,
}: {
  open: boolean;
  heading: string;
  onClose: () => void;
  onSave: (v: ActivityFormValue) => void;
  pending?: boolean;
}) {
  const [v, setV] = useState<ActivityFormValue>(blankActivity);
  useOnChange(open, (isOpen) => {
    if (isOpen) setV(blankActivity);
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{heading}</DialogTitle>
          <DialogDescription>
            Indicators, responsible people and sites are added on the activity's page.
          </DialogDescription>
        </DialogHeader>
        <ActivityFields value={v} onChange={setV} idPrefix="new-activity" />
        <DialogFooter>
          <Button loading={pending} disabled={!activityFormValid(v)} onClick={() => onSave(v)}>
            Add activity
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
