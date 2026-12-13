# Phone code box with timer and resend (no red error)

## What the reseller will see
1. On Account > Contact verification, they click **Send code** next to their phone number.
2. A code box opens right under the number and stays open:
   - "We sent a 6-digit code to 01XXXXXXXXX"
   - a 6-digit code field and a **Verify** button
   - a countdown, "Resend code in 0:60". When it reaches zero, a **Resend code** button appears.
   - a **Change number / Cancel** link that closes the box
3. If the SMS account has balance, the code arrives, they enter it and press Verify. The box closes and the number shows "Verified".
4. If the SMS account has no balance (or the SMS service fails for some other reason), the reseller still sees the same code box and timer. No red error and no error screen. The code just won't arrive, and they can press Resend after the timer runs out.
5. A wrong or expired code shows a small message inside the box, for example "Wrong code, 3 tries left" or "Code expired, press Resend". The page does not show a red popup for this.
6. Email verification gets the same box, timer and resend.

## For the admin
- Every failed send (no balance, wrong key, unapproved sender) is still saved in the SMS logs with the real reason. You can see why codes are not going out, and resellers are not shown it.

## Technical details
- `manage-resellers` `phone_otp_request`: keep the OTP row even when the SMS provider fails. Log the failure to `sms_logs`, then return 200 `{ success: true, resend_in: 60 }` instead of 503 (the 503 was also setting off the app's error overlay). Rate-limit hits return 200 `{ success: false, resend_in: <remaining seconds> }` so the timer shows the real wait.
- `phone_otp_verify` / email verify: return 200 `{ success: false, error, attempts_left }` for a wrong or expired code. The box shows this text inline.
- `ResellerAccount.tsx`: new inline `OtpPanel` (code input, Verify, countdown via `setInterval`, Resend, Cancel), opened on Send code whatever the send result. Remove the destructive toasts for OTP actions.
- Real setup problems (the reseller has no saved phone, not signed in) still show a normal message.
