<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep studio content in `src/content/site.ts` and testimonial rotation in its focused component so content changes do not duplicate display logic.
- Keep public-home floating decoration in a presentation-only component with scoped CSS and disabled pointer events; persist festive-theme selection only in settings.festive_theme and use a data-free public doorbell to re-read it, so themes cannot affect layout, booking settings or application flows.
- Booking rules (150-min limit, deposit split, availability, overlap) are enforced in database functions (`create_booking`, `available_slots`, exclusion constraint on `bookings.period`); `src/lib/booking-rules.ts` only mirrors them for UI — change both together.
- Payments are confirmed only by querying the Mercado Pago API (webhook `/api/public/mercadopago` or status refresh) and calling `apply_payment_status` (service role only); never trust return URLs.
- Expiration writes are guarded in the database for confirmed, paid and manual bookings; status refresh also reconciles expired reservations through Mercado Pago so delayed confirmations are recoverable without reopening admin cancellations.
- Administrative scheduling uses authenticated server functions and role-checked transactional database RPCs; rescheduling preserves financial fields, manual bookings are explicitly unpaid, and database triggers audit all administrative changes.
- Initial owner activation is pinned to an explicitly authorized user UUID and requires verified email ownership; never assign administrative privileges from an email match or user-editable metadata.
- Password visibility is shared by login and recovery; recovery uses official auth-link processing, revalidates the user before updates, and never sends current_password for a recovery session.
- Production payment requests use the canonical published webhook URL, stable per-card-token idempotency, and status-only provider error logs so notifications reach production and sensitive provider payloads are not retained.
- New-booking phone alerts are event-driven: an AFTER INSERT trigger on pending bookings calls `/api/public/push/new-booking` via pg_net; the route re-reads the booking, dedupes via `booking_push_deliveries`, and sends Web Push only to verified admins (`public/push-sw.js` is a messaging-only worker, no caching).
- Financial management uses separate full-receipt confirmations and soft-deleted ledger entries; never infer full settlement from deposits or automatic completion, and never mutate booking financial snapshots.
- Enable finance operations only after explicit owner approval and successful additive migration; keep existing booking and payment records unchanged during activation.
- Finance and attendance reports and exports share `src/lib/finance.ts` calculations with integer cents and Fortaleza date boundaries; page data is fetched in bounded batches without polling.
- Administrative booking deletion is recoverable via `deleted_at` and the existing cancelled status; manual status overrides must survive automation without changing payment snapshots.
- Automatically linked finance entries honor `admin_edited` and soft deletion; synchronization may update only untouched active automatic entries to preserve manual corrections.
- Administrative mutations invalidate management, booking, availability and audit query prefixes together so indicators and exports share fresh data.
- Clients use permanent `clients.id` UUID links on bookings; identical names or shared contacts never define identity, ambiguous matches stay separate, and admins select/create/correct the link in the existing booking editor. The read-only, security-invoker `admin_clients` aggregate counts only completed nondeleted bookings; active revenues replace paid deposits, deleted revenues suppress fallback, refunds subtract once, and private data-free management events invalidate shared query prefixes.
