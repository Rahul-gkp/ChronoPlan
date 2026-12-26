# ChronoPlan — customization and simplified operations

This guide describes the private customization release candidate. Existing published timetables remain unchanged until an authorized manager explicitly publishes a new version. The Main Edition still uses the existing Python scheduler service; these interface improvements do not require new compute hosting.

## Master data: add or update academic records

Sign in as the organisation owner or academic manager. Open **Master data** and choose **Batches**, **Subjects**, or **Teachers**. Use the Add button for the selected category. Enter a unique code and name, then save. For a batch, choose the branch and optionally course, strength and operating days. For a teacher, configure work limits and eligible subjects, batches and branches after saving the basic profile. Never infer subject assignment from a teacher code. Click Edit for an existing record; check the code before changing it.

Archive records that should no longer be used instead of erasing them. The old timetable, class records, and reports must remain readable. Review existing and future draft classes that depend on the archived record; they may require changes before publishing. Restore a record if it is needed again. Archiving a batch makes its existing public timetable link unavailable until restoration; the published snapshot remains stored. Archiving is not the same as revoking a teacher's user access; use Members & roles for account access changes.

## Student access

No student account is required. After publishing, share an enabled public batch timetable link or QR from organisation settings. It exposes only the permitted published student-facing schedule. Existing public links are preserved.

## Personalise the institute

Open **Settings → Branding & appearance**. Enter an app name such as your institute's academic workspace name, upload your own PNG/JPG/WebP logo (up to 2 MB), and choose a contrast-checked accent colour. Review the preview and click **Save branding**. The branding is saved for that organisation and reflected on its signed-in workspace and authorized published timetable links; no unrelated tenant is changed. Leave the name blank or choose Default to restore the original branding. The underlying PWA remains ChronoPlan.

The overview has a real local-time digital clock, a greeting and illustrated morning/day/evening/night campus theme. The scene changes with the organisation's local clock; it is a decorative phase, not an astronomical sunrise/sunset forecast. The day's filters and academic counts still use actual timetable data. Running by schedule is distinct from confirmed completion. The layout fits desktops and phones; repeated decorative logo and actions are removed.

## Simplified teacher access

An organisation owner opens **Members & roles → Simple teacher login**. Select the relevant active unlinked teacher; verify their identity; choose Create login. Copy the unique login ID and strong password shown once and share them privately with that teacher. Existing email accounts are not automatically merged. On the ChronoPlan sign-in screen select Teacher login ID and enter the issued credentials. No Supabase dashboard, email or OTP is required for this managed account type. Supabase Auth still protects the session behind the scenes. The existing email/password login remains available.

Teachers see their personal published timetable and existing teacher tools. If a login is lost, the owner can replace it. Revoking access removes the organisation membership immediately; archiving a directory record is distinct from revoking membership. Never share an owner account. For details and historic account caveats see [Teacher Login](V7_TEACHER_LOGIN.md).

## Review and publish in two steps

1. Open Timetable Studio, choose the correct draft week/version and click **Review & publish**. The server checks the latest timetable and displays the full organisation's week, branch coverage, cancelled and active counts, conflicts, and any previous publication being replaced.
2. When the review is correct, click **Approve & publish timetable** (or Publish timetable for an already-approved version). Confirmation is required. Critical conflicts prevent publication. The action is atomic: it does not leave a partially approved schedule if publication fails.

Operators can submit a draft for approval but cannot publish it. The previous step-by-step approval tools remain available under Manage. Never confuse branch filters with publication scope: quick publish applies to the whole selected week. See [Review & Publish](V7_EASY_PUBLISH.md).
