# Inline OTP box in the verification row

## Problem
On the reseller Account page, clicking "Send code" opens the code-entry box as a separate panel below both contact rows. The user wants the box to appear **in place of the row they clicked** — the phone row itself transforms into the code box, and after verifying it transforms back showing "Verified".

## Change (one file: `src/components/reseller/ResellerAccount.tsx`)

1. **Row transforms in place**: `VerificationRow` gets an `active` prop. When `verifyMode` matches that row's type (phone/email), the row renders the OTP box content instead of the normal "number + Send code" layout:
   - "We sent a 6-digit code to 01976…" text
   - 6-digit code input + Verify button
   - Error message (wrong code etc.) inside the same box
   - "Resend code in 0:53" countdown → "Resend code" button, plus Cancel
2. **Remove the separate panel**: the standalone `{verifyMode && (...)}` block below the two rows is deleted — no more box appearing under the email row.
3. **Other row stays put**: while one row is in code-entry mode, the other row renders normally (its Send code button disabled while busy).
4. **After verify**: `confirmVerification` already resets `verifyMode` and calls `refresh()` — the row automatically returns to its normal state showing the "Verified" badge. No change needed there.
5. **Cancel** collapses the row back to the normal "Send code" state.

No backend, edge function, or database changes. English UI unchanged.

## Verification
- Run existing reseller tests (`bun run test`) to confirm nothing breaks.
- Confirm build OK via the build log.
