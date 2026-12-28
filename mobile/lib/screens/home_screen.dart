import 'package:material_ui/material_ui.dart';

import '../data/catalog.dart';
import '../data/models.dart';
import '../state/app_state.dart';
import '../theme/tokens.dart';
import '../ui/reveal.dart';
import '../ui/routes.dart';
import '../ui/widgets.dart';

/// App home, the client's approved design (client-review/combined-home-screen-android.png):
/// a night band with the table photo behind the logo, search + Veg, craving pills and a rail of
/// real dishes with price and Add, then photo truck cards and each truck's picks on white.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, this.onOpenAccount});
  final VoidCallback? onOpenAccount;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final c = app.catalog;
    bool shown(MenuItem m) => app.vegOk(m) && m.imageUrl != null;

    // Band rail: the park's combo banners first, then featured dishes (real items only).
    final picks = <MenuItem>[
      for (final b in c.banners)
        if (c.itemById[b.menuItemId] case final m? when shown(m)) m,
    ];
    for (final m in c.items.where((m) => m.isFeatured && shown(m))) {
      if (picks.length >= 8) break;
      if (!picks.any((x) => x.id == m.id)) picks.add(m);
    }
    if (picks.length < 3) {
      for (final m in c.items.where(shown)) {
        if (picks.length >= 8) break;
        if (!picks.any((x) => x.id == m.id)) picks.add(m);
      }
    }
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

    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(child: _Band(picks: rail, onOpenAccount: onOpenAccount)),
        SliverList.list(children: [
          const SizedBox(height: 24),
          if (c.park.announcement != null) _notice(c.park.announcement!),
          if (!c.park.orderingEnabled) _notice('The park is not taking online orders right now. You can still browse the menus.'),
          SectionTitle('Trucks at the park'),
          const SizedBox(height: 10),
          _Trucks(stalls: c.stalls),
          const SizedBox(height: 32),
          for (final s in c.stalls) ..._stallRail(context, c, s, shown),
          _HowItWorks(tableService: c.park.tableServiceEnabled),
          const SizedBox(height: 110),
        ]),
      ],
    );
  }

  List<Widget> _stallRail(BuildContext context, Catalog c, Stall s, bool Function(MenuItem) shown) {
    final list = (c.itemsByStall[s.id] ?? const <MenuItem>[]).where(shown).toList()
      ..sort((a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0));
    if (list.isEmpty) return const [];
    return [
      Rail(
        title: 'From ${s.name}',
        action: 'Full menu',
        onAction: () => openStall(context, s),
        children: [for (final m in list.take(10)) DishCard(item: m, stall: s)],
      ),
      const SizedBox(height: 32),
    ];
  }

  Widget _notice(String text) => Container(
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: OsColors.ember50, borderRadius: BorderRadius.circular(OsRadius.md), border: Border.all(color: OsColors.ember100)),
        child: Text(text, style: OsText.weight(OsText.label, 500)),
      );
}

// ---------------------------------------------------------------- night band

class _Band extends StatelessWidget {
  const _Band({required this.picks, required this.onOpenAccount});
  final List<MenuItem> picks;
  final VoidCallback? onOpenAccount;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final c = app.catalog;
    final park = c.park;
    final top = MediaQuery.paddingOf(context).top;
    final w = MediaQuery.sizeOf(context).width;
    // The photo is wider than the screen and shifted left, so the dishes on the table sit on the right.
    final photoW = w * 1.42, photoH = photoW * 714 / 1280;
    final account = app.account;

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
        // Darken the top (status bar), the left (logo) and fade the bottom into the band.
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
                  gradient: LinearGradient(
                    colors: [Color(0xCC070B1F), Color(0x80070B1F), Color(0x00070B1F)],
                    stops: [0, 0.4, 0.6],
                  ),
                ),
              ),
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.only(top: top + 12, bottom: 24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Image.asset('assets/brand/logo-compact.png', width: 168, semanticLabel: park.name),
                    const SizedBox(height: 8),
                    if (park.address != null)
                      Row(children: [
                        const Icon(Icons.place_outlined, size: 16, color: OsColors.ember400),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(park.address!, maxLines: 1, overflow: TextOverflow.ellipsis,
                              style: OsText.weight(OsText.label, 500).copyWith(color: const Color(0xFFE4E8FA))),
                        ),
                      ]),
                  ]),
                ),
                if (AppState.demo) ...[
                  Container(
                    margin: const EdgeInsets.only(top: 12, right: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(color: OsColors.ember500, borderRadius: BorderRadius.circular(99)),
                    child: Text('DEMO', style: OsText.weight(OsText.caption, 800).copyWith(color: OsColors.night900, fontSize: 10, letterSpacing: 0.6)),
                  ),
                ],
                Pressable(
                  semanticLabel: 'Account',
                  onTap: onOpenAccount,
                  child: Container(
                    width: 44,
                    height: 44,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: OsColors.night800.withValues(alpha: 0.82),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
                    ),
                    child: account == null
                        ? const Icon(Icons.person_outline, color: Colors.white)
                        : Text(account.initials, style: OsText.weight(OsText.label, 800).copyWith(color: Colors.white)),
                  ),
                ),
              ]),
            ),
            SizedBox(height: (photoH - 40 - 110).clamp(96, 180).toDouble()),
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16),
              child: Row(children: [Expanded(child: _SearchBox()), SizedBox(width: 10), _VegSwitch()]),
            ),
            const SizedBox(height: 14),
            const _Pills(),
            const SizedBox(height: 18),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Text('Every truck. One cart. One payment.', style: OsText.heading.copyWith(color: Colors.white)),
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
                itemBuilder: (_, i) => _DishTile(item: picks[i], stall: c.stallById[picks[i].stallId]!),
              ),
            ),
          ]),
        ),
      ]),
    );
  }
}

class _SearchBox extends StatelessWidget {
  const _SearchBox();
  @override
  Widget build(BuildContext context) => Pressable(
        scale: 0.98,
        semanticLabel: 'Search dishes and trucks',
        onTap: () => openSearch(context),
        child: Container(
          height: 54,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          decoration: BoxDecoration(
            color: OsColors.surface0,
            borderRadius: BorderRadius.circular(OsRadius.lg),
            boxShadow: const [BoxShadow(color: Color(0x99000000), blurRadius: 30, offset: Offset(0, 14), spreadRadius: -14)],
          ),
          child: Row(children: [
            const Icon(Icons.search, color: OsColors.ink900),
            const SizedBox(width: 11),
            Expanded(
              child: Text('Search dishes and trucks', maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: OsText.weight(OsText.body, 400).copyWith(color: OsColors.ink500)),
            ),
          ]),
        ),
      );
}

/// White Veg box with a small switch.
class _VegSwitch extends StatelessWidget {
  const _VegSwitch();
  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final on = app.vegOnly;
    return Tooltip(
      message: 'Hides dishes marked non-veg or egg',
      child: Semantics(
        toggled: on,
        label: 'Veg only',
        child: Pressable(
          onTap: () => app.setVegOnly(!on),
          child: Container(
            width: 66,
            height: 54,
            decoration: BoxDecoration(color: OsColors.surface0, borderRadius: BorderRadius.circular(OsRadius.lg)),
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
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
                    color: Colors.white,
                    shape: BoxShape.circle,
                    boxShadow: [BoxShadow(color: Color(0x4D0E1330), blurRadius: 2, offset: Offset(0, 1))],
                  ),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Craving pills: a round photo and the name. Opens search filtered to that craving.
class _Pills extends StatelessWidget {
  const _Pills();
  static const _first = ['curries', 'mandi', 'faloodas', 'pulav', 'combos'];

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    final c = app.catalog;
    int rank(Craving cr) {
      final i = _first.indexOf(cr.slug);
      return i < 0 ? _first.length : i;
    }
    final list = c.cravings.where((cr) => c.items.any((m) => m.craving == cr.slug && app.vegOk(m))).toList()
      ..sort((a, b) => rank(a) - rank(b));
    if (list.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: list.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (_, i) {
          final cr = list[i];
          return Pressable(
            semanticLabel: cr.name,
            onTap: () => openSearch(context, craving: cr.slug),
            child: Container(
              padding: const EdgeInsets.fromLTRB(5, 0, 15, 0),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: Colors.white.withValues(alpha: 0.14)),
              ),
              child: Row(children: [
                ClipOval(child: FoodImage(cr.imageUrl, width: 34, height: 34)),
                const SizedBox(width: 9),
                Text(cr.name, style: OsText.weight(OsText.body, 600).copyWith(color: Colors.white, fontSize: 15)),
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
  Widget build(BuildContext context) => Pressable(
        scale: 0.98,
        semanticLabel: item.name,
        onTap: () => openDish(context, stall, item),
        child: Container(
          width: 198,
          decoration: BoxDecoration(
            color: OsColors.night800,
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: Colors.white.withValues(alpha: 0.12)),
          ),
          clipBehavior: Clip.antiAlias,
          child: Stack(fit: StackFit.expand, children: [
            // Plates sit low in the photos, under the text: enlarge and lift them (as in the approved design).
            // Tall glasses (faloodas, shakes, desserts) fill the card instead.
            if (_tall.contains(item.craving))
              FoodImage(item.imageUrl, greyed: !item.isAvailable || !stall.isOpen)
            else
              Positioned(
                left: -50,
                top: -76,
                width: 298,
                height: 298,
                child: FoodImage(item.imageUrl, greyed: !item.isAvailable || !stall.isOpen),
              ),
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
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(item.name, maxLines: 2, overflow: TextOverflow.ellipsis,
                    style: OsText.weight(OsText.bodyStrong, 700).copyWith(color: Colors.white, fontSize: 17, height: 21 / 17)),
                Text(stall.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: OsText.small.copyWith(color: const Color(0xFFCDD3EE))),
                const SizedBox(height: 6),
                Row(children: [
                  Expanded(
                    child: Text(money(item.priceCents),
                        style: OsText.weight(OsText.subheading, 800).copyWith(color: Colors.white, fontSize: 19, fontFeatures: OsText.tabular)),
                  ),
                  AddButton(item: item, stall: stall, ember: true),
                ]),
              ]),
            ),
          ]),
        ),
      );
}

// ---------------------------------------------------------------- body sections

/// Photo truck cards: cover photo, the truck's logo badge, name and open status.
class _Trucks extends StatelessWidget {
  const _Trucks({required this.stalls});
  final List<Stall> stalls;

  @override
  Widget build(BuildContext context) {
    final c = AppScope.of(context).catalog;
    Widget card(Stall s) => _TruckTile(stall: s, itemCount: c.itemsByStall[s.id]?.length ?? 0);
    if (stalls.length <= 2) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(children: [
          for (final (i, s) in stalls.indexed) ...[
            if (i > 0) const SizedBox(width: 12),
            Expanded(child: card(s)),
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
        itemBuilder: (_, i) => SizedBox(width: 190, child: card(stalls[i])),
      ),
    );
  }
}

class _TruckTile extends StatelessWidget {
  const _TruckTile({required this.stall, required this.itemCount});
  final Stall stall;
  final int itemCount;

  @override
  Widget build(BuildContext context) {
    final reason = stall.closedReason();
    final dot = switch (reason) {
      null => const Color(0xFF3FD98A),
      ClosedReason.paused => OsColors.ember400,
      _ => OsColors.ink300,
    };
    return Pressable(
      scale: 0.98,
      semanticLabel: '${stall.name} menu, $itemCount dishes',
      onTap: () => openStall(context, stall),
      child: Container(
        height: 126,
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), color: OsColors.night800),
        clipBehavior: Clip.antiAlias,
        child: Stack(fit: StackFit.expand, children: [
          FoodImage(stall.coverUrl, greyed: !stall.isOpen),
          const DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Color(0x00070B1F), Color(0xE6070B1F)],
                stops: [0.25, 0.88],
              ),
            ),
          ),
          if (stall.logoUrl != null)
            Positioned(
              left: 10,
              top: 10,
              child: Container(
                height: 36,
                padding: const EdgeInsets.all(1.5),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
                child: ClipRRect(borderRadius: BorderRadius.circular(8.5), child: FoodImage(stall.logoUrl, fit: BoxFit.contain)),
              ),
            ),
          Positioned(
            left: 13,
            right: 10,
            bottom: 10,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(stall.name, maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: OsText.weight(OsText.bodyStrong, 800).copyWith(color: Colors.white, fontSize: 17, height: 21 / 17)),
              Row(children: [
                Container(width: 8, height: 8, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
                const SizedBox(width: 6),
                Flexible(
                  child: Text(reason == ClosedReason.closed ? 'Closed' : stall.statusLabel, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: OsText.weight(OsText.small, 600).copyWith(color: Colors.white)),
                ),
              ]),
            ]),
          ),
        ]),
      ),
    );
  }
}

/// "How it works": giant ember numerals with a title and one line.
class _HowItWorks extends StatelessWidget {
  const _HowItWorks({required this.tableService});
  final bool tableService;

  @override
  Widget build(BuildContext context) {
    final steps = [
      ('Fill one cart', 'Add dishes from any truck.'),
      ('Pay once', 'One checkout for the whole order.'),
      ('Collect with your token', tableService ? 'Each truck gives you a token. Pick up, or have it brought to your table.' : "Each truck gives you a token. Pick up when it's ready."),
    ];
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 8),
      decoration: BoxDecoration(color: OsColors.surface1, borderRadius: BorderRadius.circular(OsRadius.xl)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('How it works', style: OsText.heading),
        const SizedBox(height: 12),
        for (final (i, (title, body)) in steps.indexed)
          Reveal(
            delay: Duration(milliseconds: 90 * i),
            onScroll: true,
            child: Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Row(children: [
                SizedBox(
                  width: 44,
                  child: ShaderMask(
                    shaderCallback: (r) => const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [OsColors.ember400, OsColors.ember700]).createShader(r),
                    child: Text('${i + 1}', style: OsText.stepNumber.copyWith(color: Colors.white, fontSize: 56)),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: OsText.bodyStrong),
                    Text(body, style: OsText.weight(OsText.small, 400)),
                  ]),
                ),
              ]),
            ),
          ),
      ]),
    );
  }
}
