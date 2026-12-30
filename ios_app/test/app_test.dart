import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:open_sky_ios/data/models.dart';
import 'package:open_sky_ios/main.dart';
import 'package:open_sky_ios/screens/contact_screen.dart';
import 'package:open_sky_ios/screens/help_screen.dart';
import 'package:open_sky_ios/state/app_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('home shows the band and trucks, a truck opens its menu, and a dish can go into the cart', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 1200 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final state = await tester.runAsync(AppState.load);
    await tester.pumpWidget(AppScope(state: state!, child: const OpenSkyApp()));
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text('Every truck. One cart. One payment.'), findsOneWidget);
    for (final s in state.catalog.stalls) {
      expect(find.text(s.name), findsWidgets);
    }

    // Tapping a truck card opens that truck's menu.
    final desserts = state.catalog.stalls.firstWhere((s) => s.id == 'desi-desserts');
    final card = find.bySemanticsLabel(RegExp('^${desserts.name} menu'));
    await tester.ensureVisible(card);
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(card);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));
    expect(find.text('Milk, Shakes & Lassi'), findsWidgets); // the truck's own sections as chips

    final item = state.catalog.items.firstWhere((m) => m.isAvailable);
    state.add(item.id);
    await tester.pump();
    expect(state.count, 1);
    expect(find.textContaining('View cart'), findsOneWidget);

    // Tear down the periodic timers (demo order ticker).
    await tester.pumpWidget(const SizedBox.shrink());
    state.dispose();
  });

  testWidgets('contact form checks its fields, then says the demo keeps the message', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 1600 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final state = await tester.runAsync(AppState.load);
    await tester.pumpWidget(AppScope(state: state!, child: const CupertinoApp(home: ContactScreen(initialTopic: 'order'))));
    await tester.tap(find.text('Send message'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Add your name.'), findsOneWidget);
    expect(state.supportRequests, isEmpty);

    final fields = find.byType(CupertinoTextField);
    await tester.enterText(fields.at(0), 'Sam');
    await tester.enterText(fields.at(1), '(408) 555-0101');
    await tester.enterText(fields.at(2), 'os-abc12');
    await tester.enterText(fields.at(3), 'My order is late');
    await tester.tap(find.text('Send message'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(state.supportRequests.single['order_no'], 'OS-ABC12');
    expect(find.text('Saved on this phone'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    state.dispose();
  });

  testWidgets('help search narrows the questions and opens the answers', (tester) async {
    tester.view.physicalSize = const Size(390 * 3, 1600 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final state = await tester.runAsync(AppState.load);
    await tester.pumpWidget(AppScope(state: state!, child: const CupertinoApp(home: HelpScreen())));
    await tester.enterText(find.byType(CupertinoSearchTextField), 'allergens');
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Do you list allergens or ingredients?'), findsOneWidget);
    expect(find.text('What is a token number?'), findsNothing);
    expect(find.textContaining('ask the truck before you order.'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    state.dispose();
  });

  test('blurb shows size before serves, then the description', () {
    final m = MenuItem.fromJson({
      'id': 'desi-desserts.rose-milk',
      'stall_id': 'desi-desserts',
      'category_id': 'x',
      'name': 'Rose Milk',
      'description': 'Chilled milk with rose syrup.',
      'price_cents': 699,
      'diet': null,
      'image_url': null,
      'craving': null,
      'is_available': true,
      'is_featured': false,
      'sort_order': 1,
      'serves': null,
      'size_label': '12 oz',
    });
    expect(m.blurb, '12 oz | Chilled milk with rose syrup.');
  });
}
