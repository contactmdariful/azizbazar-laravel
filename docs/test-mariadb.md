# Backend tests on MariaDB 11.4

Run: 2026-12-27T20:24:41Z commit 1cf7d2a
RESULT=failed

```
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m premium res… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m toggle own…  [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m create orde… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m lapsed prem… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m product pre… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m courier cre… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m courier cre… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m store id fr… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[42000]: Syntax error or access violation: 1059 Identifier name 'reseller_shop_connections_reseller_id_platform_shop_domain_unique' is too long (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `reseller_shop_connections` add unique `reseller_shop_connections_reseller_id_platform_shop_domain_unique`(`reseller_id`, `platform`, `shop_domain`))[39;22m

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

      [2m+10 vendor frames [22m
  [33m11  [39m[39;1mdatabase/migrations/2026_12_28_000015_reseller_website_orders.php[39;22m:[39;1m33[39;22m


  [90mTests:[39m    [31;1m286 failed[39;22m[90m,[39m[39m [39m[32;1m18 passed[39;22m[90m (62 assertions)[39m
  [90mDuration:[39m [39m631.32s[39m

```
