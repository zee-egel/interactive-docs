# Adding a sensor

A new sensor needs a payload type, an adapter around its driver, and one
registration in the runtime. The collector and sensor manager already handle
session metadata, buffering, memory limits, loss reports, ordering, and copying.
They require no sensor-specific changes.

Device communication, capture-time mapping, reconnects, and deciding when a
measurement is complete remain the driver's responsibility. The amount of work
there depends on the device and its available SDK.

## 1. Define the payload

Use a value type whose copy constructor makes an independent copy. A fixed-size
IMU payload could be:

```cpp
#include "sensors/typed_frame.hpp"
#include <array>

struct ImuData {
    std::array<double, 3> acceleration_m_s2;
    std::array<double, 3> angular_velocity_rad_s;

    std::size_t dynamic_storage_bytes() const noexcept { return 0; }
};

using ImuFrame = robot::sensors::TypedFrame<ImuData>;
```

`TypedFrame` supplies the immutable header, `clone()`, and common storage
accounting. Consumers access the typed measurement through `frame.payload`.

`dynamic_storage_bytes()` reports allocations owned by the payload beyond its
inline object size. A fixed-size payload returns zero. For a vector, include
`capacity() * sizeof(Element)`; include nested allocations when elements own
more memory. Include string capacities too. `LidarData` is the implemented example
with both a string and a point vector.

Raw pointers, views, and shared buffers do not become independent when their
containing struct is copied. Such payloads need explicit deep-copy behavior or
a custom `Frame` implementation. The concept checks the C++ interface; it cannot
prove ownership or correct byte accounting.

## 2. Implement the driver adapter

Derive from `robot::sensors::Sensor`. Pass its descriptor to the base constructor,
then implement these methods:

| Method | Contract |
| --- | --- |
| `start(SensorOutput output)` | Keep the bound output, attach driver callbacks, and start acquisition. |
| `stop() noexcept` | Stop acquisition, join workers, drain callbacks, then clear the output. It must also work after partial startup. |
| `status() const` | Return an ID, state, and detail snapshot while acquisition may be running. |

The base class stores the descriptor and exposes `descriptor()`. The manager
creates the `SensorOutput` for the active session. The adapter can inspect
`output.session()` when needed, but does not construct a `FrameHeader` itself.

A driver's measurement callback publishes like this:

```cpp
output.publish(sequence,
               robot::sensors::MeasurementTime{start_ns, duration_ns, closed_before_ns},
               ImuData{acceleration, angular_velocity});
```

`SensorOutput` fills sensor ID, session ID, and coordinate-frame name, constructs
the typed frame, and forwards the frame and progress together. Sequence and
timing stay explicit because only the driver knows which measurements it lost
and when they were captured. Use `output.unavailable()` when the driver loses
its stream. Continue reconnecting within the same session; a fresh valid frame
allows collection to resume from that source.

`pi/tests/sensor_extension_test.cpp` contains a complete, manually fed IMU adapter
that exercises this API. It demonstrates adding a type and publishing samples;
it is not a hardware IMU driver. The implemented [MPU IMU](imu.md) provides
a hardware example. `LidarSensor` demonstrates adaptation of a
threaded driver with real connection status and callback draining.

### Timing and sequence requirements

- Use the run's measurement-clock domain. Physical runs use Pi `CLOCK_MONOTONIC`
  nanoseconds; simulated runs use simulation time. Convert device clocks only after their
  offset and drift relative to the Pi are known. Reading the host clock after
  receipt measures receipt time, which needs to be documented for that driver.
- Use zero duration for an instantaneous sample. Keep an interval measurement
  intact and report its duration.
- Supply increasing sequence numbers within the session and preserve detected
  gaps. If device counters reset on reconnect, translate them into a continuing
  session sequence as the LiDAR service does.
- Publish each source's frames in nondecreasing start-time order.
- `closed_before_ns` promises that no subsequent frame from this source starts
  earlier. It must not advance past frames still waiting in the driver's queue.

For an instantaneous source, the current sample's timestamp is a safe progress
boundary when later samples cannot have earlier timestamps. That sample may
remain queued until progress advances. Do not add one nanosecond merely to force
immediate delivery; equal timestamps must remain possible unless the driver
can guarantee otherwise. See [sealed ranges](collector.md#sealed-ranges).

Source startup/stall deadlines are part of `SensorDescriptor`. Adjust them for
a slow sensor's normal sampling interval so healthy silence is not reported as
a stalled source. Descriptor registration currently happens before the first
session.

## 3. Register and build

Register an adapter during runtime initialization:

```cpp
auto& imu = sensors.emplace<ImuSensor>(
    robot::sensors::SensorDescriptor{"imu", "imu_link"}, driver_config);
```

The constructor arguments after the descriptor belong to that adapter. The
returned reference is optional; the manager owns the sensor. Add its `.cpp`
files to the `sensor_manager` CMake target, or link a separate driver library
when the device implementation warrants one.

The manager starts all registered sensors with the same session and stops them
before final collection. Device callbacks publish data through their output;
they do not call the processor. A processor reads the payload types it supports,
for example with `dynamic_cast<const ImuFrame*>(frame.get())`.

## Verification

The extension and manager tests run without hardware:

```sh
ctest --test-dir pi/build/release \
  -R 'sensor_extension_test|sensor_manager_test' --output-on-failure
```

For a new adapter, verify capture-time conversion, equal timestamps, sequence
gaps, reconnect behavior, and callback shutdown with a controlled device. Then
exercise the actual device through the collector. Include a payload-copy test
when it owns dynamic storage, and check its reported capacity after reserving
more elements than currently contain data.
