# Full reseller account control (admin + reseller self-service)

## 1. Admin panel: Resellers page
Each reseller row gets an **Edit** button and a **Delete** button.

**Edit Reseller window** (for any status):
- Change name, phone, business name, page link, address, NID and admin note.
- **Change email:** the new email takes effect right away (the admin is trusted, so there is no OTP). The reseller's login email and contact email both update.
- **Set new password:** the admin types a new password for the reseller (at least 6 characters).
- **Status:** switch between Pending, Approved, Rejected and Suspended.

**Delete Reseller:** a confirmation box appears first. Deleting removes the login account and the reseller record completely. If the reseller already has orders or balance in future phases, deletion is blocked and the admin is told to suspend instead.

Every change is written to the Activity Logs.

## 2. Reseller dashboard: new "Account" tab
- **Profile:** the reseller can update their name, phone, business name, page link and address. Status and balance stay read-only.
- **Change password:** they enter their current password and a new password, and the new one is saved only if the current one is correct.
- **Change email with OTP:**
  1. They type a new email and press "Send code".
  2. A 6-digit code is sent to the **new** email through Resend.
  3. They enter the code. If it is correct, the email changes and a notice also goes to the old email.
  4. The code expires in 10 minutes, allows 5 attempts, and a new code can only be requested after 60 seconds.
- **Forgot password:** stays as it is on the reseller login page (already set up through Resend), and is re-checked end to end.

## 3. Requirement
The OTP email and the notice emails need Resend to be turned on in Admin → Email (Resend) with a verified sender. Without it, the "Send code" button shows a clear message instead of failing silently.

## Technical details
- **Edge function `manage-resellers`** (staff only, with the caller's identity checked):
  - New actions `update`, `set_password`, `change_email` and `delete`.
  - These use `auth.admin.updateUserById` (with `email_confirm: true`) and `deleteUser` alongside updates to the `resellers` row.
  - Input is validated: the phone must be 11 digits starting with 01, the email must be a valid address and not already in use, and the password must be 6 to 72 characters.
- **New table `reseller_email_otps`:**
  - Columns: user_id, new_email, code_hash (SHA-256 with salt), expires_at, attempts and created_at.
  - Only the `service_role` can use it: RLS is on, no client policies are created, and grants go to service_role only.
- **Edge function `email-service`, new authenticated actions:**
  - `reseller_email_otp_request`: checks the caller is the reseller, checks the email is unused, applies the rate limit, stores the hashed code and sends it with Resend.
  - `reseller_email_otp_verify`: checks the code and attempt count, updates the auth email and `resellers.email`, deletes the OTP row and sends the old-email notice.
- **Reseller profile save:** goes through a reseller-scoped server action so a reseller cannot change their own status, balance or user_id. A database trigger also rejects non-staff edits to those columns.
- **Password change:** first re-checks the current password with `signInWithPassword`, then calls `auth.updateUser({ password })`.
- **Frontend:**
  - `ResellerAccount.tsx` adds the new dashboard tab.
  - The admin Edit and Delete dialogs are added in `Resellers.tsx`.
  - Queries are invalidated afterwards, including the pending count.
- **Verification:** real calls with the super admin account for the admin actions; the OTP request and verify paths are checked for validation errors. Sending real email depends on the Resend key being set.
