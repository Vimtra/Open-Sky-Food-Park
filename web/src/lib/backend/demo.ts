// Demo backend: the seed catalog plus localStorage. No network, no accounts.
// It follows the same rules as the database functions in supabase/migrations/0001_init.sql
// so the UI behaves the same once the real backend is connected.

import seed from "@/data/catalog.json";
import { computeBill } from "../format";
import { checkChoice, indexOptions, priceWithOptions } from "../options";
import { computeHourRows, computeItemRows, computeSalesRows, parkDate } from "../reports";
import { onSchedule } from "../schedule";
import { closedReason } from "../stall-status";
import type {
  ActivityEntry,
  Catalog,
  Coupon,
  Customer,
  Favorite,
  MenuItem,
  Order,
  OrderItem,
  OrderRating,
  Profile,
  Refund,
  Session,
  StallOrder,
  StallTicket,
  SupportRequest,
  TicketStatus,
} from "../types";
import { filterOrders, slugify, type Area, type Backend, type Unsubscribe } from "./types";

type Topic = "catalog" | "orders" | "session" | "support" | "coupons";

const K = {
  catalog: "osfp.demo.catalog",
  orders: "osfp.demo.orders",
  support: "osfp.demo.support",
  coupons: "osfp.demo.coupons",
  stallLogins: "osfp.demo.stall-logins",
  refunds: "osfp.demo.refunds",
  favorites: "osfp.demo.favorites",
  ratings: "osfp.demo.ratings",
  blocks: "osfp.demo.blocks",
  activity: "osfp.demo.activity",
  session: (area: Area) => `osfp.demo.session.${area}`,
};

const seedCatalog = seed as unknown as Catalog;
const seedStamp = String(JSON.stringify(seed).length);

const sleep = (ms = 140) => new Promise((r) => setTimeout(r, ms));
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));
const now = () => new Date().toISOString();

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

type Block = { at: string; reason: string | null };

class DemoError extends Error {}
const fail = (code: string): never => {
  throw new DemoError(code);
};

export function createDemoBackend(): Backend {
  const listeners: Record<Topic, Set<() => void>> = { catalog: new Set(), orders: new Set(), session: new Set(), support: new Set(), coupons: new Set() };
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("osfp-demo") : null;

  const emitLocal = (topic: Topic) => listeners[topic].forEach((cb) => cb());
  const emit = (topic: Topic) => {
    emitLocal(topic);
    channel?.postMessage(topic);
  };
  if (channel) channel.onmessage = (e) => emitLocal(e.data as Topic);

  const subscribe = (topic: Topic, cb: () => void): Unsubscribe => {
    listeners[topic].add(cb);
    return () => listeners[topic].delete(cb);
  };

  // ---- catalog (seed unless the admin or a stall edited it)
  const loadCatalog = (): Catalog => {
    const stored = read<{ stamp: string; catalog: Catalog } | null>(K.catalog, null);
    if (stored && stored.stamp === seedStamp) return stored.catalog;
    return structuredClone(seedCatalog);
  };
  const saveCatalog = (catalog: Catalog) => {
    write(K.catalog, { stamp: seedStamp, catalog });
    emit("catalog");
  };
  const editCatalog = (fn: (c: Catalog) => void) => {
    const before = loadCatalog();
    const c = structuredClone(before);
    fn(c);
    logCatalogChanges(before, c);
    saveCatalog(c);
  };

  // ---- activity log: same rules as _audit() in 0009_admin_tools.sql
  type Row = Record<string, unknown>;
  const UNLOGGED = new Set(["updated_at", "created_at", "sort_order", "is_available", "is_open", "paused_until"]);
  const log = (action: ActivityEntry["action"], entity: string, entityId: string | null, label: string | null, changes: ActivityEntry["changes"] = {}) => {
    const who = loadSession("staff");
    if (!who) return;
    const all = read<ActivityEntry[]>(K.activity, []);
    const entry: ActivityEntry = {
      id: (all[0]?.id ?? 0) + 1,
      at: now(),
      actor: who.email ?? who.profile.full_name ?? "Unknown",
      action,
      entity,
      entity_id: entityId,
      label,
      changes,
    };
    write(K.activity, [entry, ...all].slice(0, 500));
  };
  const logRows = (entity: string, before: Row[], after: Row[]) => {
    const label = (r: Row) => String(r.code ?? r.name ?? r.title ?? "");
    const was = new Map(before.map((r) => [r.id, r]));
    const is = new Set(after.map((r) => r.id));
    for (const r of after) {
      const old = was.get(r.id);
      if (!old) {
        log("added", entity, String(r.id), label(r), "price_cents" in r ? { price_cents: { from: null, to: r.price_cents } } : {});
        continue;
      }
      const changes: ActivityEntry["changes"] = {};
      for (const k of new Set([...Object.keys(old), ...Object.keys(r)])) {
        if (!UNLOGGED.has(k) && JSON.stringify(old[k] ?? null) !== JSON.stringify(r[k] ?? null)) changes[k] = { from: old[k] ?? null, to: r[k] ?? null };
      }
      if (Object.keys(changes).length) log("changed", entity, String(r.id), label(r), changes);
    }
    for (const r of before) {
      if (!is.has(r.id)) log("deleted", entity, String(r.id), label(r), "price_cents" in r ? { price_cents: { from: r.price_cents, to: null } } : {});
    }
  };
  const logCatalogChanges = (before: Catalog, after: Catalog) => {
    const rows = (x: unknown) => (x ?? []) as Row[];
    const stalls = new Set(after.stalls.map((s) => s.id));
    const sections = new Set(after.menu_categories.map((s) => s.id));
    const dish = new Map(after.menu_items.map((m) => [m.id, m.name]));
    const groups = new Map((after.menu_option_groups ?? []).map((g) => [g.id, dish.get(g.menu_item_id)]));
    logRows("stalls", rows(before.stalls), rows(after.stalls));
    // Rows that went with their truck, section, dish or option group are left out: the parent's entry is enough.
    logRows("menu_categories", rows(before.menu_categories.filter((c) => stalls.has(c.stall_id))), rows(after.menu_categories));
    logRows("menu_items", rows(before.menu_items.filter((m) => stalls.has(m.stall_id) && sections.has(m.category_id))), rows(after.menu_items));
    logRows("banners", rows(before.banners.filter((b) => !b.stall_id || stalls.has(b.stall_id))), rows(after.banners));
    const named = <T extends { name: string }>(list: T[] | undefined, of: (r: T) => string | undefined) =>
      (list ?? []).filter((r) => of(r) !== undefined).map((r) => ({ ...r, name: `${of(r)}: ${r.name}` }));
    logRows("menu_option_groups", rows(named(before.menu_option_groups, (g) => dish.get(g.menu_item_id))), rows(named(after.menu_option_groups, (g) => dish.get(g.menu_item_id))));
    logRows("menu_options", rows(named(before.menu_options, (o) => groups.get(o.group_id))), rows(named(after.menu_options, (o) => groups.get(o.group_id))));
    logRows("park_settings", [{ ...before.park }], [{ ...after.park }]);
  };

  // ---- orders
  const loadOrders = () => read<Order[]>(K.orders, []);
  const saveOrders = (orders: Order[]) => {
    write(K.orders, orders);
    emit("orders");
  };

  const syncOrderStatus = (order: Order) => {
    const open = order.stall_orders.some((s) => s.status !== "completed" && s.status !== "cancelled");
    if (open) return;
    order.status = order.stall_orders.some((s) => s.status === "completed") ? "completed" : "cancelled";
  };

  // ---- refunds: same rules as _queue_refund / record_refund_result in 0006_v16.sql.
  // Demo has no Stripe, so "sending" a refund always succeeds.
  const loadRefunds = () => read<Refund[]>(K.refunds, []);
  const saveRefunds = (rows: Refund[]) => write(K.refunds, rows);
  const queueRefund = (order: Order, stallOrderId: string | null, amount: number, reason: string) => {
    if (order.payment_method !== "online" || order.payment_status === "unpaid") return null;
    const rows = loadRefunds();
    const open = rows.filter((r) => r.order_id === order.id && r.status !== "failed").reduce((n, r) => n + r.amount_cents, 0);
    const cents = Math.min(amount, order.total_cents - open);
    if (cents <= 0) return null;
    const row: Refund = {
      id: uid(),
      order_id: order.id,
      stall_order_id: stallOrderId,
      amount_cents: cents,
      reason,
      status: "pending",
      stripe_refund_id: null,
      error: null,
      created_at: now(),
      processed_at: null,
    };
    saveRefunds([row, ...rows]);
    return row;
  };
  const sendRefund = (orders: Order[], refundId: string) => {
    const rows = loadRefunds();
    const r = rows.find((x) => x.id === refundId);
    if (!r || r.status !== "pending") return false;
    r.status = "succeeded";
    r.stripe_refund_id = `re_demo_${r.id.slice(0, 8)}`;
    r.processed_at = now();
    saveRefunds(rows);
    const order = orders.find((o) => o.id === r.order_id);
    if (order) {
      order.refunded_cents = (order.refunded_cents ?? 0) + r.amount_cents;
      if (order.refunded_cents >= order.total_cents) order.payment_status = "refunded";
      const so = order.stall_orders.find((s) => s.id === r.stall_order_id);
      if (so) so.refunded_cents = (so.refunded_cents ?? 0) + r.amount_cents;
    }
    return true;
  };
  const stallDue = (so: StallOrder) => so.subtotal_cents - (so.discount_cents ?? 0) + (so.tax_cents ?? 0);

  // ---- sessions
  const loadSession = (area: Area) => read<Session | null>(K.session(area), null);
  const saveSession = (area: Area, session: Session | null) => {
    if (session) write(K.session(area), session);
    else localStorage.removeItem(K.session(area));
    emit("session");
  };
  const requireStaff = (stallId: string) => {
    const s = loadSession("staff");
    if (!s || !(s.profile.role === "admin" || s.staff_stall_ids.includes(stallId))) fail("forbidden");
  };
  const requireAdmin = () => {
    if (loadSession("staff")?.profile.role !== "admin") fail("forbidden");
  };

  // ---- coupons: same rules as _coupon_quote() in supabase/migrations/0005_coupons.sql
  const loadCoupons = () => read<Coupon[]>(K.coupons, []);
  const saveCoupons = (rows: Coupon[]) => {
    logRows("coupons", loadCoupons() as unknown as Row[], rows as unknown as Row[]);
    write(K.coupons, rows);
    emit("coupons");
  };
  const usedCount = (couponId: string, customerId?: string) =>
    loadOrders().filter((o) => o.coupon_code && o.status !== "cancelled" && (o as Order & { coupon_id?: string }).coupon_id === couponId && (!customerId || o.customer_id === customerId)).length;

  // ---- cart lines priced with their options: same rules as _price_lines() in 0006_v16.sql
  type LineIn = { menu_item_id: string; qty: number; note?: string | null; option_ids?: string[] };
  const priceLines = (catalog: Catalog, items: LineIn[], strict: boolean) => {
    if (!items.length) fail("cart_empty");
    if (items.length > 100) fail("cart_too_big");
    const options = indexOptions(catalog);
    return items.map((l) => {
      const item: MenuItem = catalog.menu_items.find((m) => m.id === l.menu_item_id) ?? fail("item_not_found");
      const stall = catalog.stalls.find((s) => s.id === item.stall_id) ?? fail("item_not_found");
      if (!(Number.isInteger(l.qty) && l.qty >= 1 && l.qty <= 50)) fail("bad_quantity");
      if (strict && !item.is_available) fail("item_unavailable");
      const groups = options.get(item.id) ?? [];
      const ids = l.option_ids ?? [];
      const problem = checkChoice(groups, ids, strict);
      if (problem) fail(problem);
      const { unit_price_cents, chosen } = priceWithOptions(item, groups, ids);
      return { item, stall, qty: l.qty, note: l.note?.trim() || null, unit: unit_price_cents, chosen };
    });
  };

  const quote = (code: string, customerId: string | null, items: LineIn[]) => {
    const catalog = loadCatalog();
    if (!catalog.park.coupons_enabled) fail("coupons_disabled");
    const c = loadCoupons().find((x) => x.code === code.trim().toUpperCase()) ?? fail("coupon_not_found");
    if (!c.is_active) fail("coupon_inactive");
    if (c.starts_at && Date.now() < new Date(c.starts_at).getTime()) fail("coupon_not_started");
    if (c.ends_at && Date.now() >= new Date(c.ends_at).getTime()) fail("coupon_expired");
    const eligible = priceLines(catalog, items, false).reduce((n, l) => (!c.stall_id || l.stall.id === c.stall_id ? n + l.unit * l.qty : n), 0);
    if (eligible === 0) fail("coupon_not_applicable");
    if (eligible < c.min_order_cents) fail("coupon_min_order");
    if (c.usage_limit != null && usedCount(c.id) >= c.usage_limit) fail("coupon_used_up");
    if (c.per_customer_limit != null && customerId && usedCount(c.id, customerId) >= c.per_customer_limit) fail("coupon_already_used");
    let discount = c.kind === "percent" ? Math.round((eligible * c.value) / 100) : c.value;
    if (c.max_discount_cents != null) discount = Math.min(discount, c.max_discount_cents);
    discount = Math.min(discount, eligible);
    return { coupon: c, eligible, discount };
  };

  // ---- stall logins (demo): login email + password per stall, kept in this browser only.
  // A real deployment uses Supabase Auth accounts instead (see /api/admin/stall-logins).
  const loadLogins = () => read<Record<string, { login: string; hash: string }>>(K.stallLogins, {});
  const hashPassword = (login: string, password: string) => {
    // Demo only: a fast string hash so the password is not stored as typed. Not real security.
    let h1 = 0xdeadbeef ^ password.length;
    let h2 = 0x41c6ce57 ^ login.length;
    for (const ch of `${login.toLowerCase()}:${password}`) {
      const k = ch.charCodeAt(0);
      h1 = Math.imul(h1 ^ k, 2654435761);
      h2 = Math.imul(h2 ^ k, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  };

  const makeSession = (profile: Profile, stallIds: string[] = []): Session => ({
    user_id: profile.id,
    profile,
    staff_stall_ids: stallIds,
    email: null,
  });

  return {
    mode: "demo",

    async getCatalog() {
      await sleep();
      return loadCatalog();
    },
    onCatalogChange: (cb) => subscribe("catalog", cb),

    async getSession(area) {
      return loadSession(area);
    },
    onSessionChange: (cb) => subscribe("session", cb),

    async requestOtp() {
      await sleep(300);
    },

    async verifyOtp(phone, code) {
      await sleep(300);
      if (!/^\d{6}$/.test(code)) throw new DemoError("Enter the 6-digit code.");
      const id = `demo-customer-${phone.replace(/\D/g, "")}`;
      const previous = loadSession("customer");
      const session = makeSession({
        id,
        phone,
        full_name: previous?.user_id === id ? previous.profile.full_name : null,
        role: "customer",
      });
      saveSession("customer", session);
      return session;
    },

    async signInWithGoogle(area) {
      await sleep(400);
      // Stands in for a Google account; nothing leaves the browser.
      const session: Session = {
        ...makeSession({ id: "demo-google-guest", phone: null, full_name: "Demo Guest", role: "customer" }),
        email: "demo.guest@gmail.com",
      };
      saveSession(area, session);
    },

    async signInWithPassword(login, password) {
      await sleep(300);
      const wanted = login.trim().toLowerCase();
      const entry = Object.entries(loadLogins()).find(([, v]) => v.login.toLowerCase() === wanted);
      if (!entry || entry[1].hash !== hashPassword(entry[1].login, password)) fail("bad_login");
      const [stallId, { login: email }] = entry!;
      const stall = loadCatalog().stalls.find((s) => s.id === stallId);
      const session: Session = {
        ...makeSession({ id: `demo-staff-${stallId}`, full_name: stall?.name ?? "Stall", phone: null, role: "stall_staff" }, [stallId]),
        email,
      };
      saveSession("staff", session);
      return session;
    },

    async demoStaffSignIn() {
      await sleep(200);
      const catalog = loadCatalog();
      const session = makeSession({ id: "demo-admin", full_name: "Park admin", phone: null, role: "admin" }, catalog.stalls.map((s) => s.id));
      saveSession("staff", session);
      return session;
    },

    async updateProfile(area, patch) {
      const s = loadSession(area);
      if (!s) return;
      saveSession(area, { ...s, profile: { ...s.profile, full_name: patch.full_name } });
    },

    async signOut(area) {
      saveSession(area, null);
    },

    // ---------------------------------------------------------------- customer orders
    async placeOrder(input) {
      await sleep(450);
      const session = loadSession("customer") ?? fail("sign_in_required");
      const catalog = loadCatalog();
      if (!catalog.park.ordering_enabled) fail("ordering_closed");
      if (read<Record<string, Block>>(K.blocks, {})[session.user_id]) fail("account_blocked");
      const name = input.customer_name.trim();
      if (!name) fail("name_required");
      let table = input.table_no?.trim() || null;
      if (input.fulfilment === "table") {
        if (!catalog.park.table_service_enabled) fail("table_service_unavailable");
        if (!table) fail("table_required");
      } else table = null;
      let pickupAt: string | null = null;
      if (input.pickup_at) {
        if (!catalog.park.scheduled_orders_enabled) fail("scheduling_unavailable");
        const t = new Date(input.pickup_at);
        if (Number.isNaN(t.getTime())) fail("bad_pickup_time");
        const tz = catalog.park.timezone;
        if (t.getTime() < Date.now() + 10 * 60000 || t.getTime() > Date.now() + 12 * 3600000 || parkDate(t, tz) !== parkDate(new Date(), tz)) fail("bad_pickup_time");
        pickupAt = t.toISOString();
      }

      const lines = priceLines(catalog, input.items, true);
      const servedAt = pickupAt ? new Date(pickupAt) : new Date();
      for (const { item } of lines) {
        const section = catalog.menu_categories.find((c) => c.id === item.category_id);
        if (section && !onSchedule(section, servedAt, catalog.park.timezone)) fail("not_served_now");
      }
      for (const stall of new Set(lines.map((l) => l.stall))) {
        const reason = closedReason(stall, catalog.stall_hours ?? [], pickupAt ? new Date(pickupAt) : new Date(), catalog.park.timezone);
        if (reason === "paused") fail("stall_paused");
        if (reason === "outside_hours") fail("outside_hours");
        if (reason) fail("stall_closed");
      }

      const itemTotal = lines.reduce((sum, l) => sum + l.unit * l.qty, 0);
      const applied = input.coupon_code?.trim() ? quote(input.coupon_code, session.user_id, input.items) : null;
      const bill = computeBill(itemTotal, catalog.park, Math.max(0, input.tip_cents || 0), applied?.discount ?? 0);
      const online = input.payment_method === "online";
      const orders = loadOrders();
      const orderId = uid();
      const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
      const orderNo = `OS-${Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("")}`;
      const today = new Date().toDateString();
      const created = now();

      const stallIds = [...new Set(lines.map((l) => l.stall.id))].sort();
      let taxLeft = bill.tax_cents;
      let discountLeft = bill.discount_cents;
      const scope = applied?.coupon.stall_id ?? null;
      const stallOrders: StallOrder[] = stallIds.map((stallId, stallNo) => {
        const mine = lines.filter((l) => l.stall.id === stallId);
        const subtotal = mine.reduce((sum, l) => sum + l.unit * l.qty, 0);
        // Same splits as place_order: by share of eligible dishes; the last stall takes the remainder.
        const last = stallNo === stallIds.length - 1;
        const discount =
          !applied || (scope && scope !== stallId)
            ? 0
            : last || scope
              ? discountLeft
              : Math.min(Math.round((bill.discount_cents * subtotal) / Math.max(applied.eligible, 1)), discountLeft);
        discountLeft -= discount;
        const tax = last ? taxLeft : Math.min(Math.round(((subtotal - discount) * Number(catalog.park.tax_percent)) / 100), taxLeft);
        taxLeft -= tax;
        const stall = mine[0].stall;
        const lastToken = Math.max(
          0,
          ...orders
            .flatMap((o) => o.stall_orders)
            .filter((s) => s.stall_id === stallId && new Date(s.created_at).toDateString() === today)
            .map((s) => s.token_no),
        );
        const id = uid();
        const items: OrderItem[] = mine.map((l) => ({
          id: uid(),
          stall_order_id: id,
          menu_item_id: l.item.id,
          name: l.item.name,
          diet: l.item.diet,
          unit_price_cents: l.unit,
          qty: l.qty,
          note: l.note,
          options: l.chosen,
        }));
        return {
          id,
          order_id: orderId,
          stall_id: stallId,
          token_no: lastToken + 1,
          status: online ? "pending" : "placed",
          subtotal_cents: subtotal,
          discount_cents: discount,
          tax_cents: tax,
          created_at: created,
          placed_at: online ? null : created,
          accepted_at: null,
          ready_at: null,
          completed_at: null,
          order_items: items,
          stall: {
            id: stall.id,
            slug: stall.slug,
            name: stall.name,
            location_label: stall.location_label,
            logo_url: stall.logo_url,
            phone: stall.phone,
          },
        };
      });

      const order: Order = {
        id: orderId,
        order_no: orderNo,
        customer_id: session.user_id,
        customer_name: name,
        customer_phone: input.customer_phone,
        fulfilment: input.fulfilment,
        table_no: table,
        note: input.note?.trim() || null,
        pickup_at: pickupAt,
        ...bill,
        coupon_code: applied?.coupon.code ?? null,
        ...(applied ? { coupon_id: applied.coupon.id } : {}),
        payment_method: input.payment_method,
        payment_status: "unpaid",
        status: online ? "awaiting_payment" : "active",
        created_at: created,
        stall_orders: stallOrders,
      };
      saveOrders([order, ...orders]);
      if (!session.profile.full_name) saveSession("customer", { ...session, profile: { ...session.profile, full_name: name } });
      return { order_id: orderId, order_no: orderNo, total_cents: bill.total_cents, discount_cents: bill.discount_cents };
    },

    async listMyOrders() {
      await sleep();
      const session = loadSession("customer");
      if (!session) return [];
      return loadOrders().filter((o) => o.customer_id === session.user_id);
    },

    async getOrder(id) {
      await sleep(80);
      const session = loadSession("customer");
      return loadOrders().find((o) => o.id === id && o.customer_id === session?.user_id) ?? null;
    },

    onOrdersChange: (cb) => subscribe("orders", cb),

    async cancelOrder(id) {
      await sleep(250);
      const orders = loadOrders();
      const order = orders.find((o) => o.id === id) ?? fail("not_found");
      if (order.stall_orders.some((s) => !["pending", "placed", "cancelled"].includes(s.status))) fail("already_in_progress");
      order.stall_orders.forEach((s) => {
        if (s.status !== "cancelled") {
          s.status = "cancelled";
          s.completed_at = now();
        }
      });
      order.status = "cancelled";
      queueRefund(order, null, Number.MAX_SAFE_INTEGER, "Order cancelled");
      saveOrders(orders);
    },

    async startPayment() {
      return { kind: "demo" };
    },

    async checkPayment() {
      return "waiting";
    },

    async confirmDemoPayment(orderId) {
      await sleep(900);
      const orders = loadOrders();
      const order = orders.find((o) => o.id === orderId) ?? fail("not_found");
      order.payment_status = "paid";
      if (order.status === "awaiting_payment") order.status = "active";
      order.stall_orders.forEach((s) => {
        if (s.status === "pending") {
          s.status = "placed";
          s.placed_at = now();
        }
      });
      saveOrders(orders);
    },

    // ---------------------------------------------------------------- stall staff
    async listStallTickets(stallId) {
      await sleep();
      requireStaff(stallId);
      const tickets: StallTicket[] = [];
      for (const o of loadOrders()) {
        for (const s of o.stall_orders) {
          if (s.stall_id !== stallId || s.status === "pending") continue;
          tickets.push({
            ...s,
            order: {
              id: o.id,
              order_no: o.order_no,
              customer_name: o.customer_name,
              customer_phone: o.customer_phone,
              fulfilment: o.fulfilment,
              table_no: o.table_no,
              note: o.note,
              payment_method: o.payment_method,
              payment_status: o.payment_status,
            },
          });
        }
      }
      return tickets;
    },

    async setStallOrderStatus(stallOrderId, status, prepMins) {
      await sleep(200);
      const orders = loadOrders();
      const order = orders.find((o) => o.stall_orders.some((s) => s.id === stallOrderId)) ?? fail("not_found");
      const so = order.stall_orders.find((s) => s.id === stallOrderId)!;
      requireStaff(so.stall_id);
      const allowed: Partial<Record<TicketStatus, TicketStatus[]>> = {
        placed: ["preparing", "cancelled"],
        preparing: ["ready", "cancelled"],
        ready: ["completed"],
      };
      if (!allowed[so.status]?.includes(status)) fail("invalid_transition");
      if (prepMins !== undefined && (!Number.isInteger(prepMins) || prepMins < 1 || prepMins > 120)) fail("bad_prep_time");
      so.status = status;
      if (status === "preparing") {
        so.accepted_at = now();
        const prep = prepMins ?? loadCatalog().stalls.find((s) => s.id === so.stall_id)?.avg_prep_mins ?? null;
        so.prep_mins = prep;
        so.ready_by = prep ? new Date(Date.now() + prep * 60000).toISOString() : null;
      }
      if (status === "ready") so.ready_at = now();
      if (status === "completed" || status === "cancelled") so.completed_at = now();
      syncOrderStatus(order);
      if (status === "cancelled") {
        queueRefund(order, so.id, stallDue(so), "Rejected by the truck");
        if (order.status === "cancelled") queueRefund(order, null, Number.MAX_SAFE_INTEGER, "Order cancelled");
      }
      saveOrders(orders);
    },

    async setItemAvailable(itemId, available) {
      await sleep(120);
      const item = loadCatalog().menu_items.find((m) => m.id === itemId) ?? fail("not_found");
      requireStaff(item.stall_id);
      editCatalog((c) => {
        c.menu_items.find((m) => m.id === itemId)!.is_available = available;
      });
    },

    async setStallOpen(stallId, open) {
      await sleep(120);
      requireStaff(stallId);
      editCatalog((c) => {
        const stall = c.stalls.find((s) => s.id === stallId) ?? fail("not_found");
        stall.is_open = open;
      });
    },

    // ---------------------------------------------------------------- admin
    async listAllOrders() {
      await sleep();
      requireAdmin();
      return loadOrders();
    },

    // ---------------------------------------------------------------- v1.6: favourites, ratings, live truck info
    async listFavorites() {
      await sleep(60);
      const session = loadSession("customer");
      if (!session) return [];
      return read<Favorite[]>(K.favorites, []).filter((f) => f.user_id === session.user_id);
    },

    async setFavorite(target, on) {
      await sleep(80);
      const session = loadSession("customer") ?? fail("sign_in_required");
      const all = read<Favorite[]>(K.favorites, []);
      const same = (f: Favorite) =>
        f.user_id === session.user_id && (target.menu_item_id ? f.menu_item_id === target.menu_item_id : f.stall_id === target.stall_id);
      const rest = all.filter((f) => !same(f));
      if (on) rest.unshift({ user_id: session.user_id, menu_item_id: target.menu_item_id ?? null, stall_id: target.menu_item_id ? null : (target.stall_id ?? null), created_at: now() });
      write(K.favorites, rest);
    },

    async listMyRatings(orderId) {
      await sleep(60);
      const session = loadSession("customer");
      return read<OrderRating[]>(K.ratings, []).filter((r) => r.order_id === orderId && r.customer_id === session?.user_id);
    },

    async rateStallOrder(stallOrderId, stars, comment) {
      await sleep(200);
      const session = loadSession("customer") ?? fail("sign_in_required");
      const order = loadOrders().find((o) => o.customer_id === session.user_id && o.stall_orders.some((s) => s.id === stallOrderId)) ?? fail("not_found");
      const so = order.stall_orders.find((s) => s.id === stallOrderId)!;
      if (so.status !== "completed") fail("not_completed");
      const text = comment?.trim() || null;
      if (!Number.isInteger(stars) || stars < 1 || stars > 5 || (text?.length ?? 0) > 500) fail("bad_rating");
      const all = read<OrderRating[]>(K.ratings, []);
      const existing = all.find((r) => r.stall_order_id === stallOrderId);
      if (existing) Object.assign(existing, { stars, comment: text, updated_at: now() });
      else
        all.unshift({ id: uid(), stall_order_id: so.id, order_id: order.id, stall_id: so.stall_id, customer_id: session.user_id, stars, comment: text, created_at: now(), updated_at: now() });
      write(K.ratings, all);
      emit("orders");
    },

    async getRatingSummary() {
      await sleep(60);
      const staff = loadSession("staff");
      const open = loadCatalog().park.ratings_public;
      const groups = new Map<string, number[]>();
      for (const r of read<OrderRating[]>(K.ratings, [])) {
        if (!open && !(staff && (staff.profile.role === "admin" || staff.staff_stall_ids.includes(r.stall_id)))) continue;
        groups.set(r.stall_id, [...(groups.get(r.stall_id) ?? []), r.stars]);
      }
      return [...groups.entries()].map(([stall_id, s]) => ({ stall_id, avg_stars: Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10, ratings: s.length }));
    },

    async getStallStatus() {
      await sleep(40);
      const c = loadCatalog();
      const at = new Date();
      return c.stalls
        .filter((s) => s.is_active)
        .map((s) => {
          const reason = closedReason(s, c.stall_hours ?? [], at, c.park.timezone);
          return { stall_id: s.id, accepting: !reason, reason, paused_until: s.paused_until && new Date(s.paused_until) > at ? s.paused_until : null };
        });
    },

    async getWaitTimes() {
      await sleep(40);
      const since = Date.now() - 3 * 3600000;
      const tickets = loadOrders().flatMap((o) => o.stall_orders);
      return loadCatalog()
        .stalls.filter((s) => s.is_active)
        .map((s) => {
          const mine = tickets.filter((t) => t.stall_id === s.id);
          const done = mine.filter((t) => t.ready_at && new Date(t.ready_at).getTime() > since && (t.accepted_at ?? t.placed_at));
          const mins = done.map((t) => (new Date(t.ready_at!).getTime() - new Date((t.accepted_at ?? t.placed_at)!).getTime()) / 60000);
          return {
            stall_id: s.id,
            open_tickets: mine.filter((t) => t.status === "placed" || t.status === "preparing").length,
            typical_prep_mins: mins.length >= 3 ? Math.max(1, Math.round(mins.reduce((a, b) => a + b, 0) / mins.length)) : null,
          };
        });
    },

    async popularItems(limit = 8) {
      await sleep(40);
      const since = Date.now() - 30 * 86400000;
      const counts = new Map<string, Set<string>>();
      for (const o of loadOrders()) {
        for (const so of o.stall_orders) {
          if (so.status === "pending" || so.status === "cancelled" || new Date(so.created_at).getTime() < since) continue;
          for (const i of so.order_items) if (i.menu_item_id) counts.set(i.menu_item_id, (counts.get(i.menu_item_id) ?? new Set()).add(o.id));
        }
      }
      return [...counts.entries()]
        .map(([menu_item_id, ids]) => ({ menu_item_id, orders: ids.size }))
        .filter((r) => r.orders >= 3)
        .sort((a, b) => b.orders - a.orders || a.menu_item_id.localeCompare(b.menu_item_id))
        .slice(0, Math.min(Math.max(limit, 1), 20));
    },

    async saveItemOptions(itemId, groups) {
      await sleep(150);
      const item = loadCatalog().menu_items.find((m) => m.id === itemId) ?? fail("not_found");
      requireStaff(item.stall_id);
      editCatalog((c) => {
        const oldGroups = (c.menu_option_groups ?? []).filter((g) => g.menu_item_id === itemId).map((g) => g.id);
        c.menu_option_groups = (c.menu_option_groups ?? []).filter((g) => g.menu_item_id !== itemId);
        c.menu_options = (c.menu_options ?? []).filter((o) => !oldGroups.includes(o.group_id));
        groups.forEach((g, gi) => {
          const gid = g.id ?? uid();
          c.menu_option_groups!.push({ id: gid, menu_item_id: itemId, name: g.name, min_select: g.min_select, max_select: g.max_select, sort_order: gi });
          g.options.forEach((o, oi) =>
            c.menu_options!.push({ id: o.id ?? uid(), group_id: gid, name: o.name, price_cents: o.price_cents, is_default: o.is_default, is_available: o.is_available, sort_order: oi }),
          );
        });
      });
    },

    async searchOrders(filter) {
      await sleep();
      requireAdmin();
      const tz = loadCatalog().park.timezone;
      return filterOrders(loadOrders(), filter, (iso) => parkDate(iso, tz)).slice(0, 500);
    },

    async listRefunds(orderId) {
      await sleep(80);
      const admin = loadSession("staff")?.profile.role === "admin";
      const customer = loadSession("customer");
      const mine = new Set(loadOrders().filter((o) => o.customer_id === customer?.user_id).map((o) => o.id));
      return loadRefunds()
        .filter((r) => (orderId ? r.order_id === orderId : true) && (admin || mine.has(r.order_id)))
        .slice(0, 200);
    },

    async requestRefund(orderId, stallOrderId, amountCents, reason) {
      await sleep(400);
      requireAdmin();
      const orders = loadOrders();
      const order = orders.find((o) => o.id === orderId) ?? fail("not_found");
      if (order.payment_method !== "online" || order.payment_status === "unpaid") fail("not_refundable");
      if (stallOrderId && !order.stall_orders.some((s) => s.id === stallOrderId)) fail("not_found");
      const open = loadRefunds().filter((r) => r.order_id === orderId && r.status !== "failed").reduce((n, r) => n + r.amount_cents, 0);
      if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > order.total_cents - open) fail("bad_amount");
      const row = queueRefund(order, stallOrderId, amountCents, reason.trim() || "Refund") ?? fail("bad_amount");
      sendRefund(orders, row.id);
      saveOrders(orders);
    },

    async processRefunds() {
      await sleep(500);
      requireAdmin();
      const orders = loadOrders();
      const pending = loadRefunds().filter((r) => r.status === "pending");
      let sent = 0;
      for (const r of pending) if (sendRefund(orders, r.id)) sent += 1;
      saveOrders(orders);
      return { sent, failed: 0 };
    },

    async reportSales(from, to, stallId = null) {
      await sleep(120);
      if (stallId) requireStaff(stallId);
      else requireAdmin();
      return computeSalesRows(loadOrders(), from, to, stallId, loadCatalog().park.timezone);
    },

    async reportItems(from, to, stallId = null) {
      await sleep(80);
      if (stallId) requireStaff(stallId);
      else requireAdmin();
      return computeItemRows(loadOrders(), from, to, stallId, loadCatalog().park.timezone);
    },

    async reportHours(from, to, stallId = null) {
      await sleep(80);
      if (stallId) requireStaff(stallId);
      else requireAdmin();
      return computeHourRows(loadOrders(), from, to, stallId, loadCatalog().park.timezone);
    },

    async saveStall(row) {
      requireAdmin();
      editCatalog((c) => {
        const existing = row.id ? c.stalls.find((s) => s.id === row.id) : undefined;
        if (existing) Object.assign(existing, row);
        else {
          const slug = row.slug || slugify(row.name);
          c.stalls.push({
            id: slug,
            slug,
            tagline: null,
            cuisines: [],
            location_label: null,
            phone: null,
            instagram: null,
            logo_url: null,
            cover_url: null,
            is_veg_only: false,
            avg_prep_mins: null,
            is_open: true,
            is_active: true,
            sort_order: c.stalls.length + 1,
            ...row,
          });
        }
      });
    },

    async deleteStall(id) {
      requireAdmin();
      editCatalog((c) => {
        c.stalls = c.stalls.filter((s) => s.id !== id);
        c.menu_categories = c.menu_categories.filter((m) => m.stall_id !== id);
        c.menu_items = c.menu_items.filter((m) => m.stall_id !== id);
        c.banners = c.banners.filter((b) => b.stall_id !== id);
      });
    },

    async saveCategory(row) {
      requireAdmin();
      editCatalog((c) => {
        const existing = row.id ? c.menu_categories.find((m) => m.id === row.id) : undefined;
        if (existing) Object.assign(existing, row);
        else
          c.menu_categories.push({
            id: uid(),
            sort_order: c.menu_categories.filter((m) => m.stall_id === row.stall_id).length + 1,
            ...row,
          });
      });
    },

    async deleteCategory(id) {
      requireAdmin();
      editCatalog((c) => {
        c.menu_categories = c.menu_categories.filter((m) => m.id !== id);
        c.menu_items = c.menu_items.filter((m) => m.category_id !== id);
      });
    },

    async saveItem(row) {
      requireAdmin();
      editCatalog((c) => {
        const existing = row.id ? c.menu_items.find((m) => m.id === row.id) : undefined;
        if (existing) Object.assign(existing, row);
        else
          c.menu_items.push({
            id: uid(),
            description: null,
            diet: null,
            image_url: null,
            craving: null,
            is_available: true,
            is_featured: false,
            serves: null,
            size_label: null,
            sort_order: c.menu_items.filter((m) => m.category_id === row.category_id).length + 1,
            ...row,
          });
        if (row.id && c.placeholder_price_item_ids)
          c.placeholder_price_item_ids = c.placeholder_price_item_ids.filter((x) => x !== row.id);
      });
    },

    async deleteItem(id) {
      requireAdmin();
      editCatalog((c) => {
        c.menu_items = c.menu_items.filter((m) => m.id !== id);
      });
    },

    async saveBanner(row) {
      requireAdmin();
      editCatalog((c) => {
        const existing = row.id ? c.banners.find((b) => b.id === row.id) : undefined;
        if (existing) Object.assign(existing, row);
        else
          c.banners.push({
            id: uid(),
            subtitle: null,
            image_url: null,
            stall_id: null,
            menu_item_id: null,
            is_active: true,
            sort_order: c.banners.length + 1,
            ...row,
          });
      });
    },

    async deleteBanner(id) {
      requireAdmin();
      editCatalog((c) => {
        c.banners = c.banners.filter((b) => b.id !== id);
      });
    },

    async saveSettings(patch) {
      requireAdmin();
      editCatalog((c) => {
        Object.assign(c.park, patch);
      });
    },

    // ---------------------------------------------------------------- help & support
    async submitSupportRequest(input) {
      await sleep(400);
      const name = input.name.trim();
      const contact = input.contact.trim();
      const message = input.message.trim();
      if (!name) fail("name_required");
      if (contact.length < 3) fail("contact_required");
      if (message.length < 5) fail("message_too_short");
      if (message.length > 2000) fail("message_too_long");
      const all = read<SupportRequest[]>(K.support, []);
      const hourAgo = Date.now() - 60 * 60 * 1000;
      if (all.filter((r) => r.contact.toLowerCase() === contact.toLowerCase() && new Date(r.created_at).getTime() > hourAgo).length >= 5)
        fail("too_many_messages");
      const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
      const row: SupportRequest = {
        id: uid(),
        ref_no: `HS-${Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("")}`,
        customer_id: loadSession("customer")?.user_id ?? null,
        name: name.slice(0, 80),
        contact: contact.slice(0, 120),
        topic: input.topic,
        order_no: input.order_no?.trim().toUpperCase().slice(0, 20) || null,
        message,
        status: "new",
        created_at: now(),
        handled_at: null,
      };
      write(K.support, [row, ...all]);
      emit("support");
      return { id: row.id, ref_no: row.ref_no };
    },

    async listSupportRequests() {
      await sleep();
      requireAdmin();
      return read<SupportRequest[]>(K.support, []);
    },

    async setSupportRequestStatus(id, status) {
      requireAdmin();
      const all = read<SupportRequest[]>(K.support, []);
      const row = all.find((r) => r.id === id) ?? fail("not_found");
      row.status = status;
      row.handled_at = status === "new" ? null : now();
      write(K.support, all);
      emit("support");
    },

    onSupportChange: (cb) => subscribe("support", cb),

    // ---------------------------------------------------------------- coupons
    async listOffers() {
      const nowMs = Date.now();
      return loadCoupons().filter((c) => c.is_active && c.show_in_app && (!c.ends_at || new Date(c.ends_at).getTime() > nowMs));
    },

    async quoteCoupon(code, items) {
      await sleep(250);
      const { coupon, discount } = quote(code, loadSession("customer")?.user_id ?? null, items);
      return { code: coupon.code, title: coupon.title, stall_id: coupon.stall_id, discount_cents: discount };
    },

    async listCoupons() {
      requireAdmin();
      return loadCoupons()
        .map((c) => ({ ...c, used: usedCount(c.id) }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },

    async saveCoupon(row) {
      requireAdmin();
      const code = row.code.trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(code)) fail("Codes are 3–24 letters, digits, - or _.");
      const all = loadCoupons();
      if (all.some((c) => c.code === code && c.id !== row.id)) fail("That code already exists.");
      const existing = row.id ? all.find((c) => c.id === row.id) : undefined;
      if (existing) Object.assign(existing, row, { code });
      else
        all.push({
          id: uid(),
          description: null,
          min_order_cents: 0,
          max_discount_cents: null,
          stall_id: null,
          starts_at: null,
          ends_at: null,
          usage_limit: null,
          per_customer_limit: null,
          is_active: true,
          show_in_app: true,
          created_at: now(),
          ...row,
          code,
        });
      saveCoupons(all);
    },

    async deleteCoupon(id) {
      requireAdmin();
      saveCoupons(loadCoupons().filter((c) => c.id !== id));
    },

    // ---------------------------------------------------------------- photos
    async uploadImage(file) {
      requireAdmin();
      // Demo: keep the (already resized) photo in this browser as a data URL.
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new DemoError("Could not read that photo."));
        reader.readAsDataURL(file);
      });
    },

    // ---------------------------------------------------------------- stall logins
    async listStallLogins() {
      requireAdmin();
      const logins = loadLogins();
      return loadCatalog().stalls.map((s) => ({ stall_id: s.id, login: logins[s.id]?.login ?? null }));
    },

    async setStallLogin(stallId, login, password) {
      requireAdmin();
      const email = login.trim().toLowerCase();
      const logins = loadLogins();
      if (Object.entries(logins).some(([id, v]) => id !== stallId && v.login.toLowerCase() === email)) fail("login_taken");
      logins[stallId] = { login: email, hash: hashPassword(email, password) };
      write(K.stallLogins, logins);
      log("changed", "stall_login", stallId, `${loadCatalog().stalls.find((s) => s.id === stallId)?.name ?? stallId} (${email})`);
      // Anyone signed in as this stall with the old login is signed out.
      const current = loadSession("staff");
      if (current?.profile.role === "stall_staff" && current.staff_stall_ids.includes(stallId) && current.email !== email) saveSession("staff", null);
    },

    // ---------------------------------------------------------------- customers and activity
    async listCustomers(search, blockedOnly) {
      requireAdmin();
      const blocks = read<Record<string, Block>>(K.blocks, {});
      const me = loadSession("customer");
      const map = new Map<string, Customer>();
      const base = (id: string, at: string): Customer => ({
        id,
        full_name: null,
        phone: null,
        email: null,
        created_at: at,
        orders: 0,
        spent_cents: 0,
        last_order_at: null,
        blocked_at: blocks[id]?.at ?? null,
        block_reason: blocks[id]?.reason ?? null,
      });
      for (const o of [...loadOrders()].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
        const c = map.get(o.customer_id) ?? base(o.customer_id, o.created_at);
        c.full_name = o.customer_name;
        c.phone = o.customer_phone ?? c.phone;
        c.last_order_at = o.created_at;
        if (o.status !== "cancelled" && o.status !== "awaiting_payment") c.orders += 1;
        if (o.payment_method === "online") c.spent_cents += o.payment_status === "unpaid" ? 0 : o.total_cents - (o.refunded_cents ?? 0);
        else c.spent_cents += o.stall_orders.filter((s) => s.status === "completed").reduce((n, s) => n + stallDue(s), 0);
        map.set(o.customer_id, c);
      }
      if (me) map.set(me.user_id, { ...(map.get(me.user_id) ?? base(me.user_id, now())), email: me.email, ...(me.profile.full_name ? { full_name: me.profile.full_name } : {}) });
      const text = search.trim().toLowerCase();
      const digits = text.replace(/\D/g, "");
      return [...map.values()]
        .filter((c) => !blockedOnly || c.blocked_at)
        .filter(
          (c) =>
            !text ||
            (c.full_name ?? "").toLowerCase().includes(text) ||
            (c.email ?? "").toLowerCase().includes(text) ||
            (digits.length >= 3 && (c.phone ?? "").replace(/\D/g, "").includes(digits)),
        )
        .sort((a, b) => (b.last_order_at ?? "").localeCompare(a.last_order_at ?? ""));
    },

    async setCustomerBlocked(id, blocked, reason) {
      requireAdmin();
      const blocks = read<Record<string, Block>>(K.blocks, {});
      const name = loadOrders().find((o) => o.customer_id === id)?.customer_name ?? id;
      if (blocked) blocks[id] = { at: blocks[id]?.at ?? now(), reason: reason?.trim() || null };
      else delete blocks[id];
      write(K.blocks, blocks);
      log(blocked ? "added" : "deleted", "customer_blocks", id, name);
    },

    async listActivity(entities, before) {
      requireAdmin();
      return read<ActivityEntry[]>(K.activity, [])
        .filter((e) => (!entities || entities.includes(e.entity)) && (before === null || e.id < before))
        .slice(0, 100);
    },

    async resetDemo() {
      localStorage.removeItem(K.catalog);
      localStorage.removeItem(K.orders);
      localStorage.removeItem(K.support);
      localStorage.removeItem(K.coupons);
      localStorage.removeItem(K.stallLogins);
      localStorage.removeItem(K.refunds);
      localStorage.removeItem(K.favorites);
      localStorage.removeItem(K.ratings);
      localStorage.removeItem(K.blocks);
      localStorage.removeItem(K.activity);
      emit("catalog");
      emit("orders");
      emit("support");
      emit("coupons");
    },
  };
}
