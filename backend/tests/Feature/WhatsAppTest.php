<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\WhatsApp\WhatsApp;
use App\Services\WhatsApp\WhatsAppOrders;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class WhatsAppTest extends TestCase
{
    use RefreshDatabase;

    private function token(string $role): string
    {
        $email = $role.'@example.com';
        $u = User::create(['email' => $email, 'password' => 'pass-'.$role.'-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u, 'role' => $role]);
        $this->app['auth']->forgetGuards();
        return $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'pass-'.$role.'-1'])->json('data.session.access_token');
    }

    public function test_admins_manage_whatsapp_and_staff_can_only_send_order_messages(): void
    {
        config(['services.whatsapp.dir' => sys_get_temp_dir().'/wa-test-'.Str::random(6)]);
        $admin = $this->token('admin');
        $o = $this->postJson('/api/functions/whatsapp', ['action' => 'overview'], ['Authorization' => 'Bearer '.$admin])->assertOk()->json();
        $this->assertFalse($o['status']['running']);
        $this->assertFalse($o['config']['enabled']);
        $saved = $this->postJson('/api/functions/whatsapp', ['action' => 'save', 'config' => ['enabled' => false, 'admin_phones' => ['01711111111']]],
            ['Authorization' => 'Bearer '.$admin])->assertOk()->json('config');
        $this->assertSame(['01711111111'], $saved['admin_phones']);

        $support = $this->token('support');
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/functions/whatsapp', ['action' => 'overview'], ['Authorization' => 'Bearer '.$support])->assertStatus(403);
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/functions/whatsapp', ['action' => 'send_order', 'order_id' => (string) Str::uuid(), 'text' => 'hi'], ['Authorization' => 'Bearer '.$support])->assertStatus(404);
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/functions/whatsapp', ['action' => 'overview'])->assertStatus(401);
    }

    public function test_a_new_shop_order_queues_one_message_per_admin_number(): void
    {
        WhatsApp::saveConfig(['enabled' => true, 'admin_phones' => ['01711111111', '01822222222']]);
        $c = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $c, 'name' => 'Rahim Uddin', 'phone' => '01700000000']);
        $id = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $id, 'order_number' => 'W-1', 'customer_id' => $c, 'customer_name' => 'Rahim Uddin', 'customer_phone' => '8801700000000',
            'customer_address' => 'Dhaka', 'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 500, 'shipping_cost' => 60, 'total' => 560]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $id, 'product_name' => 'Mug', 'quantity' => 2, 'product_price' => 250, 'total' => 500]);
        WhatsAppOrders::notify(['order_id' => $id, 'new_status' => 'pending', 'order_created' => true], true);
        WhatsAppOrders::notify(['order_id' => $id, 'new_status' => 'pending', 'order_created' => true], true); // twice: still one each
        $msgs = DB::table('whatsapp_messages')->where('order_id', $id)->get();
        $this->assertCount(2, $msgs);
        $this->assertStringContainsString('#W-1', $msgs[0]->body);
        $this->assertStringContainsString('Mug × 2 = ৳500', $msgs[0]->body);
        $this->assertStringContainsString('৳560', $msgs[0]->body);
    }
}
