<?php

namespace App\Gateway;

/** Parses PostgREST-style select strings: "*, product_images(*), size:sizes(id,name), orders!inner(status)". */
final class SelectParser
{
    /** @return array{cols: list<array{name:string,as:string}>, embeds: list<array<string,mixed>>} */
    public static function parse(?string $s): array
    {
        $node = ['cols' => [], 'embeds' => []];
        foreach (self::splitTop($s === null || trim($s) === '' ? '*' : $s) as $item) {
            $item = trim($item);
            if ($item === '') {
                continue;
            }
            if (preg_match('/^(?:(\w+)\s*:\s*)?(\w+)((?:\s*!\s*\w+)*)\s*\((.*)\)$/s', $item, $m)) {
                $mods = array_values(array_filter(array_map('trim', explode('!', $m[3]))));
                $hint = null;
                $inner = false;
                foreach ($mods as $x) {
                    if ($x === 'inner') {
                        $inner = true;
                    } elseif ($x !== 'left') {
                        $hint = $x;
                    }
                }
                $node['embeds'][] = [
                    'alias' => $m[1] !== '' ? $m[1] : $m[2],
                    'name' => $m[2],
                    'hint' => $hint,
                    'inner' => $inner,
                    'node' => self::parse($m[4]),
                ];
                continue;
            }
            $item = preg_replace('/::\w+$/', '', $item);
            if (preg_match('/^(\w+)\s*:\s*(\w+|\*)$/', $item, $m)) {
                $node['cols'][] = ['name' => $m[2], 'as' => $m[1]];
            } else {
                $node['cols'][] = ['name' => $item, 'as' => $item];
            }
        }
        return $node;
    }

    /** @return list<string> */
    private static function splitTop(string $s): array
    {
        $out = [];
        $depth = 0;
        $cur = '';
        foreach (str_split($s) as $ch) {
            if ($ch === '(') {
                $depth++;
            } elseif ($ch === ')') {
                $depth--;
            }
            if ($ch === ',' && $depth === 0) {
                $out[] = $cur;
                $cur = '';
            } else {
                $cur .= $ch;
            }
        }
        $out[] = $cur;
        return $out;
    }
}
