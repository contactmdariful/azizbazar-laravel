=== Aziz Bazar Reseller Sync ===
Contributors: azizbazar
Tags: woocommerce, dropshipping, reseller, bangladesh, product import
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
WC requires at least: 7.0
WC tested up to: 9.5
Stable tag: 1.2.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Import Aziz Bazar reseller products into WooCommerce, keep stock and prices in sync, and send orders to Aziz Bazar for delivery.

== Description ==

For Aziz Bazar resellers with a Premium plan.

* One-click import of every reseller product: title, description, photos (into your Media Library), categories, sizes/colours as variations, stock and your price.
* Your price rule: Aziz Bazar suggested price, shop price, cost + %, or cost + fixed amount, with rounding. Never below the minimum Aziz Bazar accepts.
* Instant updates on HTTPS sites: stock, price, new products and removed products arrive by signed webhook within about a minute (plus a scheduled full sync as a safety net).
* New products Aziz Bazar adds later are added to your shop automatically (publish, draft for review, or off).
* Live stock check in the cart and at checkout, so customers cannot order what Aziz Bazar has sold out.
* Products Aziz Bazar stops offering are set to draft, and published again if they come back.
* Send WooCommerce orders to Aziz Bazar with one button, or automatically when an order is Processing.
* Order status, courier, tracking code and team replies come back to the order (instantly by signed webhook on HTTPS sites, otherwise every 15 minutes). Delivered orders become Completed.
* Compatible with WooCommerce High-Performance Order Storage.

Documentation: https://azizbazar.com/developers#wordpress

== Installation ==

1. Plugins → Add New → Upload Plugin → choose azizbazar-reseller-sync.zip → Install → Activate.
2. WooCommerce → Aziz Bazar → Settings: paste an API key from your reseller panel (API & integrations → create a key named after this website) and save.
3. Import products tab: select products (or Import ALL) and press Import.

== Frequently Asked Questions ==

= Where do I get the API key? =
Aziz Bazar reseller panel → API & integrations → Create API key. It needs an active Premium plan.

= What is charged when I send an order? =
Exactly what a reseller-panel order reserves: the delivery charge plus packaging from your prepaid balance (or the full product cost if you ship with your own courier). It is returned if the order is cancelled before pickup.

= Can I edit imported products? =
Yes. By default the plugin only updates stock and prices; turn on "Also update titles, descriptions and photos" if you want Aziz Bazar's changes to overwrite yours.

= What happens if I uninstall? =
Settings and schedules are removed. Your products, photos and orders stay.

== Changelog ==

= 1.2.0 =
* Cancelling a sent order in WooCommerce cancels it at Aziz Bazar too (or sends a cancellation request if already confirmed).
* Works next to other websites of the same reseller: the plugin creates and changes only its own webhook, and removes it when deactivated.
* Use a named API key per website (Aziz Bazar panel → API & integrations).

= 1.1.0 =
* Instant product webhooks (stock, price, new, removed), automatic import of new products, live stock check at checkout, prices never left below the Aziz Bazar minimum, auto-drafted products re-published when offered again.


= 1.0.0 =
* First release: import, sync, order sending, webhook status updates.
