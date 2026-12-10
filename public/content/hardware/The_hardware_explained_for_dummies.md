# The hardware of the Columbot (For dummies)

_Hello! Are you interested in using the Columbot robotics platform for your cool project? Well here you will be able to find all the information regarding the hardware side! At least I hope that everything is here, it depends on how much time I spend on documentation. :P_

**For those with little time I have added a section called "just the facts". You wont find any reasoning for choices there, its just the facts!**

[TOC]

---

## Electrical diagram Columbot

![Schematic](../assets/Schematic_Columbot_2026-11-16.png)

### Parts list

Parts list use Designators as shown in current electrical diagram;

| Designator    | Name                                                               |
| ------------- | ------------------------------------------------------------------ |
| C1,C2,C3      | 100μF electrolytic Capacitor                                       |
| F1            | Internal Fuse (Value to be determined!)                            |
| U1, U2, U3    | Joy-it Stappenmotor Nema17-05GM                                    |
| U4, U5, U6    | BIGTREETECH Motordriver Stepper TMC2209                            |
| U7            | Raspberry Pi 5                                                     |
| U8            | ESP32-C3 SUPERMINI                                                 |
| U9            | Fan                                                                |
| U10           | RP LIDAR A2                                                        |
| U11           | PCA9548A HW-617 I2C Multiplexer                                    |
| U12, U13, U14 | AS5600 Magnetic Angle Sensor Encoder Module                        |
| U15           | DALY BMS Li-ion-Li-Po Protection Circuit - 3S 15A - with Balancing |
| U16           | Orbbec Astra 3D Camera                                             |
| U17           | DC-DC Buck Converter 6-14V to 5V 8A                                |
| U18           | Power Switch Single                                                |
| U19           | Ribbon Passthrough cable                                           |
| U20           | Red Power LiPo accupack 11.1 V 4500 mAh Softcase XT90              |
| U21           | INA260 Sensor                                                      |
| U22           | Emergency Power Button                                             |
| U23           | IMU                                                                |
| U25           | XT90 connector                                                     |

---

## Just the facts:

### Control

The Columbot has an onboard Raspberry pi 5 and ESP32 C3 supermini for controlling its peripherals. Here is a Control-tree of the different components;

- Raspberry pi talks to;
  - Server side
  - Lidar
  - 3D Depth camera
  - ESP32 C3 supermini talks to;
    - I2C multiplexer talks to;
      - 3 Rotation sensors
    - IMU
    - Voltage sensor (If installed)
    - 3 Motor drivers talks to;
      - 3 Stepper motors

### Movement

The Columbot uses 3 mecanum wheels to move around. The side of the Depth camera is the front. We use Joy-it Stappenmotor Nema17-05GM stepper motors for movement with a build on 1 to 5 gear reduction. This means the Columbot has pretty good torque for its size, but its speed is reduced. These stepper motors are controlled by TMC2209 Stepper motor drivers.

### Sensors

The Columbots origins come from the need of a robot platform that is capable of handling a LIDAR and a 3d Depth camera. We have a RPLIDAR A2 and a Orbbec Astra 3D Camera on board. These are used for digital twin creation. Secondairy to those we have rotation sensors on the wheels together with an IMU and voltage sensor.

### Positioning

We put a lot of time in a proper method of localization (knowing where the robot is). Basically build into the motor assemblies are rotation sensors that give us constant feedback on the rotation of each of the wheels. By keeping track of the rotation over time we are able to calculate the change in position of the Columbot. We use AS5600 Magnetic Angle Sensor Encoder Modules as our rotation sensors.

However these rotation sensors are only a part of the solution. We also added an IMU as a redundancy.

### Power

> [!WARNING]
> Batteries are dangerous. This explanation does not cover all of the many difficulties and dangers of working with them.
> **Remember Kids: If you touch a battery, you will die. No exceptions.**

There is an onboard LiPo battery for power. Its a 11.1V 4500 mAh 3S1P LiPo pack. Out of this battery pack flows a variable voltage from 12.6V when full to 11.1V when empty. We use this variable power directly on driving the motors. We also have an onboard buck converter that gives us 8 amps at 5 volt of regulated power. We use the 5V line to power a lot of the things on the robot. Here is a list;

- Raspberry Pi 5
- ESP32 C3 supermini
- RPLIDAR A2
- Orbbec Astra 3D Camera
- a small Cooling fan

Some of the smaller sensors and modules on board require 3.3 volts of power so they cant use the 5V line. Luckily for us the ESP32 C3 supermini has its own converter that creates 3.3 volts out of the 5 volts that its getting. So all of these are getting 3.3V power through the ESP32 C3 supermini;

- Rotation sensors
- Multiplexer board
- Stepper driver boards
- IMU
- voltage measurement board (May not be installed)

That means in total the Columbot has 3 power lines. Make sure not to cross them as that would be expensive.

### Safety

**If improperly handled, some systems on the Columbot can explode or catch fire. Always be mindful of potential hazards.**

LiPo batteries are difficult to work with. Here are some fun facts;

- If they are overcharged they can explode.
- If they are depleted too much they break.
- If they get to unbalanced they break.
- If they are punctured they can catch fire.
- If they are dropped they can explode.

All in all just be careful while handling them.

There is a red stop button on the Columbot that shuts of all power to all components. Only press it during emergencies as these shutdowns can cause memory corruptions for the Raspberry Pi 5. We also have a fuse for the the battery system that helps prevent short circuits. There is an Battery Management System onboard the Columbot that will shut off all power if the battery gets too low.

Charging the battery must be done with a proper active balancing LiPo battery charger. Only use these if you have been given proper instruction on how to use them.

---

## Mounting your own sensors on the platform HAT

Want to add a sensor for your own project? The proposed platform HAT is an extra deck above the LiDAR where you can attach sensors and a small controller. Think of it as a reusable workbench on top of the robot. Here, **HAT means the mechanical expansion platform**, not a Raspberry Pi board that plugs directly onto its GPIO pins.

**This platform is still a design proposal.** The final plate dimensions, allowed weight, available accessory power, and connector layout still need to be measured and tested. The details below explain the intended approach; check the [platform research](platforn/research.md) and the actual fitted hardware before building your attachment.

### How does the platform attach to the robot?

Three thin supports use the existing slots in the robot's top plate, so the plan does not require drilling new chassis holes. The deck is intended to sit approximately **30 mm above the top of the LiDAR**; the final clearance still needs confirmation. The supports must be secured with screws or clamps, rather than simply pushed into the slots.

The LiDAR needs to see around the robot. Keep brackets and cables out of its scanning area and rotating parts. The thin supports will still block a small part of its view, which needs testing with the finished assembly.

### How do I mount my sensor?

The proposed deck has a **10 × 10 mm grid of holes**, with nominal **3.2 mm holes for M3 bolts**. That means neighbouring hole centres are 10 mm apart. Your sensor probably has different hole spacing, so use a small **adapter plate or printed holder** between the sensor and the deck.

1. **Choose the exact board.** Two boards using the same sensor chip can have different sizes, mounting holes, and plugs. Match your adapter to the board you actually have.
2. **Choose a useful position.** Keep heavier parts near the three platform supports. Leave the depth camera's view, cooling airflow, buttons, and connectors accessible.
3. **Fit the sensor to its adapter.** Use insulating standoffs (small spacers) to keep the circuit board off the aluminium. Choose screws that fit the board's own holes and do not touch components. Do not force M3 bolts through smaller sensor holes.
4. **Bolt the adapter to the grid.** Use at least two separated fasteners so it cannot swivel. For example, an adapter with attachment holes 20 mm apart can use every second grid hole. The sensor-side holes keep their exact spacing; do not round them to match the grid.
5. **Fit the cables too.** Leave room to insert and remove the whole plug and bend its cable. Secure the cable near the adapter so a tug does not pull on the sensor socket. Route it along an existing support, without loose loops near the LiDAR.
6. **Record the position.** Note the grid holes used, the sensor's height and facing direction, board revision, and cable port. This helps you put it back in the same place and relate its measurements to the robot.

Before making a final adapter, try a full-size paper layout with the real board and plugged-in cables. Do not let screws, brackets, or accessories hang down into the LiDAR's clearance space.

### Which way should the sensors face?

The first layout proposes these specific boards and placements. They are support targets, not a list of already installed accessories.

| Sensor                                                       | Suggested placement                                                                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Adafruit SCD41, product 5190: CO₂, temperature, and humidity | Near a ventilated outer edge, away from Raspberry Pi heat and fan exhaust.                                                                  |
| Adafruit VEML7700 STEMMA QT, product 4162: light             | Facing upward, without a board or cable shading it.                                                                                         |
| Two Adafruit VL53L1X, product 3967: distance                 | On edge adapters facing the area you want to measure, with a clear view. These experimental sensors are not validated collision protection. |

Other sensors can use their own adapters. Check their viewing area, airflow, weight, and electrical requirements before mounting them.

### How do I connect it?

The usual route is **sensor → separate accessory controller → USB → Raspberry Pi**. The proposed controller bay accepts either a separate ESP32-C3 SuperMini matching the stocked board or an Arduino Uno R3 with its own adapter. The robot's existing drivetrain ESP32 stays responsible for driving and local safety; do not use its encoder multiplexer or 3.3 V output for your experiment.

For the selected sensors, the proposal uses **4-pin JST-SH Qwiic/STEMMA QT-compatible cables**, carrying ground, 3.3 V power, and two I²C data lines. I²C lets several sensors share a connection, provided their addresses do not clash. Both distance sensors start with the same address, so each needs a different channel on a **separate accessory I²C multiplexer**. This acts like a selector that lets the controller talk to one of them at a time.

The accessory sensor bus uses **3.3 V power and signal levels**. An Uno R3 uses 5 V signals, so its I²C connection needs a suitable level shifter before reaching that bus. A matching plug alone does not prove voltage compatibility. Switch off power before changing wiring, and check the final connector labels and pinout first.

The robot's 5 V / 8 A converter already powers other equipment; 8 A is not a spare accessory allowance. Verify the extra power demand, including startup peaks, before connecting a new load. Do not connect the battery-side rail to the sensor ports, and do not power a controller through USB and an external supply together unless its power arrangement supports that.

Direct connection to the Pi may be enough for a simple compatible sensor, but its available pins and existing I²C wiring must first be verified. The research records a disagreement between the schematic and IMU documentation, so neither pin pair should be treated as free by assumption.

### Getting your first readings

Start with the robot stationary. Check that the mounting is secure, the cables cannot move into the LiDAR, and the controller can read the sensor reliably. Compare LiDAR scans before and after fitting the accessory to see what it blocks. Driving checks come after the robot's drivetrain and stop behaviour have been verified and the proposed payload has been assessed.

Mounting and plugging in a sensor does not automatically add its readings to the robot software. Follow the [sensor-extension guide](../pi/adding-sensors.md) for that part. Environmental readings also need timestamps and time to settle before you associate them with a place on the map.

## Hardware requirements

To be able to do a proper parts pro-con analysis, we will set structured hardware requirements that need to be met. I have categorized the requirements within subsections that are shown below. Requirements that are taken directly from our client (Mats Otten) are highlighted in within a note.

### Sizing

Determining the rough sizing of the robot platform we asked our client, Mats Otten what his requirements are. From this meeting we conferred the following wishes regarding sizing.

> [!NOTE]
> Our client considers the predecessor robot platform _KOBUKI Robot_ to be too large and bulky. He wishes for an as small and low profile robot platform as possible. It should be easy to handle and not too heavy.

Schematics of robot platform _KOBUKI Robot_.

![Kobuki top view](../assets/kobuki_top_view1.png) ![Kobuki side view](../assets/kobuki_side_view1.png)

To follow our clients wishes it means that we should set a maximum length, width, height constraint of 354mm × 354mm × 155mm. I would say this is a outer limit and that we should try to achieve a smaller size.
In the following sections, various components and there footprints are discussed. The minimum sizing will take all of these components into account.

---

### Locomotion

Robotic platforms have different options when it comes to movement. Due to the nature of our robots function and previously mentioned sizing constraints however, we are a little bit more limited. Standard and commonly used types of robotic locomotion _(Jahn et al., 2020, p. 7)_ include:

- Wheeled Mobile Robots
- Tracked Mobile Robots
- Biomimetic Mobile Robots
- Arial Mobile Robots
- Underwater Mobile Robots

As our objective is not underwater we can scratch that one off the list. Also because of the vibration sensitive nature of our sensor suite I feel that an arial design is out of the question too. Of the remaining locomotion types I have added a sub-categorization with common implementations:

- Wheeled Mobile Robots
  - Differential drive; Using independently driven left/right wheels.
  - Ackermann steering; Using car like steering.
  - Omnidirectional drive; Using omni wheels with perpendicular rollers.
  - Mecanum drive; Using a variant of omni wheels with angled rollers. (MiRobot, n.d.)
  - Skid drive; Using independently driven left/right wheels. (Rabiee & Biswas, 2019)
  - Tricycle drive; Using one steerable wheel and two supports.
  - Caster-based drive; Using powered wheels and passive casters.
- Tracked Mobile Robots
  - Dual-track drive; Using one track on each side with differential steering.
  - Track-wheel hybrid drive; Using one track on each side with deployable wheels.
  - Articulated track drive; Using multiple track pairs on independent articulated sections.
- Biomimetic Mobile Robots
  - Single legged drive; Using hopping (pogo) movement.
  - Bipedal drive; Using two legged movement.
  - Multipedal drive; Using more then two legged movement.

![Mecanum wheel](../assets/mecanum_wheel1.jpg){height="200"} ![Omni wheel](../assets/omni_wheel1.jpg){height="200"}

These examples show the difference between Mecanum wheels (left) and Omni wheels (right). Both have the benefit of off-axis movement passthrough. However while Omni wheels have perpendicular passthrough offsets, Mecanum wheels have a 45 degree passthrough offset.

I took the liberty to review all of these locomotion options and have created a comprehensive table that shows all the relevant pros and cons per implementation.

#### Wheeled Mobile Robots Attribute Analysis

| Implementation type     | Material Complexity                                                           | Mechanical complexity                                                                    | Accurate odometry                                          | Stability                                              | Sizing percentage                                  | Locomotion ability                                      | Time-cost consideration                                                 | Recommendation                           |
| ----------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------- |
| _Differential drive_    | 2 Driving-motors, 2 metal Differentials, 4 rubber wheels                      | High mechanical complexity due to the needed gearing.                                    | Well-suited due to kinematically locked nature.            | Good stability due to constant contact nature.         | Large sizing percentage needed due to complexity.  | No turning radius, one dimensional drive.               | Long implementation time and expensive specialized components           | **Immediate dismissal**                  |
| _Ackermann steering_    | 1 Driving-motor, 1 steering-motor, 1 metal steering column, 3/4 rubber wheels | Medium mechanical complexity due to the needed pivot points.                             | Well-suited due to kinematically locked nature.            | Good stability due to constant contact nature.         | Medium sizing percentage needed due to complexity. | Relatively large turning radius, one dimensional drive. | Medium implementation time and somewhat specialized gearing needed.     | **Possible**                             |
| _Omnidirectional drive_ | 3/4 Driving-motors, 3/4 Omni-wheels                                           | Low mechanical complexity due to the direct drive nature.                                | Well-suited due to kinematically locked nature.            | Medium stability due to imperfect wheel shape.         | Low sizing percentage needed due to complexity.    | No turning radius, holonomic drive.                     | Low to medium implementation time and somewhat expensive wheels needed. | **Possible but needs stability testing** |
| _Mecanum drive_         | 3/4 Driving-motors, 3/4 mecanum-wheels                                        | Low mechanical complexity due to the direct drive nature.                                | Well-suited due to kinematically locked nature.            | Relatively high stability due to improved wheel shape. | Low sizing percentage needed due to complexity.    | No turning radius, holonomic drive.                     | Low to medium implementation time and somewhat expensive wheels needed. | **Possible but needs stability testing** |
| _Skid drive_            | 2 Driving-motors, 2 connection linkages/gearing, 4 rubber wheels              | Relatively low mechanical complexity due to only needing to connect two pairs of wheels. | Unsuited due to required sideslip. (Rabiee & Biswas, 2019) | Good stability due to constant contact nature.         | Medium sizing percentage needed due to complexity. | No turning radius, one dimensional drive.               | Low to medium implementation time and no specialized components.        | **Immediate dismissal**                  |
| _Tricycle drive_        | 1 Driving-motor, 1 steering-motor, 3 rubber wheels                            | Medium mechanical complexity due to needing a simultaneous driving and steering wheel.   | Well-suited due to kinematically locked nature.            | Good stability due to constant contact nature.         | Medium sizing percentage needed due to complexity. | No turning radius, one dimensional drive.               | Medium implementation time and no specialized components.               | **Possible**                             |
| _Caster-based drive_    | 2 Driving-motor, 2 rubber wheels, 2 casters                                   | Low mechanical complexity due to the direct drive nature.                                | Well-suited due to kinematically locked nature.            | Medium stability due to possible caster inefficiency.  | Low sizing percentage needed due to complexity.    | No turning radius, one dimensional drive.               | Low implementation time and no specialized components.                  | **Possible**                             |

#### Tracked Mobile Robots Attribute Analysis

| Implementation type        | Material Complexity                                                                         | Mechanical complexity                                                                   | Well-suited for accurate odometry               | Stability                                      | Sizing percentage                                     | Locomotion ability                                      | Time-cost consideration                                    | Recommendation                               |
| -------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------- |
| _Dual-track drive_         | 2 Driving-motors, 2 tracks                                                                  | Low mechanical complexity due to the direct drive nature.                               | Unsuited due to required sideslip.              | Good stability due to constant contact nature. | Low sizing percentage needed due to complexity.       | No turning radius, one dimensional drive.               | Medium implementation time and perhaps machined tracks.    | **Immediate dismissal**                      |
| _Track-wheel hybrid drive_ | 2/4 Driving-motors, 1/2 deployment-motors, 4 deployment anchors, 2 tracks, 4 rubber wheels. | unnecessarily high mechanical complexity due to separate driving and rotation sections. | Well-suited due to kinematically locked nature. | Good stability due to constant contact nature  | Very high sizing percentage needed due to complexity. | No turning radius, one dimensional drive.               | Very high implementation time and high quantity of motors. | **Technically possible but not recommended** |
| _Articulated track drive_  | 2 Driving-motors, 1 steering-motor,                                                         | Medium mechanical complexity due to articulated nature and quadruple tracks.            | Unsuited due to required sideslip.              | Good stability due to constant contact nature. | High sizing percentage needed due to complexity.      | Relatively large turning radius, one dimensional drive. | Medium implementation time and no specialized components.  | **Immediate dismissal**                      |

#### Biomimetic Mobile Robots Attribute Analysis

Unfortunately all variants of biomimetic mobile robots suffer from the same problems. They are unsuitable for accurate odometry as they have no constant ground contact. Their mechanical complexity, stability and sizing percentage are also to high. I would only start recommending this locomotion method if we had run out of other options, for instance in the case that our client wishes for extreme off-terrain capabilities.

#### Chosen Locomotion Methods

**I have decided to pursue two different locomotion methods during testing; Ackermann steering and Mecanum drive.**

##### Ackermann Steering Method

I chose to pursue Ackermann steering because it has little downsides in our use case. Importantly it has a kinematically locked nature so proper odometry data is possible. It also has a low material complexity as we just need a single driving-motor and servo steering-motor. The largest downside is that some implementations can have relatively large turning radiuses, so if our driving zone is cramped, we will have a hard time maneuvering.

![Ackermann steering layout](../assets/Ackermann_steering_design.png){height="200"}

##### Mecanum Drive Method

I chose to pursue Mecanum drive because it gets rid of this maneuvering issue with the Ackermann steering method. Importantly it also has a kinematically locked nature for proper odometry data. It does have a higher material complexity compared to the Ackermann steering method, but this is balanced by its very low mechanical complexity of a direct motor to wheel configuration. The biggest potential problem with this approach is the stability issue. Because of the nature of omni wheel types a perfect wheel shape is difficult to achieve. Mecanum wheels do however have an improved wheel design compared to standard omni wheels. With their diagonal subsections instead of tangential design, a larger continuos contact area is achieved. The kinematics are a bit different though, but I foresee no issues with that.

![Mecanum drive layout](../assets/Mecanum_drive_design.png){height="200"}

#### Locomotion Field Research Test

Do to the possibility of a stability issue with the Mecanum drive method, we will do a stability test of these wheels. This test will consist of making a simple test base with a Mecanum wheel. We will run this wheel in all direction during a variety of speeds. With an accelerometer we will be able to measure the vibrations in the wheel. The size of this vibration will determine if we will go forward with the Mecanum drive method or if we will fall back to the Ackermann steering method.

**Check the documentation for a markdown file containing this research.**

#### Motor Types

| Motor type         | Motion type                      | Typical control           |
| ------------------ | -------------------------------- | ------------------------- |
| Brushed DC motor   | Continuous rotation              | Voltage modulation or PWM |
| Brushless DC motor | Continuous rotation              | ESC                       |
| Servo motor        | 180 degree Angular position      | PWM or servo protocol     |
| Stepper motor      | Continuous angular step position | Pulse control             |

As stepper motors generally have fine control and high torque, I will use them for as primary driving-motors in the design. For the Ackermann steering method, I also plan to use a single Servo motor as primary steering-motor.

---

### Processing Power

As shown in the Preliminary Hardware Analysis, within the Power/data distribution framework mockup I showed the possibility of dividing the processing onboard the robot platform into a higher and lower level section. My reasoning was to offload the realtime motor control and sensor readouts needed from the SLAM computer. As the higher section only needs the position solution, the odometry can be precalculated of the realtime readings by the lower level.

#### Separation Of Processing Power

```mermaid
flowchart LR

  high[Higher level processing]
  low[Lower level processing]
  sensor[Rotary sensor suite]
  driver[Motor drivers]
  motor[Locomotion motors]

  low --> |Precalculated position solution| high
  high --> |Abstracted movement commands| low
  low --> |Exact movement commands| driver
  driver --> motor
  sensor --> |Exact sensor readings| low

```

> [!NOTE]
> Our client has provided us with a Raspberry Pi 5 for use within the robot platform. Because of its approachable design we will use this as the Higher level processing hardware. For the Lower level processing, an ESP32-C3 module will be used. We already have a large number of these modules in stock, making them a practical choice for this application and allowing us to utilize existing hardware rather than introducing another microcontroller platform.

#### Exact Sensor Readings

The ESP32-C3 is sufficiently powerful for the required lower-level tasks. Its primary responsibilities will be reading the three rotary sensors, maintaining their position counts, calculating the required odometry solution, and periodically transmitting this compact position data to the Raspberry Pi 5. These tasks are comparatively lightweight and can be performed independently of the computationally intensive SLAM, LiDAR, and depth-camera processing running on the Raspberry Pi.

For example, assuming an encoder produces 1000 pulses per revolution and the motor reaches a maximum speed of 300 RPM, the maximum pulse rate per encoder would be:

$$
1000 \times \frac{300}{60} = 5000\ \text{pulses/s}
$$

For three encoders (for the mecanum drive method) this results in:

$$
3 \times 5000 = 15,000\ \text{pulses/s}
$$

This corresponds to only 15 kHz of total encoder activity, which is well within the processing capabilities of the 160 MHz ESP32-C3. Even allowing substantial processing overhead for counting, calculating odometry, and communicating the resulting position solution, there is significant processing capacity remaining.

The ESP32-C3 therefore acts as a dedicated realtime interface between the locomotion hardware and the Raspberry Pi 5. Rather than continuously transferring raw encoder readings and requiring the Raspberry Pi to process them, the ESP32-C3 can convert the readings into a compact position/odometry packet and send only the information required by the higher-level system. This reduces the amount of low-level processing required by the Raspberry Pi and provides a more deterministic interface for the motor-control and odometry systems.
Motor control

#### Exact Movement Commands

The same separation can be applied to the motor control itself. The Raspberry Pi should only need to send abstracted movement commands to the ESP32-C3, such as target velocity or wheel speed. The ESP32-C3 can then generate the required step pulses for the motor-driver boards in realtime. This prevents the Raspberry Pi from having to generate individual motor-control pulses while simultaneously performing SLAM and sensor processing.

Assuming the same 1000 pulses per revolution and a maximum motor speed of 300 RPM, each motor would require:

$$
1000 \times \frac{300}{60} = 5000\ \text{steps/s}
$$

The time between consecutive step pulses is therefore:

$$
\frac{1}{5000} = 0.0002\ \text{s} = 200\ \mu\text{s}
$$

With three motors operating simultaneously, the ESP32-C3 would therefore need to generate 15,000 step events per second, or one event approximately every 66.7 $\mu$s across the combined system. This is comfortably within the timing capabilities of a 160 MHz microcontroller, particularly when hardware timers and interrupts are used for pulse generation.

Consequently, the ESP32-C3 can handle both the encoder acquisition and the generation of realtime motor-control signals, while the Raspberry Pi 5 remains responsible for higher-level tasks such as SLAM, LiDAR processing, depth-camera processing, and motion planning. The motor drivers remain responsible for supplying the required electrical power to the motors; the ESP32-C3 only provides their control signals.

The ESP32-C3 therefore acts as a dedicated realtime interface between the locomotion hardware and the Raspberry Pi 5. Rather than continuously transferring raw encoder readings and requiring the Raspberry Pi to process them, the ESP32-C3 can convert the readings into a compact position/odometry packet and send only the information required by the higher-level system. Similarly, the Raspberry Pi can send high-level movement commands, leaving the ESP32-C3 to handle the precise timing required by the motor drivers. This reduces the amount of low-level processing required by the Raspberry Pi and provides a more deterministic interface for the motor-control and odometry systems.

#### Space Consideration

![Raspberry Pi connections](../assets/rpi_diagram.jpg){height="300"} ![ESP32-C3 SuperMini dimensions](../assets/ESP32-C3-SuperMini-Size.webp){height="300"}

We need to take account of needed space for both off the processors, which is roughly;

- Raspberry Pi 5: **85 mm width × 17mm height × 56 mm depth**
- Lower level processor: **18 mm width × 4 mm height × 25 mm depth**

### Sensor Suite

A few sensors were preselected for the eventual function of the robot platform. Mainly the LIDAR and Depth camera.

- RPLIDAR A2
- Orbbec Astra 3D Camera

> [!NOTE]
> Our client wishes us to use a preselected LIDAR and Depth camera mainly because sourcing a specific version of these items can be expensive and we have these already in our parts backlog. Of course if we are able to provide sufficient reasoning this choice is negotiable.

For proper functioning of the robots odometry positioning system we need to add a form of rotation sensor on the robots wheels. Common variants of rotation sensors include: (Encoder Products Company, n.d.)

- Incremental quadrature encoders
- Magnetic absolute encoders
- Optical incremental encoder
- Hall-effect encoder

| Sensor type                       | Measurement type                         | Method       |
| --------------------------------- | ---------------------------------------- | ------------ |
| _Incremental quadrature encoders_ | Relative position and absolute direction | Infrared/LDR |
| _Magnetic absolure encoders_      | Absolute position and absolute direction | Magnetic     |
| _Optical incremental encoder_     | Relative position and no direction       | Infrared/LDR |
| _Hall-effect encoder_             | Relative position and absolute direction | Magnetic     |

Incremental quadrature encoders seem like the correct choice for our robot platform as we do not need absolute positioning but we do need absolute direction measurements. They are a very common type of encoder and many cheap variants of it exist. Hall-effect encoders are generally more expensive in comparison.

#### Space Consideration

![RPLIDAR A2 dimensions](../assets/RPLIDAR_A2_diagram.jpg){height="400"} ![Orbbec Astra camera dimensions](../assets/Orbbec_Astra_3D_Camera_diagram.jpg){height="300"}

We need to take account of needed space for both off these sensors, which is roughly;

- RPLIDAR A2: **76 mm diameter × 41 mm height**
- Orbbec Astra 3D Camera: **165 mm width × 48 mm height × 40 mm depth**

## References

> Jahn, U., Heß, D., Stampa, M., Sutorma, A., Röhrig, C., Schulz, P., & Wolff, C. (2020). A Taxonomy for Mobile Robots: Types, Applications, Capabilities, Implementations, Requirements, and Challenges. Robotics, 9(4), 109. https://doi.org/10.3390/robotics9040109

> MiRobot. (n.d.). Lesson 4: Locomotion systems. https://www.mirobot.ai/ieee-beginner/chapter1/lesson4

> Rabiee, S., & Biswas, J. (2019). A friction-based kinematic model for skid-steer wheeled mobile robots. In 2019 IEEE International Conference on Robotics and Automation (ICRA). https://amrl.cs.utexas.edu/papers/icra2019_skid_steer_kinematics.pdf

> Encoder Products Company. (n.d.). Basics of how an encoder works [White paper]. https://www.encoder.com/hubfs/white-papers/WP-2011_Basics/wp2011-basics-how-an-encoder-works.pdf
