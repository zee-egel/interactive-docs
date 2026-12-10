# Dashboard widgets

## Dashboard views

**Manual drive** shows wheel controls and the robot movement and LiDAR map.
**Mapping** shows the estimated SLAM map and its diagnostics. Both views show
robot status and battery. Changing views stops active driving. To drive again,
return to Manual drive and enable control.

The **Mapping** switch controls RTAB-Map. Changing the dashboard view leaves
mapping alone. The switch and its counterpart on `/manual` send `mapping.set`
and display the state confirmed by the runtime.

## Live robot status

**Backend** shows whether the browser can reach the gateway. **Source connection**
shows whether the selected robot or simulator is connected. **Robot update** is
the age of the last status packet. After three seconds, the dashboard labels
retained readings as last known. A source change clears the previous readings.

**Measured speed** is the robot’s translational speed in m/s. **Drive speed
limit** is the operator’s percentage of the available speed. **Simulation
rate** measures physics steps per second. Missing measurements stay unavailable.

For driving keys and stop behaviour, see [Manual controls](manual-control.md).
For map frames, layers and zoom, see [Simulator view](../simulator-view.md)
and [Live 2D SLAM](../pi/slam.md).

## Add a widget

The dashboard route opens one telemetry connection and passes its readings to
every widget. Paths below are relative to `apps/web/app/`.

1. Define the component in `dashboard-widget-components.tsx` using `WidgetShell`.
2. Place it in the appropriate zone in `routes/home.tsx`. The top-right zone
   switches between manual and mapping controls. Status and battery appear in both views.
3. Read existing values from the widget’s `telemetry` argument. For a new
   measurement, define its units and missing-data behaviour in the
   [API contract](api.md), then validate it in `telemetry.ts`.
4. From `apps/web`, run `npm run test:unit` for status formatting. The browser
   tests in `tests/e2e/mocked/dashboard-views.spec.ts` cover view switching and widget
   visibility. See [Accessible monitoring](../accessibility.md#verification)
   for keyboard, screen-reader and zoom checks.
