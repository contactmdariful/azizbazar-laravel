<?php

namespace Tests\Unit;

use App\Services\OrderSource;
use PHPUnit\Framework\TestCase;

class OrderSourceAppTest extends TestCase
{
    public function test_orders_from_the_shop_app_are_labelled_as_such(): void
    {
        $this->assertSame('android_app', OrderSource::channel(['utm_source' => 'android_app'], false, false, false, null));
        $this->assertContains('android_app', OrderSource::ALL);
    }
}
