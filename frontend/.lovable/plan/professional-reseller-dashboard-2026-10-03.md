# Professional Reseller Dashboard

## লক্ষ্য
বর্তমান এক-পেজ tab layout বদলে desktop ও mobile—দুই জায়গায় দ্রুত ব্যবহারযোগ্য, app-style reseller workspace তৈরি করা। সব পর্দার লেখা English থাকবে। ব্যবহারকারী design choices এড়িয়ে যাওয়ায় Emerald Commerce palette, Sora + Manrope typography এবং desktop fixed sidebar ধরা হবে।

## 1. Dashboard shell ও navigation
- Public shop header/footer বাদ দিয়ে reseller-এর নিজস্ব shell তৈরি করা।
- Desktop-এ স্থায়ী collapsible sidebar: Overview, Products, New Order, Orders, Wallet, Reports, Account।
- Mobile-এ compact top bar এবং app-style bottom navigation; secondary pages menu থেকে খোলা যাবে।
- Header account menu-তে photo, name, business, verification state, Edit profile, Change email/password এবং Sign out থাকবে।
- URL-এ section সংরক্ষণ করা হবে, যাতে refresh/back/deep link ঠিকভাবে কাজ করে।

## 2. Approval-পরবর্তী profile completion
- Approved reseller-এর জন্য completion checklist: profile photo, পূর্ণ ঠিকানা, phone verification এবং email verification।
- অসম্পূর্ণ থাকলে dashboard দেখা যাবে, তবে স্পষ্ট checklist থাকবে; প্রয়োজনীয় order/withdraw actions verification শেষ না হওয়া পর্যন্ত নিয়ন্ত্রিত থাকবে।
- Phone OTP বিদ্যমান SMS configuration ব্যবহার করবে; email OTP বিদ্যমান Resend service ব্যবহার করবে। OTP expiry, resend cooldown এবং attempt limit server-side হবে।
- Account page-এ profile photo upload, personal/business details edit, verified badges, email change এবং password change থাকবে।

## 3. Overview ও analytics
- Summary: total sales, today’s sales, pending profit, available balance, total withdrawn এবং order counts।
- Date filter: Today, 7 days, 30 days, custom range।
- Sales/earnings trend chart, order-status breakdown এবং recent orders থাকবে।
- সব হিসাব কেবল signed-in reseller-এর নিজস্ব orders/withdrawals থেকে আসবে এবং returned/cancelled orders আলাদাভাবে দেখাবে।

## 4. Notice board ও admin control
- Admin → Resellers-এ notice management: title, message, priority, publish dates, active status এবং target (all resellers বা নির্দিষ্ট reseller)।
- Dashboard overview-তে active notices priority অনুযায়ী দেখাবে; expired/inactive notices দেখাবে না।
- Notice create/edit/archive actions activity log-এ থাকবে।

## 5. Orders, reports ও PDF
- Orders page-এ search, status, date range এবং pagination; order details/status timeline থাকবে।
- Reports page-এ একই date filter দিয়ে sales, profit, delivery outcome এবং order-level breakdown দেখাবে।
- Filtered report PDF download হবে: business/profile summary, selected period, KPI totals এবং order table।
- Exported report শুধুমাত্র ওই reseller-এর তথ্য ধারণ করবে।

## 6. Data ও নিরাপত্তা
- Reseller profile-এ avatar এবং phone/email verification state সংরক্ষণ করা হবে। OTP values plain text নয়—hash, expiry, attempts ও cooldown সহ server-only flow থাকবে।
- Notices-এর জন্য আলাদা table এবং reseller-scoped read policies থাকবে; admin write access existing staff authorization অনুসরণ করবে।
- Profile photo-এর জন্য সীমিত image bucket/path, file type/size validation এবং owner/staff policies থাকবে।
- Existing orders, wallet, product pricing ও withdrawal rules অপরিবর্তিত থাকবে; নতুন dashboard সেগুলোর উপর কাজ করবে।

## 7. যাচাই
- Approved reseller হিসেবে profile completion → OTP verification → order → analytics → filtered report → PDF flow পরীক্ষা।
- Admin হিসেবে notice publish এবং reseller-এর dashboard-এ visibility পরীক্ষা।
- Desktop এবং mobile viewport-এ navigation, forms, charts, tables ও account menu পরীক্ষা।
- Resend/SMS configuration না থাকলে পরিষ্কার setup message দেখাবে; কোনো verification false-success দেখাবে না।

## প্রয়োজনীয় ইনপুট/ব্লকার
- Signed-in end-to-end verification-এর জন্য স্থায়ী Super Admin account-এর কার্যকর password প্রয়োজন; বর্তমান সংরক্ষিত password preview-তে প্রত্যাখ্যাত হয়েছে।
- বাস্তব email/SMS OTP delivery যাচাই করতে Admin settings-এ Resend ও SMS configuration enabled থাকতে হবে।
