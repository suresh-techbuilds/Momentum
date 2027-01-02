# MOMENTUM 2.2 Release Verification

This checklist is required before merging the release candidate. CI build success does not replace real-device notification testing.

## Reminder and task flows

- [ ] Create a standalone reminder from Calendar.
- [ ] Confirm the reminder editor fills the mobile viewport without scrolling the page behind it.
- [ ] Confirm date and time can be selected, saved, reopened, and displayed in the device's local time.
- [ ] Create a task with a reminder date and time.
- [ ] Open Calendar, select the linked reminder's **Edit task** action, and confirm MOMENTUM navigates to the task editor.
- [ ] Change the task due date, due time, and reminder time; save and reopen to confirm persistence.
- [ ] Clear the reminder time and confirm its scheduled notification is cancelled.
- [ ] Complete or cancel a task and confirm its linked reminder is cleared.
- [ ] Check one-time and recurring reminders, snooze, done, and delete flows.

## Android notification verification

- [ ] Install the Android build on a physical device.
- [ ] Enable notifications from Settings and confirm the OS permission prompt appears when permission is not already granted.
- [ ] Confirm a reminder notification arrives at its scheduled time while MOMENTUM is in the foreground.
- [ ] Repeat while MOMENTUM is in the background.
- [ ] Repeat after closing MOMENTUM.
- [ ] Verify the notification remains ongoing where Android permits and document any OS-level dismissal behaviour.
- [ ] Confirm snooze, task completion, and delete cancel or replace the correct notification.
- [ ] Repeat with battery optimisation enabled and after a device restart.
- [ ] Record Android version, device model, permission state, and observed delivery result.

## Desktop verification

- [ ] Build and launch the Windows desktop installer.
- [ ] Confirm the navigation rail glass treatment, active states, contrast, and keyboard focus.
- [ ] Confirm modal background scroll locking and task/reminder editing.
- [ ] Confirm desktop notifications while MOMENTUM is running and document OS permission behaviour.

## Accessibility and responsive checks

- [ ] Test narrow phone widths and landscape orientation.
- [ ] Check safe-area spacing, keyboard overlap, and scroll reachability in editors.
- [ ] Confirm focus indicators, labels, and reduced-transparency/reduced-motion fallbacks.
- [ ] Check for horizontal overflow and clipped controls.

## Release gate

Do not mark Android notifications as verified until the physical-device tests above pass. Do not merge the release candidate while required CI checks are pending or failing. Keep the upload keystore out of the repository and prepare Play Store signing separately.
