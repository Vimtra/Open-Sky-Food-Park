"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { backend } from "@/lib/backend";
import { formatPhone } from "@/lib/backend/types";
import { dayAndTime, friendlyError, money, plural } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { Customer } from "@/lib/types";
import { blankToNull, Text, type Run } from "./admin-kit";
import { Button, Chip, cn, inputClass, Notice, Spinner } from "./ui";

function Row({ c, run, onDone }: { c: Customer; run: Run; onDone: () => Promise<unknown> }) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const name = c.full_name || "No name given";

  const set = async (blocked: boolean) => {
    const ok = await run(
      async () => {
        await backend().setCustomerBlocked(c.id, blocked, blocked ? blankToNull(reason) : null);
        await onDone();
      },
      blocked ? `${name} can no longer place orders.` : `${name} can place orders again.`,
    );
    if (ok) {
      setAsking(false);
      setReason("");
    }
  };

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-52 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-bold">
            {name}
            {c.blocked_at && <span className="rounded-full bg-chili-600 px-2.5 py-0.5 text-caption font-bold text-white">Blocked</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap gap-x-3 text-small text-ink-500">
            {c.phone && (
              <a href={`tel:${c.phone}`} className="tabular-nums hover:underline">
                {formatPhone(c.phone)}
              </a>
            )}
            {c.email && (
              <a href={`mailto:${c.email}`} className="break-all hover:underline">
                {c.email}
              </a>
            )}
            {!c.phone && !c.email && "No contact details"}
          </p>
        </div>
        <p className="w-24 tabular-nums">
          <span className="block font-bold">{plural(c.orders, "order")}</span>
        </p>
        <p className="w-28 tabular-nums">
          <span className="block font-bold">{money(c.spent_cents)}</span>
          <span className="text-small text-ink-500">spent</span>
        </p>
        <p className="w-48 text-small text-ink-700">{c.last_order_at ? `Last order ${dayAndTime(c.last_order_at)}` : "No orders yet"}</p>
        {c.blocked_at ? (
          <Button size="sm" variant="outline" onClick={() => void set(false)}>
            Allow orders
          </Button>
        ) : (
          <Button size="sm" variant="ghost" className="text-chili-600" onClick={() => setAsking(true)} disabled={asking}>
            Block
          </Button>
        )}
      </div>
      {c.blocked_at && (
        <p className="mt-2 text-small text-ink-700">
          Blocked {dayAndTime(c.blocked_at)}
          {c.block_reason && `: ${c.block_reason}`}
        </p>
      )}
      {asking && (
        <div className="mt-3 max-w-xl rounded-lg border border-night-900 bg-surface-1 p-4">
          <p className="text-label">
            {name} won&apos;t be able to place new orders. Orders already placed carry on, and they can still message the park.
          </p>
          <div className="mt-3">
            <Text label="Reason (optional)" value={reason} onChange={setReason} maxLength={300} hint="Only admins see this." />
          </div>
          <div className="mt-3 flex gap-2">
            <Button variant="danger" onClick={() => void set(true)}>
              Block customer
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function CustomersTab({ run }: { run: Run }) {
  const [text, setText] = useState("");
  const [blockedOnly, setBlockedOnly] = useState(false);
  const q = useDebounced(text);
  const { data, error, mutate } = useSWR(["customers", q, blockedOnly], () => backend().listCustomers(q, blockedOnly), { keepPreviousData: true });

  return (
    <>
      <p className="max-w-prose text-ink-700">Everyone with a customer account, latest order first. Spent counts online orders after refunds, plus food picked up and paid for at the trucks.</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="relative min-w-60 flex-1 sm:max-w-md">
          <span className="sr-only">Search customers</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" aria-hidden />
          <input type="search" className={cn(inputClass, "h-10 pl-9")} value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, email or phone" />
        </label>
        <Chip selected={blockedOnly} onClick={() => setBlockedOnly((v) => !v)}>
          Blocked only
        </Chip>
      </div>
      {error ? (
        <Notice tone="error" className="mt-5">
          {friendlyError(error)}
        </Notice>
      ) : !data ? (
        <Spinner />
      ) : data.length === 0 ? (
        <p className="mt-8 text-ink-500">{q ? "No customers match that." : blockedOnly ? "Nobody is blocked." : "No customers yet. They show up here after they sign in."}</p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-line">
            {data.map((c) => (
              <Row key={c.id} c={c} run={run} onDone={() => mutate()} />
            ))}
          </ul>
          {data.length >= 200 && <p className="mt-4 text-small text-ink-500">Showing the latest 200. Search to find someone older.</p>}
        </>
      )}
    </>
  );
}
