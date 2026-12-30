import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter/services.dart';

import '../data/catalog.dart';
import '../data/models.dart';
import '../state/app_state.dart';
import '../theme/tokens.dart';
import '../ui/kit.dart';
import 'account_screen.dart';
import 'dish_sheet.dart';
import 'search_screen.dart';

void openTruck(BuildContext context, Stall stall) =>
    Navigator.of(context).push(CupertinoPageRoute<void>(builder: (_) => TruckScreen(stallId: stall.id)));

/// Home, the client's approved design (client-review/combined-home-screen.png): a night band with
/// the table photo behind the logo, search + Veg, craving pills and a rail of real dishes with
/// price and Add; then photo truck cards and dish rails on white. Same as the Android app.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final cat = state.catalog;
    bool shown(MenuItem m) => state.vegOk(m) && m.imageUrl != null;

    // Band rail: the park's combo banners first, then featured dishes (real items only).
    final picks = <MenuItem>[
      for (final b in cat.banners)
        if (cat.itemById[b.menuItemId] case final m? when shown(m)) m,
    ];
    void fill(Iterable<MenuItem> from) {
      for (final m in from) {
        if (picks.length >= 8) return;
        if (!picks.any((x) => x.id == m.id)) picks.add(m);
      }
    }

    fill(cat.items.where((m) => m.isFeatured && shown(m)));
    if (picks.length < 3) fill(cat.items.where(shown));

    // Take turns between trucks so the rail shows the whole park, not one menu.
    final byStall = <String, List<MenuItem>>{};
    for (final m in picks) {
      byStall.putIfAbsent(m.stallId, () => []).add(m);
    }
    final rail = <MenuItem>[];
    for (var i = 0; rail.length < picks.length; i++) {
      for (final l in byStall.values) {
        if (i < l.length) rail.add(l[i]);
      }
    }

    final hearts = cat.items.where((m) => state.isFavouriteItem(m.id)).toList();

    return CupertinoPageScaffold(
      backgroundColor: OsColors.surface0,
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.light,
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(child: _NightBand(picks: rail)),
            if (cat.park.announcement != null) SliverToBoxAdapter(child: _Notice(cat.park.announcement!)),
            if (!cat.park.orderingEnabled)
              const SliverToBoxAdapter(child: _Notice('The park is not taking online orders right now. You can still browse the menus.')),
            const SliverToBoxAdapter(child: SectionTitle('Trucks at the park')),
            SliverToBoxAdapter(child: _Trucks(stalls: cat.stalls)),
            if (hearts.isNotEmpty) ...[
              const SliverToBoxAdapter(child: SectionTitle('Your favourites')),
              SliverToBoxAdapter(child: _DishRail(items: hearts)),
            ],
            for (final s in cat.stalls) ..._stallRail(context, cat, s, shown),
            SliverToBoxAdapter(child: _Signoff(bottomInset: MediaQuery.paddingOf(context).bottom)),
          ],
        ),
      ),
    );
  }

  List<Widget> _stallRail(BuildContext context, Catalog cat, Stall s, bool Function(MenuItem) shown) {
    final list = (cat.itemsByStall[s.id] ?? const <MenuItem>[]).where(shown).toList()
      ..sort((a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0));
    if (list.isEmpty) return const [];
    return [
      SliverToBoxAdapter(child: SectionTitle('From ${s.name}', action: 'Full menu', onAction: () => openTruck(context, s))),
      SliverToBoxAdapter(child: _DishRail(items: list.take(10).toList())),
    ];
  }
}

class _Notice extends StatelessWidget {
  const _Notice(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.fromLTRB(16, 20, 16, 0),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: OsColors.ember50, borderRadius: BorderRadius.circular(OsRadius.lg)),
        child: Row(children: [
          const Icon(CupertinoIcons.speaker_2_fill, color: OsColors.ember700, size: 18),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: OsText.label)),
        ]),
      );
}

// ==================================================================== the night band

class _NightBand extends StatelessWidget {
  const _NightBand({required this.picks});
  final List<MenuItem> picks;

  @override
  Widget build(BuildContext context) {
    final cat = AppScope.of(context).catalog;
    final park = cat.park;
    final top = MediaQuery.paddingOf(context).top;
    final w = MediaQuery.sizeOf(context).width;
    // The photo is wider than the screen and shifted left, so the dishes on the table sit on the right.
    final photoW = w * 1.42, photoH = photoW * 714 / 1280;

    return Container(
      decoration: const BoxDecoration(
        color: OsColors.night900,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(children: [
        Positioned(
          left: -w * 0.41,
          top: top - 40,
          width: photoW,
          height: photoH,
          child: Image.asset('assets/hero/table-night.jpg', fit: BoxFit.cover, excludeFromSemantics: true),
        ),
        // Darken the top (status bar) and the left (logo), and fade the bottom into the band.
        Positioned(
          left: 0,
          right: 0,
          top: 0,
          height: top - 40 + photoH + 1,
          child: const IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0x8C070B1F), Color(0x00070B1F), Color(0x00070B1F), OsColors.night900],
                  stops: [0, 0.34, 0.74, 0.98],
                ),
              ),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(colors: [Color(0xCC070B1F), Color(0x80070B1F), Color(0x00070B1F)], stops: [0, 0.4, 0.6]),
                ),
              ),
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.only(top: top + 12, bottom: 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Image.asset('assets/brand/logo-compact.png', width: 168, semanticLabel: park.name),
                          if (park.address != null) ...[
                            const SizedBox(height: 8),
                            Row(children: [
                              const Icon(CupertinoIcons.location, size: 15, color: OsColors.ember400),
                              const SizedBox(width: 4),
                              Flexible(
                                child: Text(park.address!,
                                    maxLines: 1, overflow: TextOverflow.ellipsis, style: OsText.weight(OsText.label, 500).copyWith(color: const Color(0xFFE4E8FA))),
                              ),
                            ]),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(width: 12),
                    const _Avatar(),
                  ],
                ),
              ),
              SizedBox(height: (photoH - 150).clamp(96, 180).toDouble()),
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 16),
                child: Row(children: [Expanded(child: _SearchBox()), SizedBox(width: 10), _VegSwitch()]),
              ),
              const SizedBox(height: 14),
              const _Pills(),
              const SizedBox(height: 18),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text('Every truck. One cart. One payment.', style: OsText.heading.copyWith(color: OsColors.surface0)),
              ),
              const SizedBox(height: 12),
              SizedBox(
                height: 236,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  clipBehavior: Clip.none,
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  itemCount: picks.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 12),
                  itemBuilder: (_, i) => _DishTile(item: picks[i], stall: cat.stallById[picks[i].stallId]!),
                ),
              ),
            ],
          ),
        ),
      ]),
    );
  }
}

class _Avatar extends StatelessWidget {
  const _Avatar();

  @override
  Widget build(BuildContext context) {
    final account = AppScope.of(context).account;
    return Press(
      semanticLabel: account == null ? 'Sign in' : 'Your account',
      onTap: () => Navigator.of(context).push(CupertinoPageRoute<void>(builder: (_) => const AccountScreen())),
      child: Container(
        width: 44,
        height: 44,
        decoration: BoxDecoration(shape: BoxShape.circle, color: const Color(0xD1131C45), border: Border.all(color: const Color(0x33FFFFFF))),
        alignment: Alignment.center,
        child: account == null
            ? const Icon(CupertinoIcons.person, color: OsColors.surface0, size: 22)
            : Text(account.initials, style: OsText.weight(OsText.label, 800).copyWith(color: OsColors.surface0)),
      ),
    );
  }
}

class _SearchBox extends StatelessWidget {
  const _SearchBox();

  @override
  Widget build(BuildContext context) => Press(
        scale: 0.98,
        semanticLabel: 'Search dishes and trucks',
        onTap: () => Navigator.of(context).push(CupertinoPageRoute<void>(builder: (_) => const SearchScreen())),
        child: Container(
          height: 54,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          decoration: BoxDecoration(
            color: OsColors.surface0,
            borderRadius: BorderRadius.circular(OsRadius.lg),
            boxShadow: const [BoxShadow(color: Color(0x99000000), blurRadius: 30, offset: Offset(0, 14), spreadRadius: -14)],
          ),
          child: Row(children: [
            const Icon(CupertinoIcons.search, color: OsColors.ink900, size: 21),
            const SizedBox(width: 11),
            Expanded(child: Text('Search dishes and trucks', maxLines: 1, overflow: TextOverflow.ellipsis, style: OsText.body.copyWith(color: OsColors.ink500))),
          ]),
        ),
      );
}

/// White Veg box with a small switch.
class _VegSwitch extends StatelessWidget {
  const _VegSwitch();

  @override
  Widget build(BuildContext context) {
    final on = AppScope.of(context).vegOnly;
    return Semantics(
      toggled: on,
      child: Press(
        semanticLabel: 'Veg only',
        onTap: () => AppScope.read(context).setVegOnly(!on),
        child: Container(
          width: 66,
          height: 54,
          decoration: BoxDecoration(color: OsColors.surface0, borderRadius: BorderRadius.circular(OsRadius.lg)),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text('Veg', style: OsText.weight(OsText.caption, 700).copyWith(color: on ? OsColors.leaf600 : OsColors.ink900)),
              const SizedBox(height: 4),
              AnimatedContainer(
                duration: OsMotion.popover,
                curve: OsMotion.move,
                width: 34,
                height: 20,
                padding: const EdgeInsets.all(2),
                alignment: on ? Alignment.centerRight : Alignment.centerLeft,
                decoration: BoxDecoration(color: on ? OsColors.leaf600 : const Color(0xFFDADDE8), borderRadius: BorderRadius.circular(99)),
                child: Container(
                  width: 16,
                  height: 16,
                  decoration: const BoxDecoration(
                    color: OsColors.surface0,
                    shape: BoxShape.circle,
                    boxShadow: [BoxShadow(color: Color(0x4D0E1330), blurRadius: 2, offset: Offset(0, 1))],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Craving pills: a round photo and the name. Opens every dish of that kind across the park.
class _Pills extends StatelessWidget {
  const _Pills();
  static const _first = ['curries', 'mandi', 'faloodas', 'pulav', 'combos'];

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final cat = state.catalog;
    int rank(Craving c) {
      final i = _first.indexOf(c.slug);
      return i < 0 ? _first.length : i;
    }

    final list = cat.cravings.where((c) => cat.items.any((m) => m.craving == c.slug && state.vegOk(m))).toList()..sort((a, b) => rank(a) - rank(b));
    if (list.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: list.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          final c = list[i];
          return Press(
            semanticLabel: c.name,
            onTap: () => Navigator.of(context).push(CupertinoPageRoute<void>(builder: (_) => CravingScreen(craving: c))),
            child: Container(
              padding: const EdgeInsets.fromLTRB(5, 0, 15, 0),
              decoration: BoxDecoration(
                color: const Color(0x14FFFFFF),
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: const Color(0x24FFFFFF)),
              ),
              child: Row(children: [
                ClipOval(child: FoodImage(c.imageUrl, width: 34, height: 34)),
                const SizedBox(width: 9),
                Text(c.name, style: OsText.weight(OsText.body, 600).copyWith(color: OsColors.surface0, fontSize: 15)),
              ]),
            ),
          );
        },
      ),
    );
  }
}

/// Dark photo card: dish photo, name, truck, price and an ember Add.
class _DishTile extends StatelessWidget {
  const _DishTile({required this.item, required this.stall});
  final MenuItem item;
  final Stall stall;
  static const _tall = {'faloodas', 'shakes-lassi', 'desserts'};

  @override
  Widget build(BuildContext context) {
    final photo = _MaybeGrey(grey: !item.isAvailable || !stall.isOpen, child: FoodImage(item.imageUrl));
    return Press(
      scale: 0.98,
      semanticLabel: item.name,
      onTap: () => showDish(context, item),
      child: Container(
        width: 198,
        decoration: BoxDecoration(color: OsColors.night800, borderRadius: BorderRadius.circular(22), border: Border.all(color: const Color(0x1FFFFFFF))),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // Plates sit low in the photos, under the text: enlarge and lift them. Tall glasses fill the card.
            if (_tall.contains(item.craving)) photo else Positioned(left: -50, top: -76, width: 298, height: 298, child: photo),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0x00070B1F), Color(0xCC070B1F), Color(0xF2070B1F)],
                  stops: [0.38, 0.68, 1],
                ),
              ),
            ),
            Positioned(
              left: 14,
              right: 10,
              bottom: 10,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(item.name,
                      maxLines: 2, overflow: TextOverflow.ellipsis, style: OsText.weight(OsText.bodyStrong, 700).copyWith(color: OsColors.surface0, fontSize: 17, height: 21 / 17)),
                  Text(stall.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: OsText.small.copyWith(color: const Color(0xFFCDD3EE))),
                  const SizedBox(height: 6),
                  Row(children: [
                    Expanded(
                      child: Text(money(item.priceCents),
                          style: OsText.weight(OsText.subheading, 800).copyWith(color: OsColors.surface0, fontSize: 19, fontFeatures: OsText.tabular)),
                    ),
                    AddButton(item: item, width: 92, height: 38, ember: true),
                  ]),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MaybeGrey extends StatelessWidget {
  const _MaybeGrey({required this.grey, required this.child});
  final bool grey;
  final Widget child;
  static const _grey = <double>[0.33, 0.33, 0.33, 0, 0, 0.33, 0.33, 0.33, 0, 0, 0.33, 0.33, 0.33, 0, 0, 0, 0, 0, 1, 0];

  @override
  Widget build(BuildContext context) => grey ? ColorFiltered(colorFilter: const ColorFilter.matrix(_grey), child: child) : child;
}

// ==================================================================== park body pieces

/// Photo truck cards: cover photo, the truck's logo badge, name and open status.
class _Trucks extends StatelessWidget {
  const _Trucks({required this.stalls});
  final List<Stall> stalls;

  @override
  Widget build(BuildContext context) {
    if (stalls.length <= 2) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(children: [
          for (final (i, s) in stalls.indexed) ...[
            if (i > 0) const SizedBox(width: 12),
            Expanded(child: _TruckTile(stall: s)),
          ],
        ]),
      );
    }
    return SizedBox(
      height: 126,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: stalls.length,
        separatorBuilder: (_, _) => const SizedBox(width: 12),
        itemBuilder: (_, i) => SizedBox(width: 190, child: _TruckTile(stall: stalls[i])),
      ),
    );
  }
}

class _TruckTile extends StatelessWidget {
  const _TruckTile({required this.stall});
  final Stall stall;

  @override
  Widget build(BuildContext context) {
    final count = AppScope.of(context).catalog.itemsByStall[stall.id]?.length ?? 0;
    final reason = stall.closedReason();
    final dot = switch (reason) {
      null => const Color(0xFF3FD98A),
      ClosedReason.paused => OsColors.ember400,
      _ => OsColors.ink300,
    };
    return Press(
      scale: 0.98,
      semanticLabel: '${stall.name} menu, $count dishes',
      onTap: () => openTruck(context, stall),
      child: Container(
        height: 126,
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), color: OsColors.night800),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          fit: StackFit.expand,
          children: [
            _MaybeGrey(grey: !stall.isOpen, child: FoodImage(stall.coverUrl)),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x00070B1F), Color(0xE6070B1F)], stops: [0.25, 0.88]),
              ),
            ),
            if (stall.logoUrl != null)
              Positioned(
                left: 10,
                top: 10,
                child: Container(
                  height: 36,
                  padding: const EdgeInsets.all(1.5),
                  decoration: BoxDecoration(color: OsColors.surface0, borderRadius: BorderRadius.circular(10)),
                  child: ClipRRect(borderRadius: BorderRadius.circular(8.5), child: FoodImage(stall.logoUrl, fit: BoxFit.contain)),
                ),
              ),
            Positioned(
              left: 13,
              right: 10,
              bottom: 10,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(stall.name,
                      maxLines: 1, overflow: TextOverflow.ellipsis, style: OsText.weight(OsText.bodyStrong, 800).copyWith(color: OsColors.surface0, fontSize: 17, height: 21 / 17)),
                  Row(children: [
                    Container(width: 8, height: 8, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(stall.isOpen ? 'Open now' : stall.statusLabel,
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: OsText.weight(OsText.small, 600).copyWith(color: OsColors.surface0)),
                    ),
                  ]),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Photo cards in a sideways rail: price on the photo, heart top-right, name and truck below.
class _DishRail extends StatelessWidget {
  const _DishRail({required this.items});
  final List<MenuItem> items;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: 222,
        child: EdgeFade(
          child: ListView.separated(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            scrollDirection: Axis.horizontal,
            itemCount: items.length,
            separatorBuilder: (_, _) => const SizedBox(width: 14),
            itemBuilder: (_, i) => SizedBox(width: 162, child: _DishCard(item: items[i])),
          ),
        ),
      );
}

class _DishGrid extends StatelessWidget {
  const _DishGrid({required this.items});
  final List<MenuItem> items;

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) {
      return SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Text('No dishes here with Veg on.', textAlign: TextAlign.center, style: OsText.body.copyWith(color: OsColors.ink500)),
        ),
      );
    }
    return SliverPadding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      sliver: SliverGrid.builder(
        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 2, mainAxisExtent: 250, crossAxisSpacing: 14, mainAxisSpacing: 18),
        itemCount: items.length,
        itemBuilder: (_, i) => _DishCard(item: items[i]),
      ),
    );
  }
}

class _DishCard extends StatelessWidget {
  const _DishCard({required this.item});
  final MenuItem item;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final stall = state.catalog.stallById[item.stallId];
    final fav = state.isFavouriteItem(item.id);
    return Press(
      scale: 0.97,
      onTap: () => showDish(context, item),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AspectRatio(
            aspectRatio: 1,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(20),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  FoodImage(item.imageUrl),
                  const DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        stops: [0.5, 1],
                        colors: [Color(0x000B1230), Color(0xD90B1230)],
                      ),
                    ),
                  ),
                  Positioned(
                    left: 12,
                    bottom: 10,
                    child: Text(money(item.priceCents),
                        style: OsText.weight(OsText.heading, 800).copyWith(color: OsColors.surface0, fontFeatures: OsText.tabular, letterSpacing: -0.4)),
                  ),
                  Positioned(
                    top: 4,
                    right: 4,
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () {
                        HapticFeedback.lightImpact();
                        AppScope.read(context).toggleFavouriteItem(item.id);
                      },
                      child: Semantics(
                        button: true,
                        label: fav ? 'Remove from favourites' : 'Add to favourites',
                        child: SizedBox(
                          width: 44,
                          height: 44,
                          child: AnimatedSwitcher(
                            duration: OsMotion.popover,
                            transitionBuilder: (c, a) => ScaleTransition(scale: Tween(begin: 0.5, end: 1.0).animate(CurvedAnimation(parent: a, curve: OsMotion.enter)), child: c),
                            child: Icon(
                              fav ? CupertinoIcons.heart_fill : CupertinoIcons.heart,
                              key: ValueKey(fav),
                              color: fav ? const Color(0xFFFF5A6E) : OsColors.surface0,
                              size: 24,
                              shadows: const [Shadow(color: Color(0x660B1230), blurRadius: 8)],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  if (!item.isAvailable)
                    const ColoredBox(color: Color(0x99FFFFFF), child: Center(child: Pill('Sold out', color: OsColors.night900, textColor: OsColors.surface0))),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(item.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: OsText.weight(OsText.bodyStrong, 800)),
          const SizedBox(height: 2),
          Row(
            children: [
              DietMark(item.diet, size: 13),
              if (item.diet != null) const SizedBox(width: 5),
              Expanded(
                child: Text(
                  [stall?.name, item.sizeLabel ?? (item.serves == null ? null : 'Serves ${item.serves}')].whereType<String>().join(' · '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: OsText.small,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Big quiet sign-off at the bottom of the scroll, like a poster on the wall.
class _Signoff extends StatelessWidget {
  const _Signoff({required this.bottomInset});
  final double bottomInset;

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(20, 48, 20, bottomInset + 96),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Every truck.\nOne cart.', style: OsText.weight(OsText.display, 800).copyWith(fontSize: 44, height: 1.0, color: OsColors.surface2, letterSpacing: -1.6)),
            const SizedBox(height: 10),
            Text('Made for nights at Open Sky Food Park, Milpitas', style: OsText.small.copyWith(color: OsColors.ink300)),
          ],
        ),
      );
}

// ==================================================================== dishes of one kind

/// Every dish of one craving ("Curries"), across all trucks.
class CravingScreen extends StatelessWidget {
  const CravingScreen({super.key, required this.craving});
  final Craving craving;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final items = state.catalog.items.where((m) => m.craving == craving.slug && state.vegOk(m)).toList();
    return CupertinoPageScaffold(
      backgroundColor: OsColors.surface0,
      navigationBar: CupertinoNavigationBar(middle: Text(craving.name), backgroundColor: OsColors.surface0, border: null),
      child: SafeArea(
        bottom: false,
        child: CustomScrollView(slivers: [
          const SliverToBoxAdapter(child: SizedBox(height: 12)),
          _DishGrid(items: items),
          const SliverToBoxAdapter(child: SizedBox(height: 150)),
        ]),
      ),
    );
  }
}

// ==================================================================== one truck

/// A truck's page: cover, details, section chips and the whole menu.
class TruckScreen extends StatefulWidget {
  const TruckScreen({super.key, required this.stallId});
  final String stallId;

  @override
  State<TruckScreen> createState() => _TruckScreenState();
}

class _TruckScreenState extends State<TruckScreen> {
  /// A menu category id. null = the whole menu.
  String? _filter;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final cat = state.catalog;
    final stall = cat.stallById[widget.stallId]!;
    final sections = [
      for (final c in cat.categoriesByStall[stall.id] ?? const <MenuCategory>[])
        if (_filter == null || _filter == c.id)
          (c, (cat.itemsByStall[stall.id] ?? const <MenuItem>[]).where((m) => m.categoryId == c.id && state.vegOk(m)).toList()),
    ].where((s) => s.$2.isNotEmpty).toList();

    return CupertinoPageScaffold(
      backgroundColor: OsColors.surface0,
      navigationBar: CupertinoNavigationBar(
        middle: Text(stall.name),
        backgroundColor: OsColors.surface0,
        border: null,
        trailing: CupertinoButton(
          padding: EdgeInsets.zero,
          minimumSize: const Size(44, 44),
          onPressed: () => Navigator.of(context).push(CupertinoPageRoute<void>(builder: (_) => SearchScreen(stallId: stall.id))),
          child: const Icon(CupertinoIcons.search, color: OsColors.ink900, size: 22, semanticLabel: 'Search this menu'),
        ),
      ),
      child: SafeArea(
        bottom: false,
        child: CustomScrollView(slivers: [
          SliverToBoxAdapter(child: _TruckHeader(stall: stall)),
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.only(top: 18),
              child: _SectionChips(
                stallId: stall.id,
                selected: _filter,
                onPick: (f) => setState(() => _filter = f == _filter ? null : f),
              ),
            ),
          ),
          if (sections.isEmpty)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 40, 24, 0),
                child: Text(state.vegOnly ? 'No veg dishes here. Switch Veg off on Home to see the full menu.' : 'Nothing on this menu yet.',
                    textAlign: TextAlign.center, style: OsText.body.copyWith(color: OsColors.ink500)),
              ),
            ),
          for (final (c, items) in sections) ...[
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 26, 16, 4),
                child: Row(children: [
                  Expanded(child: Text(c.name, style: OsText.heading)),
                  Text('${items.length}', style: OsText.small),
                ]),
              ),
            ),
            SliverList.separated(
              itemCount: items.length,
              separatorBuilder: (_, _) => const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: SizedBox(height: 1, child: ColoredBox(color: OsColors.line))),
              itemBuilder: (_, i) => _MenuRow(item: items[i]),
            ),
          ],
          const SliverToBoxAdapter(child: SizedBox(height: 150)),
        ]),
      ),
    );
  }
}

/// The truck's menu sections as chips; tapping one shows only that section.
class _SectionChips extends StatelessWidget {
  const _SectionChips({required this.stallId, required this.selected, required this.onPick});
  final String stallId;
  final String? selected;
  final ValueChanged<String?> onPick;

  @override
  Widget build(BuildContext context) {
    final cat = AppScope.of(context).catalog;
    final chips = <(String?, String)>[(null, 'All'), for (final c in cat.categoriesByStall[stallId] ?? const <MenuCategory>[]) (c.id, c.name)];
    return SizedBox(
      height: 40,
      child: EdgeFade(
        child: ListView.separated(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          scrollDirection: Axis.horizontal,
          itemCount: chips.length,
          separatorBuilder: (_, _) => const SizedBox(width: 8),
          itemBuilder: (_, i) {
            final (id, label) = chips[i];
            final on = id == selected;
            return Press(
              onTap: () => onPick(id),
              child: AnimatedContainer(
                duration: OsMotion.press,
                padding: const EdgeInsets.symmetric(horizontal: 15),
                alignment: Alignment.center,
                decoration: BoxDecoration(color: on ? OsColors.night900 : OsColors.surface1, borderRadius: BorderRadius.circular(99)),
                child: Text(label, style: OsText.weight(OsText.label, 700).copyWith(color: on ? OsColors.surface0 : OsColors.ink700)),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _TruckHeader extends StatelessWidget {
  const _TruckHeader({required this.stall});
  final Stall stall;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: OsColors.surface0,
            borderRadius: BorderRadius.circular(OsRadius.xl),
            border: Border.all(color: OsColors.line),
            boxShadow: const [BoxShadow(color: Color(0x140E1330), blurRadius: 24, offset: Offset(0, 10), spreadRadius: -12)],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (stall.coverUrl != null) ...[
                ClipRRect(
                  borderRadius: BorderRadius.circular(OsRadius.md),
                  child: AspectRatio(aspectRatio: 2, child: _MaybeGrey(grey: !stall.isOpen, child: FoodImage(stall.coverUrl))),
                ),
                const SizedBox(height: 14),
              ],
              Row(
                children: [
                  ClipOval(child: FoodImage(stall.logoUrl, width: 56, height: 56)),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(stall.name, style: OsText.title),
                        if (stall.tagline != null) Text(stall.tagline!, style: OsText.label.copyWith(color: OsColors.ink700, fontWeight: FontWeight.w500)),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(stall.cuisines.join(' · '), style: OsText.small),
              const SizedBox(height: 10),
              const SizedBox(height: 1, width: double.infinity, child: ColoredBox(color: OsColors.line)),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: Row(children: [
                      Flexible(child: OpenStatus(stall.isOpen, label: stall.statusLabel)),
                      const SizedBox(width: 8),
                      _TruckHeart(stallId: stall.id, name: stall.name),
                    ]),
                  ),
                  if (stall.phone != null)
                    Row(children: [
                      const Icon(CupertinoIcons.phone_fill, size: 14, color: OsColors.ink700),
                      const SizedBox(width: 4),
                      Text(stall.phone!, style: OsText.weight(OsText.small, 700).copyWith(color: OsColors.ink700)),
                    ]),
                ],
              ),
            ],
          ),
        ),
      );
}

/// One dish in a truck's menu: details on the left, photo with the ADD button on the right.
class _MenuRow extends StatelessWidget {
  const _MenuRow({required this.item});
  final MenuItem item;

  @override
  Widget build(BuildContext context) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => showDish(context, item),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 18, 16, 18),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Opacity(
                  opacity: item.isAvailable ? 1 : 0.55,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      DietMark(item.diet),
                      if (item.diet != null) const SizedBox(height: 6),
                      Text(item.name, style: OsText.weight(OsText.subheading, 700)),
                      const SizedBox(height: 4),
                      Text(money(item.priceCents), style: OsText.weight(OsText.bodyStrong, 700).copyWith(fontFeatures: OsText.tabular)),
                      if (item.blurb != null) ...[
                        const SizedBox(height: 8),
                        Text(item.blurb!, maxLines: 2, overflow: TextOverflow.ellipsis, style: OsText.label.copyWith(color: OsColors.ink500, fontWeight: FontWeight.w400)),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 14),
              SizedBox(
                width: 132,
                height: 150,
                child: Stack(
                  clipBehavior: Clip.none,
                  alignment: Alignment.topCenter,
                  children: [
                    if (item.imageUrl != null)
                      ClipRRect(borderRadius: BorderRadius.circular(18), child: FoodImage(item.imageUrl, width: 132, height: 132)),
                    Positioned(bottom: 0, child: AddButton(item: item, width: 104)),
                  ],
                ),
              ),
            ],
          ),
        ),
      );
}

/// Saves a truck to favourites (Account → Favourites). Signed out, it says where to sign in.
class _TruckHeart extends StatelessWidget {
  const _TruckHeart({required this.stallId, required this.name});
  final String stallId, name;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final on = state.isFavouriteStall(stallId);
    return Press(
      semanticLabel: on ? 'Remove $name from favourites' : 'Save $name to favourites',
      onTap: () {
        final s = AppScope.read(context);
        if (s.account == null) {
          showCupertinoDialog<void>(
            context: context,
            builder: (c) => CupertinoAlertDialog(
              title: const Text('Sign in to save favourites'),
              content: const Text('Your favourites are kept with your account. Sign in from the Account tab.'),
              actions: [CupertinoDialogAction(isDefaultAction: true, onPressed: () => Navigator.of(c).pop(), child: const Text('OK'))],
            ),
          );
          return;
        }
        HapticFeedback.lightImpact();
        s.toggleFavouriteStall(stallId);
      },
      child: Padding(
        padding: const EdgeInsets.all(6),
        child: Icon(on ? CupertinoIcons.heart_fill : CupertinoIcons.heart, size: 20, color: on ? OsColors.chili600 : OsColors.ink500),
      ),
    );
  }
}
