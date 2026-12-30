import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/models.dart';
import '../state/app_state.dart';
import '../theme/tokens.dart';
import '../ui/kit.dart';

/// Topics in the same order and with the same values as the website (support_topic enum).
const supportTopics = [
  ('order', 'Help with an order'),
  ('feedback', 'Feedback'),
  ('lost_found', 'Lost and found'),
  ('vendor', 'Run a truck here'),
  ('other', 'Something else'),
];

Future<void> openLink(BuildContext context, Uri uri) async {
  var ok = false;
  try {
    ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    // No app on this phone handles the link; say so below.
  }
  if (ok || !context.mounted) return;
  await showCupertinoDialog<void>(
    context: context,
    builder: (c) => CupertinoAlertDialog(
      title: const Text('Could not open that on this phone.'),
      actions: [CupertinoDialogAction(isDefaultAction: true, onPressed: () => Navigator.of(c).pop(), child: const Text('OK'))],
    ),
  );
}

Uri _tel(String phone) => Uri(scheme: 'tel', path: phone.replaceAll(RegExp(r'[^\d+]'), ''));
Uri _insta(String handle) => Uri.https('www.instagram.com', '/$handle/');

/// Contact us: message the park team (same fields and checks as Android and the website), plus the
/// park's and the trucks' direct lines from the catalog. Nothing is shown that the catalog does not have.
class ContactScreen extends StatefulWidget {
  const ContactScreen({super.key, this.initialTopic = 'other', this.orderNo});
  final String initialTopic;
  final String? orderNo;

  @override
  State<ContactScreen> createState() => _ContactScreenState();
}

class _ContactScreenState extends State<ContactScreen> {
  late String _topic = widget.initialTopic;
  late final _name = TextEditingController(text: AppScope.read(context).account?.name ?? AppScope.read(context).customerName);
  late final _reach = TextEditingController(text: AppScope.read(context).account?.phone ?? '');
  late final _order = TextEditingController(text: widget.orderNo ?? '');
  final _message = TextEditingController();
  bool _touched = false;
  String? _sentRef;

  @override
  void dispose() {
    for (final c in [_name, _reach, _order, _message]) {
      c.dispose();
    }
    super.dispose();
  }

  String? get _nameErr => _name.text.trim().isEmpty ? 'Add your name.' : null;

  String? get _reachErr {
    final v = _reach.text.trim();
    if (v.isEmpty) return 'Add an email or phone number so we can reply.';
    final email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v);
    final digits = v.replaceAll(RegExp(r'\D'), '');
    final phone = !v.contains('@') && (digits.length == 10 || (digits.length == 11 && digits.startsWith('1')));
    return email || phone ? null : 'Enter a valid email, or a 10-digit phone number.';
  }

  String? get _messageErr {
    final n = _message.text.trim().length;
    if (n < 5) return 'Tell us a little about it.';
    if (n > 2000) return 'That message is too long. Keep it under 2,000 characters.';
    return null;
  }

  void _send() {
    setState(() => _touched = true);
    if (_nameErr != null || _reachErr != null || _messageErr != null) return;
    final ref = AppScope.read(context).submitSupportRequest(
      topic: _topic,
      name: _name.text,
      contact: _reach.text,
      orderNo: _topic == 'order' && _order.text.trim().isNotEmpty ? _order.text.trim().toUpperCase() : null,
      message: _message.text,
    );
    FocusScope.of(context).unfocus();
    setState(() => _sentRef = ref);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final park = state.catalog.park;

    return CupertinoPageScaffold(
      backgroundColor: OsColors.surface1,
      navigationBar: const CupertinoNavigationBar(middle: Text('Contact us'), backgroundColor: OsColors.surface1, border: null),
      child: SafeArea(
        bottom: false,
        child: ListView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 150),
          children: [
            if (_sentRef != null) _sent() else ..._form(state.orders.take(5).toList()),
            const SizedBox(height: 28),
            _Card(icon: CupertinoIcons.location, title: 'Visit the park', children: [
              Text(park.address ?? 'Address coming soon.', style: OsText.weight(OsText.label, park.address == null ? 400 : 700)),
              if (park.hoursText != null) Text(park.hoursText!, style: OsText.small),
              if (park.address != null)
                _LinkRow(
                  icon: CupertinoIcons.arrow_up_right,
                  text: 'Get directions',
                  onTap: () => openLink(context, Uri.https('maps.apple.com', '/', {'q': '${park.name}, ${park.address}'})),
                ),
            ]),
            const SizedBox(height: 12),
            _Card(icon: CupertinoIcons.phone, title: 'Reach the park team', children: [
              if (park.contactPhone case final v?) _LinkRow(icon: CupertinoIcons.phone, text: v, onTap: () => openLink(context, _tel(v))),
              if (park.contactEmail case final v?) _LinkRow(icon: CupertinoIcons.envelope, text: v, onTap: () => openLink(context, Uri(scheme: 'mailto', path: v))),
              if (park.instagram case final v?) _LinkRow(icon: CupertinoIcons.at, text: v, onTap: () => openLink(context, _insta(v))),
              Text('The form on this page reaches the park team directly.', style: OsText.small),
            ]),
            const SizedBox(height: 12),
            _Card(icon: CupertinoIcons.chat_bubble_2, title: 'Ask a truck directly', children: [
              Text('For a dish, an allergy question, or food you are waiting for, the truck can help fastest.',
                  style: OsText.weight(OsText.label, 400).copyWith(color: OsColors.ink700)),
              const SizedBox(height: 6),
              for (final s in state.catalog.stalls) _TruckLine(stall: s),
            ]),
          ],
        ),
      ),
    );
  }

  List<Widget> _form(List<Order> myOrders) => [
        Text('Send the park team a message', style: OsText.title),
        const SizedBox(height: 4),
        Text('Questions about an order, the park, or running a truck here.', style: OsText.body.copyWith(color: OsColors.ink700)),
        const SizedBox(height: 18),
        Text('What is it about?', style: OsText.label),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final (value, label) in supportTopics) _Choice(label: label, on: _topic == value, onTap: () => setState(() => _topic = value)),
        ]),
        const SizedBox(height: 18),
        _field(_name, 'Your name', error: _nameErr, caps: TextCapitalization.words),
        _field(_reach, 'Email or phone', error: _reachErr, hint: 'So we can reply.', keyboard: TextInputType.emailAddress),
        if (_topic == 'order') ...[
          _field(_order, 'Order number (optional)', hint: 'It starts with OS-, on your order page.', caps: TextCapitalization.characters),
          if (myOrders.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: Wrap(spacing: 8, runSpacing: 8, children: [
                for (final o in myOrders) _Choice(label: o.orderNo, on: _order.text == o.orderNo, onTap: () => setState(() => _order.text = o.orderNo)),
              ]),
            ),
        ],
        _field(_message, 'Message', error: _messageErr, lines: 5),
        const SizedBox(height: 4),
        PrimaryButton(label: 'Send message', onTap: _send),
        const SizedBox(height: 10),
        Text('For allergy questions, ask the truck before you order.', style: OsText.small),
      ];

  Widget _field(
    TextEditingController c,
    String label, {
    String? error,
    String? hint,
    int lines = 1,
    TextInputType? keyboard,
    TextCapitalization caps = TextCapitalization.none,
  }) {
    final bad = _touched && error != null;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: OsText.label),
          const SizedBox(height: 6),
          CupertinoTextField(
            controller: c,
            keyboardType: keyboard ?? (lines > 1 ? TextInputType.multiline : null),
            textCapitalization: lines > 1 ? TextCapitalization.sentences : caps,
            minLines: lines,
            maxLines: lines > 1 ? 8 : 1,
            padding: const EdgeInsets.all(14),
            style: OsText.body,
            onChanged: (_) => setState(() {}),
            decoration: BoxDecoration(
              color: OsColors.surface0,
              borderRadius: BorderRadius.circular(OsRadius.md),
              border: Border.all(color: bad ? OsColors.chili600 : OsColors.line),
            ),
          ),
          if (bad || hint != null) ...[
            const SizedBox(height: 5),
            Text(bad ? error : hint!, style: OsText.small.copyWith(color: bad ? OsColors.chili600 : null)),
          ],
        ],
      ),
    );
  }

  Widget _sent() => Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: OsColors.leaf50, borderRadius: BorderRadius.circular(OsRadius.xl)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(CupertinoIcons.check_mark_circled_solid, color: OsColors.leaf600, size: 32),
            const SizedBox(height: 8),
            // The iOS app has no live connection yet, so be plain about where the message went.
            Text('Saved on this phone', style: OsText.title),
            const SizedBox(height: 4),
            Text('This is the demo app, so your message ($_sentRef) has not been sent to the park team. To reach them today, use the contact details below.',
                style: OsText.body.copyWith(color: OsColors.ink700)),
            const SizedBox(height: 8),
            CupertinoButton(
              padding: EdgeInsets.zero,
              onPressed: () => setState(() {
                _sentRef = null;
                _touched = false;
                _message.clear();
              }),
              child: Text('Write another', style: OsText.weight(OsText.label, 700).copyWith(color: OsColors.leaf700)),
            ),
          ],
        ),
      );
}

class _Choice extends StatelessWidget {
  const _Choice({required this.label, required this.on, required this.onTap});
  final String label;
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        selected: on,
        child: Press(
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(color: on ? OsColors.night900 : OsColors.surface0, borderRadius: BorderRadius.circular(99)),
            child: Text(label, style: OsText.label.copyWith(color: on ? OsColors.surface0 : OsColors.ink700)),
          ),
        ),
      );
}

class _Card extends StatelessWidget {
  const _Card({required this.icon, required this.title, required this.children});
  final IconData icon;
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(color: OsColors.surface0, borderRadius: BorderRadius.circular(OsRadius.xl)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Icon(icon, size: 20, color: OsColors.ember700),
              const SizedBox(width: 8),
              Expanded(child: Text(title, style: OsText.subheading)),
            ]),
            const SizedBox(height: 10),
            ...children,
          ],
        ),
      );
}

class _LinkRow extends StatelessWidget {
  const _LinkRow({required this.icon, required this.text, required this.onTap});
  final IconData icon;
  final String text;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Press(
        scale: 0.98,
        onTap: onTap,
        child: SizedBox(
          height: 44,
          child: Row(children: [
            Icon(icon, size: 18, color: OsColors.ink700),
            const SizedBox(width: 10),
            Expanded(child: Text(text, overflow: TextOverflow.ellipsis, style: OsText.label)),
          ]),
        ),
      );
}

class _TruckLine extends StatelessWidget {
  const _TruckLine({required this.stall});
  final Stall stall;

  @override
  Widget build(BuildContext context) {
    Widget action(IconData icon, String label, Uri uri) => CupertinoButton(
          padding: EdgeInsets.zero,
          minimumSize: const Size(44, 44),
          onPressed: () => openLink(context, uri),
          child: Icon(icon, size: 21, color: OsColors.ember700, semanticLabel: label),
        );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(children: [
        ClipOval(child: FoodImage(stall.logoUrl, width: 40, height: 40)),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(stall.name, style: OsText.weight(OsText.label, 700)),
              if (stall.phone == null && stall.instagram == null) Text('No direct line listed', style: OsText.small),
            ],
          ),
        ),
        if (stall.phone case final v?) action(CupertinoIcons.phone, 'Call ${stall.name}', _tel(v)),
        if (stall.instagram case final v?) action(CupertinoIcons.at, '${stall.name} on Instagram', _insta(v)),
      ]),
    );
  }
}
