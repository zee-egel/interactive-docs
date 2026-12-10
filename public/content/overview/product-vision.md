# Product Vision: Christopher Columbot

A reusable robotics platform whose first application autonomously maps indoor floors.

## Product Name

The robot shall be called Christopher Columbot _(a distinguished gentleman, we promise)_.

The platform is called RoboForge, because it will be the platform where other ICT students will forge their own robots. We will do the groundwork, they will make shiny things.

## Vision Statement

Robo-Twin will become the Amsterdam University of Applied Sciences' open-source robotics platform, where students and clients collaborate to develop reliable, reusable, and innovative robotics solutions. Automated digital-twin creation will be its first practical application.

## Target Group

The primary users are future ICT student teams who will extend the robotics platform. There will be two kinds of students that may work on this project in the future:

The FIM students: They may want to expand on this system by adding an input or an output. They will not mess around with the actual robot platform, navigation, and things like that. They want the robot to drive from A to B reliably. These users require clear documentation about how data flows and how to add additional sensors, and abstractions that hide away advanced mapping or navigation complexity.

The Advanced students: They will work on adding new ways of navigating, perhaps by adding cameras to introduce to a new mapping algorithm. Perhaps reworking the way the robot drives. These users require more detailed documentation about why specific choices were made and the tests that we have run. This allows them to try new things and make the platform better without trying things that have already been done.

## Needs

- Future ICT teams need documented hardware specifications, setup instructions, and reasons for design choices so they can reproduce and extend the platform.
- They need modular components for navigation, sensing, mapping, and data processing so they can add new components and methods without rewriting the codebase.
- People planning changes to an indoor floor need a 2D layout with dimensions and an aligned 3D representation to plan work such as booth placement.
- The development team needs an indoor test space to check autonomous exploration and the alignment of the 2D and 3D outputs.

### What does Modular mean?

Modular means new people can attach new sensors, process data in new ways, and build and expand this platform easily. This means modular code, and a well defined way of communicating in processes and between different systems.

And also the physical system must be modular as well:

- An I2C bus to put sensors on.
- Defined build plates for expansion to add multiple "stories".
- A way of communicating between physical "stories" of the robot.

## Product

A modular robotics platform developed for and by ICT students. The platform provides reusable components for navigation, sensor data, mapping, and data processing. Its first practical application explores an unfamiliar floor and produces an aligned 2D LiDAR map and 3D representation from a depth camera. Photogrammetry is a stretch goal.

## Value

The platform prevents future student teams from having to repeatedly solve existing technical challenges such as SLAM and autonomous navigation. Instead, they can build on tested components and focus on new applications and improvements.

The documentation must be clear and the codebase modular so new teams can add components and processing methods without rewriting the entire codebase.

The platform can also be used for data processing, inspection, research, and the safe monitoring of environments. Privacy is taken into account throughout its development and application.

## Business Goals

- Deliver a functioning robotics platform within six months, accompanied by high-quality technical handover documentation that minimizes development time for future teams.
- Shorten the development time of new robotics applications by providing reusable components.
- Encourage collaboration between education, research, and external clients.
- Substantiate technical decisions and document them so future teams have comprehensive documentation of our decision-making process
- Demonstrate the platform's value and reliability through practical applications.
