"use client";

import Link from "next/link";
import { ArrowRight, Star } from "lucide-react";
import { dishBlurb, imageSrc, money, plural } from "@/lib/format";
import { useCatalog, useRatingSummary, useStallLive } from "@/lib/hooks";
import { availability } from "@/lib/stall-status";
import type { MenuItem, Stall } from "@/lib/types";
import { FavoriteButton } from "./favorite-button";
import { AddButton } from "./add-button";
import { buttonClass, cn, DietMark, FoodImage } from "./ui";

/** The dish page: /stall/<stall slug>/<dish slug>. Item ids are "<stall>.<dish slug>". */
export function dishHref(stall: Pick<Stall, "slug">, item: Pick<MenuItem, "id">) {
  const dot = item.id.indexOf(".");
  return `/stall/${stall.slug}/${dot >= 0 ? item.id.slice(dot + 1) : item.id}`;
}

/** Open now (with the typical wait from real tickets), busy, or closed; plus stars once ratings are public. */
export function OpenStatus({ stall, className, onDark = false }: { stall: Stall; className?: string; onDark?: boolean }) {
  const { index } = useCatalog();
  const live = useStallLive();
  const ratings = useRatingSummary();
  const a = availability(stall, {
    status: live.status.get(stall.id),
    wait: live.waits.get(stall.id),
    hours: index?.catalog.stall_hours ?? [],
    tz: index?.catalog.park.timezone ?? "America/Los_Angeles",
  });
  const r = ratings.get(stall.id);
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 font-semibold", onDark ? "text-white" : a.accepting ? "text-leaf-600" : "text-ink-500", className)}>
      <span className={cn("size-2 rounded-full", a.accepting ? (onDark ? "bg-leaf-300" : "bg-leaf-600") : "bg-ink-300")} aria-hidden />
      {a.accepting ? "Open now" : (a.label ?? "Closed")}
      {a.accepting && a.label && <span className={cn("font-medium", onDark ? "text-white/85" : "text-ink-700")}>· {a.label}</span>}
      {r && (
        <span className={cn("inline-flex items-center gap-0.5 font-bold", onDark ? "text-white" : "text-ink-900")} aria-label={`${r.avg_stars} out of 5 from ${r.ratings} ratings`}>
          · <Star className="size-3.5 fill-ember-500 text-ember-500" aria-hidden />
          {r.avg_stars.toFixed(1)} <span className={cn("font-medium", onDark ? "text-white/85" : "text-ink-500")}>({r.ratings})</span>
        </span>
      )}
    </span>
  );
}

/** Three dishes that show the range of a truck's menu: photographed, on now, featured first, one per menu section. */
export function truckDishes(items: MenuItem[]): MenuItem[] {
  const seen = new Set<string>();
  return items
    .filter((m) => m.image_url && m.is_available)
    .sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || a.sort_order - b.sort_order)
    .filter((m) => !seen.has(m.category_id) && seen.add(m.category_id))
    .slice(0, 3);
}

/**
 * A truck on the home page and the search landing: its food fills the window with the truck's own sign
 * on it, and three dishes sit on the counter below. The photo opens the menu, a dish opens that dish.
 */
export function TruckCard({ stall, items, as: Heading = "h2" }: { stall: Stall; items: MenuItem[]; as?: "h2" | "h3" }) {
  const dishes = truckDishes(items);
  return (
    <article className="flex flex-col overflow-hidden rounded-xl bg-surface-0 shadow-lg ring-1 ring-line">
      <div className="on-night group relative isolate flex min-h-56 flex-1 flex-col justify-between gap-8 overflow-hidden bg-night-900 p-4 text-white md:min-h-72">
        {/* No FoodImage here: its white-background blending would darken a photo laid over navy. */}
        {stall.cover_url && (
          <img
            src={imageSrc(stall.cover_url)!}
            alt=""
            className={cn(
              "absolute inset-0 -z-20 size-full object-cover transition-transform duration-300 ease-enter group-hover:scale-[1.04]",
              !stall.is_open && "opacity-60 grayscale",
            )}
          />
        )}
        <div aria-hidden className="truck-scrim absolute inset-0 -z-10" />
        {stall.logo_url ? (
          <img src={imageSrc(stall.logo_url)!} alt="" className="h-14 w-auto self-start rounded-sm bg-white p-0.5 shadow-md md:h-16" />
        ) : (
          <span />
        )}
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <Heading className="text-title text-balance md:text-display">
              <Link href={`/stall/${stall.slug}`} className="after:absolute after:inset-0 after:rounded-t-xl focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-4 focus-visible:after:outline-white">
                {stall.name}
              </Link>
            </Heading>
            <p className="mt-1 line-clamp-2 text-label font-medium text-pretty text-white/85">{stall.cuisines.join(", ")}</p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-small text-white">
              <OpenStatus stall={stall} onDark />
              <span aria-hidden>·</span>
              <span>{plural(items.length, "dish", "dishes")}</span>
            </p>
          </div>
          {/* Looks like a button but the whole photo is the link, so it stays a span. */}
          <span className={buttonClass("primary", "sm", "group-hover:bg-ember-400")} aria-hidden>
            Menu
            <ArrowRight className="size-4 transition-transform duration-150 ease-enter group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>

      {dishes.length === 3 && (
        <ul className="grid grid-cols-3 gap-3 p-4">
          {dishes.map((m) => (
            <li key={m.id}>
              <Link href={dishHref(stall, m)} className="group/dish block rounded-sm">
                <FoodImage
                  src={imageSrc(m.image_url)}
                  alt=""
                  className="aspect-[4/3] w-full rounded-sm [&>img]:transition-transform [&>img]:duration-300 [&>img]:ease-enter group-hover/dish:[&>img]:scale-[1.06]"
                />
                <span className="mt-2 line-clamp-2 min-h-8 text-small leading-4 font-semibold text-ink-900 group-hover/dish:underline">{m.name}</span>
                <span className="mt-0.5 block text-small font-bold text-ink-700 tabular-nums">{money(m.price_cents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** Photo-led dish tile used in rails and search results. */
export function DishCard({ item, stall, showStall = false, className }: { item: MenuItem; stall: Stall; showStall?: boolean; className?: string }) {
  return (
    <article className={cn("flex w-40 flex-col md:w-44", className)}>
      <div className="relative">
        <Link href={dishHref(stall, item)} className="block overflow-hidden rounded-lg" tabIndex={-1} aria-hidden>
          <FoodImage src={imageSrc(item.image_url)} alt="" className={cn("aspect-square w-full", !item.is_available && "opacity-50 grayscale")} />
        </Link>
        <AddButton item={item} stallOpen={stall.is_open} className="absolute right-2 -bottom-3" />
        <FavoriteButton target={{ menu_item_id: item.id }} name={item.name} className="absolute top-2 right-2" />
      </div>
      <div className="mt-5 flex items-start gap-1.5">
        <DietMark diet={item.diet} className="mt-0.5" />
        <h3 className="line-clamp-2 text-label leading-[1.2rem] font-bold text-ink-900">
          <Link href={dishHref(stall, item)} className="hover:underline">
            {item.name}
          </Link>
        </h3>
      </div>
      {showStall && <p className="mt-0.5 truncate text-small text-ink-500">{stall.name}</p>}
      <p className="mt-1 text-label font-bold text-ink-900 tabular-nums">{money(item.price_cents)}</p>
    </article>
  );
}

/** One line of a stall's menu: name, price, note on the left; photo with the ADD button on the right. */
export function MenuItemRow({ item, stall, highlighted }: { item: MenuItem; stall: Stall; highlighted?: boolean }) {
  const src = imageSrc(item.image_url);
  return (
    <li
      id={item.id}
      className={cn(
        "flex scroll-mt-40 items-start justify-between gap-4 py-5 transition-colors duration-700",
        highlighted && "-mx-3 rounded-lg bg-ember-50 px-3",
      )}
    >
      <div className={cn("min-w-0 flex-1", !item.is_available && "opacity-60")}>
        <DietMark diet={item.diet} />
        <h4 className="mt-1 text-[1.0625rem] leading-6 font-bold text-ink-900">
          <Link href={dishHref(stall, item)} className="hover:underline">
            {item.name}
          </Link>
        </h4>
        <p className="mt-0.5 text-[0.9375rem] font-semibold text-ink-900 tabular-nums">{money(item.price_cents)}</p>
        {dishBlurb(item) && <p className="mt-2 line-clamp-2 max-w-prose text-label font-normal text-ink-500">{dishBlurb(item)}</p>}
      </div>
      {src ? (
        <div className="relative shrink-0 pb-3">
          <Link href={dishHref(stall, item)} tabIndex={-1} aria-hidden className="block">
            <FoodImage src={src} alt="" className={cn("size-28 rounded-lg md:h-32 md:w-36", !item.is_available && "opacity-50 grayscale")} />
          </Link>
          <AddButton item={item} stallOpen={stall.is_open} className="absolute bottom-0 left-1/2 -translate-x-1/2" />
        </div>
      ) : (
        <AddButton item={item} stallOpen={stall.is_open} className="mt-1 shrink-0" />
      )}
    </li>
  );
}
