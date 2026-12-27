/* Aziz Bazar Reseller Sync — admin screens */
(function ($) {
	'use strict';
	if (typeof AZB === 'undefined') { return; }
	var t = AZB.i18n;
	var fmt = function (s) { var a = Array.prototype.slice.call(arguments, 1); return s.replace(/%(\d)\$d/g, function (_, n) { return a[n - 1]; }); };
	var post = function (action, data) { return $.post(AZB.ajax, $.extend({ action: action, nonce: AZB.nonce }, data || {})); };
	var esc = function (s) { return $('<div>').text(s == null ? '' : String(s)).html(); };
	var fail = function ($el) { return function (x) { var m = (x && x.responseJSON && x.responseJSON.data && x.responseJSON.data.message) || (x && x.data && x.data.message) || 'Request failed'; $el.text(m).addClass('azb-err'); }; };

	// ---------------- settings: test connection
	$(document).on('click', '.azb-test', function () {
		var $r = $('.azb-test-result').removeClass('azb-err azb-good').text('…');
		post('azb_test', { key: $('#azb-key').val() }).done(function (res) {
			if (res.success) { $r.text(res.data.message).addClass('azb-good'); } else { fail($r)(res); }
		}).fail(fail($r));
	});

	// ---------------- import screen
	var $imp = $('.azb-import');
	if ($imp.length) {
		var page = 1, meta = null, busy = false;
		var load = function () {
			var $tb = $imp.find('tbody').html('<tr><td colspan="6">…</td></tr>');
			post('azb_list', { page: page, search: $imp.find('.azb-search').val(), category: $imp.find('.azb-cat').val() }).done(function (res) {
				if (!res.success) { $tb.html('<tr><td colspan="6" class="azb-err">' + esc(res.data.message) + '</td></tr>'); return; }
				meta = res.data.meta;
				var hide = $imp.find('.azb-hide-imported').is(':checked');
				var rows = res.data.rows.filter(function (r) { return !(hide && r.imported); });
				if (!rows.length) { $tb.html('<tr><td colspan="6">No products.</td></tr>'); }
				else {
					$tb.html(rows.map(function (r) {
						return '<tr data-id="' + esc(r.id) + '"><th class="check-column"><input type="checkbox" class="azb-pick" aria-label="' + esc(r.name) + '"></th>' +
							'<td><div class="azb-prod">' + (r.image ? '<img src="' + esc(r.image) + '" alt="" loading="lazy">' : '<span class="azb-noimg"></span>') + '<span><strong>' + esc(r.name) + '</strong>' + (r.variants ? '<br><small>' + r.variants + ' variants</small>' : '') + '</span></div></td>' +
							'<td>৳' + esc(r.cost) + '</td><td>৳' + esc(r.price) + '</td><td>' + esc(r.stock) + '</td>' +
							'<td class="azb-st">' + (r.imported ? '<a href="' + esc(r.edit) + '">' + esc(t.imported) + '</a>' : '—') + '</td></tr>';
					}).join(''));
				}
				$imp.find('.azb-page').text(meta.page + ' / ' + Math.max(1, meta.total_pages) + ' · ' + meta.total + ' products');
				$imp.find('.azb-prev').prop('disabled', meta.page <= 1);
				$imp.find('.azb-next').prop('disabled', !meta.has_more);
				$imp.find('.azb-check-all').prop('checked', false);
			}).fail(function () { $tb.html('<tr><td colspan="6" class="azb-err">Request failed</td></tr>'); });
		};
		var timer;
		$imp.on('input', '.azb-search', function () { clearTimeout(timer); timer = setTimeout(function () { page = 1; load(); }, 350); });
		$imp.on('change', '.azb-cat, .azb-hide-imported', function () { page = 1; load(); });
		$imp.on('click', '.azb-prev', function () { page--; load(); });
		$imp.on('click', '.azb-next', function () { page++; load(); });
		$imp.on('change', '.azb-check-all', function () { $imp.find('.azb-pick').prop('checked', this.checked); });

		var progress = function (done, total, c) {
			$imp.find('.azb-bar').prop('hidden', false).find('span').css('width', (total ? Math.round(100 * done / total) : 100) + '%');
			$imp.find('.azb-progress').removeClass('azb-err').text(done >= total ? fmt(t.done, c.created, c.updated, c.failed) : fmt(t.importing, done, total));
		};
		var finish = function (c) { busy = false; $imp.find('button').prop('disabled', false); if (c.errors.length) { $imp.find('.azb-progress').append($('<br>')).append($('<span class="azb-err">').text(c.errors.slice(0, 5).join(' · '))); } load(); };

		$imp.on('click', '.azb-import-selected', function () {
			if (busy) { return; }
			var ids = $imp.find('.azb-pick:checked').map(function () { return $(this).closest('tr').data('id'); }).get();
			if (!ids.length) { $imp.find('.azb-progress').text(t.none); return; }
			busy = true; $imp.find('button').prop('disabled', true);
			var c = { created: 0, updated: 0, failed: 0, errors: [] }, i = 0, total = ids.length;
			var step = function () {
				if (i >= total) { progress(total, total, c); return finish(c); }
				var batch = ids.slice(i, i + 3);
				progress(i, total, c);
				post('azb_import', { ids: batch }).done(function (res) {
					if (res.success) { c.created += res.data.created; c.updated += res.data.updated; c.failed += res.data.failed; c.errors = c.errors.concat(res.data.errors); }
					else { c.failed += batch.length; c.errors.push(res.data.message); }
				}).fail(function () { c.failed += batch.length; }).always(function () { i += batch.length; step(); });
			};
			step();
		});

		$imp.on('click', '.azb-import-all', function () {
			if (busy || !meta) { return; }
			busy = true; $imp.find('button').prop('disabled', true);
			var c = { created: 0, updated: 0, failed: 0, errors: [] }, p = 1, total = meta.total, done = 0;
			var step = function () {
				progress(done, total, c);
				post('azb_import', { all_page: p }).done(function (res) {
					if (!res.success) { c.errors.push(res.data.message); progress(total, total, c); return finish(c); }
					c.created += res.data.created; c.updated += res.data.updated; c.failed += res.data.failed; c.errors = c.errors.concat(res.data.errors);
					done += res.data.created + res.data.updated + res.data.failed; total = res.data.meta.total;
					if (res.data.meta.has_more) { p++; step(); } else { progress(total, total, c); finish(c); }
				}).fail(function () { c.errors.push('Request failed (page ' + p + ')'); progress(total, total, c); finish(c); });
			};
			step();
		});
		load();
	}

	// ---------------- overview: sync now
	$(document).on('click', '.azb-sync-now', function () {
		var $b = $(this).prop('disabled', true), $p = $b.closest('.azb-card').find('.azb-progress').removeClass('azb-err');
		var step = function (offset) {
			post('azb_sync', { offset: offset }).done(function (res) {
				if (!res.success) { fail($p)(res); $b.prop('disabled', false); return; }
				$p.text(fmt(t.syncing, res.data.next, res.data.total));
				if (res.data.next < res.data.total) { step(res.data.next); } else { $p.text(t.synced + ' ' + res.data.stats.updated + ' updated, ' + res.data.stats.unavailable + ' no longer offered.'); $b.prop('disabled', false); }
			}).fail(function (x) { fail($p)(x); $b.prop('disabled', false); });
		};
		step(0);
	});

	$(document).on('click', '.azb-clear-log', function () { post('azb_clear_log').done(function () { window.location.reload(); }); });

	// ---------------- order screen box
	$(document).on('click', '.azb-send, .azb-refresh', function () {
		var $box = $(this).closest('.azb-box'), send = $(this).hasClass('azb-send');
		if (send && !window.confirm(t.confirm)) { return; }
		var $m = $box.find('.azb-msg').removeClass('azb-err azb-good').text('…');
		$box.find('button').prop('disabled', true);
		$.post(AZB.ajax, { action: send ? 'azb_send_order' : 'azb_refresh_order', nonce: $('#azb_order_nonce').val(), order_id: $box.data('order'), zone: $box.find('.azb-zone').val() })
			.done(function (res) {
				if (res.success) { $m.text(res.data.message).addClass('azb-good'); setTimeout(function () { window.location.reload(); }, 900); }
				else { $m.text(res.data.message).addClass('azb-err'); $box.find('button').prop('disabled', false); }
			}).fail(function (x) { fail($m)(x); $box.find('button').prop('disabled', false); });
	});
})(jQuery);
