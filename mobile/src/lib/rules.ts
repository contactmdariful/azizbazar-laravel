import { tk } from './format.ts';
import type { WalletMoney } from './money';

export interface Rules { version: number; updated_at: string | null; accepted_version: number | null; accepted_at: string | null; extra: string | null; change_note: string | null; suspension_profit_text: string | null; grace_days: number; money: WalletMoney & { credit_repay_days: number } }

/** The same rules as the website; the numbers come live from Aziz Bazar settings. */
export function ruleSections(r: Rules): { title: string; items: string[] }[] {
  const m = r.money;
  const s = [
    { title: 'Prices & profit', items: ['You buy at the reseller price shown on each product and set your own selling price.', `Selling price must be at least reseller price + packaging ${tk(m.packaging)} per order.`, 'Your profit = selling price − reseller price − packaging. It shows as pending until the order is delivered.'] },
    { title: 'Prepaid & orders', items: [`Each new order holds delivery + packaging from prepaid: ${tk(m.delivery_inside)} + ${tk(m.packaging)} inside Dhaka, ${tk(m.delivery_outside)} + ${tk(m.packaging)} outside.`, 'Not enough prepaid (and no credit left) means the order can’t be placed. Top up or move profit to prepaid.', 'Cancelled before the courier picks it up: the held amount comes back to prepaid.'] },
    { title: 'Delivery & returns', items: ['Delivered: profit moves to withdrawable.', 'Returned after pickup: profit is reversed and the held delivery charge is not given back.', 'Check the customer with Fraud checker before ordering when you are unsure.'] },
    { title: 'Withdrawals', items: [`Minimum withdrawal ${tk(m.min_withdraw)}, only to a payout account you added with an OTP code.`, 'A payout account added or changed recently gets an extra check by our team.', `Paid within ${m.withdraw_processing}; you get the transaction ID on WhatsApp/SMS.`] },
    { title: 'Credit', items: ['Aziz Bazar may give a credit limit to trusted resellers. It is used only when prepaid is short.', 'Credit is repaid first from your next delivered profit or top up.', `Repay within ${m.credit_repay_days} days of first use, or new orders pause until it is repaid.`] },
    { title: 'Plans & own courier', items: ['Premium unlocks landing pages, your own courier and API access.', `If a Premium payment is missed, you keep Premium for ${r.grace_days} days; then landing pages go offline and new orders ship by Aziz Bazar courier. Nothing is deleted.`, 'With your own courier, each order holds the product cost + packaging (no delivery charge); after pickup the product is yours and returns come back to you.'] },
    { title: 'Not allowed', items: ['Fake or test orders, or orders to your own number to earn profit.', 'False claims about products, prices or warranty.', 'Sharing or selling customers’ phone numbers and addresses.', 'Presenting yourself as Aziz Bazar.'] },
    { title: 'Warnings & suspension', items: ['Return rate over 25% in 90 days (with 10 or more finished orders) gets a warning.', 'Breaking the “Not allowed” rules can lead to suspension.', ...(r.suspension_profit_text ? [r.suspension_profit_text] : []), 'Questions or disagreement: open a ticket in Support.'] },
  ];
  return r.extra ? [...s, { title: 'More from Aziz Bazar', items: [r.extra] }] : s;
}
