"use client";

import { useState } from "react";
import useSWRInfinite from "swr/infinite";
import { backend } from "@/lib/backend";
import { dayAndTime, friendlyError, money } from "@/lib/format";
import { DAY_NAMES } from "@/lib/schedule";
import type { ActivityEntry } from "@/lib/types";
import { Button, Chip, Notice, Spinner } from "./ui";

const filters: [string, string[] | null][] = [
  ["Everything", null],
  ["Menus and prices", ["menu_items", "menu_categories", "menu_option_groups", "menu_options"]],
  ["Coupons", ["coupons"]],
  ["Posters", ["banners"]],
  ["Trucks and logins", ["stalls", "stall_login", "stall_staff"]],
  ["Customers", ["customer_blocks"]],
  ["Settings", ["park_settings"]],
];

const nouns: Record<string, string> = {
  menu_items: "dish",
  menu_categories: "menu section",
  menu_option_groups: "choice",
  menu_options: "choice option",
  stalls: "truck",
  banners: "poster",
  coupons: "coupon",
};

function headline(e: ActivityEntry): string {
  if (e.entity === "park_settings") return "Changed the park settings";
  if (e.entity === "stall_login") return `Set the login for ${e.label}`;
  if (e.entity === "stall_staff") return `${e.action === "deleted" ? "Removed" : "Gave"} truck access: ${e.label ?? "an account"}`;
  if (e.entity === "customer_blocks") return e.action === "changed" ? `Edited the block on ${e.label ?? "a customer"}` : `${e.action === "deleted" ? "Unblocked" : "Blocked"} ${e.label ?? "a customer"}`;
  const verb = { added: "Added", changed: "Changed", deleted: "Deleted" }[e.action];
  return `${verb} ${nouns[e.entity] ?? e.entity} ${e.label ?? ""}`.trim();
}

const fieldNames: Record<string, string> = {
  price_cents: "Price",
  service_fee_cents: "Service fee",
  min_order_cents: "Minimum order",
  max_discount_cents: "Most it can take off",
  tax_percent: "Sales tax (%)",
  image_url: "Photo",
  logo_url: "Logo",
  cover_url: "Cover photo",
  is_active: "Active",
  is_featured: "Shown first",
  show_in_app: "Listed under Offers",
  from_time: "From",
  to_time: "To",
  starts_at: "Starts",
  ends_at: "Ends",
  stall_id: "Truck",
  menu_item_id: "Linked dish",
  category_id: "Menu section",
  hours_text: "Opening hours",
  avg_prep_mins: "Prep time (min)",
};
const fieldName = (k: string) => fieldNames[k] ?? (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, " ");

function show(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "empty";
  if (typeof v === "boolean") return v ? "on" : "off";
  if (key.endsWith("_cents") && typeof v === "number") return money(v);
  if (key === "days" && Array.isArray(v)) return v.map((d) => DAY_NAMES[Number(d)]).join(", ");
  if (key.endsWith("_at") && typeof v === "string") return dayAndTime(v);
  if (key.endsWith("_time") && typeof v === "string") return v.slice(0, 5);
  const text = Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

function Changes({ entry }: { entry: ActivityEntry }) {
  const list = Object.entries(entry.changes);
  if (!list.length) return null;
  return (
    <ul className="mt-1.5 space-y-0.5 text-label text-ink-700">
      {list.map(([k, c]) => (
        <li key={k} className="break-words">
          {/_url$/.test(k) ? (
            `${fieldName(k)} ${c.to ? "replaced" : "removed"}`
          ) : (
            <>
              {fieldName(k)}:{" "}
              {entry.action === "changed" && (
                <>
                  <span className="text-ink-500">{show(k, c.from)}</span> <span aria-label="to">→</span>{" "}
                </>
              )}
              <strong className="font-bold text-ink-900">{show(k, entry.action === "deleted" ? c.from : c.to)}</strong>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function ActivityTab() {
  const [pick, setPick] = useState(0);
  const entities = filters[pick][1];
  const { data, error, size, setSize, isValidating } = useSWRInfinite(
    (i, prev: ActivityEntry[] | null) => (prev && prev.length < 100 ? null : (["activity", pick, i ? (prev?.at(-1)?.id ?? null) : null] as const)),
    ([, , before]) => backend().listActivity(entities, before),
  );
  const entries = data?.flat() ?? [];
  const more = (data?.at(-1)?.length ?? 0) >= 100;

  return (
    <>
      <p className="max-w-prose text-ink-700">Who changed a price, dish, coupon, poster, truck, login or setting, and when. Sold-out, open/closed and pause switches are not listed. Entries can&apos;t be edited.</p>
      <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Show">
        {filters.map(([label], i) => (
          <Chip key={label} selected={pick === i} onClick={() => setPick(i)}>
            {label}
          </Chip>
        ))}
      </div>
      {error ? (
        <Notice tone="error" className="mt-5">
          {friendlyError(error)}
        </Notice>
      ) : !data ? (
        <Spinner />
      ) : entries.length === 0 ? (
        <p className="mt-8 text-ink-500">Nothing here yet. Changes show up as soon as someone saves one.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {entries.map((e) => (
            <li key={e.id} className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[11rem_1fr]">
              <p className="text-small text-ink-500">
                <span className="block tabular-nums">{dayAndTime(e.at)}</span>
                <span className="block break-all">{e.actor}</span>
              </p>
              <div className="min-w-0">
                <p className="font-bold">{headline(e)}</p>
                <Changes entry={e} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {more && !error && (
        <Button variant="outline" className="mt-5" onClick={() => void setSize(size + 1)} disabled={isValidating}>
          Show older
        </Button>
      )}
    </>
  );
}
