# Teacher and student timetable access

ChronoPlan deliberately does not implement biometric attendance, payroll or face recognition.

## Teacher

Create your own account. Share its account UUID (not your password) with your organisation manager. Ask the manager to add the teacher role and link the correct teacher record. Sign in and select your organisation, then open My timetable. Use the week selector and the Day/Week controls to view chronological colour-coded cards on a phone or the complete published week. Choose an individual day from the date strip; the hero and current/next class indicators reflect your real published schedule. Never share an academic-manager password or access the full teacher directory as a substitute for a teacher account. A manager can provide the teacher-specific timetable export if the role-specific portal is not operational.

- Check the correct date, branch, batch, subject, room and time before a class.
- A scheduled session is not proof of actual completion. Confirm or report changes only through your authorised organisation workflow.
- Report planned leave and emergency absence to the academic manager. A substitute is valid only after eligibility, availability, workload, room and branch travel are checked.
- Before relying on an offline or previously downloaded timetable, check its last updated time and any revised or cancelled classes. A cached display may not contain a recent change.

## Student/public

Open the link issued by the academic manager in a browser. You should see only the published timetable for the associated batch, not draft schedules, teachers’ private contact details, or other internal records. Confirm week/date, branch and any cancelled or rescheduled sessions. The responsive Day/Week view and date strip let you focus one day at a time. After a revision, reopen/refresh the link and verify the updated timestamp. Use the print option to save an available copy. If a link is disabled, missing or stale, contact the organisation rather than changing the URL to guess another batch.

Public links are intentionally scoped; a public route never replaces authentication for staff. The teacher portal fetches published schedules; private teacher data is not cached offline in this checkpoint. Public published snapshots may be downloaded for offline reading and clearly marked stale, but reopening them while offline cannot establish that the link is still active. Link PIN, QR, full teacher self-service and external notification integration require separate implementation/verification. See PROJECT_PROGRESS.md for readiness.
