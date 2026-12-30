// Is a menu section or poster on right now? The same rules as on_schedule() and the banners_read
// policy in supabase/migrations/0009_admin_tools.sql. Days and hours are in the park's time zone.

import type { Schedule } from "./types";

const fmt = new Map<string, Intl.DateTimeFormat>();
function local(at: Date, tz: string): { dow: number; minutes: number } {
  if (!fmt.has(tz)) fmt.set(tz, new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }));
  const parts = fmt.get(tz)!.formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return {
    dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")),
    minutes: (Number(get("hour")) % 24) * 60 + Number(get("minute")),
  };
}

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};

export function onSchedule(s: Schedule, at: Date, tz: string): boolean {
  if (s.starts_at && at < new Date(s.starts_at)) return false;
  if (s.ends_at && at >= new Date(s.ends_at)) return false;
  if (!s.days && !s.from_time) return true;
  const { dow, minutes } = local(at, tz);
  const day = (d: number) => !s.days || s.days.includes(d);
  if (!s.from_time || !s.to_time) return day(dow);
  const from = toMin(s.from_time);
  const to = toMin(s.to_time);
  if (from < to) return day(dow) && minutes >= from && minutes < to;
  // past midnight: the early part belongs to the day the evening started on
  return (day(dow) && minutes >= from) || (day((dow + 6) % 7) && minutes < to);
}

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Monday first, the way people read a week. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];

const clock = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};
const date = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function dayText(days: number[]): string {
  const at = WEEK.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  const run = at.length > 2 && at[at.length - 1] - at[0] === at.length - 1;
  return run ? `${DAY_NAMES[WEEK[at[0]]]}–${DAY_NAMES[WEEK[at[at.length - 1]]]}` : at.map((i) => DAY_NAMES[WEEK[i]]).join(", ");
}

/** "Mon–Fri, 11 AM–3 PM". Null when there is no schedule (always on). */
export function scheduleLabel(s: Schedule): string | null {
  const parts: string[] = [];
  if (s.days) parts.push(dayText(s.days));
  if (s.from_time && s.to_time) parts.push(`${clock(s.from_time)}–${clock(s.to_time)}`);
  if (s.starts_at) parts.push(`from ${date(s.starts_at)}`);
  if (s.ends_at) parts.push(`until ${date(s.ends_at)}`);
  return parts.length ? parts.join(", ") : null;
}
