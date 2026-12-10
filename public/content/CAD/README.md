# Mecanum assembly geometry

`Mecanum_assemblyv3.FCStd` is the latest checked-in FreeCAD assembly. Its SHA-256
is `5f501f3cb772940c9ac0e717675f8e3097df4e5743ae1546402e0667af0ae063`.
All dimensions in the FreeCAD documents are millimetres.

| Geometry | CAD X span | CAD Y span | CAD Z span |
| --- | --- | --- | --- |
| Base plate | 260 mm | 225.166605 mm | 4 mm |
| Complete assembly, without wheels | 260 mm | 254.223 mm, approximately | 67.8 mm |

The assembly envelope includes the depth-camera overhang and exposed motor
shafts. It extends from X = −85 to 175 mm, Y = −10 to approximately 244.223 mm,
and Z = 0 to 67.8 mm. These measurements come from the union of the stored
`Part::PropertyPartShape` BREP bounds in the assembly ZIP, using Open Cascade's
`BRepBndLib.AddOptimal`. The stored shapes already include their assembly
placements; applying the XML placements again would double-transform them.
The base plate's outline and 4 mm pad thickness are also directly readable in
`Mecanum_design_(simplified).FCStd`'s `Document.xml`.

For the simulator, forward follows CAD +Y. The default body box is therefore
**254.23 mm long × 260 mm wide × 67.8 mm high**, rounding its length upward to
0.01 mm. `config/robot.json` contains these dimensions in metres.
The 354 × 354 × 155 mm in the hardware requirements is a maximum allowed size,
not the size of this CAD assembly.

The simulator uses a rectangular envelope for visual and collision geometry;
it does not import the plate's six-sided outline or individual components.
`config/robot.json` supplies the measured body dimensions without
requiring user input. To test another size or motion limits, edit that startup
profile and recreate the simulator. The backend relays native geometry to the
viewer; it does not keep another set of CAD dimensions or wheel calculations.

The CAD assembly contains motors and electronics but **no wheels**. It therefore
does not define a wheel diameter, completed ground footprint or ground clearance.
The simulator's 40 mm wheel radius, derived symmetric wheel placement, ground
clearance and masses remain provisional. The height above is the assembly's
height above its base plate, not its finished floor-to-top height.

## LiDAR mounting

The assembly does define the LiDAR's mechanical placement. In `Document.xml`,
`b_Lidar_sensor__simplified__001_` has translation
`(45, 124.1303078758, 27)` mm and a +90° rotation around CAD Z. The source
`Lidar_sensor_(simplified).FCStd` places its two concentric circles at local
`(0,0)`; the scanner axis therefore passes through that assembly XY position.

The current simulator body frame is centered on the rectangular assembly envelope
(approximately CAD `(45,117.1115,33.9)` mm), with forward = CAD +Y and left = CAD −X.
The scanner axis is therefore **7.02 mm forward of the body origin**, with no
lateral offset. `config/robot.json` supplies this as `lidarPose` in metres. Both
the Gazebo sensor and RTAB-Map use that same installed transform.

The mechanical rotation aligns source +X with robot forward; using it as the
zero-bearing direction remains a sensor-frame convention. The simplified model
has no zero-bearing or optical scan-plane marker. Actual bearing alignment and
optical height still need hardware calibration. The simulator's scan height
remains an explicit approximation above the body, not a measured CAD optical
origin; the CAD mounting base is at Z = 27 mm.
