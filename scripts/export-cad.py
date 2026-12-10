"""Read saved FreeCAD BREP, never recompute links or reapply XML placements."""

import argparse
import hashlib
import io
import json
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import numpy as np
import trimesh
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox, BRepPrimAPI_MakePrism
from OCP.BRepTools import BRepTools, BRepTools_WireExplorer
from OCP.Bnd import Bnd_Box
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED, TopAbs_SOLID, TopAbs_WIRE
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS, TopoDS_Shape
from OCP.gp import gp_Dir, gp_Pln, gp_Pnt, gp_Vec
from OCP.IFSelect import IFSelect_RetDone
from OCP.Quantity import Quantity_ColorRGBA, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorSurf, XCAFDoc_ColorGen

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--source", type=Path, default=ROOT.parent / "h-robo-twin-rsl")
parser.add_argument("--steps", type=Path, default=ROOT / "cad-sources")
args = parser.parse_args()
CAD = args.source / "docs/CAD"
OUT = ROOT / "public/models"
OUT.mkdir(parents=True, exist_ok=True)
report = {"units": "metres", "axis": "CAD (x,y,z) → browser (x,z,-y)", "files": []}


def shape_from(z, name):
    shape = TopoDS_Shape()
    BRepTools.Read_s(shape, io.BytesIO(z.read(name)), BRep_Builder())
    return shape


def bounds(shape):
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box)
    return list(box.Get())


def explore(shape, kind):
    ex = TopExp_Explorer(shape, kind)
    while ex.More():
        yield ex.Current()
        ex.Next()


def browser(points):
    return (np.asarray(points) - [0, 91.339, 0])[..., [0, 2, 1]] * [0.001, 0.001, -0.001]


def mesh(shape, rotation=None, translation=None, angular_tolerance=0.18):
    BRepMesh_IncrementalMesh(shape, 0.18, False, angular_tolerance, True).Perform()
    vertices, faces = [], []
    for item in explore(shape, TopAbs_FACE):
        face = TopoDS.Face_s(item)
        location = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face, location)
        if tri is None:
            continue
        offset = len(vertices)
        for i in range(1, tri.NbNodes() + 1):
            p = tri.Node(i).Transformed(location.Transformation())
            vertices.append([p.X(), p.Y(), p.Z()])
        for i in range(1, tri.NbTriangles() + 1):
            ids = list(tri.Triangle(i).Get())
            if face.Orientation() == TopAbs_REVERSED:
                ids.reverse()
            faces.append([offset + k - 1 for k in ids])
    if not faces:
        return None
    vertices = np.asarray(vertices)
    if rotation is not None:
        vertices = np.einsum("ij,kj->ik", vertices, rotation) + translation
    vertices = browser(vertices)
    faces = np.asarray(faces)
    triangles = vertices[faces]
    normals = np.cross(
        triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0]
    )
    vertex_normals = np.zeros_like(vertices)
    for column in range(3):
        np.add.at(vertex_normals, faces[:, column], normals)
    lengths = np.linalg.norm(vertex_normals, axis=1)
    vertex_normals /= np.maximum(lengths[:, None], 1e-15)
    return trimesh.Trimesh(
        vertices=vertices, faces=faces, vertex_normals=vertex_normals, process=False
    )


def save_scene(scene, filename):
    data = scene.export(file_type="glb", include_normals=True)
    (OUT / filename).write_bytes(data)
    return len(data)


def load_step(filename, min_detail=0):
    path = args.steps / filename
    reader = STEPCAFControl_Reader()
    if reader.ReadFile(str(path)) != IFSelect_RetDone:
        raise ValueError(f"Unable to read {path}")
    doc = TDocStd_Document(TCollection_ExtendedString("component"))
    if not reader.Transfer(doc):
        raise ValueError(f"Unable to transfer {path}")
    shapes = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    colors = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())

    def visit(label, parent, inherited):
        definition = TDF_Label()
        if not shapes.GetReferredShape_s(label, definition):
            definition = label
        location = parent.Multiplied(shapes.GetLocation_s(label))
        color = Quantity_ColorRGBA()
        if any(colors.GetColor_s(item, kind, color)
               for item in (label, definition) for kind in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen)):
            rgb = color.GetRGB()
            inherited = [*rgb.Values(Quantity_TOC_sRGB), 1]
        children = TDF_LabelSequence()
        if shapes.GetComponents_s(definition, children):
            for i in range(1, children.Length() + 1):
                yield from visit(children.Value(i), location, inherited)
        else:
            shape = shapes.GetShape_s(definition).Moved(location)
            if shape.IsNull():
                return
            bb = np.array(bounds(shape))
            if np.max(bb[3:] - bb[:3]) >= min_detail:
                yield shape, np.round(np.array(inherited) * 255).astype(np.uint8)

    roots = TDF_LabelSequence()
    shapes.GetFreeShapes(roots)
    parts = [part for i in range(1, roots.Length() + 1)
             for part in visit(roots.Value(i), TopLoc_Location(), [0.35, 0.36, 0.38, 1])]
    if not parts:
        raise ValueError(f"No usable geometry in {path}")
    # Keep the document alive while Python holds shapes from the XCAF tree.
    return doc, parts


V2 = CAD / "ColumBotv2"
LASER = V2 / "LazerCut_all.FCStd"
CENTER = np.array([0, 91.339, 0])
scene = trimesh.Scene()
anchors = {}
wheel_mounts = []


def rz(degrees):
    a = np.deg2rad(degrees)
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def save_part(name, key, source, geometry, fit):
    if geometry is None or not np.isfinite(geometry.vertices).all() or np.max(np.abs(geometry.vertices)) > 0.4:
        raise ValueError(f"{name}: unrecoverable mesh")
    scene.add_geometry(geometry, node_name=name, geom_name=name, metadata={"partId": key})
    report["files"].append({
        "file": str(source.relative_to(args.source)) if source.is_relative_to(args.source) else source.name,
        "node": name,
        "partId": key,
        "fit": fit,
        "renderBoundsM": geometry.bounds.tolist(),
        "triangles": len(geometry.faces),
    })


def body(source, name="Body"):
    with zipfile.ZipFile(source) as z:
        return shape_from(z, f"{name}.Shape.brp")


def fitted(name, key, source, translation=(0, 0, 0), rotation=None, fit="", obj="Body"):
    rotation = np.eye(3) if rotation is None else rotation
    save_part(name, key, source, mesh(body(source, obj), rotation, translation), fit)


def oriented_wire(wire, counterclockwise):
    wire = TopoDS.Wire_s(wire)
    walk = BRepTools_WireExplorer(wire)
    points = []
    while walk.More():
        edge = walk.Current()
        curve = BRepAdaptor_Curve(edge)
        start, end = curve.FirstParameter(), curve.LastParameter()
        if edge.Orientation() == TopAbs_REVERSED:
            start, end = end, start
        for parameter in np.linspace(start, end, 16, endpoint=False):
            point = curve.Value(float(parameter))
            points.append((point.X(), point.Y()))
        walk.Next()
    xy = np.asarray(points)
    following = np.roll(xy, -1, axis=0)
    area = np.sum(xy[:, 0] * following[:, 1] - xy[:, 1] * following[:, 0])
    return TopoDS.Wire_s(wire.Reversed()) if (area > 0) != counterclockwise else wire


def sketch_plate(z, names):
    wires = [wire for name in names for wire in explore(shape_from(z, f"{name}.Shape.brp"), TopAbs_WIRE)]
    wires.sort(key=lambda wire: np.prod(np.subtract(bounds(wire)[3:5], bounds(wire)[:2])), reverse=True)
    plane = gp_Pln(gp_Pnt(0, 0, bounds(wires[0])[2]), gp_Dir(0, 0, 1))
    maker = BRepBuilderAPI_MakeFace(plane, oriented_wire(wires[0], True), True)
    for wire in wires[1:]:
        maker.Add(oriented_wire(wire, False))
    face = maker.Face()
    if not BRepCheck_Analyzer(face).IsValid():
        raise ValueError(f"{names}: invalid laser profile {list(BRepCheck_Analyzer(face).Result(face).Status())}")
    return BRepPrimAPI_MakePrism(face, gp_Vec(0, 0, -3)).Shape()


with zipfile.ZipFile(LASER) as z:
    (OUT / "columbot-v2-cad.png").write_bytes(z.read("thumbnails/Thumbnail.png"))
    for name, key, sketch in [
        ("v2-lower-deck", "chassis", ("Sketch004",)),
        ("v2-mid-deck", "mid-deck", ("Sketch003",)),
        ("v2-top-deck", "platform", ("Sketch002", "Sketch006")),
    ]:
        save_part(name, key, LASER, mesh(sketch_plate(z, sketch), angular_tolerance=0.35), "Saved sketch XY and Z; 3 mm study thickness below the sketch plane")

for filename, key, dz in [
    ("SideFrontv1", "shell", 20),
    ("SideLeftv1", "shell", -10),
    ("SideRightv1", "shell", -10),
    ("CameraHolderv1", "chassis", 20),
    ("BatteryHolderv1", "battery", 0),
    ("FanHolderv1", "fan", 20),
]:
    fitted(filename, key, V2 / f"{filename}.FCStd", (0, 0, dz), fit="Saved XY, registered to the lower deck screw pattern")

for i, (x, y, angle) in enumerate((
    (-117.43, 159.14, -30), (117.43, 159.14, -150), (0, -44.25, 90)
)):
    fitted(f"deck-support-{i}", "mid-deck", V2 / "MidToTopSupportv2.FCStd",
           (x, y, 97), rz(angle) @ np.diag([1, -1, -1]),
           "Top screw pair located from TOP1; upper/lower hand and height inferred")

fitted("astra-housing", "camera", V2 / "SideFrontv1.FCStd", (0, 0, 20),
       fit="Camera reference solid in the matching front panel file", obj="Body001")
battery_rotation = np.array([[-0.5135, 0, 0.8581], [0.8581, 0, 0.5135], [0, 1, 0]])
fitted("red-power-pack", "battery", V2 / "battery_dummy.FCStd", (-67.736, -27.275, 25),
       battery_rotation, "135 mm pack stands on its 23 mm side in Sketch001")
cover_rotation = rz(30.9)
fitted("battery-cover", "shell", V2 / "BatteryCoverv1.FCStd",
       CENTER + [0, 0, 30] - cover_rotation @ [114.09, 80.43, 0], cover_rotation,
       "Shell-radius registration to the battery side; installed angle estimated")

def placed_step(name, key, filename, parts, rotation, origin, fit):
    meshes = []
    for shape, color in parts:
        geometry = mesh(shape, rotation, origin, angular_tolerance=0.35)
        if geometry is None:
            continue
        geometry.visual.vertex_colors = np.tile(color, (len(geometry.vertices), 1))
        meshes.append(geometry)
    save_part(name, key, args.steps / filename, trimesh.util.concatenate(meshes), fit)


def vendor(filename, min_detail=0):
    return load_step(filename, min_detail)


motor_file = "JOY-IT_NEMA17-05GM.step"
motor_doc, motor_parts = vendor(motor_file)
for i, angle in enumerate([120, 240, 0]):
    turn = rz(angle)
    pivot = CENTER + turn @ (np.array([0, 25.4, 50.15]) - CENTER)
    bottom = V2 / "MotorHolderBottomv1.FCStd"
    top = V2 / "MotorHolderTopv1.FCStd"
    fitted(f"motor-lower-{i}", "drivetrain", bottom, pivot, turn,
           "Registered from lower-deck M3 pattern")
    fitted(f"motor-upper-{i}", "drivetrain", top, pivot, turn @ np.diag([-1, 1, -1]),
           "Mirrored about the motor axis and registered to the matching MID pattern")
    # Keep the six-pin connector on the side, clear of the middle plate.
    motor_rotation = turn @ np.array([[0, -1, 0], [0, 0, -1], [1, 0, 0]])
    motor_origin = pivot + turn @ [0, -22.4, 0]
    fitted(f"encoder-holder-{i}", "encoders", V2 / "EncoderHolderv2.FCStd",
           motor_origin + turn @ [0, -7, 0], turn,
           "Concentric with the V2 motor and wheel; axial spacing is estimated")
    placed_step(f"joy-it-motor-{i}", "drivetrain", motor_file, motor_parts, motor_rotation,
                motor_origin, "Gear face seated against the holder pilot shoulder")
    wheel = CENTER + turn @ (np.array([0, -23.7, pivot[2]]) - CENTER)
    wheel_mounts.append({"shaft": browser(wheel).round(8).tolist(), "angle": np.deg2rad(angle + 270) % (2 * np.pi)})
    anchors[f"motor{[2, 1, 0][i]}"] = [(motor_rotation @ [pin, -27.65, -59.2] + motor_origin).round(3).tolist() for pin in (-5, 1, -1, 5)]

pi_file = "rpi-5b_no_graphics.step"
pi_doc, pi_parts = vendor(pi_file, 1.2)
pi_rotation = rz(-30)
pi_origin = np.array([-125.36, 56.887, 22.45])
placed_step("raspberry-pi-5", "pi", pi_file, pi_parts, pi_rotation, pi_origin,
            "The 58 × 49 mm BOTTOM mounting pattern and Sketch001 envelope place the PCB; USB clocking inferred from the access opening")
anchors["piUsb"] = (pi_rotation @ [87.78, 47, 12.75] + pi_origin).round(3).tolist()
anchors["piUsbOut"] = (pi_rotation @ [99.78, 47, 12.75] + pi_origin).round(3).tolist()
anchors["piUart"] = [(pi_rotation @ [x, 53.77, 10.1] + pi_origin).round(3).tolist() for x in (16.12, 18.66)]
anchors["piLidar"] = [
    (pi_rotation @ [8.5 + column * 2.54, y, 10.1] + pi_origin).round(3).tolist()
    for column, y in ((3, 51.23), (14, 51.23), (5, 53.77))
]


board_rotation = rz(-60)
board_origin = np.array([65.17, 27.524, 21])
fitted("electronics-carrier", "drivers", V2 / "BoardHolderv2.FCStd", board_origin, board_rotation,
       "Three matching BOTTOM screw centres locate the carrier")
carrier = BRepPrimAPI_MakeBox(gp_Pnt(-64, -4, 6), 66, 75, 1.6).Shape()
save_part("carrier-board", "drivers", V2 / "BoardHolderv2.FCStd",
          mesh(carrier, board_rotation, board_origin), "Board volume estimated from the carrier")
driver_file = "TMC2209-v1.3.step"
driver_doc, driver_parts = vendor(driver_file)
for i, x in enumerate((-57, -36, -15)):
    driver_origin = board_origin + board_rotation @ [x, 9, 18]
    placed_step(f"tmc2209-{i}", "drivers", driver_file, driver_parts, board_rotation, driver_origin,
                "Module grouping estimated on the located V2 carrier")
    anchors[f"driver{i}"] = [
        (board_rotation @ [px, py, 1.2] + driver_origin).round(3).tolist()
        for px, py in ((13.97, 8.89), (13.97, 11.43), (13.97, 6.35), (13.97, 13.97), (1.27, 1.27), (1.27, 3.81))
    ]

esp_origin = board_origin + board_rotation @ [-26, 49, 8]
anchors["esp"] = esp_origin.round(3).tolist()
anchors["espAngle"] = -np.pi / 3

lidar_source = CAD / "Lidar_sensor_(simplified).FCStd"
# The scanner passes through the middle deck's central opening.
lidar_origin = (0, CENTER[1], 55.7)
fitted("lidar", "lidar", lidar_source, lidar_origin,
       fit="Centred in the V2 middle-deck opening below the top deck; seating height and connector clocking are estimated")
anchors["lidar"] = list(lidar_origin)
for name, key, center, degrees, note in [
    ("IMUSupportv2", "imu", (46.5, 4, 20), 0, "Candidate position from BOTTOM hole pair"),
    ("PowerSwitchHolderv2", "power", (48, -11, 20), 0, "Register to the switch footprint in Sketch001"),
    ("usbcHolder", "power", (70.55, -4, 20), 0, "Register to the USB-C footprint in Sketch001"),
    ("Voltmeter support", "power", (21.15, 53.785, 20), -60, "Register to the 25 × 20 mm footprint in Sketch001"),
]:
    fitted(name, key, V2 / f"{name}.FCStd", center, rz(degrees), note)

report["sourceSha256"] = hashlib.sha256(LASER.read_bytes()).hexdigest()
report["assemblyBytes"] = save_scene(scene, "columbot-v2.glb")
(OUT / "cad-report.json").write_text(json.dumps(report, indent=2) + "\n")
(ROOT / "src/wheel-mounts.json").write_text(json.dumps(wheel_mounts, indent=2) + "\n")
(ROOT / "src/v2-anchors.json").write_text(json.dumps(anchors, indent=2) + "\n")
print(f"Fabrication V2 assembly: {report['assemblyBytes']:,} bytes")
