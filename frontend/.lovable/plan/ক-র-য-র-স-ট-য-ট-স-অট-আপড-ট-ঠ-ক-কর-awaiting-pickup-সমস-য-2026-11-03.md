# কুরিয়ার স্ট্যাটাস অটো-আপডেট ঠিক করা (Awaiting pickup সমস্যা)

## অডিটে যা পাওয়া গেছে (আসল ডাটা দেখে)

1. **নিজে থেকে কোনো চেক হয় না।** এখন যত "shipped" অর্ডার আছে তার মধ্যে ৬টা অর্ডার Steadfast-এর কাছে একবারও চেক হয়নি (যেমন ORD-20261102-4352, ORD-20261102-9192)। ওয়েবসাইট শুধু তখনই Steadfast থেকে স্ট্যাটাস আনে যখন কেউ হাতে "Sync" চাপে। পেছনে নিয়মিত চেক করার কোনো ব্যবস্থা নেই।
2. **Steadfast "pending" পাঠালে সেটা পিকআপ হিসেবে ধরা হয় না।** ORD-20261102-8281 আজ Steadfast থেকে "pending" পেয়েছে, তবুও এখনো "Awaiting pickup" দেখাচ্ছে। এখনকার নিয়মে "pending" মানে শুধু "ডেলিভারির অপেক্ষা", "কুরিয়ার পার্সেল নিয়েছে" না। আপনি নিশ্চিত করেছেন Steadfast-এ ধাপগুলো হলো: `in_review` (বুক হয়েছে) → `pending` (রাইডার পার্সেল নিয়ে গেছে) → `delivered` / `cancelled`।
3. **Steadfast-এর ওয়েবহুক খুব কম আসে।** ৩১ অক্টোবরের পর থেকে Steadfast নিজে থেকে প্রায় শুধু "delivered" আর "tracking_update" পাঠিয়েছে। পিকআপের পর "pending" হওয়ার খবর পাঠায়নি। তাই শুধু ওয়েবহুকের উপর ভরসা করলে স্ট্যাটাস আটকে থাকবে।
4. ২৯ অক্টোবর ৩টা "pending" ওয়েবহুক এসেছিল, কিন্তু অর্ডার মেলেনি ("order not found")। অর্ডার খোঁজার নিয়ম আরও শক্ত করতে হবে।

## যা ঠিক করা হবে

1. **Steadfast-এর নিয়ম ঠিক করা।** `in_review` = বুক হয়েছে, পিকআপের অপেক্ষা। `pending` = কুরিয়ার পার্সেল নিয়েছে, রাস্তায় আছে। এরপর `delivered`, `partial_delivered` বা `cancelled` আসলে সেটাই দেখাবে। `pending` আসা মাত্র অর্ডার নিজে থেকে "In transit (with courier)" হবে এবং পিকআপ হিসেবে গণ্য হবে।
2. **পেছনে নিয়মিত অটো-চেক।** প্রতি ৩০ মিনিটে সিস্টেম নিজে থেকে সব চলমান কুরিয়ার অর্ডারের স্ট্যাটাস Steadfast, Pathao ও RedX থেকে আনবে। এতে delivered, cancelled বা returned হয়ে যাওয়া অর্ডার বাদ থাকবে। ফলে কেউ বোতাম না চাপলেও Awaiting pickup → In transit → Delivered/Cancelled নিজে থেকে বদলাবে। Orders পেজ আগের মতোই রিফ্রেশ ছাড়া লাইভ আপডেট দেখাবে।
3. **"Sync all now" বোতাম।** Orders পেজে একটা বোতাম থাকবে, যেটা চাপলে সব চলমান অর্ডার সঙ্গে সঙ্গে চেক হবে। শুধু অনুমতি থাকা স্টাফরা এটা চাপতে পারবে।
4. **পুরনো আটকে থাকা অর্ডার ঠিক করা।** যেসব অর্ডার আগেই Steadfast থেকে "pending" পেয়েছে সেগুলো এখনই "In transit" হয়ে যাবে। বাকিগুলো প্রথম অটো-চেকেই আপডেট হবে।
5. **ওয়েবহুকে অর্ডার খোঁজা শক্ত করা।** consignment ID, tracking code ও invoice/order number, এই তিনটার যেকোনোটা দিয়ে অর্ডার মেলানো হবে, যাতে "order not found" না হয়।
6. **নিরাপত্তা আগের মতোই থাকবে।** পুরনো খবর নতুন স্ট্যাটাসকে মুছবে না। delivered বা cancelled হয়ে যাওয়া অর্ডার আবার খুলবে না। প্রতিটা পরিবর্তন অর্ডারের টাইমলাইনে লেখা থাকবে।

## আপনি যা দেখবেন
- কুরিয়ার পার্সেল নেওয়ার পর সর্বোচ্চ প্রায় ৩০ মিনিটের মধ্যে অর্ডার নিজে থেকে "In transit" হবে। Steadfast ওয়েবহুক পাঠালে সঙ্গে সঙ্গে হবে।
- ডেলিভারি বা বাতিলও একইভাবে নিজে থেকে আপডেট হবে।
- কোনো অর্ডারের এখনই আপডেট লাগলে "Sync all now" চাপবেন।

## Technical details
- `supabase/functions/_shared/courier-status.ts`: Steadfast `pending` → `in_transit` (detailed), `in_review` → `booked`। Comment আপডেট হবে, আর `order_has_pickup_evidence` থেকে Steadfast-এর আলাদা ব্যতিক্রম সরিয়ে স্বাভাবিক নিয়ম রাখা হবে।
- Migration:
  - `pg_cron` + `pg_net` চালু করা।
  - `order_has_pickup_evidence`-কে সাধারণ normalized নিয়মে ফেরানো (raw steadfast pending event-ও গণ্য থাকবে, যাতে পুরনো ইতিহাস ঠিক থাকে)।
  - প্রতি ৩০ মিনিটে নতুন `courier-auto-sync` edge function ডাকার cron job।
- Backfill (data update): যেসব অর্ডারের সর্বশেষ Steadfast event `pending`, সেগুলোতে `courier_status='in_transit'`, `pickup_status='picked_up'`, `pickup_source='courier_progress'`। লক থাকা বা final অর্ডারে হাত দেওয়া হবে না।
- নতুন edge function `courier-auto-sync`:
  - `CRON_SECRET` header অথবা `orders.edit` অনুমতিওয়ালা স্টাফের JWT দিয়ে চলবে।
  - `status='shipped'` এবং consignment/tracking থাকা অর্ডার বেছে নেবে, পুরনো `courier_last_sync_at` আগে।
  - প্রতিবারে ৪০টা পর্যন্ত, ছোট বিরতি দিয়ে চেক করবে।
  - বিদ্যমান `courier` sync লজিক shared helper-এ সরিয়ে পুনরায় ব্যবহার করবে, যাতে `record_courier_event` ও hourly dedupe একই থাকে।
- `courier-webhook`: Steadfast payload-এর `consignment_id`/`cn_id`, `tracking_code`, `invoice` দিয়ে fallback lookup।
- Frontend:
  - `src/lib/orderLifecycle.ts`-এর label `in_transit`-এর সাথে মেলানো।
  - Orders toolbar-এ "Sync all now" বোতাম, যা function ডাকবে এবং ফলাফলের toast দেখাবে।
- Tests:
  - Steadfast `in_review`/`pending`/`delivered`/`cancelled` mapping।
  - pending-এ pickup evidence।
  - final অর্ডার আবার না খোলা।
  - auto-sync অর্ডার বাছাইয়ের নিয়ম।
- সীমাবদ্ধতা: আসল Steadfast handover লাইভ দেখে যাচাই করা যাবে না। প্রথম cron run-এর পর ডাটা দেখে নিশ্চিত করা হবে।
