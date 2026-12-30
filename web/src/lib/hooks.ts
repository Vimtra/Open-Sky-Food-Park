"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { backend, type Area, type Unsubscribe } from "./backend";
import { indexOptions, type OptionGroupView } from "./options";
import { onSchedule } from "./schedule";
import type { Catalog, MenuCategory, MenuItem, Stall, StallStatus, StallWait } from "./types";

// One live subscription per key, shared by every component that uses the hook.
const live = new Map<string, { count: number; stop: Unsubscribe }>();

function useLive(key: string | null, start: (onChange: () => void) => Unsubscribe) {
  useEffect(() => {
    if (!key) return;
    let entry = live.get(key);
    if (!entry) {
      entry = { count: 0, stop: start(() => void globalMutate(key)) };
      live.set(key, entry);
    }
    entry.count += 1;
    return () => {
      const current = live.get(key);
      if (!current) return;
      current.count -= 1;
      if (current.count === 0) {
        current.stop();
        live.delete(key);
      }
    };
    // `start` is stable in behaviour for a given key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export interface CatalogIndex {
  catalog: Catalog;
  stalls: Stall[];
  stallById: Map<string, Stall>;
  stallBySlug: Map<string, Stall>;
  itemById: Map<string, MenuItem>;
  itemsByStall: Map<string, MenuItem[]>;
  categoriesByStall: Map<string, MenuCategory[]>;
  /** v1.6: a dish's option groups (empty when it has none). */
  optionsByItem: Map<string, OptionGroupView[]>;
}

function indexCatalog(catalog: Catalog): CatalogIndex {
  const bySort = <T extends { sort_order: number }>(a: T, b: T) => a.sort_order - b.sort_order;
  const stalls = catalog.stalls.filter((s) => s.is_active).sort(bySort);
  const itemsByStall = new Map<string, MenuItem[]>();
  for (const item of [...catalog.menu_items].sort(bySort)) {
    itemsByStall.set(item.stall_id, [...(itemsByStall.get(item.stall_id) ?? []), item]);
  }
  const categoriesByStall = new Map<string, MenuCategory[]>();
  for (const c of [...catalog.menu_categories].sort(bySort)) {
    categoriesByStall.set(c.stall_id, [...(categoriesByStall.get(c.stall_id) ?? []), c]);
  }
  return {
    catalog,
    stalls,
    stallById: new Map(catalog.stalls.map((s) => [s.id, s])),
    stallBySlug: new Map(catalog.stalls.map((s) => [s.slug, s])),
    itemById: new Map(catalog.menu_items.map((m) => [m.id, m])),
    itemsByStall,
    categoriesByStall,
    optionsByItem: indexOptions(catalog),
  };
}

/** The menu as customers see it now: posters and sections outside their schedule are left out. */
function servedNow(catalog: Catalog, at: Date): { banners: Set<string>; sections: Set<string> } {
  const tz = catalog.park.timezone;
  return {
    banners: new Set(catalog.banners.filter((b) => !onSchedule(b, at, tz)).map((b) => b.id)),
    sections: new Set(catalog.menu_categories.filter((c) => !onSchedule(c, at, tz)).map((c) => c.id)),
  };
}

function customerIndex(catalog: Catalog, offBanners: Set<string>, offSections: Set<string>): CatalogIndex {
  if (!offBanners.size && !offSections.size) return indexCatalog(catalog);
  const menu_items = catalog.menu_items.map((m) => (offSections.has(m.category_id) ? { ...m, is_available: false, off_menu: true } : m));
  const index = indexCatalog({ ...catalog, banners: catalog.banners.filter((b) => !offBanners.has(b.id)), menu_items });
  // Lists drop the dishes; itemById keeps them, so carts and dish links can say "not served now".
  for (const [id, items] of index.itemsByStall) index.itemsByStall.set(id, items.filter((m) => !m.off_menu));
  for (const [id, sections] of index.categoriesByStall) index.categoriesByStall.set(id, sections.filter((c) => !offSections.has(c.id)));
  return index;
}

/** `all` is for the admin panel and stall dashboard: everything, whatever its schedule. */
export function useCatalog({ all = false }: { all?: boolean } = {}) {
  const { data, error, isLoading, mutate } = useSWR("catalog", () => backend().getCatalog(), {
    revalidateOnFocus: false,
    keepPreviousData: true,
  });
  useLive("catalog", (onChange) => backend().onCatalogChange(onChange));
  // One shared clock for the whole site, so sections and posters switch on time on an open page.
  const { data: minute } = useSWR("clock:minute", () => Math.floor(Date.now() / 60_000), { refreshInterval: 30_000, revalidateOnFocus: true });
  const off = useMemo(() => (data && !all && minute ? servedNow(data, new Date(minute * 60_000)) : null), [data, all, minute]);
  // Re-index only when something actually switches, not every minute.
  const offKey = off ? JSON.stringify([[...off.banners], [...off.sections]]) : "";
  const index = useMemo(() => {
    if (!data) return null;
    if (!offKey) return indexCatalog(data);
    const [banners, sections] = JSON.parse(offKey) as [string[], string[]];
    return customerIndex(data, new Set(banners), new Set(sections));
  }, [data, offKey]);
  return { index, error, isLoading, reload: mutate };
}

export function useSession(area: Area = "customer") {
  const key = `session:${area}`;
  const { data, isLoading, mutate } = useSWR(key, () => backend().getSession(area), { revalidateOnFocus: false });
  useLive(key, (onChange) => backend().onSessionChange(onChange));
  return { session: data ?? null, isLoading, reload: mutate };
}

export function useMyOrders(enabled = true) {
  const key = enabled ? "orders:mine" : null;
  const { data, error, isLoading, mutate } = useSWR(key, () => backend().listMyOrders());
  useLive(key, (onChange) => backend().onOrdersChange(onChange));
  return { orders: data, error, isLoading, reload: mutate };
}

export function useOrder(id: string | null) {
  const key = id ? `order:${id}` : null;
  const { data, error, isLoading, mutate } = useSWR(key, () => backend().getOrder(id!));
  useLive(key, (onChange) => backend().onOrdersChange(onChange));
  return { order: data, error, isLoading, reload: mutate };
}

export function useStallTickets(stallId: string | null) {
  const key = stallId ? `tickets:${stallId}` : null;
  const { data, error, isLoading, mutate } = useSWR(key, () => backend().listStallTickets(stallId!), {
    refreshInterval: 30_000,
  });
  useLive(key, (onChange) => backend().onOrdersChange(onChange));
  return { tickets: data, error, isLoading, reload: mutate };
}

export function useAllOrders(enabled = true) {
  const key = enabled ? "orders:all" : null;
  const { data, error, isLoading, mutate } = useSWR(key, () => backend().listAllOrders(), { refreshInterval: 30_000 });
  useLive(key, (onChange) => backend().onOrdersChange(onChange));
  return { orders: data, error, isLoading, reload: mutate };
}

export function useSupportRequests(enabled = true) {
  const key = enabled ? "support:all" : null;
  const { data, error, isLoading, mutate } = useSWR(key, () => backend().listSupportRequests(), { refreshInterval: 60_000 });
  useLive(key, (onChange) => backend().onSupportChange(onChange));
  return { requests: data, error, isLoading, reload: mutate };
}

/** Re-renders once a minute so "12 min ago" labels stay current. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Which trucks are taking orders right now, and their typical wait. Refreshes every minute. */
export function useStallLive() {
  const { data: status } = useSWR("stalls:status", () => backend().getStallStatus(), { refreshInterval: 60_000, revalidateOnFocus: true });
  const { data: waits } = useSWR("stalls:waits", () => backend().getWaitTimes(), { refreshInterval: 120_000 });
  useLive("stalls:status", (onChange) => backend().onCatalogChange(onChange));
  return useMemo(
    () => ({
      status: new Map<string, StallStatus>((status ?? []).map((s) => [s.stall_id, s])),
      waits: new Map<string, StallWait>((waits ?? []).map((w) => [w.stall_id, w])),
      loaded: Boolean(status),
    }),
    [status, waits],
  );
}

/** The signed-in customer's favourites, with a toggle. Signed out: empty, and toggling asks to sign in. */
export function useFavorites() {
  const { session } = useSession("customer");
  const key = session ? `favorites:${session.user_id}` : null;
  const { data, mutate } = useSWR(key, () => backend().listFavorites(), { revalidateOnFocus: false });
  const items = useMemo(() => new Set((data ?? []).map((f) => f.menu_item_id).filter(Boolean) as string[]), [data]);
  const stalls = useMemo(() => new Set((data ?? []).map((f) => f.stall_id).filter(Boolean) as string[]), [data]);
  const toggle = async (target: { menu_item_id?: string; stall_id?: string }) => {
    const on = target.menu_item_id ? !items.has(target.menu_item_id) : !stalls.has(target.stall_id!);
    await backend().setFavorite(target, on);
    await mutate();
    return on;
  };
  return { signedIn: Boolean(session), list: data ?? [], items, stalls, toggle };
}

/** Average stars per truck; empty unless the owner made ratings public. */
export function useRatingSummary() {
  const { data } = useSWR("ratings:summary", () => backend().getRatingSummary(), { revalidateOnFocus: false });
  return useMemo(() => new Map((data ?? []).map((r) => [r.stall_id, r])), [data]);
}

/** Waits until typing pauses before searching. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
