<?php

namespace Tests\Unit;

use App\Support\DescriptionCleaner;
use PHPUnit\Framework\TestCase;

class DescriptionCleanerTest extends TestCase
{
    private function text(string $html): string
    {
        return html_entity_decode(strip_tags(str_replace(['</', '<img'], ["\n</", "\n<img"], DescriptionCleaner::clean($html))), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    public function test_store_name_numbers_links_and_ordering_lines_are_removed(): void
    {
        $t = $this->text('<p>Welcome to Aziz Bazar BD তে</p><p>চলছে ধামাকা অফার,</p><p>WhatsApp : <a href="https://wa.me/8801345685940">01345-685940</a></p>'
            . '<p>Call/Inbox for order- +8801865051341 (WhatsApp)</p><p>www.azizbazarbd. com</p><p>Facebook: Aziz Bazar</p><p>Username: @azizbazarbd</p><p>#AzizBazarBD</p>'
            . '<p>আজই অর্ডার করুন Aziz Bazar থেকে।</p><p>আজিজ বাজার, ঢাকা। ০১৩৪৫৬৮৫৯৪০</p>'
            . '<h3>Aziz Bazar সম্পর্কে:</h3><p>Aziz Bazar সারা বাংলাদেশে পণ্য সরবরাহ করে। Reselling করা যায়।</p>'
            . '<p>ডেলিভারি সুবিধা:</p><p>ক্যাশ অন ডেলিভারি</p><p>দ্রুত হোম ডেলিভারি</p><p>১ টাকা ও আগে দিতে হবে না</p><p>অর্ডার করতে:</p><p>মূল্য: মাত্র ৮৯০ টাকা (১৫% ডিসকাউন্ট)</p>');
        $this->assertSame('', trim($t));
    }

    public function test_product_information_stays(): void
    {
        $out = DescriptionCleaner::clean('<div><div><strong>Vegetable Chopper</strong></div><div>Aziz Bazar BD নিয়ে এসেছে এমন একটি চপার, যা কাজকে করবে সহজ।</div>'
            . '<div>কেন নিবেন:</div><div>- ১.৫ লিটার ক্যাপাসিটি</div><div>- স্টেইনলেস স্টিল ব্লেড</div><div>সাইজ: (H-155 cm, L-60 cm)</div>'
            . '<p>বাড়িতে, বাজারে ব্যবহার করতে পারবেন। র‍্যাক সহ। Facebook Reels ভিডিওর জন্য।</p>'
            . '<p>ঘর, অফিস, শোরুম বা হোটেলের ফার্নিচার। ডেলিভারি কর্মী ও ড্রাইভারদের জন্য।</p>'
            . '<p><span>🔧 উপাদান:</span> স্টিল<br><span>⚖️ ওজন:</span> ১৫০ গ্রাম<img alt="✅" src="https://static.xx.fbcdn.net/images/emoji.php/v9/a/1/16/2705.png"></p>'
            . '<form><p>Key Features:<br>- 4 years panel guarantee</p></form>'
            . '<table><tbody><tr><td rowspan="2">Power</td><td>5.5 W</td></tr><tr><td>USB</td></tr><tr><td> </td></tr></tbody></table><img src="https://example.com/a.jpg" alt="Aziz Bazar"></div>');
        foreach (['<strong>Vegetable Chopper</strong>', 'এমন একটি চপার, যা কাজকে করবে সহজ।', '<h3>কেন নিবেন</h3>', '<li>১.৫ লিটার ক্যাপাসিটি</li>', 'সাইজ: (H-155 cm, L-60 cm)',
            'র‍্যাক সহ।', 'Facebook Reels', 'শোরুম বা হোটেলের', 'ডেলিভারি কর্মী', '<li>উপাদান: স্টিল</li>', '<li>ওজন: ১৫০ গ্রাম</li>', '4 years panel guarantee', '<td rowspan="2">Power</td>',
            '<img src="https://example.com/a.jpg" alt="" loading="lazy">'] as $want) {
            $this->assertStringContainsString(strtr($want, ["\u{09DF}" => "\u{09AF}\u{09BC}"]), $out);
        }
        foreach (['Aziz', '🔧', '⚖', 'emoji.php', '<div', '<span', '<form'] as $gone) { $this->assertStringNotContainsString($gone, $out); }
        $this->assertSame($out, DescriptionCleaner::clean($out), 'cleaning twice changes nothing');
    }

    public function test_plain_text_and_titles(): void
    {
        $this->assertSame("<p>নরম সিট।</p>\n<p>হালকা ডিজাইন।</p>", DescriptionCleaner::clean(strtr("নরম সিট।\nWhatsApp 01345685940\nহালকা ডিজাইন।", ["\u{09DF}" => "\u{09AF}\u{09BC}"])));
        $this->assertSame('1.7L Electric Yogurt Maker Machine', DescriptionCleaner::cleanName('1.7L Electric Yogurt Maker Machine | Aziz Bazar'));
        $this->assertSame('', DescriptionCleaner::clean(null));
    }
}
