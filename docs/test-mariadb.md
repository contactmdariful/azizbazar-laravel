# Backend tests on MariaDB 11.4

Run: 2026-12-13T22:19:01Z commit 22be329
RESULT=ok

```

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\AuthTest[39m
  [32;1m✓[39;22m[90m [39m[90mlogin with legacy 2a hash session refresh logout[39m[90m                    [39m [90m0.90s[39m  
  [32;1m✓[39;22m[90m [39m[90maccess token works for gateway[39m[90m                                      [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mcustomer otp login flow[39m[90m                                             [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mstaff only functions[39m[90m                                                [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\CourierTest[39m
  [32;1m✓[39;22m[90m [39m[90msteadfast create and requires admin[39m[90m                                 [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90msync status marks delivered[39m[90m                                         [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90msteadfast webhook[39m[90m                                                   [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90muddoktapay webhook is verified with gateway[39m[90m                         [39m [90m0.03s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\DataImportTest[39m
  [32;1m✓[39;22m[90m [39m[90mimport maps types users and urls[39m[90m                                    [39m [90m0.03s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\EmailServiceTest[39m
  [32;1m✓[39;22m[90m [39m[90mnon staff and non admin are rejected[39m[90m                                [39m [90m0.62s[39m  
  [32;1m✓[39;22m[90m [39m[90madmin can save smtp settings and password is never echoed back[39m[90m      [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90msave settings rejects bad port and bad encryption[39m[90m                   [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90msend test fails cleanly when smtp not configured[39m[90m                    [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90msend test logs a failure when smtp connection is refused[39m[90m            [39m [90m0.04s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\GatewayTest[39m
  [32;1m✓[39;22m[90m [39m[90manonymous sees only active products and their images[39m[90m                [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mstaff sees everything[39m[90m                                               [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90morders visibility rules[39m[90m                                             [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90morder items follow the order rules[39m[90m                                  [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mcustomer checkout can insert pending order only[39m[90m                     [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90monly staff can update or delete[39m[90m                                     [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mhidden settings are not exposed[39m[90m                                     [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mtables without policy are unreachable[39m[90m                               [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90membeds aliases inner and filters on embeds[39m[90m                          [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mfilters order range count single[39m[90m                                    [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mvalue types match what the frontend expects[39m[90m                         [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhttp endpoint anonymous and with token[39m[90m                              [39m [90m0.04s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\MyProfileTest[39m
  [32;1m✓[39;22m[90m [39m[90mlow role staff can view and update own profile without team manage[39m[90m  [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mcannot update someone elses profile via user id[39m[90m                     [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mupdate own email requires current password and rejects duplicate[39m[90m    [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mchange own password requires current password and reissues session[39m[90m  [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90manonymous and non staff customer are rejected[39m[90m                       [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\OrderDomainTest[39m
  [32;1m✓[39;22m[90m [39m[90mtransition rules and event log[39m[90m                                      [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90msystem may deliver confirmed and forces pickup[39m[90m                      [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mstatus change needs permission[39m[90m                                      [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller wallet lifecycle[39m[90m                                           [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mcancel pending voids and reopen restores[39m[90m                            [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mhold cleared when leaving pending[39m[90m                                   [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90minvalid lifecycle value rejected[39m[90m                                    [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhistory tables are append only[39m[90m                                      [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhard delete rules[39m[90m                                                   [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mvariant stock change is logged[39m[90m                                      [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\ResellerFunctionsTest[39m
  [32;1m✓[39;22m[90m [39m[90mteam management[39m[90m                                                     [39m [90m0.08s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller email change otp is gated on smtp not the old resend key[39m[90m   [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller register approve order and wallet[39m[90m                          [39m [90m0.11s[39m  
  [32;1m✓[39;22m[90m [39m[90mphone otp flow for reseller[39m[90m                                         [39m [90m0.05s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\RpcTest[39m
  [32;1m✓[39;22m[90m [39m[90manonymous cannot call admin rpc[39m[90m                                     [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhold and release[39m[90m                                                    [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mfulfilment flow and pickup batch[39m[90m                                    [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier events dedupe and order of events[39m[90m                           [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mreturn receive inspect and settle restocks stock[39m[90m                    [39m [90m0.05s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller withdrawal roundtrip[39m[90m                                       [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mlists counts and reports[39m[90m                                            [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mpublic purchase notifications and district[39m[90m                          [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\StorageTest[39m
  [32;1m✓[39;22m[90m [39m[90mteam avatars own folder or admin[39m[90m                                    [39m [90m0.07s[39m  
  [32;1m✓[39;22m[90m [39m[90mbuckets follow the live policies[39m[90m                                    [39m [90m0.09s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\StorefrontFunctionsTest[39m
  [32;1m✓[39;22m[90m [39m[90mrating steadfast cached and checkout upsert[39m[90m                         [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mabandoned checkout creates then cleans up[39m[90m                           [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mtrack order and sitemap[39m[90m                                             [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90morder notification sms and meta purchase[39m[90m                            [39m [90m0.04s[39m  

  [90mTests:[39m    [32;1m59 passed[39;22m[90m (330 assertions)[39m
  [90mDuration:[39m [39m3.78s[39m

```
