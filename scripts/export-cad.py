"""Export saved, already-positioned assembly solids without reapplying placements."""

import argparse
import hashlib
import io
import json
from itertools import combinations
from pathlib import Path
import xml.etree.ElementTree as ET
import zipfile

import numpy as np
import trimesh
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepGProp import BRepGProp
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepTools import BRepTools
from OCP.Bnd import Bnd_Box
from OCP.GProp import GProp_GProps
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS, TopoDS_Shape

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--source", type=Path, default=ROOT.parent / "h-robo-twin-rsl")
args = parser.parse_args()
source = args.source / "docs/CAD/Mecanum_assemblyv3.FCStd"
out = ROOT / "public/models"
center = np.array([45, 117.1115, 0])
# Proper rotation: CAD +Y forward becomes browser -Z, CAD +Z becomes browser +Y.
basis = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]])
scene = trimesh.Scene()
records = []
solids = []
mounts = []
mapping = {
    "Mecanum_design": "chassis",
    "Driver_motor": "drivetrain",
    "Depth_camera": "camera",
    "ESP": "esp32",
    "RPi": "pi",
    "Stepper_driver": "drivers",
    "Lidar_sensor": "lidar",
    "Rotary_sensor": "encoders",
    "Battery": "battery",
    "battery_protection": "battery",
    "Buck_converter": "battery",
}


def bounds(shape):
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box)
    return np.array(box.Get()).reshape(2, 3)


def browser(points):
    return (np.asarray(points) - center)[..., [0, 2, 1]] * [0.001, 0.001, -0.001]


def tessellate(shape):
    BRepMesh_IncrementalMesh(shape, 0.1, False, 0.15, True).Perform()
    vertices, faces, normals = [], [], []
    explorer = TopExp_Explorer(shape, TopAbs_FACE)
    while explorer.More():
        face = TopoDS.Face_s(explorer.Current())
        location = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(face, location)
        if tri is not None:
            points = np.array(
                [
                    tri.Node(i).Transformed(location.Transformation()).Coord()
                    for i in range(1, tri.NbNodes() + 1)
                ]
            )
            triangles = (
                np.array(
                    [tri.Triangle(i).Get() for i in range(1, tri.NbTriangles() + 1)]
                )
                - 1
            )
            if face.Orientation() == TopAbs_REVERSED:
                triangles = triangles[:, ::-1]
            points = browser(points)
            corners = points[triangles]
            face_normals = np.cross(
                corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]
            )
            vertex_normals = np.zeros_like(points)
            for column in range(3):
                np.add.at(vertex_normals, triangles[:, column], face_normals)
            vertex_normals /= np.maximum(
                np.linalg.norm(vertex_normals, axis=1)[:, None], 1e-15
            )
            faces.extend(triangles + len(vertices))
            vertices.extend(points)
            normals.extend(vertex_normals)
        explorer.Next()
    return trimesh.Trimesh(
        vertices=vertices, faces=faces, vertex_normals=normals, process=False
    )


with zipfile.ZipFile(source) as archive:
    (out / "assembly-v3-cad.png").write_bytes(archive.read("thumbnails/Thumbnail.png"))
    document = ET.fromstring(archive.read("Document.xml"))
    for obj in document.findall("./ObjectData/Object"):
        part = obj.find('./Properties/Property[@name="Shape"]/Part')
        if part is None:
            continue
        name = obj.attrib["name"]
        key = next(
            value
            for prefix, value in mapping.items()
            if name.startswith(f"b_{prefix}__")
        )
        shape = TopoDS_Shape()
        BRepTools.Read_s(
            shape, io.BytesIO(archive.read(part.attrib["file"])), BRep_Builder()
        )
        source_bounds = bounds(shape)
        geometry = tessellate(shape)
        if (
            not np.isfinite(geometry.vertices).all()
            or np.max(np.abs(geometry.vertices)) > 0.2
        ):
            raise ValueError(f"Invalid assembly bounds: {name}")
        placement = obj.find(
            './Properties/Property[@name="Placement"]/PropertyPlacement'
        ).attrib
        quaternion = [float(placement[f"Q{i}"]) for i in range(4)]
        rotation = trimesh.transformations.quaternion_matrix(
            [quaternion[3], *quaternion[:3]]
        )[:3, :3]
        origin = np.array([float(placement[f"P{axis}"]) for axis in "xyz"])
        cad_vertices = (
            np.array(geometry.vertices)[:, [0, 2, 1]] * [1000, -1000, 1000] + center
        )
        local = np.einsum("ij,jk->ik", cad_vertices - origin, rotation)
        record = {
            "node": name,
            "partId": key,
            "sourceBoundsMm": source_bounds.tolist(),
            "renderBoundsM": geometry.bounds.tolist(),
            "position": browser(origin).tolist(),
            "rotation": (basis @ rotation @ basis.T).tolist(),
            "localBoundsMm": np.array([local.min(axis=0), local.max(axis=0)])
            .round(5)
            .tolist(),
            "triangles": len(geometry.faces),
        }
        records.append(record)
        solids.append((name, shape, source_bounds))
        scene.add_geometry(
            geometry, node_name=name, geom_name=name, metadata={"partId": key}
        )
        if key == "drivetrain":
            # Shaft centre comes from the source motor's cylindrical face (r = 2.5 mm).
            axis = rotation @ [1, 0, 0]
            shaft = origin + rotation @ [56, 15.4931457505076, 21.15]
            mounts.append(
                {
                    "shaft": browser(shaft).tolist(),
                    "angle": float(np.arctan2(axis[1], axis[0])),
                }
            )

# Report source intersections, never carve components to conceal them.
overlaps = []
for (a, sa, ba), (b, sb, bb) in combinations(solids, 2):
    if np.any(np.minimum(ba[1], bb[1]) - np.maximum(ba[0], bb[0]) < 0.001):
        continue
    common = BRepAlgoAPI_Common(sa, sb)
    if not common.IsDone():
        raise ValueError(f"Could not check assembly clearance: {a}, {b}")
    properties = GProp_GProps()
    BRepGProp.VolumeProperties_s(common.Shape(), properties)
    if abs(properties.Mass()) > 0.1:
        overlaps.append({"a": a, "b": b, "volumeMm3": round(abs(properties.Mass()), 3)})

envelope = np.array(
    [
        np.min([b[0] for _, _, b in solids], axis=0),
        np.max([b[1] for _, _, b in solids], axis=0),
    ]
)
assert np.allclose(envelope[1] - envelope[0], [260, 254.223, 67.8], atol=0.01), envelope
payload = scene.export(file_type="glb", include_normals=True)
(out / "columbot-v3.glb").write_bytes(payload)
report = {
    "source": "docs/CAD/Mecanum_assemblyv3.FCStd",
    "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
    "units": "metres",
    "axis": "CAD (x-45,z,117.1115-y) / 1000",
    "placementPolicy": "Saved assembly BREP; XML placement used for detail frames only, never reapplied to solids",
    "assemblyEnvelopeMm": (envelope[1] - envelope[0]).tolist(),
    "assemblyBytes": len(payload),
    "sourceOverlaps": overlaps,
    "files": records,
}
(out / "assembly-v3-report.json").write_text(json.dumps(report, indent=2) + "\n")
(ROOT / "src/assembly-v3.json").write_text(json.dumps(records, indent=2) + "\n")
(ROOT / "src/wheel-mounts.json").write_text(json.dumps(mounts, indent=2) + "\n")
print(
    f"Assembly v3: {len(records)} positioned components, {len(payload):,} bytes; {len(overlaps)} source intersections"
)
