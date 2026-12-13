# Aziz Bazar — Orders, Pickup, Courier Notes and Returns

## লক্ষ্য
Orders দেখেই বুঝবেন কোন পার্সেল এখনও আপনার কাছে, কোনটি রাইডার নিয়েছে, কোথায় সমস্যা হয়েছে এবং কোন রিটার্ন হাতে পেয়েছেন। Orders তালিকা থাকবে প্রধান জায়গায়; উপরের সারাংশ এক লাইনে থাকবে।

এটি পরিকল্পনা ও নিচে দেওয়া কপি করার প্রম্পট—এখনই চালু ব্যবস্থায় পরিবর্তন নয়।

## বর্তমান ব্যবস্থায় যা আছে
- Orders-এর ভেতরেই Orders / Pickup batches / Returns / Reports আছে।
- আলাদা পিকআপ অবস্থা, রাইডারকে হস্তান্তর রেকর্ড, কুরিয়ারের তথ্য, নোট, ঘটনাক্রম এবং রিটার্ন পরীক্ষা আছে। এগুলো নতুন করে বানানো নয়, পরিষ্কার ও নির্ভরযোগ্য করা হবে।
- কুরিয়ারের পাঠানো `tracking_message`, `note` বা `message` পড়ার ব্যবস্থা আছে। তবে Steadfast সব রাইডারের নোট পাঠায় কি না, তা যাচাই হয়নি।
- **নির্দিষ্ট ঝুঁকি:** Steadfast-এর সাধারণ `pending` ও `delivered_approval_pending` বর্তমানে একই বিস্তারিত অবস্থায় যাচ্ছে। সেই অবস্থাকে পিকআপের প্রমাণ হিসেবেও ব্যবহার করা হচ্ছে। এতে রাইডার না নিলেও নেওয়া দেখানোর ঝুঁকি আছে; এই নিয়ম আগে সংশোধন করতে হবে।

## প্রস্তাবিত কাজের ধাপ

### ১. বুকিং আর প্রকৃত হস্তান্তর আলাদা
`Confirm → Packing → Ready for pickup → Handed to courier → Delivery progress`

- Confirm ও Packing আলাদা রাখুন; প্রয়োজন হলে প্যাকিং/ব্র্যান্ডিং শেষ হওয়ার চেকলিস্ট যোগ করুন।
- কুরিয়ারে বুকিং বা লেবেল তৈরি হলে **Awaiting pickup** দেখাবে, **Shipped** নয়।
- রাইডার সত্যি নিলে **Handed to courier** দেখাবে; কে, কখন, কোন ব্যাচে দিয়েছেন তা থাকবে।
- প্রমাণ ছাড়া পুরোনো Shipping অর্ডারকে নেওয়া হয়েছে ধরে নেওয়া যাবে না; **Pickup unverified** দেখিয়ে মিলিয়ে নিতে হবে।
- পেছনের পুরোনো order status বদলানোর বদলে নতুন পরিষ্কার কাজের অবস্থা দেখাতে হবে, যাতে হিসাব ও অন্যান্য সুবিধা না ভাঙে।

### ২. আগামীকালের পিকআপ
- নির্বাচিত বুকিংগুলোর তারিখসহ ব্যাচ; পার্সেল সংখ্যা, কুরিয়ার, রাইডার ও হস্তান্তরের তালিকা।
- রাইডার যতগুলো নিয়েছে শুধু সেগুলোতে টিক দিয়ে হস্তান্তর নিশ্চিত করবেন।
- বাকি পার্সেল Awaiting pickup-এ থাকবে; একই পার্সেল আবার হস্তান্তর হবে না।
- Orders থেকেই ব্যাচ দেখা, হস্তান্তর করা এবং তালিকা প্রিন্ট করা যাবে।

### ৩. প্রতিটি অর্ডারের কুরিয়ার নোট ও করণীয়
- Orders তালিকায় সর্বশেষ নোট ও অসমাধান হওয়া সমস্যার ছোট চিহ্ন; পুরো নোট অর্ডার খুললে।
- Hold, Customer refused, Call unreachable, Address problem, Retry delivery-এর কারণ, উৎস, সময় এবং পরের যোগাযোগের সময়।
- কুরিয়ার সত্যিই পাঠালে নোট নিজে আসবে; না পাঠালে **Notes unavailable from courier** এবং ম্যানুয়াল নোট থাকবে।
- ম্যানুয়াল নোটকে কুরিয়ারের যাচাইকৃত তথ্য বলা যাবে না; কোথা থেকে জানা হয়েছে তা আলাদা থাকবে।
- অসম্পূর্ণ অর্ডারের ভেতরের recovery তথ্য আর কর্মীদের ব্যক্তিগত নোট কুরিয়ারে যাবে না।

### ৪. Delivery pending-এর অর্থ পরিষ্কার
- **Awaiting delivery**, **Delivery reported — approval pending**, **Delivered**, **COD settlement pending** এক জিনিস নয়।
- Steadfast-এর সঠিক অর্থ নথি ও প্রকৃত তথ্য দিয়ে যাচাই করে দেখাতে হবে। শুধু Pending দেখেই ডেলিভারি বা টাকা পাওয়া ধরে নেওয়া নয়।
- পণ্য পৌঁছালেও কুরিয়ার টাকা পাঠিয়েছে ধরে নেওয়া যাবে না; বর্তমান পেমেন্ট/হিসাবের ব্যবস্থার সাথে মিলিয়ে আলাদা তথ্য দেখাতে হবে।

### ৫. বাতিল থেকে হাতে পাওয়া রিটার্ন
`Return expected → Returning → Courier return reported / hub → Received by us → Inspection → Restock / Damage / Quarantine / Missing / Dispute`

- Cancelled বা courier returned মানেই আপনার হাতে পাওয়া নয়।
- হাতে পেলে আলাদা Receive return: গ্রহণকারী, সময়, প্যাকেটের অবস্থা ও নোট।
- প্রতিটি পণ্যের প্রত্যাশিত/পাওয়া পরিমাণ, ক্ষতি, অনুপস্থিত অংশ, ছবি ও পরীক্ষাকারী।
- ভালো পণ্যের নির্দিষ্ট পরিমাণই স্টকে ফিরবে—পরীক্ষা ও অনুমোদনের পরে, একবার মাত্র। ক্ষতিগ্রস্ত বা না-পাওয়া পণ্য বিক্রিযোগ্য স্টকে ফিরবে না।

## বাস্তবায়নের ক্রম
1. বর্তমান পিকআপ প্রমাণ, স্ট্যাটাস ও Steadfast নোটের তথ্য যাচাই; পুরোনো অর্ডারের অসামঞ্জস্যের রিপোর্ট।
2. বুকিং বনাম হস্তান্তরের নিয়ম এবং Orders-এর পরিষ্কার অবস্থা/ব্যাচ।
3. কুরিয়ার নোট, Follow-up, সময়মতো তথ্য আসা ও ব্যর্থ হলে দৃশ্যমান সতর্কতা।
4. রিটার্ন গ্রহণ, পরীক্ষা, একবারের স্টক ফেরত ও বিদ্যমান হিসাবের সাথে মিল।
5. অনুমতি, পুরোনো অর্ডার, মোবাইল/কম্পিউটার এবং সম্পূর্ণ কাজের ধাপ পরীক্ষা।

## সীমা
রাইডারের সব নোট, পিকআপ বা রিটার্নের সুনির্দিষ্ট সময় কুরিয়ার না পাঠালে স্বয়ংক্রিয়ভাবে পাওয়া সম্ভব নয়। সেক্ষেত্রে যাচাই না হওয়া অবস্থা ও কর্মীদের রেকর্ড থাকবে—কোনো তথ্য অনুমান করে সত্যি হিসেবে দেখানো হবে না। এই পরিকল্পনা তৈরিতে সরাসরি কুরিয়ার অ্যাকাউন্ট বা চালু অর্ডারে কোনো পরিবর্তন করা হয়নি।

## Technical details — Ready-to-copy Lovable prompt

```text
Improve the EXISTING Aziz Bazar Orders workspace into a production-ready parcel operations workflow. Audit first, reuse the current implementation, and implement incrementally. Do not build a parallel order system or separate admin menu pages. Keep all admin and customer UI copy English-only.

CONTEXT TO REUSE
- Orders already contains URL-addressable orders/pickups/returns/reports views, a compact single-line queue bar, server-side pagination and useOrdersRealtime.
- Existing operational fields, order_courier_notes, order_events, courier_tracking_events, pickup_batches/items, order_returns/items and inventory_movements already exist.
- Existing lifecycle RPCs, courier/webhook handlers and return inspection/stock disposition are the starting point, not features to duplicate.
- Preserve orders.status compatibility: reseller wallet, Meta Purchase, SMS, reports, payments and customer views depend on it. Use operational presentation states rather than globally renaming shipped or rewriting history.

1. AUDIT AND REPAIR PICKUP EVIDENCE FIRST
Trace consignment creation, webhook/sync mapping, record_courier_event/apply_courier_event, lifecycle guards, batch handover and manual pickup. Current Steadfast pending and delivered_approval_pending collapse into delivery_pending; the database can treat delivery_pending as pickup evidence. Remove this ambiguity across every sibling path, not only the UI.
Booking, tracking ID, in_review, generic pending and unknown must NEVER prove physical collection. Recognize authoritative explicit collection/transit/delivery evidence only after verifying provider semantics. Distinguish a courier-reported downstream event from a staff-recorded actual handover. Never invent the actual pickup time from event receipt time. Keep provider occurrence time and application receipt time distinct.
Audit historical rows with misleading pickup evidence. Produce a reconciliation report; do not silently backfill picked_up or bulk rewrite live order history. Unknown historical collection must appear as Pickup unverified until reconciled.

2. CLEAR OPERATIONAL STATES
Separate confirmation from packing/branding readiness. Reuse fulfillment fields; extend only if required for an actual packing checklist. Show Confirmed / Packing / Ready for pickup / Awaiting pickup / Handed to courier / In transit / Delivery progress.
Creating a courier booking must show Awaiting pickup, even when the compatibility orders.status is shipped. Display Shipped/Handed to courier as a physical milestone only with valid evidence. All Orders list, details, queues, exports and manifests must use consistent shared rules; counts must match server-side filtered results.

3. DATED PICKUP BATCHES AND PARTIAL HANDOVER
Reuse current batches. Select eligible booked parcels, choose pickup date and courier, and record rider details. Creating a batch is NOT a provider pickup request unless an actual supported provider API succeeds. Label internal scheduling honestly.
Confirm only checked parcels physically collected. Record actor, time, rider, batch and evidence source. Untaken parcels remain awaiting pickup and can be rescheduled. Prevent duplicate active batch membership, duplicate handover and handing over unbooked/cancelled/ineligible parcels. Support partial handover and printable manifests from inside Orders.

4. COURIER NOTES AND EXCEPTIONS
Audit current webhook message storage and sync responses. Steadfast parsing currently accepts tracking_message/note/message; this does not prove the provider sends its dashboard rider notes. Verify supported APIs/documentation and genuine sanitized payloads before promising automatic note sync. Do not scrape private courier dashboards or invent endpoints.
Persist available authenticated notes even when the main status is unchanged. Deduplicate using provider IDs or safe event identity. Show latest meaningful note in the row and full history in details, with provider/source, occurrence/received times, follow-up due date and resolution.
Reuse note reasons: refused, hold/later delivery, unavailable, phone unreachable, wrong address, failed attempt, damaged. Do not infer customer intent from generic pending or free text without evidence. Imported generic text remains an unclassified courier note until categorized. Manual source-attributed notes are clearly staff-recorded, not verified courier events. Provide unavailable/error/empty states and a courier-dashboard link when useful.
Preserve the existing shared incomplete-order notes filter. Internal recovery JSON and operational notes must never become outbound customer/courier instructions; derive outbound instructions from the saved order server-side.

5. DELIVERY VERSUS APPROVAL VERSUS MONEY
Verify Steadfast raw-status meanings against real provider evidence. Separate Awaiting delivery from Delivery reported - approval pending, final Delivered and COD settlement pending. Preserve raw provider text. Never treat generic pending as delivered; never treat delivered or cod_amount as proof of remittance.
Reuse current payments and finance records for any settlement indicator. Unsupported collection/remittance data is Unknown, not Paid. Show partial deliveries without implying the entire parcel was accepted. Preserve existing wallet/payment behavior; propose separately any necessary financial-rule change before implementing it.

6. RETURN CUSTODY, INSPECTION AND STOCK
Keep Return expected / Returning / Courier return reported or hub / Received by us / Inspection pending / disposition distinct. Customer refusal, cancellation and a provider returned event must not confirm warehouse receipt or restore stock. Show raw courier wording to avoid claiming a hub location without evidence.
Explicit authorized receipt records receiver, time, packaging and note. Inspection records expected/received quantities, variant, product condition, accessories/missing parts, damage details, notes and private evidence photos. Reuse existing receipt/inspection/disposition RPCs, strengthening guards where needed.
Every expected unit must have exactly one outcome: restock, damaged, quarantine, missing or disputed. Only inspected, approved restock quantities enter saleable stock, atomically and once through the idempotent inventory ledger. Repeated clicks, duplicate callbacks or retries never add stock twice. Block inspection/disposition before physical receipt. No automatic stock restoration on cancellation. Support partial returns without restocking delivered items.

7. ORDERS-FIRST UX AND RELIABILITY
Keep the compact single horizontal queue bar and existing toolbar; do not add tall dashboards above orders. Show a clear operational state, latest issue and next permitted action in rows. Open packing/pickup/tracking/notes/returns/timeline in the same workspace/details flow. Reuse existing styles, controls and permissions. Keep readable mobile layouts and searchable/filterable/paginated lists.
Reuse realtime, verify publication and invalidation for notes, batch items and return inspection changes as well as order events. Clean up subscriptions, batch invalidations and use bounded polling/retries. Display honest connection status and last successful courier sync separately from last UI refresh. No noisy repeated toasts from unchanged updates.

8. SECURITY AND SAFE ROLLOUT
All changes require server-side existing staff permissions, RLS and permission-checked transactional RPCs; no client-only authorization. Every new public table must have explicit appropriate GRANTs before RLS/policies; migrations only through the migration tool. Keep history append-only, photos private and secrets server-only. Validate lengths, dates, sources, quantities and transitions. Use the existing schema and indexes; add only missing fields. Do not rewrite stock or real orders to demonstrate functionality.

9. TESTS AND ACCEPTANCE
Add focused tests for booking/in_review/pending not proving pickup; verified pickup; partial batch handover; duplicate handover; unchanged-status courier notes; unavailable notes; authenticated callbacks; duplicate/out-of-order events; approval pending versus delivered; delivered versus remitted; refusal/cancellation versus received return; receipt before inspection; mixed damaged/restock outcomes; partial returns; once-only stock movement; unauthorized RPC rejection; internal recovery notes never sent to couriers; queue/count consistency and unchanged wallet/Meta/SMS/payment behavior.
Run existing relevant tests and verify real UI flows on desktop/mobile using only the designated permanent Super Admin when authentication is available. Do not create another test account. Do not create real shipments, alter live stock or mark real parcels handed over/received solely for QA without explicit authorization. Use isolated fixtures/rollback checks for destructive scenarios and report any live checks not performed.
Deliver a phased implementation, changed files/migrations, verified provider capabilities, concrete test results and remaining limitations. Never claim pickup, receipt, settlement or end-to-end verification without evidence.
```