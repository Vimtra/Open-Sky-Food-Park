import 'package:cupertino_ui/cupertino_ui.dart';

import '../data/models.dart';
import '../state/app_state.dart';
import '../theme/tokens.dart';
import '../ui/kit.dart';
import 'contact_screen.dart';
import 'order_screen.dart';

/// Help & Support: the same questions and answers as the Android app and the website.
/// Every answer describes how the product works today; park settings decide the data-driven ones.
class HelpScreen extends StatefulWidget {
  const HelpScreen({super.key});

  @override
  State<HelpScreen> createState() => _HelpScreenState();
}

class _Faq {
  const _Faq(this.q, this.a, {this.link, this.diets = false});
  final String q;
  final List<String> a;
  final (String, void Function(BuildContext))? link;
  final bool diets;
}

class _Topic {
  const _Topic(this.title, this.icon, this.faqs);
  final String title;
  final IconData icon;
  final List<_Faq> faqs;
}

void _openOrders(BuildContext c) => Navigator.of(c).push(CupertinoPageRoute<void>(builder: (_) => const OrdersScreen()));
void Function(BuildContext) _contact(String topic) =>
    (c) => Navigator.of(c).push(CupertinoPageRoute<void>(builder: (_) => ContactScreen(initialTopic: topic)));

List<_Topic> _topics(Park park) {
  final table = park.tableServiceEnabled;
  final tax = park.taxPercent;
  return [
    _Topic('Ordering', CupertinoIcons.square_list, [
      const _Faq('How does ordering from several trucks work?', [
        'Add dishes from any truck to one cart and check out once. Each truck receives only its own part of the order and cooks it separately, so your dishes may be ready at different times.',
      ]),
      const _Faq('What is a token number?', [
        'Each truck gives its part of your order a token number, shown on your order page. Tokens restart every day, and two trucks can give you the same number, so check which truck each token belongs to.',
      ]),
      _Faq('How do I know when my food is ready?', [
        "Open the Orders tab. Each truck's part moves from Sent to Preparing to Ready, and the page updates by itself.",
        table
            ? 'For pickup, collect from that truck when its token shows Ready. For table service, the truck brings it over.'
            : 'When a part shows Ready, collect it from that truck and show its token.',
      ], link: ('Your orders', _openOrders)),
      const _Faq('A dish says Sold out. What happened?', [
        'Trucks switch a dish off when they run out. If something in your cart sells out, or a truck closes before you check out, the cart marks it and you remove it to continue.',
      ]),
    ]),
    _Topic(table ? 'Pickup and table service' : 'Pickup', CupertinoIcons.ticket, [
      table
          ? const _Faq('Pickup or table service: what is the difference?', [
              'Pickup: go to each truck when its token shows Ready.',
              'Table service: enter the number on your table at checkout, and each truck brings its dishes to you.',
            ])
          : const _Faq('How do I collect my food?', ['Go to each truck when its token shows Ready on your order page, and show the token at the window.']),
      const _Faq('Where do I collect from?', [
        'From the truck that made the dish. Your order page names the truck for every token.',
      ]),
    ]),
    _Topic('Payment', CupertinoIcons.creditcard, [
      _Faq('How can I pay?', [
        AppState.demo ? 'Pay now: card, Apple Pay or Google Pay (in this demo no card is charged).' : 'Pay now: card, Apple Pay or Google Pay. One payment covers every truck in your order.',
        'Pay at the truck: pay each truck for its part when you collect.',
      ]),
      _Faq('Are taxes or fees added at checkout?', [
        tax > 0
            ? 'Menu prices do not include sales tax. The cart adds ${tax.toStringAsFixed(tax.truncateToDouble() == tax ? 0 : 2)}% sales tax and shows the full total before you order.'
            : 'The cart shows the full total before you order, including anything added on top of menu prices.',
        if (park.serviceFeeCents > 0) 'A small service fee per order is shown in the cart before you pay.',
      ]),
      _Faq('I paid, but my order still says Waiting for payment.', [
        'The trucks start as soon as the payment is confirmed, which usually takes a moment. If you were charged and it still has not moved, send us a message with your order number.',
      ], link: ('Message the park team', _contact('order'))),
    ]),
    _Topic('Changes and cancellations', CupertinoIcons.doc_text, [
      _Faq('Can I cancel my order?', ['Yes, from your order page, until any truck starts preparing it. After that, speak to the truck.'],
          link: ('Your orders', _openOrders)),
      _Faq('Something is wrong with my food or order.', [
        'Tell the truck first; they can fix most things on the spot. If that does not solve it, send the park team a message with your order number. If you paid online and need money back, say so in the message.',
      ], link: ('Message the park team', _contact('order'))),
    ]),
    _Topic('Food and allergies', CupertinoIcons.heart, [
      const _Faq('Do you list allergens or ingredients?', [
        'No. The menus here do not list allergens or ingredients. If you have an allergy, ask the truck before you order.',
      ]),
      const _Faq('What do the veg, egg and non-veg marks mean?', [
        'Green dot: vegetarian. Amber dot: contains egg. Red triangle: non-vegetarian.',
        "No mark means the truck's menu does not say. Ask the truck if it matters to you.",
      ], diets: true),
    ]),
    _Topic('Your account', CupertinoIcons.person, [
      const _Faq('Do I need an account?', ['You can browse without one. To order, sign in from Account, the round button at the top of Home. Your orders and tokens are kept with your account.']),
      const _Faq('How do I change the name on my orders?', ['The cart asks for a name for your order before you check out. Trucks call out that name with your token.']),
    ]),
    _Topic('The park and trucks', CupertinoIcons.chat_bubble_2, [
      _Faq('I lost something at the park.', ['Send us a message with the topic Lost and found. Say what it is and roughly when you were here.'],
          link: ('Report a lost item', _contact('lost_found'))),
      _Faq('I run a food truck. Can I join Open Sky?', ['Send us a message with the topic Run a truck here and tell us about your truck and menu.'],
          link: ('Get in touch', _contact('vendor'))),
      const _Faq('I work at a truck. Where do I see orders?', [
        "Truck staff use the stall dashboard on the park's website, signing in with the email and password the park gave them.",
      ]),
    ]),
  ];
}

class _HelpScreenState extends State<HelpScreen> {
  final _q = TextEditingController();

  /// Questions that are open.
  final _open = <String>{};

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final park = AppScope.of(context).catalog.park;
    final q = _q.text.trim().toLowerCase();
    bool hit(_Faq f) => q.isEmpty || f.q.toLowerCase().contains(q) || f.a.any((p) => p.toLowerCase().contains(q));
    final topics = [
      for (final t in _topics(park)) _Topic(t.title, t.icon, t.faqs.where(hit).toList()),
    ].where((t) => t.faqs.isNotEmpty).toList();

    return CupertinoPageScaffold(
      backgroundColor: OsColors.surface1,
      navigationBar: const CupertinoNavigationBar(middle: Text('Help & Support'), backgroundColor: OsColors.surface1, border: null),
      child: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 150),
          children: [
            Text('How can we help?', style: OsText.title),
            const SizedBox(height: 12),
            CupertinoSearchTextField(
              controller: _q,
              placeholder: 'Search help',
              style: OsText.body,
              backgroundColor: OsColors.surface0,
              padding: const EdgeInsetsDirectional.fromSTEB(6, 12, 6, 12),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 14),
            Row(children: [
              Expanded(child: _QuickLink(icon: CupertinoIcons.doc_text, label: 'Track an order', onTap: () => _openOrders(context))),
              const SizedBox(width: 10),
              Expanded(child: _QuickLink(icon: CupertinoIcons.envelope, label: 'Message the park', onTap: () => _contact('other')(context))),
            ]),
            const SizedBox(height: 12),
            if (topics.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 24),
                child: Text('No answers match “${_q.text.trim()}”. Try other words, or send us a message.',
                    textAlign: TextAlign.center, style: OsText.body.copyWith(color: OsColors.ink700)),
              ),
            for (final t in topics) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(4, 16, 0, 8),
                child: Row(children: [
                  Icon(t.icon, size: 20, color: OsColors.ember700),
                  const SizedBox(width: 8),
                  Expanded(child: Text(t.title, style: OsText.subheading)),
                ]),
              ),
              DecoratedBox(
                decoration: BoxDecoration(color: OsColors.surface0, borderRadius: BorderRadius.circular(OsRadius.lg)),
                child: Column(children: [
                  for (final (i, f) in t.faqs.indexed) ...[
                    if (i > 0)
                      const Padding(
                        padding: EdgeInsets.only(left: 16),
                        child: SizedBox(height: 1, width: double.infinity, child: ColoredBox(color: OsColors.line)),
                      ),
                    _Question(
                      faq: f,
                      open: q.isNotEmpty || _open.contains(f.q),
                      onTap: () => setState(() => _open.remove(f.q) ? null : _open.add(f.q)),
                    ),
                  ],
                ]),
              ),
            ],
            const SizedBox(height: 28),
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(color: OsColors.surface0, borderRadius: BorderRadius.circular(OsRadius.xl)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Still need help?', style: OsText.subheading),
                  const SizedBox(height: 4),
                  Text('Send the park team a message. For a dish or an allergy question, the truck can help fastest.',
                      style: OsText.weight(OsText.label, 400).copyWith(color: OsColors.ink700)),
                  const SizedBox(height: 14),
                  PrimaryButton(label: 'Contact us', onTap: () => _contact('other')(context)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Question extends StatelessWidget {
  const _Question({required this.faq, required this.open, required this.onTap});
  final _Faq faq;
  final bool open;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(
            button: true,
            expanded: open,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
                child: Row(children: [
                  Expanded(child: Text(faq.q, style: OsText.weight(OsText.bodyStrong, 700).copyWith(fontSize: 15))),
                  const SizedBox(width: 10),
                  AnimatedRotation(
                    turns: open ? 0.25 : 0,
                    duration: OsMotion.popover,
                    curve: OsMotion.enter,
                    child: const Icon(CupertinoIcons.chevron_right, size: 15, color: OsColors.ink500),
                  ),
                ]),
              ),
            ),
          ),
          AnimatedSize(
            duration: OsMotion.popover,
            curve: OsMotion.enter,
            alignment: Alignment.topLeft,
            child: !open
                ? const SizedBox(width: double.infinity)
                : Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        for (final p in faq.a)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Text(p, style: OsText.weight(OsText.label, 400).copyWith(color: OsColors.ink700, height: 1.45)),
                          ),
                        if (faq.diets)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Wrap(spacing: 18, runSpacing: 8, children: [
                              for (final d in Diet.values)
                                Row(mainAxisSize: MainAxisSize.min, children: [DietMark(d), const SizedBox(width: 6), Text(dietLabel(d), style: OsText.label)]),
                            ]),
                          ),
                        if (faq.link case (final label, final go))
                          CupertinoButton(
                            padding: EdgeInsets.zero,
                            minimumSize: const Size(44, 44),
                            onPressed: () => go(context),
                            child: Text(label, style: OsText.weight(OsText.label, 700).copyWith(color: OsColors.ember700)),
                          ),
                      ],
                    ),
                  ),
          ),
        ],
      );
}

class _QuickLink extends StatelessWidget {
  const _QuickLink({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Press(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: OsColors.surface0, borderRadius: BorderRadius.circular(OsRadius.lg)),
          child: Row(children: [
            Icon(icon, color: OsColors.ember700, size: 21),
            const SizedBox(width: 10),
            Expanded(child: Text(label, style: OsText.weight(OsText.label, 700))),
          ]),
        ),
      );
}
