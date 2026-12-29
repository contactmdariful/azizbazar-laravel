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

	// ---------------- orders: review window ("Send to Aziz Bazar")
	var money = function (n) { return '৳' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
	var ZONES = { inside_dhaka: 'Inside Dhaka city', outside_dhaka: 'Outside Dhaka' };
	var orderPost = function (action, id, data) { return post('azb_order_' + action, $.extend({ order_id: id }, data || {})); };
	var modal = null;

	var closeModal = function () { if (modal) { modal.remove(); modal = null; $(document).off('keydown.azb'); } };
	var riskHtml = function (r) {
		if (!r) { return ''; }
		var lv = { new: ['New customer', 'azb-risk-new'], low: ['Good record', 'azb-risk-low'], medium: ['Some returns — call first', 'azb-risk-medium'], high: ['High return risk', 'azb-risk-high'] }[r.level] || [r.level, ''];
		var bits = [];
		if (r.couriers && r.couriers.total) { bits.push(r.couriers.delivered + ' of ' + r.couriers.total + ' parcels delivered (' + (r.couriers.success_rate == null ? '—' : r.couriers.success_rate + '%') + ')'); }
		if (r.aziz_bazar && r.aziz_bazar.orders) { bits.push('Aziz Bazar: ' + r.aziz_bazar.delivered + ' delivered, ' + r.aziz_bazar.returned + ' returned'); }
		return '<p class="azb-risk ' + lv[1] + '"><strong>' + esc(lv[0]) + '</strong>' + (bits.length ? ' · ' + esc(bits.join(' · ')) : '') + '</p>';
	};

	var render = function (id, p) {
		var q = p.quote, m = q ? q.money : null;
		var lines = p.lines.map(function (l) {
			return '<li class="azb-line' + (l.linked ? '' : ' azb-own') + '" data-item="' + l.item_id + '">' +
				(l.image ? '<img src="' + esc(l.image) + '" alt="">' : '<span class="azb-noimg"></span>') +
				'<div><strong>' + esc(l.name) + '</strong><br><small>' + l.quantity + ' × · ' + money(l.total) + '</small><br>' +
				(l.linked ? '<small class="azb-good">Aziz Bazar product — will be sent</small>' + (l.manual ? ' <button type="button" class="button-link azb-link-open">change link</button><div class="azb-linker" hidden><input type="search" class="azb-find" placeholder="Search Aziz Bazar products…"><ul class="azb-found"></ul></div>' : '')
					: '<small>Your own product — not sent (you deliver it yourself)</small> <button type="button" class="button-link azb-link-open">This is an Aziz Bazar product → link it</button><div class="azb-linker" hidden><input type="search" class="azb-find" placeholder="Search Aziz Bazar products…"><ul class="azb-found"></ul></div>') +
				'</div></li>';
		}).join('');
		var problems = p.problems.map(function (x) {
			var top = x.code === 'insufficient_balance' ? ' <a href="' + esc(p.topup || AZB.topup) + '" target="_blank" rel="noopener">Top up</a>' : '';
			return '<li>' + esc(x.message) + top + '</li>';
		}).join('');
		var siteOk = p.own === 0;
		var html = '<div class="azb-modal" role="dialog" aria-modal="true" aria-labelledby="azb-m-title"><div class="azb-modal-box">' +
			'<div class="azb-m-head"><h2 id="azb-m-title">' + esc(fmt(t.title, p.order.number)) + '</h2><button type="button" class="azb-m-x" aria-label="Close">×</button></div>' +
			'<div class="azb-m-body">' +
			'<section class="azb-dyn-lines"><h3>Products</h3><ul class="azb-lines">' + lines + '</ul>' + (p.own ? '<p class="description">' + p.own + ' product(s) are yours: Aziz Bazar sends its items as a separate parcel.</p>' : '') + '</section>' +
			'<section><h3>Customer</h3><div class="azb-dyn-risk">' + riskHtml(p.risk) + '</div>' +
			'<p><label>Name<br><input type="text" class="azb-f" name="name" value="' + esc(p.customer.name) + '"></label></p>' +
			'<p><label>Mobile<br><input type="tel" class="azb-f" name="phone" value="' + esc(p.customer.phone) + '"></label></p>' +
			'<p><label>Address<br><textarea class="azb-f" name="address" rows="2">' + esc(p.customer.address) + '</textarea></label></p>' +
			'<p><label>Delivery area<br><select class="azb-f" name="zone">' + Object.keys(ZONES).map(function (k) { return '<option value="' + k + '"' + (p.zone === k ? ' selected' : '') + '>' + ZONES[k] + '</option>'; }).join('') + '</select></label></p></section>' +
			'<section><h3>Money</h3>' +
			'<p><label><input type="radio" class="azb-f" name="price_mode" value="site"' + (p.price_mode === 'site' ? ' checked' : '') + (siteOk ? '' : ' disabled') + '> Courier collects what my website charged: <strong>' + money(p.order.site_total) + '</strong></label><br>' +
			'<label><input type="radio" class="azb-f" name="price_mode" value="items"' + (p.price_mode === 'items' ? ' checked' : '') + '> Item prices (' + money(p.order.items_total) + ') + Aziz Bazar delivery charge</label></p>' +
			'<p><label>Customer already paid you (advance / online)' + (p.order.paid_online ? ' — paid by ' + esc(p.order.payment) : '') + '<br><input type="number" min="0" step="1" class="azb-f" name="customer_paid" value="' + esc(p.customer_paid) + '"></label></p>' +
			'<details' + (p.courier ? ' open' : '') + '><summary>I already booked this parcel with my own courier</summary>' +
			'<p><label>Courier<br><select class="azb-f" name="courier_provider">' + ['steadfast', 'pathao', 'redx', 'other'].map(function (k) { return '<option value="' + k + '"' + (p.courier && p.courier.provider === k ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></label></p>' +
			'<p><label>Parcel / consignment ID<br><input type="text" class="azb-f" name="courier_cid" value="' + esc(p.courier ? p.courier.consignment_id : '') + '"></label></p>' +
			'<p><label>Tracking code<br><input type="text" class="azb-f" name="courier_tracking" value="' + esc(p.courier ? p.courier.tracking_code : '') + '"></label></p>' +
			'<p><small>Product cost + packaging is taken from your prepaid balance. No delivery charge. We pack it and hand it to your courier; you track it with your courier.</small></p></details>' +
			'<div class="azb-dyn-money">' + (m ? '<table class="azb-money"><tbody>' +
				'<tr><th>Courier collects from customer</th><td><strong>' + money(m.courier_collects) + '</strong></td></tr>' +
				'<tr><th>Items (selling price)</th><td>' + money(m.items) + '</td></tr>' +
				'<tr><th>Aziz Bazar delivery</th><td>' + money(m.delivery) + '</td></tr>' +
				'<tr><th>Your cost</th><td>−' + money(m.your_cost) + '</td></tr>' +
				'<tr><th>Packaging</th><td>−' + money(m.packaging) + '</td></tr>' +
				(p.courier ? '<tr><th>Taken from your balance</th><td><strong>' + money(m.prepaid_reserved) + '</strong> <small>(product cost + packaging)</small></td></tr>' : '') +
				'<tr class="azb-profit"><th>Your profit</th><td>' + money(m.your_profit) + '</td></tr>' +
				(m.customer_paid > 0 && !p.courier ? '<tr><th>Paid to you on delivery</th><td>' + money(m.paid_to_you_on_delivery) + ' <small>(the rest is the advance you already have)</small></td></tr>' : '') +
				'<tr><th>Held from prepaid now</th><td>' + money(m.prepaid_reserved) + ' <small>(balance ' + money(m.prepaid_balance) + (m.credit_available > 0 ? ', credit ' + money(m.credit_available) : '') + ')</small></td></tr>' +
				'</tbody></table>' : '') + '</div></section>' +
			'<section><h3>Note for the rider / team</h3><textarea class="azb-f" name="note" rows="2" maxlength="1000">' + esc(p.note) + '</textarea></section>' +
			'<div class="azb-dyn-problems">' + (problems ? '<ul class="azb-problems">' + problems + '</ul>' : '') + '</div>' +
			'</div><div class="azb-m-foot"><span class="azb-m-msg" role="status"></span><button type="button" class="button azb-m-cancel">Cancel</button> <button type="button" class="button button-primary azb-m-send"' + (p.can_send ? '' : ' disabled') + '>' + esc(t.send) + '</button></div>' +
			'</div></div>';
		if (modal && modal.data('order') === id) {
			// Update only what the check changed, so typing in a field is never interrupted.
			var $n = $(html);
			['lines', 'risk', 'money', 'problems'].forEach(function (k) { modal.find('.azb-dyn-' + k).replaceWith($n.find('.azb-dyn-' + k)); });
			modal.find('input[name=price_mode][value=site]').prop('disabled', !siteOk);
			if (!siteOk) { modal.find('input[name=price_mode][value=items]').prop('checked', true); }
			var $paid = modal.find('[name=customer_paid]');
			if (!$paid.is(':focus')) { $paid.val(p.customer_paid); }
			var $ph = modal.find('[name=phone]');
			if (!$ph.is(':focus')) { $ph.val(p.customer.phone); }
			modal.find('.azb-m-send').prop('disabled', !p.can_send);
			modal.find('.azb-m-msg').removeClass('azb-err').text('');
			return;
		}
		if (modal) { modal.remove(); }
		modal = $(html).appendTo('body').data('order', id);
		modal.find('.azb-m-send:enabled, .azb-m-cancel').first().trigger('focus');
		$(document).off('keydown.azb').on('keydown.azb', function (e) { if (e.key === 'Escape') { closeModal(); } });
	};

	var values = function () {
		var v = {};
		modal.find('.azb-f').each(function () {
			if (this.type === 'radio') { if (this.checked) { v[this.name] = this.value; } } else { v[this.name] = $(this).val(); }
		});
		return v;
	};
	var refreshPreview = function () {
		var id = modal.data('order');
		modal.find('.azb-m-msg').removeClass('azb-err').text('Checking…');
		modal.find('.azb-m-send').prop('disabled', true);
		orderPost('preview', id, values()).done(function (res) {
			if (res.success) { render(id, res.data); } else { modal.find('.azb-m-msg').addClass('azb-err').text(res.data.message); }
		}).fail(fail(modal.find('.azb-m-msg')));
	};
	var openModal = function (id, preview) {
		if (preview) { render(id, preview); return; }
		var $tmp = $('<div class="azb-modal"><div class="azb-modal-box"><p class="azb-m-body">Checking the order with Aziz Bazar…</p></div></div>').appendTo('body');
		orderPost('preview', id).done(function (res) {
			$tmp.remove();
			if (res.success) { render(id, res.data); } else { window.alert(res.data.message); }
		}).fail(function () { $tmp.remove(); window.alert('Request failed'); });
	};

	var timer2;
	$(document).on('input change', '.azb-modal .azb-f', function () { clearTimeout(timer2); timer2 = setTimeout(refreshPreview, this.tagName === 'SELECT' || this.type === 'radio' ? 0 : 600); });
	$(document).on('click', '.azb-m-x, .azb-m-cancel', closeModal);
	$(document).on('click', '.azb-modal', function (e) { if (e.target === this) { closeModal(); } });
	$(document).on('click', '.azb-m-send', function () {
		var id = modal.data('order'), $m = modal.find('.azb-m-msg').removeClass('azb-err azb-good').text('Sending…');
		modal.find('button').prop('disabled', true);
		orderPost('send', id, values()).done(function (res) {
			if (res.success) { $m.addClass('azb-good').text(res.data.message); setTimeout(function () { window.location.reload(); }, 900); }
			else { $m.addClass('azb-err').text(res.data.message); modal.find('button').prop('disabled', false); }
		}).fail(function (x) { fail($m)(x); modal.find('button').prop('disabled', false); });
	});

	// link an order line to an Aziz Bazar product
	$(document).on('click', '.azb-link-open', function () { $(this).next('.azb-linker').prop('hidden', false).find('.azb-find').trigger('focus'); });
	var timer3;
	$(document).on('input', '.azb-find', function () {
		var $in = $(this), $ul = $in.next('.azb-found');
		clearTimeout(timer3);
		if ($in.val().length < 2) { $ul.empty(); return; }
		timer3 = setTimeout(function () {
			post('azb_order_find', { q: $in.val() }).done(function (res) {
				if (!res.success) { $ul.html('<li class="azb-err">' + esc(res.data.message) + '</li>'); return; }
				$ul.html(res.data.rows.length ? res.data.rows.map(function (r) {
					var opts = r.variants.length ? '<select class="azb-variant">' + r.variants.map(function (v) { return '<option value="' + esc(v.id) + '">' + esc(v.label) + ' (' + v.stock + ' in stock)</option>'; }).join('') + '</select>' : '';
					return '<li data-id="' + esc(r.id) + '">' + (r.image ? '<img src="' + esc(r.image) + '" alt="">' : '') + '<span>' + esc(r.name) + '<br><small>Your cost ' + money(r.cost) + '</small></span> ' + opts + ' <button type="button" class="button button-small azb-link-pick">Link</button></li>';
				}).join('') : '<li>No match.</li>');
			});
		}, 350);
	});
	$(document).on('click', '.azb-link-pick', function () {
		var $li = $(this).closest('li'), item = $(this).closest('.azb-line').data('item');
		orderPost('link', modal.data('order'), { item_id: item, azb_product: $li.data('id'), azb_variant: $li.find('.azb-variant').val() || '' }).done(function (res) {
			if (res.success) { refreshPreview(); } else { window.alert(res.data.message); }
		});
	});

	// order screen box
	$(document).on('click', '.azb-open', function () { openModal($(this).closest('.azb-box').data('order')); });
	$(document).on('click', '.azb-refresh, .azb-resend, .azb-note', function () {
		var $b = $(this), $box = $b.closest('.azb-box'), id = $box.data('order');
		var action = $b.hasClass('azb-refresh') ? 'refresh' : $b.hasClass('azb-resend') ? 'resend' : 'note';
		var $m = $box.find('.azb-msg').removeClass('azb-err azb-good').text('…');
		$box.find('button').prop('disabled', true);
		orderPost(action, id, action === 'note' ? { text: $box.find('.azb-note-text').val() } : {}).done(function (res) {
			if (res.success) {
				$m.addClass('azb-good').text(res.data.message);
				if (action === 'resend') { openModal(id); $box.find('button').prop('disabled', false); } else { setTimeout(function () { window.location.reload(); }, 900); }
			} else { $m.addClass('azb-err').text(res.data.message); $box.find('button').prop('disabled', false); }
		}).fail(function (x) { fail($m)(x); $box.find('button').prop('disabled', false); });
	});

	// orders list: Send button in the Aziz Bazar column
	$(document).on('click', '.azb-quick', function (e) {
		e.preventDefault(); e.stopPropagation();
		var $b = $(this).prop('disabled', true).text('…'), $c = $b.closest('.azb-cell'), id = $c.data('order');
		orderPost('quick', id).done(function (res) {
			if (!res.success) { $b.prop('disabled', false).text(t.send); window.alert(res.data.message); return; }
			if (res.data.sent) { $c.html('<span class="azb-stage azb-stage-pending_confirmation">' + esc(res.data.message) + '</span>'); return; }
			$b.prop('disabled', false).text('Send');
			openModal(id, res.data.preview);
		}).fail(function () { $b.prop('disabled', false).text('Send'); });
	});
})(jQuery);
