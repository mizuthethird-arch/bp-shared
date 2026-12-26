# @barpraza/contracts

## 0.85.0

### Minor Changes

- The event `ticket.settled`: ordering sends it once when a bar, table or phone bill is paid, with total, channel, number, business day and lines. Only reports consumes it.

## 0.84.0

### Minor Changes

- catalog.yaml 1.6.0: allergens on the options of a dish, dates and translations on the combos. ordering.yaml 0.17.0: `GET /qr/{token}/bill` and `POST /qr/{token}/calls`, with the event `table.called`. content.yaml 0.8.0: announcements and published Instagram posts are archived, and `archived=true` lists them.

## 0.83.0

### Minor Changes

- ops.yaml 0.6.0 specifies `GET /jobs` and `POST /jobs/close-business-day` for staff with settings.manage, and `POST /internal/job-runs` (scope jobs.run) for the scheduler.

## 0.82.0

### Minor Changes

- T236: identity.yaml 0.7.0 requires the second factor for the owner. The password, the mail link and Google answer 403 second_factor_required with the step and the methods, and /staff/auth/second-factor sets the factor up or checks it. The owner cannot remove the last factor (409 last_factor). The first passkey of the owner brings recovery codes.

## 0.81.0

### Minor Changes

- ops.yaml 0.5.0 specifies `PATCH /feature-flags/{key}` for staff with settings.manage. booking.yaml 0.5.0 specifies `GET /reservations/week` and gives `GET /events/{id}/rsvps` as CSV too (`format=csv`).

## 0.80.0

### Minor Changes

- T275: `GET /internal/customers/{id}/data` (scope customers.data) in growth, booking, channels, payments and notify, for the data export. The export link lasts 7 days. `erasure.done` is also sent by notify, growth, booking and channels: customers needs this version before they send it.

## 0.79.0

### Minor Changes

- Part 1 group 5 (T239, T240, T242, T259, T260): reservations, event sign-up and the waitlist in booking; gift cards in growth, with their payments and `gift_card.paid` in payments; `POST /sync` in ops and `POST /internal/orders/{id}/status` in ordering; `POST /analytics/events` and `POST /analytics/errors` in reports; `POST /internal/notifications` in notify. The empty routes `/gift-cards*` of payments, `/events/{id}/rsvp` of content and `/sync` of ordering move to those services. `party_size` of `reservation.created` is an integer. `POST /approvals` lists `action_refused`.

## 0.78.0

### Minor Changes

- T243, T257: notify.yaml 0.6.0 specifies the webhooks of WhatsApp and of the SMS receipts. New event whatsapp.message_received from notify to channels. channels.yaml 0.2.0 adds the WhatsApp conversations.
- T250: channels.yaml 0.2.0 specifies the delivery channels, their orders, the menu sync and the health of the integrations. ordering.yaml 0.15.0 adds POST /internal/channel-orders (scope orders.create).
- T251: channels.yaml 0.2.0 specifies the API keys, GET /public/orders and the outgoing webhooks. ordering.yaml 0.15.0 adds GET /internal/orders (scope orders.read).
- T241: venue.yaml 0.10.0 specifies the sync with the Google Business Profile.
- T258: growth.yaml 0.6.0 specifies POST /review-requests/send for staff with growth.manage and adds review_request to a rating. notify.yaml 0.6.0 adds POST /internal/review-messages (scope messages.review). content.yaml 0.6.0 specifies the Instagram posts.

## 0.77.0

### Minor Changes

- T252: intel.yaml 0.3.0 specifies GET /forecast (the week, the busy-day portions, the stock of each dish and the ingredient that runs out first) and POST /forecast/recalculate. The followed teams take a competition and a switch for the agenda drafts. inventory.yaml 0.9.0 adds on_hand_milli and tracking to GET /internal/stock-items.
- T253: intel.yaml adds GET /ai/drafts and POST /ai/drafts/{id}/reject. A draft carries its tone, who decided and when.
- T254, T255: procurement.yaml 0.3.0 adds delivery_date to the orders, and to the invoices the confidence of each field, the file name and type, the linked order and POST /supplier-invoices/{id}/reject. upload_url and file_url are paths on the host of the panel.
- T244: inventory.yaml adds portions to the stock items: how much each dish takes.

## 0.75.0

### Minor Changes

- T236: identity.yaml 0.6.0 specifies the authenticator, its recovery codes and the passkeys of the staff, and POST /auth/passkey. The password sign-in takes code or recovery_code and answers 401 mfa_required or invalid_code. GET /internal/staff takes permission.
- T237: ops.yaml 0.3.0 specifies GET and POST /approvals and POST /approvals/{id}/decide. ordering.yaml 0.14.0 adds POST /internal/orders/{id}/cancel (scope orders.cancel), and number and status to the order total. payments.yaml 0.9.0 adds POST /internal/orders/{id}/comps (scope payments.comp).
- T238: notify.yaml 0.5.0 specifies PUT /alert-rules with quiet hours, and rules for print.failed and customer.erasure_requested. alert.raised takes the kinds print_failed and data_request: realtime needs this version before notify sends them.
- T256: hardware.yaml 0.4.0 specifies the stations, their routing, the queue of a screen, bump and recall. The ticket lines of order.items_sent take an optional product_id: every consumer needs this version before ordering sends it.
- T261: staffing.yaml 0.3.0 specifies the rota, the calendar feed and the tip pools.
- growth.yaml 0.5.0 adds GET /promotions.

## 0.74.0

### Minor Changes

- T252: intel.yaml 0.2.0 specifies the weather and forecast jobs and the followed teams. New event forecast.updated from intel to reports. reports.yaml 0.4.0 specifies GET /reports/forecast and GET /internal/item-sales. content.yaml 0.5.0 adds POST /internal/event-drafts.
- T253: intel.yaml 0.2.0 specifies POST /ai/drafts and POST /ai/drafts/{id}/accept. catalog.yaml 1.5.0 adds PUT /internal/products/{id}/description.
- T244: procurement.yaml 0.2.0 specifies the supplier prices and the cost job. cost.snapshot_updated carries the name, the price and the VAT rate of the size, and a null cost without a recipe. New event recipe.updated from inventory. reports.yaml 0.4.0 specifies GET /reports/margins. inventory.yaml 0.8.0 adds GET /internal/recipes and GET /internal/stock-items.
- T254: procurement.yaml 0.2.0 specifies the purchase orders. goods.received carries its lines as a list. notify.yaml 0.4.0 adds POST /internal/messages. The lines of the shopping list carry supplier_id.
- T255: procurement.yaml 0.2.0 specifies the supplier invoices. inventory.yaml 0.8.0 specifies POST /stock/lookup-barcode and adds barcode to a stock item.
- ops.yaml 0.2.0 adds GET /internal/feature-flags.

## 0.73.0

### Minor Changes

- T235: catalog.yaml 1.4.0 says with allergens_confirmed whether somebody confirmed the allergens of a dish and of an option of a combo.
- T262: catalog.yaml 1.4.0 specifies POST /price-rules, PUT /price-rules/{id} and GET /admin/price-rules; the sizes of the menu carry their offers by time.
- venue.yaml 0.9.0 adds GET /venue/public-hours: the weekly hours and the coming closures, without ids or notes.

## 0.72.0

### Minor Changes

- T220, T221: fiscal.yaml 0.4.0 specifies GET /internal/chain/verify, vat_lines on an invoice, and the csv target and download_url of an accounting export. catalog.yaml 1.3.0 adds vat_rate_bp to the variants. order.collected takes an optional vat_lines, the total by VAT rate. Every consumer of order.collected needs this version before ordering sends it.

## 0.71.0

### Minor Changes

- T234: catalog.yaml 1.2.0 specifies PUT /products/{id}/modifiers, GET /admin/modifier-groups, POST /bundles, PUT /bundles/{id} and GET /admin/bundles; dishes carry modifier_groups and the menu carries bundles. ordering.yaml 0.13.0 takes modifiers on cart and ticket lines and answers them on every line, with 409 modifier_unavailable, modifier_choices and bundle_not_served. hardware.yaml 0.3.0 and the ticket of order.items_sent take the names of the modifiers. Every consumer of order.items_sent needs this version before ordering sends them.

## 0.70.0

### Minor Changes

- T233: ordering.yaml 0.12.0 specifies GET /display/ready (200 DisplayReady: the numbers in preparation and ready, nothing else; 403 without display.view). realtime.yaml 0.2.0 lets a display with display.view open /console/stream: it gets order.status_changed without data and resync, nothing else.

## 0.69.0

### Minor Changes

- T232: hardware.yaml 0.2.0 specifies GET and POST /printers, DELETE /printers/{id}, GET /print-jobs/next and POST /print-jobs/{id}/ack. order.items_sent takes an optional ticket (number, channel, table label and lines) and print.failed an optional printer_name and pending_jobs. Every consumer of order.items_sent needs this version before ordering sends the ticket.

## 0.68.0

### Minor Changes

- T230: staffing.yaml 0.2.0 specifies POST /timeclock/clock-in and /clock-out (own PIN, or a person with a reason), GET /timeclock/entries (JSON, CSV or PDF; now timeclock.self) and PATCH /timeclock/entries/{id}. identity.yaml 0.5.0 adds GET /internal/staff and POST /internal/staff/{id}/pin-check.

## 0.67.0

### Minor Changes

- T229: booking.yaml 0.2.0 specifies POST /tables/{id}/qr (201 TableQr, the token shown once), GET /qr/{token} and GET /internal/qr/{token} (404 not_found, 410 qr_rotated). venue.yaml 0.8.0 adds GET /internal/venue/tables/{id}. ordering.yaml 0.11.0 specifies POST /qr/{token}/orders, adds table_label to ConsoleCard and lets POST /orders/quote price a cart with pickup "table".

## 0.66.0

### Minor Changes

- T228: growth specifies POST /orders/{id}/feedback (X-Tracking-Token, 201 Feedback, 409 not_collected or already_rated) and GET /feedback (reports.view, cursor pages). The POST left customers.yaml, which moves to 2.0.0; growth.yaml moves to 0.4.0. New event feedback.received from growth to notify. alert.raised takes the kind low_rating and an optional rating.

## 0.65.2

### Patch Changes

- customers.yaml moves to 1.0.0: GET /me/loyalty left it for growth.yaml, which is a breaking change of the customers contract.

## 0.65.1

### Patch Changes

- T227: the Promotion answer of POST /promotions is a schema of its own (it carried the strict PromotionInput and so refused id and redemptions).

## 0.65.0

### Minor Changes

- T227: growth specifies POST /promotions (201 Promotion, 409 code_taken), POST /orders/quote/promo and the internal POST /internal/promotions/evaluate (scope promotions.evaluate) with PromoDiscount and the refusals promo_invalid, promo_expired, promo_used_up and promo_min_basket. ordering accepts promo_code in QuoteRequest and PlaceOrder, and OrderQuote carries discount_cents and warnings (PROMO_UNAVAILABLE). order.created carries promotion_id and discount_cents; growth consumes it to count redemptions. growth.yaml moves to 0.3.0.

## 0.64.0

### Minor Changes

- T226: growth specifies GET /me/loyalty (LoyaltyCard, moved from customers), PUT /loyalty/program (LoyaltyProgram) and POST /loyalty/cards/{id}/redeem (409 already_redeemed). loyalty.stamp_added carries stamps and rewards_available as integers; growth consumes order.cancelled to take back a stamp, and no longer lists customer.created. growth.yaml moves to 0.2.0, customers.yaml to 0.4.1.

## 0.63.0

### Minor Changes

- T225: the public venue status says whether checkout offers paying online (online_payment_enabled), and the owner can turn online payment on (PATCH /venue/settings no longer answers 409 not_available). venue.yaml moves to 0.7.0.

## 0.62.0

### Minor Changes

- T224: payments specifies POST /me/payment-methods/setup (CardSetup), GET /me/payment-methods (SavedPaymentMethods) and DELETE /me/payment-methods/{id}; the provider webhook also takes setup.succeeded (SetupWebhook) with the card reference, brand and last 4 only. payments publishes payment_method.removed on removal and erasure; nobody consumes payment_method.saved or payment_method.removed yet. payments.yaml moves to 0.8.0.

## 0.61.1

### Patch Changes

- T222: the provider webhook documents 401 unauthorized when the X-Sim-Signature header is missing (payments.yaml 0.7.1).

## 0.61.0

### Minor Changes

- T222: payments specifies POST /orders/{id}/payment-intent (PaymentSession) and the signed simulator webhook POST /webhooks/payments/{provider} (PaymentWebhook, X-Sim-Signature); payments and refunds store card_online, bizum and wallet (StoredPaymentMethod); online refunds answer 502 provider_error. payments.yaml moves to 0.7.0.
- T223: ordering takes payment_mode at_pickup or online on PlaceOrder (ordering.yaml 0.10.0). New events payment.requested and payment.refund_requested, published by ordering for payments.

## 0.60.0

### Minor Changes

- T220: fiscal specifies POST /orders/{id}/invoice, GET /invoices, POST /invoices/{id}/rectify, GET /invoices/{id}/record, POST /z-reports and POST /accounting/exports (Invoice, VeriFactuRecord, ZReport, AccountingExport). fiscal.yaml moves to 0.3.0.

## 0.59.0

### Minor Changes

- T214: notify specifies GET /alert-rules (AlertRule, AlertRules) and publishes alert.raised, which realtime consumes. Event schemas now honor string enums. notify.yaml moves to 0.3.0.

## 0.58.0

### Minor Changes

- T212: notify specifies GET /push/vapid-key, POST /push/subscriptions and DELETE /push/subscriptions/{id}. order.created may carry tracking_token_hash. notify.yaml moves to 0.2.0.

## 0.57.0

### Minor Changes

- T209: ordering documents GET /staff/orders, the open tickets of the business date with their lines. ordering.yaml moves to 0.9.0.

## 0.56.0

### Minor Changes

- T201: content documents POST /media/uploads and POST /media/uploads/{id}/confirm for event and page images. content.yaml moves to 0.4.0.

## 0.55.0

### Minor Changes

- T156: ordering documents GET /me/orders/{id}, and the tracking stream accepts the session of the customer who placed the order. ordering.yaml moves to 0.8.0.

## 0.54.1

### Patch Changes

- 24143e3: GET and DELETE /staff/auth/device use x-access pub: they read the device cookie, not a staff session.

## 0.54.0

### Minor Changes

- T154: venue documents GET /venue/public-status for the public site.

## 0.53.0

### Minor Changes

- T152: identity documents GET /internal/customers/{id}. identity.yaml moves to 0.4.0.

## 0.52.0

### Minor Changes

- T152: customer.erasure_requested lists the order_ids of the customer.

## 0.51.0

### Minor Changes

- T152: customers documents POST /me/data-export, GET /data-exports/{token}, GET and PATCH /data-requests and POST /internal/erasure-requests; identity documents DELETE /me (202); ordering documents GET /internal/customers/{id}/orders; erasure.done is sent by ordering or payments. customers.yaml moves to 0.4.0 and identity.yaml to 0.3.0.

## 0.50.0

### Minor Changes

- T151: consent.changed has a kind of privacy, marketing or push and a boolean granted.

## 0.49.0

### Minor Changes

- T151: customers documents GET and PATCH /me/preferences and GET and POST /me/consents (409 use_account_delete); identity documents PATCH /me (202 for a new email) and POST /me/email/confirm. customers.yaml moves to 0.3.0 and identity.yaml to 0.2.0.

## 0.48.0

### Minor Changes

- T146: stock.restored (inventory to catalog) lists the variants that can be made again, and the movement kinds sale and return are written by orders. inventory.yaml moves to 0.7.0.

## 0.47.0

### Minor Changes

- T146: stock.depleted lists variant_ids as an array of strings.

## 0.46.0

### Minor Changes

- T134: GET /internal/payments/history gives every payment with its refunds, a page at a time, to a service token with the payments.history scope. payments.yaml moves to 0.6.0.

## 0.45.0

### Minor Changes

- T133: shifts. GET /shifts/current answers the open shift or today's shift with totals by method, POST /shifts opens a shift with a float (409 shift_already_open), POST /shifts/{id}/close closes it with the counted cash (404, 409 shift_closed, 422 note_required). payments.yaml moves to 0.5.0.

## 0.44.0

### Minor Changes

- Document POST /payments/{id}/refunds, the refunded_cents of a payment and an order, and the order, method and refund id of payment.refunded.

## 0.43.0

### Minor Changes

- Document the bill, split and comps routes of payments, the split_part_id of a payment and the payment.comped event, and add the order lines to the internal order total.

## 0.42.0

### Minor Changes

- Add the internal order total route and document the overpay answers of the payments record route.

## 0.41.0

### Minor Changes

- T144: shopping list in inventory. GET /shopping-list lists tracked items under their minimum with the quantity to buy and a bought tick, PATCH /shopping-list/items/{id} ticks a line or changes its quantity, POST /shopping-list/share makes a 7 day read-only link through bp-ops (502 share_failed), and the public GET /share/{token} shows the list without stock levels (404, 410 link_expired). inventory.yaml moves to 0.6.0.

## 0.40.0

### Minor Changes

- T143: recipes in inventory. GET /products/{id}/recipe answers the stock deduction of a dish per variant, PUT /products/{id}/recipe replaces it with product_name and up to 50 lines in thousandths (422 unknown_item for an item of another venue or archived, 400 for the same item twice in one variant). inventory.yaml moves to 0.5.0.

## 0.39.0

### Minor Changes

- T142: full stock counts in inventory. POST /stock/counts opens a count of every tracked item with the level as expected_milli (409 count_open), GET /stock/counts/current answers the open count, PUT /stock/counts/{id}/lines sets counted quantities in batches, POST /stock/counts/{id}/close writes one count movement per differing line (422 lines_missing unless skip_uncounted, 409 count_closed). inventory.yaml moves to 0.4.0.

## 0.38.0

### Minor Changes

- T141: stock movements in inventory. POST /stock/movements records an Entrada (in), Merma (waste) or Recuento (count) of one item with an Idempotency-Key and answers the movement with the item, 409 item_archived or not_tracked; GET /stock/movements lists them newest first, filtered by item, kind and business dates, with a cursor (stock.adjust). inventory.yaml moves to 0.3.0.

## 0.37.0

### Minor Changes

- T140: stock items and suppliers in inventory. GET /stock lists every item with its level, minimum, below_min and the dishes that use it (stock.adjust); POST /stock/items and PATCH /stock/items/{id} create and edit items with quantities in thousandths of the unit, answering 409 duplicate_name or unit_locked (stock.manage); GET /suppliers (stock.adjust) and POST /suppliers (stock.manage). inventory.yaml moves to 0.2.0.

## 0.36.0

### Minor Changes

- T130: cash and card-terminal payments in payments. POST /orders/{id}/payments records a payment in whole cents with an Idempotency-Key (cash may send tendered_cents for the change) and GET /orders/{id}/payments lists the payments of an order with the paid total, both with payments.collect. payments.yaml moves to 0.2.0.

## 0.35.0

### Minor Changes

- T216: announcements in content. GET /announcements (public) lists the ones switched on that have not ended; the panel lists every one at GET /content/announcements and creates, changes and deletes them with content.manage. content.yaml moves to 0.3.0.

## 0.34.0

### Minor Changes

- T127: GET /internal/orders/history (service token with orders.history) pages through every non-demo order with its lines, for the reports rebuild. ordering.yaml moves to 0.7.0.

## 0.33.0

### Minor Changes

- T122: POST /exports takes { kind: orders | products | peak_hours, from, to } and answers 201 ExportReady with a signed download link; 422 for a bad body or period, 503 when the file cannot be stored. reports.yaml moves to 0.3.0.

## 0.32.0

### Minor Changes

- T121: GET /reports/summary, /reports/orders-by-day, /reports/top-products and /reports/peak-hours take from and to and answer exact bodies (orders by day carries each day's WhatsApp count); PUT /reports/channel-tallies stores the WhatsApp count of a day. The routes were skeletons with no consumer, so reports.yaml moves to 0.2.0.

## 0.31.0

### Minor Changes

- T123: GET /staff/auth/me answers one exact StaffMe shape (staff_id, display_name, role, role_name, permissions, has_pin, expires_at) with no other field.

## 0.30.1

### Patch Changes

- T150: customer.created carries has_account as a boolean.

## 0.30.0

### Minor Changes

- T150: declare the staff customer list. GET /customers lists customers with masked phone and email, filtered by account or guest and searched by name or the last three digits, and GET /customers/{id} adds the first order and the usual items. order.created gains optional customer_name, customer_phone and items, and checkout takes an optional customer_phone.

## 0.29.1

### Patch Changes

- T200: raise the content contract version to 0.2.0, as filling the skeleton routes is a breaking change for the contract diff.

## 0.29.0

### Minor Changes

- T200: declare the agenda and the pages. GET /events lists the published events that have not ended, GET /events/{id} and /events/{id}.ics answer one published event, POST, PATCH and DELETE /events manage them as draft, scheduled or published, and GET /content/events lists every event for the panel. GET /pages/{slug} answers the published Markdown of historia, aviso-legal, privacidad or cookies in es or gl, PUT /pages/{slug} saves and publishes a locale, and GET /content/pages/{slug} answers the drafts for the editor.

## 0.28.0

### Minor Changes

- T116: declare the console board. GET /console/orders answers the new, preparing and ready columns of today's business date, each card with its lines, pickup time, minutes waiting and late flag, with an ETag and 304 for a matching If-None-Match.

## 0.27.0

### Minor Changes

- T115: declare staff ticket taking. POST /staff/orders opens a bar, table or phone ticket, POST /orders/{id}/items adds priced lines, PATCH and DELETE /orders/{id}/items/{itemId} edit or void a line with its version, POST /orders/{id}/send-to-kitchen sends the unsent lines and POST /orders/{id}/items/{itemId}/served marks a line served. POST /orders/{id}/status answers 409 lines_pending when a ticket still has lines in the kitchen.

## 0.26.0

### Minor Changes

- T114: declare the order tracking stream GET /orders/{id}/events with the bp_track cookie set by POST /orders, the staff timeline GET /orders/{id}/timeline, and GET /me/orders with POST /me/orders/{id}/repeat.

## 0.25.0

### Minor Changes

- T112: the order saga messages are typed. inventory.reserve_stock carries lines of variant_id and qty, stock.reserved answers ok as a boolean and missing as a list of variant ids. Event data schemas now generate nested objects and arrays of objects.

## 0.24.1

### Patch Changes

- T110: PlacedOrder lists its fields in one strict schema, so a validator accepts the 201 of POST /orders.

## 0.24.0

### Minor Changes

- T110: declare POST /orders/quote, POST /orders, GET /orders/{id}, POST /orders/{id}/status and POST /orders/{id}/cancel with their bodies, and give every public menu variant its id.

## 0.23.0

### Minor Changes

- Declare GET /pickup-slots and the internal venue rules route.

## 0.22.0

### Minor Changes

- dd5445f: The order list takes a cursor and answers next_cursor, items_count and items_summary.

## 0.21.2

### Patch Changes

- 69f3df5: A day of the weekly hours can have a second shift (second_opens_at, second_closes_at).

## 0.21.1

### Patch Changes

- venue.yaml moves to 0.4.0 because the PIN confirmation header is now required on the venue and settings writes.
- 063686d: Declare the PIN confirmation header of confirm-pin and the venue saves.

## 0.21.0

### Minor Changes

- 577177a: Declare GET /venue/pauses and GET /venue/faqs/all.

## 0.20.0

### Minor Changes

- b59061c: Declare GET /venue/profile and the venue facebook_url.

## 0.19.0

### Minor Changes

- 741d71d: catalog.yaml moves to 0.4.0 because the pairings limit went down from 10 to 3, a breaking change for the write.
- 62aac40: catalog.yaml closes the T101 menu gaps: getMenu filters by exclude_allergens, GET products/{id} returns a dish body with allergens and pairings, and pairings allow at most 3 dishes.
- 9d2f2c0: catalog.yaml adds the 409 allergens_unconfirmed response to creating and editing a dish, and allergens_confirmed on the dish. A public dish needs its allergens saved first.
- a07a098: catalog.yaml 0.5.0: photo upload and photo address of a dish (POST /products/{id}/media, GET /media/{id}, photo_url), Hoy en la barra (GET /menu/today, PUT /daily-features), names in gl, en and pt (PUT /translations/{entity}/{id}). Locale accepts en and pt.
- 95e1d0f: catalog.yaml 0.5.2: GET /admin/products/{id} gives every field of one dish for the carta form: description, variants with their names, allergens with may_contain, the gl, en and pt names, and whether the allergens are confirmed.
- 9abe1a6: catalog.yaml 0.5.1: the admin list of the carta gives the id and the order of each category, so the dashboard can reorder them.
- 085f166: Declare the venue audit list and the owner PIN check (T208).
- c0add33: asyncapi.yaml: add optional customer_email, customer_id, and locale to order.created and add customer.export_ready event for notify; rebuild testing on contracts 0.17.0.

### Patch Changes

- e468475: catalog.yaml: the dish photo upload declares the 413 payload_too_large response.
- 62555b2: catalog.yaml: the dish photo is sent as the raw image (image/jpeg, image/png or image/webp, at most 1 MB), not as base64 JSON, so it passes the 100 kB JSON limit. Adds the 413 payload_too_large response.

## 0.18.0

### Minor Changes

- catalog.yaml 1.1.0: a dish photo can be up to 8 MB.

## 0.17.0

### Minor Changes

- asyncapi.yaml: add optional customer_email, customer_id, and locale to order.created and add customer.export_ready event for notify.

## 0.16.0

### Minor Changes

- catalog.yaml 1.0.0: GET /allergens lists the 14 allergens, the admin list shows allergens_confirmed and the photo, photos use a signed upload URL and a confirm step with 1200 px and 400 px copies, translations cover categories, products, variants and daily features with name, description and note, and Hoy en la barra is set per business date with plato del día, temporada and de la casa.

## 0.15.0

### Minor Changes

- catalog.yaml 0.5.2: GET /admin/products/{id} gives every field of one dish for the carta form.

## 0.14.0

### Minor Changes

- catalog.yaml 0.5.1: the admin list of the carta gives the id and the order of each category, so the dashboard can reorder them.

## 0.13.2

### Patch Changes

- catalog.yaml: the dish photo upload declares the 413 payload_too_large response.

## 0.13.1

### Patch Changes

- catalog.yaml: the dish photo is sent as the raw image (image/jpeg, image/png or image/webp, at most 1 MB), not as base64 JSON, so it passes the 100 kB JSON limit. Adds the 413 payload_too_large response.

## 0.13.0

### Minor Changes

- catalog.yaml 0.5.0 adds the photo of a dish (POST /products/{id}/media, GET /media/{id}, photo_url), Hoy en la barra (GET /menu/today, PUT /daily-features), the names in gl, en and pt (PUT /translations/{entity}/{id}) and the en and pt locales.

## 0.12.0

### Minor Changes

- catalog.yaml adds the 409 allergens_unconfirmed response to creating and editing a dish, and allergens_confirmed on the dish. A public dish needs its allergens saved first.

## 0.11.0

### Minor Changes

- catalog.yaml moves to 0.4.0 because the pairings limit went down from 10 to 3, a breaking change for the write.

## 0.10.0

### Minor Changes

- T101 menu gaps: getMenu filters by exclude_allergens, GET products/{id} returns a dish body with allergens and pairings, and pairings allow at most 3 dishes.

## 0.9.0

### Minor Changes

- b89f548: catalog.yaml specifies the T101 writes (categories, products, variants with price history, allergens, pairings, archive) and the public menu with its body.

## 0.8.0

### Minor Changes

- catalog.yaml specifies the admin product list and dish availability.

## 0.7.0

### Minor Changes

- venue.yaml specifies venue info, FAQ, zones and tables, and demo codes.

## 0.6.0

### Minor Changes

- venue.yaml specifies hours, settings, closures and order rules, and the venue status carries closed_reason.

## 0.5.0

### Minor Changes

- POST /internal/jobs/close-business-day is specified: optional business_date, JobRun answer, 403 for staff and 409 job_running.

## 0.4.0

### Minor Changes

- bfc2b44: ops.yaml specifies GET /feature-flags, POST and GET /ops/exports and the share-link routes. requireStaff() without a permission key lets any signed-in staff through. The test JWKS signs service tokens. The request log hides share-link tokens in the URL.

## 0.3.0

### Minor Changes

- audit.entry can be produced by any service and carries actor_kind, actor_id, action, entity, entity_id, data, ip_hash and request_id. GET /audit-log is specified in ops.yaml. service-kit adds createAudit() and redact().

### Patch Changes

- c677632: GET /staff/auth/me documents 403 no_panel_access for an account that no longer has panel access.

## 0.2.0

### Minor Changes

- Every OpenAPI file has the `Health` schema and the `IdempotencyKey` header parameter. ops.yaml describes `/healthz`, `/readyz` and `/api/health-check`.

## 0.1.0

### Minor Changes

- First release: OpenAPI for the 21 services, AsyncAPI for bp.events, generated TypeScript types, zod schemas per event, spectral lint and the breaking-change check.
