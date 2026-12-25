# Backend tests on MariaDB 11.4

Run: 2026-12-25T18:15:53Z commit 4fbd252
RESULT=failed

```
  [32;1m✓[39;22m[90m [39m[90mperformance page reports per variant breakdown once a test has traf[39m[90m…[39m [90m0.12s[39m  
  [32;1m✓[39;22m[90m [39m[90monly staff can manage ab tests[39m[90m                                      [39m [90m0.13s[39m  
  [32;1m✓[39;22m[90m [39m[90mdeleting an ab test clears it from performance[39m[90m                      [39m [90m0.10s[39m  
  [32;1m✓[39;22m[90m [39m[90mtheme colours round trip through create get and update[39m[90m              [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90ma page created without a theme has a null theme[39m[90m                     [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mpublic get includes the page theme so token bound colours resolve[39m[90m   [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90ma staff member with manage explicitly revoked can still read but no[39m[90m…[39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90ma staff member with both landing permissions explicitly revoked is[39m[90m… [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90ma staff role granted landing manage can create and edit pages[39m[90m       [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90man explicit revoke overrides a role grant for landing manage[39m[90m        [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mevery current staff role keeps full landing access after the permis[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mstaff can save list and delete a reusable block[39m[90m                     [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mblock save rejects an empty name or empty blocks[39m[90m                    [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90ma reseller cannot reach the shared blocks library[39m[90m                   [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mcreating and editing a page builds revision history without duplica[39m[90m…[39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mrevision history is capped at the most recent thirty per page[39m[90m       [39m [90m0.38s[39m  
  [32;1m✓[39;22m[90m [39m[90mrestoring a revision brings back its tree and itself becomes a new[39m[90m… [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90ma reseller can only see revisions for their own page[39m[90m                [39m [90m0.10s[39m  
  [32;1m✓[39;22m[90m [39m[90ma title that would slugify to a reserved word gets a numeric suffix[39m[90m…[39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90man oversized tree is rejected on create and update[39m[90m                  [39m [90m1.64s[39m  
  [32;1m✓[39;22m[90m [39m[90ma page defaults to builder mode with no custom html or css[39m[90m          [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mcreate accepts html mode with custom html and css and strips script[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mupdate can switch a page into html mode and back and public get ref[39m[90m…[39m [90m0.10s[39m  
  [32;1m✓[39;22m[90m [39m[90man oversized custom html or css is rejected[39m[90m                         [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mduplicating an html mode page copies mode and custom html css[39m[90m       [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mrestoring a revision also restores mode and custom html css[39m[90m         [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mbuilder2 mode round trips the section model content shape through c[39m[90m…[39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90man invalid mode value silently falls back to builder not builder2[39m[90m   [39m [90m0.04s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\MyProfileTest[39m
  [32;1m✓[39;22m[90m [39m[90mlow role staff can view and update own profile without team manage[39m[90m  [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90mcannot update someone elses profile via user id[39m[90m                     [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mupdate own email requires current password and rejects duplicate[39m[90m    [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mchange own password requires current password and reissues session[39m[90m  [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90manonymous and non staff customer are rejected[39m[90m                       [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\OrderDomainTest[39m
  [32;1m✓[39;22m[90m [39m[90mtransition rules and event log[39m[90m                                      [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90msystem may deliver confirmed and forces pickup[39m[90m                      [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mstatus change needs permission[39m[90m                                      [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller wallet lifecycle[39m[90m                                           [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mcancel pending voids and reopen restores[39m[90m                            [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mhold cleared when leaving pending[39m[90m                                   [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90minvalid lifecycle value rejected[39m[90m                                    [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhistory tables are append only[39m[90m                                      [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhard delete rules[39m[90m                                                   [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mvariant stock change is logged[39m[90m                                      [39m [90m0.03s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\OrderFinanceTest[39m
  [32;1m✓[39;22m[90m [39m[90mconfig falls back to defaults when no site settings row exists[39m[90m      [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mconfig reads an admin saved override[39m[90m                                [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mconfig ignores negative or non numeric overrides and keeps the defa[39m[90m…[39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mattach sums order items cost price times quantity per order in one[39m[90m… [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mattach treats an order with no order items as zero goods cost[39m[90m       [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mattach on an empty list returns an empty list[39m[90m                       [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\OrderLockTest[39m
  [32;1m✓[39;22m[90m [39m[90mguest and non staff cannot use order lock[39m[90m                           [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mstaff can acquire and release a lock[39m[90m                                [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90ma second staff member is blocked without force[39m[90m                      [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mnon boss role cannot force takeover[39m[90m                                 [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mmanager or admin can force takeover[39m[90m                                 [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mlist marks the callers own lock as mine[39m[90m                             [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90ma stale lock can be reacquired by someone else[39m[90m                      [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mlist deletes rows abandoned for over ten minutes[39m[90m                    [39m [90m0.04s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\PushNotificationsTest[39m
  [32;1m✓[39;22m[90m [39m[90mvapid public key is generated once and persisted[39m[90m                    [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90manonymous customer subscribe and unsubscribe[39m[90m                        [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller subscribe is tagged with reseller audience and id[39m[90m          [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mstaff subscribe is tagged with staff audience[39m[90m                       [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mbroadcast requires marketing permission and logs history with no su[39m[90m…[39m [90m0.12s[39m  
  [32;1m✓[39;22m[90m [39m[90mbroadcast validates input[39m[90m                                           [39m [90m0.05s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\ResellerFunctionsTest[39m
  [32;1m✓[39;22m[90m [39m[90mteam management[39m[90m                                                     [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller email change otp is gated on smtp not the old resend key[39m[90m   [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mdeactivating a staff member actually revokes their access[39m[90m           [39m [90m0.12s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller register approve order and wallet[39m[90m                          [39m [90m0.21s[39m  
  [32;1m✓[39;22m[90m [39m[90mtwo cart lines for the same variant cannot jointly oversell it[39m[90m      [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin adding item to reseller order recalculates profit[39m[90m             [39m [90m0.11s[39m  
  [32;1m✓[39;22m[90m [39m[90mphone otp flow for reseller[39m[90m                                         [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mprepaid delivery charge is reserved and refunded only if not yet di[39m[90m…[39m [90m0.13s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\RpcTest[39m
  [32;1m✓[39;22m[90m [39m[90manonymous cannot call admin rpc[39m[90m                                     [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mhold and release[39m[90m                                                    [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mfulfilment flow and pickup batch[39m[90m                                    [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier events dedupe and order of events[39m[90m                           [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mreturn receive inspect and settle restocks stock[39m[90m                    [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller withdrawal roundtrip[39m[90m                                       [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mlists counts and reports[39m[90m                                            [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mpublic purchase notifications and district[39m[90m                          [39m [90m0.03s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\StorageTest[39m
  [32;1m✓[39;22m[90m [39m[90mteam avatars own folder or admin[39m[90m                                    [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mbuckets follow the live policies[39m[90m                                    [39m [90m0.10s[39m  
  [32;1m✓[39;22m[90m [39m[90mproduct description images bucket is staff only and public read[39m[90m     [39m [90m0.05s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\StorefrontFunctionsTest[39m
  [32;1m✓[39;22m[90m [39m[90mrating steadfast cached and checkout upsert[39m[90m                         [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mabandoned checkout creates then cleans up[39m[90m                           [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mtrack order and sitemap[39m[90m                                             [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90morder notification sms and meta purchase[39m[90m                            [39m [90m0.06s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\SubscriptionTest[39m
  [32;1m✓[39;22m[90m [39m[90mplans are seeded and publicly listable[39m[90m                              [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller without subscription defaults to free plan in my subscript[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller can activate free plan without payment[39m[90m                     [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90monly staff can manage plans[39m[90m                                         [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mplan with subscription history cannot be deleted[39m[90m                    [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90msubscribing to premium creates checkout and verify activates it onc[39m[90m…[39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mcannot checkout a second time while already active for the same pla[39m[90m…[39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mcancel and resume auto renew[39m[90m                                        [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mrenewal check command reminds before expiry and expires lapsed subs[39m[90m…[39m [90m0.08s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\WhiteLabelCourierTest[39m
  [32;1m✓[39;22m[90m [39m[90mstore settings update requires no premium[39m[90m                           [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier credentials require active premium subscription[39m[90m             [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mpremium reseller can upsert and delete courier credentials[39m[90m          [39m [90m0.10s[39m  
  [32;1m✓[39;22m[90m [39m[90mtoggle own courier requires premium and a connected courier[39m[90m         [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mcreate order reserves full product cost for own courier path[39m[90m        [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90mlapsed premium falls back to aziz bazar courier path[39m[90m                [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mproduct prepaid refunded only if not yet dispatched[39m[90m                 [39m [90m0.14s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier create uses reseller credentials for reseller sourced order[39m[90m…[39m [90m0.10s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier create fails if reseller has not connected that courier[39m[90m     [39m [90m0.09s[39m  
  [32;1m✓[39;22m[90m [39m[90mstore id from request is never trusted on reseller courier path[39m[90m     [39m [90m0.10s[39m  
  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\GatewayTest[22m [90m>[39m low privilege staff c… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1364 Field 'permission' doesn't have a default value (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: insert into `user_permissions` (`user_id`, `permission_key`, `override_type`, `id`, `created_at`) values (01a2ae6a-7491-7276-9d54-b4dd1735063c, team.manage, grant, a5b191cc-7c54-441f-9292-b78f89cf259e, 2026-12-25 18:15:41.972925))[39;22m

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
  [33m9   [39m[39;1mapp/Gateway/Gateway.php[39;22m:[39;1m478[39;22m


  [90mTests:[39m    [31;1m1 failed[39;22m[90m,[39m[39m [39m[32;1m205 passed[39;22m[90m (1443 assertions)[39m
  [90mDuration:[39m [39m21.93s[39m

```
