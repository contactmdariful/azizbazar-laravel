# Migration test on MariaDB 11.4 (2026-12-13T19:41:04Z)
RESULT=failed

   Error 

  Call to undefined function integer()

  at database/migrations/2026_12_14_000105_create_banners_table.php:20
     16▕             $table->text('subtitle_en')->nullable();
     17▕             $table->text('image_url');
     18▕             $table->text('link_url')->nullable();
     19▕             $table->boolean('is_active')->default(true);
  ➜  20▕             integer('sort_order')->default(0);
     21▕             $table->dateTime('created_at', 6)->useCurrent();
     22▕             $table->dateTime('updated_at', 6)->useCurrent();
     23▕         });
     24▕     }

      [2m+4 vendor frames [22m

  5   database/migrations/2026_12_14_000105_create_banners_table.php:13
      Illuminate\Support\Facades\Facade::__callStatic()
      [2m+38 vendor frames [22m

  44  artisan:16
      Illuminate\Foundation\Application::handleCommand()

