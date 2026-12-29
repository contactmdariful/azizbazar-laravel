=== Aziz Bazar Reseller Sync ===
Contributors: azizbazar
Tags: woocommerce, dropshipping, reseller, bangladesh, product import
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
WC requires at least: 7.0
WC tested up to: 9.5
Stable tag: 1.4.0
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
* "Send" button next to every order in the Orders list (and bulk "Send to Aziz Bazar"). A review window shows the products, the customer's delivery record, what the courier collects, your profit and the prepaid hold before anything is sent — or send at once when nothing needs a look.
* Orders that mix your own products with Aziz Bazar products, coupons, online / advance payments (the courier only collects the rest) and products you added yourself (link them to an Aziz Bazar product once) are all handled.
* Updates itself: WordPress shows "Update available" when Aziz Bazar releases a new version.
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

= My customer already paid online. Will the courier ask again? =
No. The review window fills in "Customer already paid you" for orders paid online (change it for a partial advance). The courier collects only the rest. Your profit is then paid on delivery minus the advance you already hold; if the advance is more than your profit, the difference is held from prepaid and given back if the order is cancelled or returned.

= How much does the courier collect? =
By default what your website charged the customer (order total including your delivery charge); the difference to the Aziz Bazar delivery charge is added to (or taken from) your profit. If the order also has your own products, Aziz Bazar sends its items as a separate parcel and collects their prices plus its delivery charge.

= Can I edit imported products? =
Yes. By default the plugin only updates stock and prices; turn on "Also update titles, descriptions and photos" if you want Aziz Bazar's changes to overwrite yours.

= What happens if I uninstall? =
Settings and schedules are removed. Your products, photos and orders stay.

== Changelog ==

= 1.4.0 =
* Orders accepted by Aziz Bazar now get the order status "Sent to Aziz Bazar".
* Already booked the parcel with your own courier? Enter the courier, parcel ID and tracking code in the review window. Product cost + packaging is taken from your balance, with no delivery charge.

= 1.3.1 =
* Review window: "change link" on products you linked yourself, so a different size / colour can be chosen right from the order.
* Choosing an Aziz Bazar product without sizes / colours clears an older size choice.
* Linking products needs the "edit products" permission.

= 1.3.0 =
* One click from the Orders list: "Send" in the Aziz Bazar column, bulk "Send to Aziz Bazar" (sent one by one in the background), and an "Aziz Bazar: not sent / sent / problem" filter.
* Review window before sending: products with photos, customer delivery record (couriers + Aziz Bazar), editable name / mobile / address / delivery area, what the courier collects, profit, prepaid hold and balance, every problem with its fix (e.g. Top up).
* Courier collects what your website charged by default; online and advance payments are taken off so customers never pay twice.
* Link products you created yourself to an Aziz Bazar product once, right from the order.
* Warns when an order is changed after sending (send the team a note), and "Send again" after Aziz Bazar cancels.
* Orders are referenced as yoursite#order-number, so several websites never mix up their orders.
* Optional: show the tracking number to your customer.
* Automatic updates from Aziz Bazar.

= 1.2.0 =
* Cancelling a sent order in WooCommerce cancels it at Aziz Bazar too (or sends a cancellation request if already confirmed).
* Works next to other websites of the same reseller: the plugin creates and changes only its own webhook, and removes it when deactivated.
* Use a named API key per website (Aziz Bazar panel → API & integrations).

= 1.1.0 =
* Instant product webhooks (stock, price, new, removed), automatic import of new products, live stock check at checkout, prices never left below the Aziz Bazar minimum, auto-drafted products re-published when offered again.


= 1.0.0 =
* First release: import, sync, order sending, webhook status updates.
