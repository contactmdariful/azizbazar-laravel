# Migration test on MariaDB 11.4 (2026-12-13T19:43:52Z)
RESULT=failed

   Illuminate\Database\QueryException 

  SQLSTATE[42000]: Syntax error or access violation: 1061 Duplicate key name 'orders_created_at_index' (Connection: mariadb, Host: 127.0.0.1, Port: 3306, Database: azizbazar_test, SQL: alter table `orders` add index `orders_created_at_index`(`created_at`))

  at vendor/laravel/framework/src/Illuminate/Database/Connection.php:856
    852▕             $exceptionType = ($isUniqueConstraintError = $this->isUniqueConstraintError($e))
    853▕                 ? UniqueConstraintViolationException::class
    854▕                 : QueryException::class;
    855▕ 
  ➜ 856▕             $exception = new $exceptionType(
    857▕                 $this->getNameWithReadWriteType(),
    858▕                 $query,
    859▕                 $this->prepareBindings($bindings),
    860▕                 $e,

      [2m+9 vendor frames [22m

  10  database/migrations/2026_12_14_000142_create_orders_table.php:13
      Illuminate\Support\Facades\Facade::__callStatic()
      [2m+38 vendor frames [22m

  49  artisan:16
      Illuminate\Foundation\Application::handleCommand()

