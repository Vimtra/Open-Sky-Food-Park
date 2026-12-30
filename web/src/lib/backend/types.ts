import type {
  ActivityEntry,
  Banner,
  Catalog,
  Coupon,
  CouponQuote,
  Customer,
  Favorite,
  HourRow,
  ItemSalesRow,
  OrderRating,
  PopularItem,
  RatingSummary,
  StallStatus,
  StallWait,
  OrderStatus,
  Refund,
  SalesRow,
  CouponWithUse,
  MenuCategory,
  MenuItem,
  Order,
  Park,
  PlaceOrderInput,
  PlaceOrderResult,
  Session,
  Stall,
  StallLogin,
  StallTicket,
  SupportRequest,
  SupportRequestInput,
  SupportStatus,
  TicketStatus,
} from "../types";

export type Unsubscribe = () => void;

/**
 * Which sign-in the caller means. The customer site and the stall/admin tools keep
 * separate sessions in demo mode so both can be open side by side in one browser.
 * With Supabase there is a single auth session and both areas return it.
 */
export type Area = "customer" | "staff";

export type PaymentStart =
  | { kind: "demo" }
  | { kind: "stripe"; client_secret: string; publishable_key: string };

/** Where an online payment stands, as Stripe reports it. `paid` means the order is now marked paid. */
export type PaymentCheck = "paid" | "processing" | "failed" | "waiting";

/** Rows saved from the admin panel. Omit `id` to create. */
export type StallInput = Partial<Stall> & Pick<Stall, "name">;
export type CategoryInput = Partial<MenuCategory> & Pick<MenuCategory, "stall_id" | "name">;
export type ItemInput = Partial<MenuItem> & Pick<MenuItem, "stall_id" | "category_id" | "name" | "price_cents">;
export type BannerInput = Partial<Banner> & Pick<Banner, "title">;
export type CouponInput = Partial<Coupon> & Pick<Coupon, "code" | "title" | "kind" | "value">;

/** A dish's option groups as saved from the admin panel or stall dashboard. Omit ids to create. */
export interface OptionGroupInput {
  id?: string;
  name: string;
  min_select: number;
  max_select: number;
  options: { id?: string; name: string; price_cents: number; is_default: boolean; is_available: boolean }[];
}

/** Admin order search. Dates are "YYYY-MM-DD" in the park's time zone. */
export interface OrderSearch {
  text?: string;
  status?: OrderStatus | "all";
  stall_id?: string | null;
  payment?: "all" | "online" | "pay_at_stall" | "refunds";
  from?: string | null;
  to?: string | null;
}

/** Applies an OrderSearch to orders already loaded (both backends use it, so results match). */
export function filterOrders(orders: Order[], f: OrderSearch, dayOf: (iso: string) => string): Order[] {
  const text = (f.text ?? "").trim().toLowerCase();
  const digits = text.replace(/\D/g, "");
  return orders.filter((o) => {
    if (f.status && f.status !== "all" && o.status !== f.status) return false;
    if (f.stall_id && !o.stall_orders.some((s) => s.stall_id === f.stall_id)) return false;
    if (f.payment === "online" && o.payment_method !== "online") return false;
    if (f.payment === "pay_at_stall" && o.payment_method !== "pay_at_stall") return false;
    if (f.payment === "refunds" && !((o.refunded_cents ?? 0) > 0 || o.payment_status === "refunded")) return false;
    const day = dayOf(o.created_at);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    if (text) {
      const hit =
        o.order_no.toLowerCase().includes(text) ||
        o.customer_name.toLowerCase().includes(text) ||
        (digits.length >= 3 && (o.customer_phone ?? "").replace(/\D/g, "").includes(digits)) ||
        o.stall_orders.some((s) => `#${s.token_no}` === text);
      if (!hit) return false;
    }
    return true;
  });
}

/**
 * Everything the UI needs from the data layer. Two implementations:
 *  - demo.ts: seed catalog + localStorage, no network
 *  - supabase.ts: the shared database (see supabase/migrations)
 */
export interface Backend {
  readonly mode: "demo" | "supabase";

  // catalog
  getCatalog(): Promise<Catalog>;
  onCatalogChange(cb: () => void): Unsubscribe;

  // sign-in
  getSession(area: Area): Promise<Session | null>;
  onSessionChange(cb: () => void): Unsubscribe;
  /**
   * Google sign-in. With Supabase this leaves the page for Google and comes back to
   * `returnTo` (a same-site path) signed in; in demo mode it signs in at once.
   */
  signInWithGoogle(area: Area, returnTo: string): Promise<void>;
  requestOtp(phone: string): Promise<void>;
  verifyOtp(phone: string, code: string): Promise<Session>;
  signInWithPassword(email: string, password: string): Promise<Session>;
  /** Demo mode only: step into the admin panel without credentials. Stalls always sign in with their own login. */
  demoStaffSignIn(role: "admin"): Promise<Session>;
  updateProfile(area: Area, patch: { full_name: string }): Promise<void>;
  signOut(area: Area): Promise<void>;

  // customer orders
  placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult>;
  listMyOrders(): Promise<Order[]>;
  getOrder(id: string): Promise<Order | null>;
  onOrdersChange(cb: () => void): Unsubscribe;
  cancelOrder(id: string): Promise<void>;
  startPayment(orderId: string): Promise<PaymentStart>;
  /** Asks the server to check a Stripe payment and mark the order paid if it went through. */
  checkPayment(orderId: string, paymentIntentId: string): Promise<PaymentCheck>;
  /** Demo mode only: stands in for the payment provider confirming the charge. */
  confirmDemoPayment(orderId: string): Promise<void>;

  // stall staff
  listStallTickets(stallId: string): Promise<StallTicket[]>;
  /** prepMins (1–120) is stored when accepting (status "preparing"): the customer sees "Ready by …". */
  setStallOrderStatus(stallOrderId: string, status: TicketStatus, prepMins?: number): Promise<void>;
  setItemAvailable(itemId: string, available: boolean): Promise<void>;
  setStallOpen(stallId: string, open: boolean): Promise<void>;

  // favourites, ratings, live truck info (contract v1.6)
  /** The signed-in customer's saved dishes and trucks. Empty when signed out. */
  listFavorites(): Promise<Favorite[]>;
  setFavorite(target: { menu_item_id?: string; stall_id?: string }, on: boolean): Promise<void>;
  listMyRatings(orderId: string): Promise<OrderRating[]>;
  rateStallOrder(stallOrderId: string, stars: number, comment: string | null): Promise<void>;
  getRatingSummary(): Promise<RatingSummary[]>;
  getStallStatus(): Promise<StallStatus[]>;
  getWaitTimes(): Promise<StallWait[]>;
  /** Dishes with at least 3 real orders in the last 30 days, most ordered first. */
  popularItems(limit?: number): Promise<PopularItem[]>;
  /** Admin or that truck's staff: replace a dish's option groups. */
  saveItemOptions(itemId: string, groups: OptionGroupInput[]): Promise<void>;

  // coupons
  /** Coupons the park lists under "Offers" (active, listed, not expired). */
  listOffers(): Promise<Coupon[]>;
  /** Checks a code against the cart and returns the discount, or throws a coupon_* error. */
  quoteCoupon(code: string, items: { menu_item_id: string; qty: number; option_ids?: string[] }[]): Promise<CouponQuote>;

  // help & support
  /** Sends a Contact us message. Works signed in or not. */
  submitSupportRequest(input: SupportRequestInput): Promise<{ id: string; ref_no: string }>;

  // admin
  listAllOrders(): Promise<Order[]>;
  /** Up to 500 orders matching the filter, newest first. */
  searchOrders(filter: OrderSearch): Promise<Order[]>;
  /** Refunds for one order, or every refund (newest first, up to 200). */
  listRefunds(orderId?: string): Promise<Refund[]>;
  /** Admin: refund part or all of a paid online order, and send it to Stripe straight away. */
  requestRefund(orderId: string, stallOrderId: string | null, amountCents: number, reason: string): Promise<void>;
  /** Admin: send every queued refund (e.g. from trucks rejecting paid orders) to Stripe. */
  processRefunds(): Promise<{ sent: number; failed: number }>;
  /** Reports (admin: stallId null for the whole park; staff: their own truck). */
  reportSales(from: string, to: string, stallId?: string | null): Promise<SalesRow[]>;
  reportItems(from: string, to: string, stallId?: string | null): Promise<ItemSalesRow[]>;
  reportHours(from: string, to: string, stallId?: string | null): Promise<HourRow[]>;
  listCoupons(): Promise<CouponWithUse[]>;
  saveCoupon(row: CouponInput): Promise<void>;
  deleteCoupon(id: string): Promise<void>;
  /** Uploads a photo (already resized in the browser) and returns the URL to store. */
  uploadImage(file: Blob, folder: "dishes" | "stalls" | "promos"): Promise<string>;
  /** One login per stall: stall staff sign in at /partner with it and see only their stall. */
  listStallLogins(): Promise<StallLogin[]>;
  setStallLogin(stallId: string, login: string, password: string): Promise<void>;
  listSupportRequests(): Promise<SupportRequest[]>;
  setSupportRequestStatus(id: string, status: SupportStatus): Promise<void>;
  onSupportChange(cb: () => void): Unsubscribe;
  saveStall(row: StallInput): Promise<void>;
  deleteStall(id: string): Promise<void>;
  saveCategory(row: CategoryInput): Promise<void>;
  deleteCategory(id: string): Promise<void>;
  saveItem(row: ItemInput): Promise<void>;
  deleteItem(id: string): Promise<void>;
  saveBanner(row: BannerInput): Promise<void>;
  deleteBanner(id: string): Promise<void>;
  saveSettings(patch: Partial<Park>): Promise<void>;
  /** Admin: customers by latest order (up to 200), found by name, email or phone. */
  listCustomers(search: string, blockedOnly: boolean): Promise<Customer[]>;
  /** Admin: stop (or allow again) new orders from one customer. */
  setCustomerBlocked(id: string, blocked: boolean, reason: string | null): Promise<void>;
  /** Admin: who changed what, newest first, 100 at a time. `before` is the last id already shown. */
  listActivity(entities: string[] | null, before: number | null): Promise<ActivityEntry[]>;
  /** Demo mode only: wipe local orders and edits back to the seed catalog. */
  resetDemo(): Promise<void>;
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** "(408) 555-0101" -> "+14085550101". Returns null when it is not a usable number. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

/** "+14085550101" -> "(408) 555-0101" */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}
