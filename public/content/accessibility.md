# Accessible monitoring

The home page monitors the selected backend source. Connection, source, mode,
activity, battery and warnings have persistent text labels. The browser uses
`/ws/telemetry` for both simulator and robot data; no simulator-specific UI is
needed. See the [API contract](application/api.md) for the adapter handoff.

## Keyboard and announcements

Tab order starts with the skip link, then the named **Main navigation** links
(Dashboard, Maps, Depth camera, Deployment), page-specific header controls, and
page content. When a current route is present in Main navigation, it is marked
as the current page. Enter follows links; Enter/Space activates buttons.
Navigation focuses the new main content. Status updates preserve focus. Static
readings are available through screen-reader document navigation without extra
tab stops. Contextual-help buttons have descriptive accessible names and expose
their open state; activate them by keyboard or pointer to read the help.

On Manual drive, enable control while its button has focus. WASD/arrows drive
only from that button. Release keys to stop; Tab away, Escape, window/tab loss,
or activating the button again stops and disables control. Screen-reader users
may need focus/forms mode to send driving keys. Reconnect never enables driving.

One polite live region announces changed connection, source, mode, activity,
battery severity and warning states. A separate alert announces new critical
faults. Percentages and identical snapshots stay silent. Warning identity is
retained across outages; missing warning information does not mean a warning
cleared. Clearing then recurring warnings are announced again. There are no
custom dialogs or keyboard traps.

## Freshness and simulator contract

The C++ simulator adapter emits full status snapshots at approximately 10 Hz. Status older than three seconds is stale. Scan traffic
does not refresh status. The gateway supplies source identity and adds queue/cache
age using its monotonic clock; source adapters must supply any upstream age in
`ageMs`. Stale values are marked last known. Missing or invalid information is
shown as unavailable, never healthy. Telemetry reconnects with exponential backoff after a disconnect, a handshake
that takes 15 seconds, or 15 seconds without an incoming frame. Delayed frames
keep the connection open while the dashboard continues to mark old readings stale.

The physical robot can still accept drive requests during a brief telemetry gap.
After three seconds of silence, drive control becomes unavailable. An idle uplink
can recover on the same connection when the next hardware heartbeat arrives.
While driving, the shorter [command timeout](application/manual-control.md#driving-the-physical-robot) applies.

Operating mode is distinct from activity and browser control ownership. Battery
severity comes from the adapter; no arbitrary hardware thresholds are encoded in
the frontend. The physical adapter currently reports disconnected with unknown
mode, battery and warnings. Its transport and hardware mapping remain unfinished.

The C++ simulator adapter implements `DataSource` and emits validated status, pose
and motion snapshots. Battery is unavailable and operating mode is manual;
movement warnings report limiting or safety stops. See [simulator.md](simulator.md)
for the tested movement contract and remaining physical integration.

## Verification

Run `npm test`, `npm run typecheck`, and `npm run build` in `apps/web`, and
`python -m pytest apps/backend/tests` in the backend environment. Tests cover
status validation, unknown/zero battery, freshness, cache replay, repeated and
recurring warnings, severity transitions, simulator snapshots, unavailable robot
status and the existing command/stop behavior.

Calculated CSS contrast ratios (foreground against its surface):

| Pair | Light | Dark |
| --- | --- | --- |
| Body text | 16.27:1 | 16.12:1 |
| Navigation link | 6.70:1 | 9.84:1 |
| Panel border | 4.76:1 | 6.92:1 |
| Focus outline | 6.70:1 | 11.58:1 |

White button text is 6.70:1 normally, 8.72:1 on hover and 10.36:1 when active.
The outline has a four-pixel gap against the page surface. Forced-colors mode
uses system focus and button-border colors. Palette checks run with `npm test`.
These calculations do not replace rendered-layout and assistive-technology checks.

Automated checks pass locally. Live browser inspection was unavailable because
computer-use access was denied. The shared deployment has not been tested here.
Before closing the issue, record results for keyboard-only navigation, reverse
Tab, route focus, drive focus loss, warning/recovery announcements, both themes,
grayscale, forced colors, zoom/reflow, and malformed/stalled/restarted streams.
Use VoiceOver/Safari or NVDA/Firefox and record versions and findings. Then verify
the actual simulator and shared firmware, obtain a teammate MR review, and merge.
No accessibility conformance or physical integration completion is claimed yet.

## Decisions and sources

Native controls, persistent labels, predictable focus and selective announcements
follow [WCAG 2.1](https://www.w3.org/TR/WCAG21/) criteria 1.4.1, 1.4.3, 1.4.11,
2.1.1, 2.1.2, 2.1.4, 2.4.3, 2.4.7, 4.1.2 and 4.1.3. Targets are 4.5:1 for ordinary
text, 3:1 for large text and meaningful UI boundaries; focus outlines also meet
our 3:1 project target. Existing source adapters and native controls avoid another
service or component library. Timing and warning semantics are project choices.
