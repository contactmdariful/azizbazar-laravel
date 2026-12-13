# Schema conversion report

Tables converted: 76; foreign keys: 53

## uuid_default_app_side (74)
- abandoned_checkouts.id
- activity_logs.id
- ad_consent_choices.id
- announcement_bar.id
- banners.id
- blocked_entries.id
- brands.id
- categories.id
- colors.id
- contact_messages.id
- courier_sync_runs.id
- courier_sync_runs.token
- courier_tracking_events.id
- couriers.id
- customer_auth_tokens.id
- customer_otps.id
- customers.id
- email_logs.id
- email_settings.id
- expense_categories.id
- expenses.id
- footer_links.id
- footer_settings.id
- fraud_check_cache.id
- homepage_sections.id
- income_categories.id
- incomes.id
- inventory_movements.id
- manual_payment_methods.id
- menu_items.id
- menus.id
- meta_event_logs.id
- meta_tracking_config.id
- newsletter_subscribers.id
- order_advance_payments.id
- order_courier_notes.id
- order_events.id
- order_items.id
- order_limit_notifications.id
- order_return_items.id
- order_returns.id
- orders.id
- payments.id
- permissions.id
- pickup_batch_items.id
- pickup_batches.id
- product_categories.id
- product_images.id
- product_reviews.id
- product_sizes.id
- product_specifications.id
- product_variants.id
- products.id
- purchase_notification_entries.id
- reseller_email_otps.id
- reseller_notices.id
- reseller_payout_accounts.id
- reseller_payout_otps.id
- reseller_phone_otps.id
- reseller_settings.id
- reseller_tutorials.id
- reseller_withdrawals.id
- resellers.id
- role_permissions.id
- site_settings.id
- sizes.id
- sms_logs.id
- static_pages.id
- stock_adjustments.id
- team_profiles.id
- theme_settings.id
- user_permissions.id
- user_roles.id
- webhook_logs.id

## text_to_string255 (23)
- brands.slug
- categories.slug
- courier_tracking_events.dedupe_key
- fraud_check_cache.phone
- inventory_movements.idempotency_key
- manual_payment_methods.slug
- newsletter_subscribers.email
- order_advance_payments.verification_status
- orders.order_number
- orders.status
- orders.shipping_zone
- orders.customer_phone
- orders.consignment_id
- orders.tracking_code
- orders.invoice_share_token
- orders.pickup_status
- orders.return_status
- permissions.key
- pickup_batches.batch_number
- products.slug
- reseller_payout_accounts.method
- site_settings.key
- static_pages.slug

## check_constraints (6)
- contact_messages: CHECK (((char_length(name) >= 1) AND (char_length(name) <= 100)))
- contact_messages: CHECK (((phone IS NULL) OR (char_length(phone) <= 20)))
- contact_messages: CHECK (((email IS NULL) OR (char_length(email) <= 255)))
- contact_messages: CHECK (((subject IS NULL) OR (char_length(subject) <= 150)))
- contact_messages: CHECK (((char_length(message) >= 1) AND (char_length(message) <= 2000)))
- purchase_notification_settings: CHECK (id)

## numeric_without_precision (29)
- expenses.amount
- incomes.amount
- meta_event_logs.value
- order_advance_payments.required_amount
- order_items.product_price
- order_items.total
- order_items.cost_price
- orders.shipping_cost
- orders.subtotal
- orders.total
- orders.advance_payment_amount
- orders.discount_amount
- orders.reseller_base_amount
- orders.reseller_sale_amount
- orders.reseller_packaging_cost
- orders.reseller_profit
- orders.courier_delivery_charge
- orders.courier_return_charge
- payments.amount
- product_reseller_prices.reseller_price
- products.price
- products.compare_price
- products.cost_price
- reseller_settings.packaging_cost
- reseller_settings.min_withdraw_amount
- reseller_withdrawals.amount
- resellers.wallet_balance
- resellers.pending_balance
- resellers.total_withdrawn

## partial_index_as_full_index (8)
- order_courier_notes: CREATE INDEX idx_courier_notes_open ON public.order_courier_notes USING btree (order_id) WHERE (requires_follow_up AND (resolved_at IS NULL))
- orders: CREATE INDEX idx_orders_invoice_share_token ON public.orders USING btree (invoice_share_token) WHERE (invoice_share_token IS NOT NULL)
- orders: CREATE INDEX idx_orders_status_created ON public.orders USING btree (status, created_at DESC) WHERE (NOT is_deleted)
- orders: CREATE INDEX idx_orders_tracking_code ON public.orders USING btree (tracking_code) WHERE (tracking_code IS NOT NULL)
- orders: CREATE INDEX idx_orders_consignment ON public.orders USING btree (consignment_id) WHERE (consignment_id IS NOT NULL)
- orders: CREATE INDEX idx_orders_pickup_status ON public.orders USING btree (pickup_status) WHERE (NOT is_deleted)
- orders: CREATE INDEX idx_orders_return_status ON public.orders USING btree (return_status) WHERE (return_status <> 'none'::text)
- orders: CREATE INDEX idx_orders_active_created ON public.orders USING btree (created_at DESC) WHERE (NOT is_deleted)

## partial_unique_not_null_as_plain_unique (1)
- order_courier_notes: CREATE UNIQUE INDEX order_courier_notes_provider_event ON public.order_courier_notes USING btree (provider_event_id) WHERE (provider_event_id IS NOT NULL)

## array_to_json (3)
- order_return_items.photos
- purchase_notification_settings.page_targets
- purchase_notification_settings.real_statuses

## duplicate_index_skipped (3)
- orders: CREATE INDEX idx_orders_invoice_share_token ON public.orders USING btree (invoice_share_token) WHERE (invoice_share_token IS NOT NULL)
- orders: CREATE INDEX idx_orders_order_number ON public.orders USING btree (order_number)
- orders: CREATE INDEX idx_orders_active_created ON public.orders USING btree (created_at DESC) WHERE (NOT is_deleted)

## auth_uid_default_app_side (1)
- reseller_tutorials.created_by

