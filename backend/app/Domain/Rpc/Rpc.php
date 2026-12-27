<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Gateway\Access;
use Illuminate\Support\Facades\DB;

/** POST /api/rpc  { fn, args } — same names/arguments as the old Supabase RPCs. */
final class Rpc
{
    /** name => [class, public?]  public = callable without login (still checks inside) */
    private const MAP = [
        'set_order_hold' => OrderRpc::class, 'record_order_courier_charges' => OrderRpc::class, 'add_order_courier_note' => OrderRpc::class,
        'resolve_order_courier_note' => OrderRpc::class, 'record_courier_event' => OrderRpc::class, 'record_manual_courier_status' => OrderRpc::class,
        'order_fulfillment_action' => OrderRpc::class, 'admin_orders_list' => OrderRpc::class, 'admin_orders_page' => OrderRpc::class, 'order_lifecycle_counts' => OrderRpc::class,
        'update_order_return' => OrderRpc::class, 'receive_order_return' => OrderRpc::class, 'create_pickup_batch' => OrderRpc::class, 'record_pickup_handover' => OrderRpc::class,
        'release_pickup_remainder' => OrderRpc::class, 'cancel_pickup_batch' => OrderRpc::class,
        'receive_selected_order_return' => ReturnRpc::class, 'inspect_return_item' => ReturnRpc::class, 'apply_return_disposition' => ReturnRpc::class,
        'request_reseller_withdrawal' => ResellerRpc::class, 'admin_resellers_summary' => ResellerAdminRpc::class, 'admin_reseller_api' => ResellerAdminRpc::class, 'admin_reseller_api_revoke' => ResellerAdminRpc::class, 'admin_resellers_list' => ResellerAdminRpc::class, 'admin_reseller_overview' => ResellerAdminRpc::class, 'admin_reseller_orders' => ResellerAdminRpc::class, 'admin_reseller_ledger' => ResellerAdminRpc::class, 'admin_reseller_adjust' => ResellerAdminRpc::class, 'admin_reseller_withdrawals' => ResellerAdminRpc::class, 'admin_withdrawals_pay' => ResellerAdminRpc::class, 'admin_withdrawal_reject' => ResellerAdminRpc::class, 'admin_resellers_set_status' => ResellerAdminRpc::class, 'admin_resellers_message' => ResellerAdminRpc::class, 'admin_reseller_note' => ResellerAdminRpc::class, 'admin_reseller_activity' => ResellerAdminRpc::class, 'admin_reseller_account' => ResellerAdminRpc::class, 'admin_reseller_verify_nid' => ResellerAdminRpc::class, 'admin_payout_account_edit' => ResellerAdminRpc::class, 'admin_reseller_own_courier' => ResellerAdminRpc::class, 'admin_reseller_revoke_api' => ResellerAdminRpc::class, 'admin_reseller_landing_status' => ResellerAdminRpc::class, 'admin_reseller_logout_all' => ResellerAdminRpc::class, 'admin_reseller_extend_plan' => ResellerAdminRpc::class, 'admin_resellers_report' => ResellerAdminRpc::class, 'reseller_money_summary' => ResellerSelfRpc::class, 'reseller_transactions' => ResellerSelfRpc::class, 'reseller_move_to_prepaid' => ResellerSelfRpc::class, 'reseller_set_low_alert' => ResellerSelfRpc::class, 'reseller_home' => ResellerSelfRpc::class, 'reseller_plan_pay_from_balance' => ResellerSelfRpc::class, 'reseller_plan_history' => ResellerSelfRpc::class, 'reseller_courier_test' => ResellerSelfRpc::class, 'reseller_set_default_courier' => ResellerSelfRpc::class, 'reseller_courier_status' => ResellerSelfRpc::class, 'reseller_rules' => ResellerSelfRpc::class, 'reseller_rules_accept' => ResellerSelfRpc::class, 'reseller_orders' => ResellerSelfRpc::class, 'reseller_order_note_add' => ResellerSelfRpc::class, 'reseller_api_overview' => ResellerSelfRpc::class, 'reseller_webhook_save' => ResellerSelfRpc::class, 'reseller_webhook_delete' => ResellerSelfRpc::class, 'reseller_webhook_test' => ResellerSelfRpc::class, 'reseller_webhook_retry' => ResellerSelfRpc::class, 'reseller_export_csv' => ResellerSelfRpc::class, 'reseller_api_key_create' => ResellerSelfRpc::class, 'reseller_api_key_revoke' => ResellerSelfRpc::class, 'admin_reseller_set_credit' => ResellerAdminRpc::class, 'admin_reseller_settings_get' => ResellerAdminRpc::class, 'admin_reseller_settings_save' => ResellerAdminRpc::class, 'admin_tickets_list' => ResellerSupportRpc::class, 'admin_ticket_get' => ResellerSupportRpc::class, 'admin_ticket_reply' => ResellerSupportRpc::class, 'admin_ticket_update' => ResellerSupportRpc::class, 'reseller_ticket_create' => ResellerSupportRpc::class, 'reseller_tickets_mine' => ResellerSupportRpc::class, 'reseller_ticket_get' => ResellerSupportRpc::class, 'reseller_ticket_reply' => ResellerSupportRpc::class, 'process_reseller_withdrawal' => ResellerRpc::class,
        'pickup_reconciliation' => ReportRpc::class, 'logistics_report' => ReportRpc::class, 'courier_outcomes_report' => ReportRpc::class,
        'admin_dashboard_summary' => FinanceRpc::class, 'admin_finance_report' => FinanceRpc::class, 'admin_finance_series' => FinanceRpc::class,
        'admin_finance_breakdown' => FinanceRpc::class, 'admin_finance_closings' => FinanceRpc::class, 'admin_finance_close' => FinanceRpc::class,
        'admin_courier_payments' => FinanceRpc::class, 'admin_orders_finance' => FinanceRpc::class, 'admin_order_finance' => FinanceRpc::class,
        'staff_set_courier_charge' => FinanceRpc::class, 'staff_product_costs' => ProductRpc::class,
        'admin_stock_flow' => StockRpc::class, 'admin_stock_held' => StockRpc::class, 'admin_stock_orders' => StockRpc::class,
        'admin_meta_event_stats' => MarketingRpc::class,
        'admin_update_order_item_quantity' => OrderItemRpc::class, 'admin_update_order_item_price' => OrderItemRpc::class, 'admin_remove_order_item' => OrderItemRpc::class,
        'get_purchase_notifications' => ReportRpc::class, 'pn_district' => ReportRpc::class, 'order_has_pickup_evidence' => ReportRpc::class,
    ];
    /** Only the store notification feed is open to anonymous visitors (as before). */
    private const ANON_OK = ['get_purchase_notifications', 'pn_district'];
    /** Staff only when called over the API. The methods themselves stay unguarded because webhooks and jobs call them directly. */
    private const STAFF_ONLY = ['admin_reseller_api', 'admin_reseller_api_revoke', 'admin_resellers_summary', 'admin_resellers_list', 'admin_reseller_overview', 'admin_reseller_orders', 'admin_reseller_ledger', 'admin_reseller_adjust', 'admin_reseller_withdrawals', 'admin_withdrawals_pay', 'admin_withdrawal_reject', 'admin_resellers_set_status', 'admin_resellers_message', 'admin_reseller_note', 'admin_reseller_activity', 'admin_reseller_account', 'admin_reseller_verify_nid', 'admin_payout_account_edit', 'admin_reseller_own_courier', 'admin_reseller_revoke_api', 'admin_reseller_landing_status', 'admin_reseller_logout_all', 'admin_reseller_extend_plan', 'admin_resellers_report', 'admin_reseller_set_credit',  'admin_reseller_settings_get',  'admin_reseller_settings_save', 'admin_tickets_list', 'admin_ticket_get', 'admin_ticket_reply', 'admin_ticket_update', 'admin_orders_page', 'admin_orders_list', 'record_courier_event', 'admin_dashboard_summary', 'admin_finance_report',
        'admin_finance_series', 'admin_finance_breakdown', 'admin_finance_closings', 'admin_finance_close', 'admin_courier_payments', 'admin_orders_finance',
        'admin_order_finance', 'staff_set_courier_charge', 'staff_product_costs', 'admin_stock_flow', 'admin_stock_held', 'admin_stock_orders', 'admin_meta_event_stats', 'admin_update_order_item_quantity', 'admin_update_order_item_price', 'admin_remove_order_item'];

    public static function call(string $fn, array $args, Access $access): array
    {
        $cls = self::MAP[$fn] ?? null;
        if (! $cls) {
            return self::err("Could not find the function public.$fn", '42883', 404);
        }
        if (! $access->userId && ! in_array($fn, self::ANON_OK, true)) {
            return self::err('permission denied for function ' . $fn, '42501', 403);
        }
        if (in_array($fn, self::STAFF_ONLY, true) && ! $access->isStaff()) {
            return self::err('permission denied for function ' . $fn, '42501', 403);
        }
        Ctx::begin($access);
        try {
            $data = DB::transaction(fn () => $cls::$fn($args));
            return ['status' => 200, 'body' => ['data' => $data, 'error' => null]];
        } catch (DomainException $e) {
            return self::err($e->getMessage(), $e->pgCode, $e->pgCode === '42501' ? 403 : 400);
        }
    }

    private static function err(string $m, string $code, int $status): array
    {
        return ['status' => $status, 'body' => ['data' => null, 'error' => ['message' => $m, 'code' => $code, 'details' => null, 'hint' => null]]];
    }
}
