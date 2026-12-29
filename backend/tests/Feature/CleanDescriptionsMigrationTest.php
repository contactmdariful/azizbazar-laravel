<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class CleanDescriptionsMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_descriptions_are_cleaned_backed_up_and_restorable(): void
    {
        $dirty = '<p>This chopper has a steel blade and a 1.5 litre bowl for everyday cooking.</p><p>WhatsApp: 01345685940</p>';
        $only = '<p>WhatsApp: 01345685940</p>';
        $ids = [];
        foreach ([['Chopper | Aziz Bazar', $dirty], ['Only contact', $only]] as [$name, $desc]) {
            $ids[] = $id = (string) Str::uuid();
            DB::table('products')->insert(['id' => $id, 'name_en' => $name, 'slug' => Str::slug($name), 'price' => 10, 'is_active' => 1, 'description_en' => $desc]);
        }
        $migration = require database_path('migrations/2026_12_30_000020_clean_product_descriptions.php');
        $migration->up();
        $migration->up();

        $p = DB::table('products')->where('id', $ids[0])->first();
        $this->assertSame('Chopper', $p->name_en);
        $this->assertSame('<p>This chopper has a steel blade and a 1.5 litre bowl for everyday cooking.</p>', $p->description_en);
        $this->assertSame($only, DB::table('products')->where('id', $ids[1])->value('description_en'), 'a text that would become empty is left alone');
        $this->assertSame($dirty, DB::table('product_description_backups')->where('product_id', $ids[0])->value('description_en'));

        $migration->down();
        $this->assertSame($dirty, DB::table('products')->where('id', $ids[0])->value('description_en'));
    }
}
