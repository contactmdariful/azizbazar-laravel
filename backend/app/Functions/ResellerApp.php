<?php

namespace App\Functions;

use App\Services\ResellerApp\Devices;
use Illuminate\Support\Facades\DB;

/**
 * Web side of the mobile app: a reseller sees and controls their own phones; staff with the
 * resellers permission can do the same for any reseller. Nobody can read a PIN.
 */
final class ResellerApp
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user) { return FunctionContext::fail('Sign in required', 401); }
        $action = (string) ($b['action'] ?? '');
        $rid = (string) ($b['reseller_id'] ?? '');
        if ($rid !== '') {
            if (! $c->access()->isStaff()) { return FunctionContext::fail('Only staff can manage resellers', 403); }
            $r = DB::table('resellers')->where('id', $rid)->first();
        } else {
            $r = DB::table('resellers')->where('user_id', $c->user->id)->where('status', 'approved')->first();
        }
        if (! $r) { return FunctionContext::fail('Reseller not found', 404); }

        if ($action === 'devices') { return FunctionContext::ok(['devices' => Devices::list($r->id)]); }

        if (in_array($action, ['reset_pin', 'remove'], true)) {
            $id = (string) ($b['device_id'] ?? '');
            if (! DB::table('reseller_app_devices')->where('id', $id)->where('reseller_id', $r->id)->whereNull('revoked_at')->exists()) { return FunctionContext::fail('Phone not found', 404); }
            $action === 'remove' ? Devices::revoke($id, $rid !== '' ? 'by_admin' : 'by_owner') : Devices::resetPin($id);
            return FunctionContext::ok(['devices' => Devices::list($r->id)]);
        }

        return FunctionContext::fail('Unknown action');
    }
}
