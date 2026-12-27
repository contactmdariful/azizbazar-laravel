# Backend tests on MariaDB 11.4

Run: 2026-12-27T20:28:55Z commit 4dfa606
RESULT=failed

```
  [32;1m✓[39;22m[90m [39m[90mexternal products endpoint requires a valid key[39m[90m                     [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mexternal products endpoint returns reseller enabled products for a[39m[90m… [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mexternal products endpoint rejects a key once subscription lapses[39m[90m   [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mexternal products endpoint accepts the x reseller api key header to[39m[90m…[39m [90m0.06s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\ResellerApiV1Test[39m
  [32;1m✓[39;22m[90m [39m[90mkeys plan and errors use one clear shape[39m[90m                            [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mproducts are complete and only reseller enabled[39m[90m                     [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90minventory answers every id and flags removed products[39m[90m               [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90morders follow panel money rules and retries never duplicate[39m[90m         [39m [90m0.12s[39m  
  [32;1m✓[39;22m[90m [39m[90morder validation explains each field[39m[90m                                [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mnotes and webhooks signed with retries[39m[90m                              [39m [90m0.21s[39m  
  [32;1m✓[39;22m[90m [39m[90mcsv exports load into shopify and woocommerce formats[39m[90m               [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mopenapi spec is public and lists every route[39m[90m                        [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90msingle stock record is a simple product and is picked automatically[39m[90m [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mproduct changes reach websites by webhook with current state[39m[90m        [39m [90m0.23s[39m  
  [32;1m✓[39;22m[90m [39m[90mtwo websites get their own keys and webhooks[39m[90m                        [39m [90m0.34s[39m  
  [32;1m✓[39;22m[90m [39m[90mpreview matches the real order and cancel gives prepaid back[39m[90m        [39m [90m0.13s[39m  
  [32;1m✓[39;22m[90m [39m[90mwebsite order total advance and source[39m[90m                              [39m [90m0.14s[39m  
  [32;1m✓[39;22m[90m [39m[90mcustomer risk counts only[39m[90m                                           [39m [90m0.11s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\ResellerDashboardTest[39m
  [32;1m✓[39;22m[90m [39m[90mcredit covers a short prepaid is repaid from new money and overdue[39m[90m… [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mmove profit to prepaid repays credit first and summary shows balanc[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mplan paid from profit carries over days and grace keeps premium[39m[90m     [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mrenewal run renews from profit reminds and expires after grace[39m[90m      [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mrules version accept and admin publish[39m[90m                              [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier status and default courier[39m[90m                                  [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90morders page lists buckets money history and notes both ways[39m[90m         [39m [90m0.10s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\ResellerFunctionsTest[39m
  [32;1m✓[39;22m[90m [39m[90mteam management[39m[90m                                                     [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller email change otp is gated on smtp not the old resend key[39m[90m   [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mdeactivating a staff member actually revokes their access[39m[90m           [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin detail aggregates subscription orders landing pages and withd[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller register approve order and wallet[39m[90m                          [39m [90m0.10s[39m  
  [32;1m✓[39;22m[90m [39m[90mtwo cart lines for the same variant cannot jointly oversell it[39m[90m      [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin adding item to reseller order recalculates profit[39m[90m             [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90mphone otp flow for reseller[39m[90m                                         [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mprepaid delivery charge is reserved and refunded only if not yet di[39m[90m…[39m [90m0.11s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\ResellerPriceGatewayTest[39m
  [32;1m✓[39;22m[90m [39m[90mproduct form can read and save the suggested selling price[39m[90m          [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mevery column is known to the gateway or deliberately left out[39m[90m       [39m [90m0.34s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\ResellerWebsiteOrdersTest[39m
  [32;1m✓[39;22m[90m [39m[90mshopify connect list match and send once[39m[90m                            [39m [90m0.12s[39m  
  [32;1m✓[39;22m[90m [39m[90mcsv template and shopify export[39m[90m                                     [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mneeds premium[39m[90m                                                       [39m [90m0.05s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\RpcTest[39m
  [32;1m✓[39;22m[90m [39m[90manonymous cannot call admin rpc[39m[90m                                     [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhold and release[39m[90m                                                    [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mfulfilment flow and pickup batch[39m[90m                                    [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier events dedupe and order of events[39m[90m                           [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mreturn receive inspect and settle restocks stock[39m[90m                    [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller withdrawal roundtrip[39m[90m                                       [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mlists counts and reports[39m[90m                                            [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mpublic purchase notifications and district[39m[90m                          [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\StockFlowTest[39m
  [32;1m✓[39;22m[90m [39m[90minventory shows units waiting for pickup in transit and coming back[39m[90m [39m [90m0.07s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\StorageTest[39m
  [32;1m✓[39;22m[90m [39m[90mteam avatars own folder or admin[39m[90m                                    [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller store logo own folder public images only[39m[90m                   [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mbuckets follow the live policies[39m[90m                                    [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mproduct description images bucket is staff only and public read[39m[90m     [39m [90m0.04s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\StorefrontFunctionsTest[39m
  [32;1m✓[39;22m[90m [39m[90mrating steadfast cached and checkout upsert[39m[90m                         [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mabandoned checkout creates then cleans up[39m[90m                           [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mtrack order and sitemap[39m[90m                                             [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90morder notification sms and meta purchase[39m[90m                            [39m [90m0.06s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\SubscriptionTest[39m
  [32;1m✓[39;22m[90m [39m[90mplans are seeded and publicly listable[39m[90m                              [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller without subscription defaults to free plan in my subscript[39m[90m…[39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller can activate free plan without payment[39m[90m                     [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90monly staff can manage plans[39m[90m                                         [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mplan with subscription history cannot be deleted[39m[90m                    [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90msubscribing to premium creates checkout and verify activates it onc[39m[90m…[39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mpaying again while active is allowed and carries over the remaining[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mcancel and resume auto renew[39m[90m                                        [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mprice is grandfathered across a plan price increase[39m[90m                 [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin can manually assign a subscription with grandfathered price[39m[90m   [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin cannot delete an active subscription but can delete an inacti[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin cancel turns off auto renew without deleting[39m[90m                  [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin list includes reseller and plan details[39m[90m                       [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mrenewal check command reminds before expiry and expires lapsed subs[39m[90m…[39m [90m0.06s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\WhatsAppOtpTest[39m
  [32;1m✓[39;22m[90m [39m[90mlogin code on whatsapp when connected and switched on[39m[90m               [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mno whatsapp code when switched off[39m[90m                                  [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\WhatsAppTest[39m
  [32;1m✓[39;22m[90m [39m[90madmins manage whatsapp and staff can only send order messages[39m[90m       [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90ma new shop order queues one message per admin number[39m[90m                [39m [90m0.03s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\WhiteLabelCourierTest[39m
  [32;1m✓[39;22m[90m [39m[90mstore settings update requires no premium[39m[90m                           [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier credentials require active premium subscription[39m[90m             [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mpremium reseller can upsert and delete courier credentials[39m[90m          [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mtoggle own courier requires premium and a connected courier[39m[90m         [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mcreate order reserves full product cost for own courier path[39m[90m        [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mlapsed premium falls back to aziz bazar courier path[39m[90m                [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mproduct prepaid refunded only if not yet dispatched[39m[90m                 [39m [90m0.11s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier create uses reseller credentials for reseller sourced order[39m[90m…[39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier create fails if reseller has not connected that courier[39m[90m     [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mstore id from request is never trusted on reseller courier path[39m[90m     [39m [90m0.07s[39m  
  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\AccountingImportTest[22m [90m>[39m ad report contact clicks and…   
[39;1m  Failed asserting that '2' is identical to 2.[39;22m

  at [32mtests/Feature/AccountingImportTest.php[39m:[32m138[39m
    134▕         $this->assertSame('120200000001', DB::table('contact_clicks')->value('ad_key'));
    135▕ 
    136▕         $this->fn('ad-report', ['action' => 'data'], false)->assertStatus(401);
    137▕         $d = $this->fn('ad-report', ['action' => 'data', 'from' => '2000-01-01', 'to' => '2100-01-01'])->assertOk()->json();
  ➜ 138▕         $this->assertSame(2, $d['clicks'][0]['clicks']);
    139▕         $this->fn('ad-report', ['action' => 'settings_save', 'account_id' => 'act_abc'])->assertStatus(422);
    140▕         $s = $this->fn('ad-report', ['action' => 'settings_save', 'account_id' => 'act_1234567', 'token' => str_repeat('E', 60), 'fx_rate' => 122])->assertOk()->json('settings');
    141▕         $this->assertTrue($s['has_token']);
    142▕         $this->assertSame('1234567', $s['account_id']);

  [33m1   [39m[39;1mtests/Feature/AccountingImportTest.php[39;22m:[39;1m138[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\GatewayTest[22m [90m>[39m low privilege staff c… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1364 Field 'permission' doesn't have a default value (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: insert into `user_permissions` (`user_id`, `permission_key`, `override_type`, `id`, `created_at`) values (01a2b930-eca4-7d7c-8244-d5d5d203665d, team.manage, grant, 8f3f1f9d-1901-4d89-9dfc-b4283eadde7e, 2026-12-27 20:28:40.999632))[39;22m

  at [32mvendor/laravel/framework/src/Illuminate/Database/Connection.php[39m:[32m856[39m
    852▕             $exceptionType = ($isUniqueConstraintError = $this->isUniqueConstraintError($e))
    853▕                 ? UniqueConstraintViolationException::class
    854▕                 : QueryException::class;
    855▕ 
  ➜ 856▕             $exception = new $exceptionType(
    857▕                 $this->getNameWithReadWriteType(),
    858▕                 $query,
    859▕                 $this->prepareBindings($bindings),
    860▕                 $e,

      [2m+7 vendor frames [22m
  [33m8   [39m[39;1mapp/Domain/Writer.php[39;22m:[39;1m30[39;22m
  [33m9   [39m[39;1mapp/Gateway/Gateway.php[39;22m:[39;1m526[39;22m


  [90mTests:[39m    [31;1m2 failed[39;22m[90m,[39m[39m [39m[32;1m302 passed[39;22m[90m (2364 assertions)[39m
  [90mDuration:[39m [39m19.48s[39m

```
