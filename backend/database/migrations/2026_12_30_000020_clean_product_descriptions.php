<?php

use App\Support\DescriptionCleaner;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Takes this shop's name, numbers, links and ordering lines out of product descriptions (resellers copy them
// to their own sites) and tidies the layout. The old text is kept in product_description_backups.
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('product_description_backups')) {
            Schema::create('product_description_backups', function (Blueprint $t) {
                $t->uuid('product_id')->primary();
                $t->string('name_en', 500)->nullable();
                $t->longText('description_en')->nullable();
                $t->dateTime('created_at')->nullable();
            });
        }

        $now = now('UTC')->format('Y-m-d H:i:s');
        foreach (DB::table('products')->orderBy('id')->pluck('id') as $id) {
            $p = DB::table('products')->where('id', $id)->first(['name_en', 'description_en']);
            $old = (string) $p->description_en;
            $new = DescriptionCleaner::clean($old);
            // Never leave a product without its text: if almost nothing is left, keep the old one for a person to check.
            if ($new === '' || mb_strlen(strip_tags($new)) < 40 || strlen($new) > 65000) { $new = $old; }
            $name = DescriptionCleaner::cleanName((string) $p->name_en);
            if ($new === $old && $name === (string) $p->name_en) { continue; }

            DB::table('product_description_backups')->insertOrIgnore(['product_id' => $id, 'name_en' => $p->name_en, 'description_en' => $p->description_en, 'created_at' => $now]);
            DB::table('products')->where('id', $id)->update(['description_en' => $new, 'name_en' => $name, 'updated_at' => $now]);
        }

        if (Schema::hasTable('storefront_revision')) {
            DB::table('storefront_revision')->where('id', 1)->update(['rev' => DB::raw('rev + 1'), 'updated_at' => $now]);
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('product_description_backups')) { return; }
        foreach (DB::table('product_description_backups')->get() as $b) {
            DB::table('products')->where('id', $b->product_id)->update(['name_en' => $b->name_en, 'description_en' => $b->description_en]);
        }
        Schema::dropIfExists('product_description_backups');
    }
};
