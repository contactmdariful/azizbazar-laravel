# Backend tests on MariaDB 11.4

Run: 2026-12-25T06:37:20Z commit 8e73df8
RESULT=failed

```
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m premium res… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m toggle own…  [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m create orde… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m lapsed prem… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m product pre… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m courier cre… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m courier cre… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m

  [31m────────────────────────────────────────────────────────────────────────────[39m  
  [41;1m FAILED [49;22m [1mTests\Feature\WhiteLabelCourierTest[22m [90m>[39m store id fr… [41;1m QueryException [49;22m  
[39;1m  SQLSTATE[HY000]: General error: 1553 Cannot drop index 'landing_page_views_page_id_day_unique': needed in a foreign key constraint (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `landing_page_views` drop index `landing_page_views_page_id_day_unique`)[39;22m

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
  [33m11  [39m[39;1mdatabase/migrations/2026_12_24_000007_landing_page_ab_tests.php[39;22m:[39;1m57[39;22m


  [90mTests:[39m    [31;1m179 failed[39;22m[90m,[39m[39m [39m[32;1m18 passed[39;22m[90m (62 assertions)[39m
  [90mDuration:[39m [39m263.91s[39m

```
