"use client";

// Days, hours and dates for a menu section or a poster.
import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { DAY_NAMES, onSchedule, scheduleLabel, WEEK } from "@/lib/schedule";
import type { Schedule } from "@/lib/types";
import { Text } from "./admin-kit";
import { Button, Chip, cn } from "./ui";

/** "2026-11-20T18:00" for a datetime-local input, in the browser's time zone. */
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export function ScheduleForm({ value, withDates = false, what, onSave, onClose }: { value: Schedule; withDates?: boolean; what: string; onSave: (s: Schedule) => Promise<boolean>; onClose: () => void }) {
  const [days, setDays] = useState<number[]>(value.days ?? []);
  const [from, setFrom] = useState(value.from_time ?? "");
  const [to, setTo] = useState(value.to_time ?? "");
  const [starts, setStarts] = useState(toLocalInput(value.starts_at));
  const [ends, setEnds] = useState(toLocalInput(value.ends_at));
  const [touched, setTouched] = useState(false);

  const timesError = Boolean(from) !== Boolean(to) ? "Set both times, or leave both empty." : from && from === to ? "The two times must be different." : null;
  const datesError = starts && ends && new Date(ends) <= new Date(starts) ? "The end must be after the start." : null;
  const next: Schedule = {
    // Every day picked is the same as no day limit.
    days: days.length === 0 || days.length === 7 ? null : [...days].sort((a, b) => a - b),
    from_time: from || null,
    to_time: to || null,
    ...(withDates ? { starts_at: fromLocalInput(starts), ends_at: fromLocalInput(ends) } : {}),
  };

  const save = async (s: Schedule) => {
    setTouched(true);
    if (s === next && (timesError || datesError)) return;
    if (await onSave(s)) onClose();
  };

  return (
    <div className="rounded-lg border border-night-900 bg-surface-1 p-4">
      <p className="text-label font-bold">When {what} is on</p>
      <p className="mt-0.5 text-small text-ink-500">Leave everything empty to keep it on all the time. Hours are the park&apos;s local time.</p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Days">
        {WEEK.map((d) => (
          <Chip key={d} selected={days.includes(d)} onClick={() => setDays((all) => (all.includes(d) ? all.filter((x) => x !== d) : [...all, d]))}>
            {DAY_NAMES[d]}
          </Chip>
        ))}
      </div>
      <p className="mt-1.5 text-small text-ink-500">{days.length === 0 ? "No days picked: every day." : null}</p>
      <div className="mt-3 grid max-w-md grid-cols-2 gap-4">
        <Text label="From" type="time" value={from} onChange={setFrom} error={touched ? timesError : null} />
        <Text label="To" type="time" value={to} onChange={setTo} hint={from && to && to < from ? "Ends the next day." : undefined} />
      </div>
      {withDates && (
        <div className="mt-4 grid max-w-xl gap-4 sm:grid-cols-2">
          <Text label="First shown (optional)" type="datetime-local" value={starts} onChange={setStarts} />
          <Text label="Last shown (optional)" type="datetime-local" value={ends} onChange={setEnds} error={touched ? datesError : null} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => void save(next)}>Save schedule</Button>
        {scheduleLabel(value) && (
          <Button variant="outline" onClick={() => void save({ days: null, from_time: null, to_time: null, ...(withDates ? { starts_at: null, ends_at: null } : {}) })}>
            Always on
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** "Mon–Fri, 11 AM–3 PM · on now". Nothing when there is no schedule. */
export function ScheduleTag({ value, tz, className }: { value: Schedule; tz: string; className?: string }) {
  const label = scheduleLabel(value);
  if (!label) return null;
  const on = onSchedule(value, new Date(), tz);
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption font-bold", on ? "bg-leaf-50 text-leaf-700" : "bg-surface-2 text-ink-700", className)}>
      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
      {label} · {on ? "on now" : "off now"}
    </span>
  );
}
