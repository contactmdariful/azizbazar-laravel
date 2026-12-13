# Backend tests on MariaDB 11.4

Run: 2026-12-13T20:08:13Z commit cb55e6b
RESULT=failed

```

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\AuthTest[39m
  [32;1m✓[39;22m[90m [39m[90mlogin with legacy 2a hash session refresh logout[39m[90m                    [39m [90m0.95s[39m  
  [32;1m✓[39;22m[90m [39m[90maccess token works for gateway[39m[90m                                      [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mcustomer otp login flow[39m[90m                                             [39m [90m0.06s[39m  
  [32;1m✓[39;22m[90m [39m[90mstaff only functions[39m[90m                                                [39m [90m0.02s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\GatewayTest[39m
  [32;1m✓[39;22m[90m [39m[90manonymous sees only active products and their images[39m[90m                [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mstaff sees everything[39m[90m                                               [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90morders visibility rules[39m[90m                                             [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90morder items follow the order rules[39m[90m                                  [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mcustomer checkout can insert pending order only[39m[90m                     [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90monly staff can update or delete[39m[90m                                     [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhidden settings are not exposed[39m[90m                                     [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mtables without policy are unreachable[39m[90m                               [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90membeds aliases inner and filters on embeds[39m[90m                          [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mfilters order range count single[39m[90m                                    [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mvalue types match what the frontend expects[39m[90m                         [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhttp endpoint anonymous and with token[39m[90m                              [39m [90m0.03s[39m  

  [30;42;1m PASS [39;49;22m[39m Tests\Feature\OrderDomainTest[39m
  [32;1m✓[39;22m[90m [39m[90mtransition rules and event log[39m[90m                                      [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90msystem may deliver confirmed and forces pickup[39m[90m                      [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mstatus change needs permission[39m[90m                                      [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mreseller wallet lifecycle[39m[90m                                           [39m [90m0.03s[39m  
  [32;1m✓[39;22m[90m [39m[90mcancel pending voids and reopen restores[39m[90m                            [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhold cleared when leaving pending[39m[90m                                   [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90minvalid lifecycle value rejected[39m[90m                                    [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhistory tables are append only[39m[90m                                      [39m [90m0.01s[39m  
  [32;1m✓[39;22m[90m [39m[90mhard delete rules[39m[90m                                                   [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mvariant stock change is logged[39m[90m                                      [39m [90m0.02s[39m  

  [39;41;1m FAIL [39;49;22m[39m Tests\Feature\RpcTest[39m
  [32;1m✓[39;22m[90m [39m[90manonymous cannot call admin rpc[39m[90m                                     [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mhold and release[39m[90m                                                    [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mfulfilment flow and pickup batch[39m[90m                                    [39m [90m0.04s[39m  
  [32;1m✓[39;22m[90m [39m[90mcourier events dedupe and order of events[39m[90m                           [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mreturn receive inspect and settle restocks stock[39m[90m                    [39m [90m0.04s[39m  
  [31;1m⨯[39;22m[90m [39m[90mreseller withdrawal roundtrip[39m[90m                                       [39m [90m0.01s[39m  
  [32;1m✓[39;22m[90m [39m[90mlists counts and reports[39m[90m                                            [39m [90m0.02s[39m  
  [32;1m✓[39;22m[90m [39m[90mpublic purchase notifications and district[39m[90m                          [39m [90m0.02s[39m  
  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\RpcTest[22m [90m>[39m reseller withdrawal round… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 4078 Cannot cast 'bigint' as 'uuid' in assignment of `azizbazar_test`.`reseller_settings`.`id` (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: insert into `reseller_settings` (`id`, `min_withdraw_amount`) values (1, 200))[39;22m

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
  [33m8   [39m[39;1mtests/Feature/RpcTest.php[39;22m:[39;1m131[39;22m


  [90mTests:[39m    [31;1m1 failed[39;22m[90m,[39m[39m [39m[32;1m33 passed[39;22m[90m (163 assertions)[39m
  [90mDuration:[39m [39m1.78s[39m

```
