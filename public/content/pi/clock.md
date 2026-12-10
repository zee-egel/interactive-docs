# Measurement clock

The `robot_clock` CMake library provides the Pi runtime's common measurement
time domain and session markers, in namespace `robot::clock`. `Clock::now_ns()`
is the shared interface. The collector and session registry receive the same
clock instance; published capture times and progress must use that domain.

`MonotonicClock` reads Linux `CLOCK_MONOTONIC` as unshifted `uint64_t`
nanoseconds. It has no worker thread, cached clock value, or application lock.
`SessionRegistry` stores start and end markers separately, under its own mutex.
Starting or ending a session never resets the clock.

`SimulationClock` starts at zero and is advanced explicitly by the simulation
owner through `advance_to(timestamp_ns)`. Concurrent readers see the latest
supplied time; elapsed host time does not advance it. Equal updates are allowed;
backwards updates throw `std::invalid_argument` and leave the clock unchanged.
One owner updates it. `begin_run()` returns it to zero after the owner has stopped
old producers, closed their sessions and drained the collector. A new run ID and
sensor session distinguish timestamps from the previous run.
The class has no Gazebo dependency and does not implement pause/resume actions.

Gazebo supplies simulation timestamps before sensor publication. Its adapter
retains scan capture timestamps; it does not substitute reception time. Physical
runs keep their existing unshifted Linux timestamps. Session-relative elapsed
time is `timestamp_ns - session.start_ns` for either source. Never mix physical
and simulated measurement clocks in one collector. Connection timeouts and
motor watchdogs continue using host monotonic time.

## API

| Operation | Result |
| --- | --- |
| `clock.now_ns()` | Current monotonic nanoseconds. Consecutive reads can be equal. |
| `simulation_clock.advance_to(timestamp_ns)` | Updates measurement time from the simulation owner. |
| `simulation_clock.begin_run()` | Returns time to zero after closing the previous run. |
| `MonotonicClock::from_timespec(value)` | Checked `seconds * 1,000,000,000 + nanoseconds`. |
| `MonotonicClock::from_monotonic_us(value)` | Checked microseconds-to-nanoseconds conversion in the same domain. |
| `sessions.start_session()` | Creates the only active session and records its start. |
| `sessions.end_session(id)` | Records that session's end and clears the active session. |
| `sessions.get_session(id)` | Returns a copy of its stored markers. |
| `sessions.active_session()` | Returns the active session, or `std::nullopt`. |
| `sessions.since_session_start(id, timestamp_ns)` | Converts the supplied timestamp relative to that session's start. |

Session IDs start at one and are unique within a registry's lifetime. Use one
registry per runtime and keep the clock alive longer than the registry. Records
remain in memory until the registry is destroyed. IDs are not globally unique
across processes or restarts; external transport must identify the originating
runtime too.

Registry operations are safe to call concurrently and return copies of records.
Only session bookkeeping takes the registry mutex; sensor clock reads do not.
The sensor manager owns sensor startup, shutdown, and callback draining. It records the start before enabling sensors and the end after
stopping them.

## Use

Link the consuming CMake target to `robot_clock`:

```cmake
target_link_libraries(sensor_component PRIVATE robot_clock)
```

Create a clock and registry at runtime startup. This example shows a session
with a host-timed measurement:

```cpp
#include "clock/monotonic_clock.hpp"
#include "clock/session_registry.hpp"

robot::clock::MonotonicClock clock;
robot::clock::SessionRegistry sessions(clock);

const auto session = sessions.start_session();
const auto measurement_ns = clock.now_ns();
const auto elapsed_ns = sessions.since_session_start(session.id, measurement_ns);
const auto completed = sessions.end_session(session.id);
```

For a LiDAR SDK timestamp already in the Pi's monotonic domain, use
`MonotonicClock::from_monotonic_us(sdk_timestamp_us)` and retain that capture
estimate. Reading `now_ns()` after receiving the scan instead measures receipt
time. A sensor can accept a `const Clock&` dependency; a test clock can
implement `now_ns()` to supply controlled values.

## Errors and time domains

- A failed Linux clock read throws `std::system_error`.
- Negative or non-normalized `timespec` fields throw `std::invalid_argument`.
- Unit conversions and session ID exhaustion throw `std::overflow_error`.
- Unknown session IDs and timestamps before a session's start throw
  `std::out_of_range`.
- Starting a second active session, ending a completed session, or observing an
  end before its start throws `std::logic_error`.
- Failed starts do not create records or consume IDs. Failed ends leave the
  session active so the sensor manager can handle the error.

Relative conversion does not read the clock and allows timestamps after a
session's end. It only subtracts the stored start; callers must check the full
interval separately when assigning a measurement to a session.

Timestamps are comparable within the same host, boot, and clock namespace.
`CLOCK_MONOTONIC` excludes suspend time. An interrupted measurement should end and begin a new session after resume.
Suspend detection is not implemented by the clock library or sensor manager. See the [Linux clock documentation](https://man7.org/linux/man-pages/man2/clock_gettime.2.html).

Unit conversion cannot identify or synchronize an ESP32 clock, camera clock,
Unix timestamp, or `CLOCK_MONOTONIC_RAW` value. The caller must establish the
domain before passing a value to these functions. The sensor adapter must map
other device clocks into the Pi domain, with an offset and drift estimate.
Nanosecond storage does not establish nanosecond measurement accuracy.

## Integration status and verification

The runtime uses the clock library, session registry, sensor manager, and
[collector](collector.md). The [LiDAR measurement packet](lidar-driver.md#measurement-time-contract)
uses converted SDK capture-time estimates in this same monotonic domain. The
sensor adapter attaches the active session ID; reconnects preserve that session.

Install the [Pi dependencies](./index.md#build-and-run), then build and run
the clock tests from the repository root:

```sh
cmake -S pi -B /tmp/robo-twin-clock -DBUILD_TESTING=ON \
  -DCMAKE_BUILD_TYPE=Release -DROBO_TWIN_WARNINGS_AS_ERRORS=ON
cmake --build /tmp/robo-twin-clock --parallel
ctest --test-dir /tmp/robo-twin-clock \
  -R 'monotonic_clock_test|simulation_clock_test|session_registry_test' --output-on-failure
```

The tests cover conversion boundaries and overflow, the Linux clock domain,
concurrent reads, session lifetime, relative-time underflow, clock failures,
and competing session starts. Simulation checks verify that elapsed host time
does not move the clock or expire a source, that backwards time is rejected,
and that frames drain through the collector using the same simulation domain.
No physical sensor is required for these tests.
