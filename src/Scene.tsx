import type { ReactNode } from 'react';
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox, useGLTF } from '@react-three/drei';
import {
  Color,
  PCFSoftShadowMap,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
  DoubleSide,
  Vector3,
} from 'three';
import type { OrbitControls as OrbitControlsType } from 'three-stdlib';
import {
  asset,
  cadPoint,
  findPart,
  platformOffset,
  wheelMounts,
} from './parts';
import anchors from './v2-anchors.json';
import { Wiring } from './Wiring';

type Props = {
  selected?: string;
  hovered?: string;
  onSelect: (id: string) => void;
  onHover: (id?: string) => void;
  cutaway: boolean;
  detached: boolean;
  reduced: boolean;
  reset: number;
  view: string;
  labels: boolean;
  wiring: boolean;
  onReady: () => void;
  onPlatformSettled: (detached: boolean) => void;
};

const colors: Record<string, string> = {
  chassis: '#525b68',
  'mid-deck': '#555d67',
  shell: '#293546',
  platform: '#6f7a8a',
  fan: '#323941',
  power: '#3b4650',
  imu: '#434954',
  drivetrain: '#333b3d',
  camera: '#b7bdc8',
  esp32: '#24575b',
  pi: '#38725e',
  drivers: '#537f70',
  lidar: '#272d31',
  encoders: '#285e67',
  battery: '#5e3237',
};

function Robot(props: Props) {
  const { scene } = useGLTF(asset('models/columbot-v2.glb'));
  const { model, roof, covers } = useMemo(() => {
    const model = scene.clone(true);
    const roof = new Group();
    const covers = new Group();
    const roofMeshes: Mesh[] = [];
    const coverMeshes: Mesh[] = [];
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const id = node.userData.partId;
      node.castShadow = true;
      node.receiveShadow = true;
      node.material = new MeshStandardMaterial({
        color: node.geometry.hasAttribute('color') ? '#fff' : colors[id],
        vertexColors: node.geometry.hasAttribute('color'),
        roughness: 0.55,
        metalness: 0.16,
      });
      if (id === 'platform') roofMeshes.push(node);
      if (id === 'shell' || id === 'mid-deck') {
        node.userData.partId = 'chassis';
        coverMeshes.push(node);
      }
      if (id === 'power' || id === 'fan') node.userData.partId = 'battery';
    });
    roof.add(...roofMeshes);
    covers.add(...coverMeshes);
    return { model, roof, covers };
  }, [scene]);

  useEffect(() => {
    props.onReady();
    return () => {
      for (const group of [model, roof, covers]) {
        group.traverse((node) => {
          if (node instanceof Mesh)
            (node.material as MeshStandardMaterial).dispose();
        });
      }
    };
  }, [model, roof, covers]);

  useEffect(() => {
    for (const group of [model, roof, covers]) {
      group.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const id = node.userData.partId;
        const material = node.material as MeshStandardMaterial;
        if (id === 'platform') {
          if (material.transparent !== props.cutaway) {
            material.transparent = props.cutaway;
            material.needsUpdate = true;
          }
          material.opacity = props.cutaway ? 0.18 : 1;
          material.depthWrite = !props.cutaway;
          node.castShadow = !props.cutaway;
          node.raycast = props.cutaway ? () => {} : Mesh.prototype.raycast;
        }
        const active = id === props.selected || id === props.hovered;
        material.emissive = new Color(active ? '#4194b5' : '#000000');
        material.emissiveIntensity = active ? 0.45 : 0;
      });
    }
  }, [model, roof, covers, props.selected, props.hovered, props.cutaway]);

  function inspect(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 5) return;
    event.stopPropagation();
    props.onSelect(event.object.userData.partId || 'chassis');
  }

  return (
    <group position={[0, -0.01015, 0]}>
      <group
        onClick={inspect}
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          props.onHover(event.object.userData.partId);
        }}
        onPointerOut={() => props.onHover(undefined)}
      >
        <primitive object={model} />
        {!props.cutaway && <primitive object={covers} />}
        <Platform {...props}>
          <primitive object={roof} />
        </Platform>
      </group>
      <Wheels
        selected={
          props.selected === 'drivetrain' || props.hovered === 'drivetrain'
        }
        onSelect={() => props.onSelect('drivetrain')}
        onHover={props.onHover}
      />
      <CameraFace onSelect={() => props.onSelect('camera')} />
      <EspBoard onSelect={() => props.onSelect('esp32')} />
      {props.wiring && <Wiring />}
      {props.labels && (
        <>
          {(props.cutaway || props.detached) && (
            <Label
              at={cadPoint([38, anchors.lidar[1], anchors.lidar[2] + 30])}
              title="RPLIDAR A2"
              number="01"
              onClick={() => props.onSelect('lidar')}
            />
          )}
          <Label
            at={[-0.06, 0.054, -0.153]}
            title="Depth camera"
            number="02"
            onClick={() => props.onSelect('camera')}
          />
          <Label
            at={[0.111, 0.061, -0.066]}
            title="Mecanum drive"
            number="03"
            onClick={() => props.onSelect('drivetrain')}
          />
        </>
      )}
    </group>
  );
}

function Label({
  at,
  title,
  number,
  onClick,
}: {
  at: [number, number, number];
  title: string;
  number: string;
  onClick: () => void;
}) {
  return (
    <Html position={at} center zIndexRange={[8, 0]}>
      <button className="model-label" onClick={onClick}>
        <span>{number}</span>
        {title}
        <b>↗</b>
      </button>
    </Html>
  );
}

function Wheels({
  selected,
  onSelect,
  onHover,
}: {
  selected: boolean;
  onSelect: () => void;
  onHover: (id?: string) => void;
}) {
  return (
    <group
      onClick={(e) => {
        if (e.delta < 5) {
          e.stopPropagation();
          onSelect();
        }
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover('drivetrain');
      }}
      onPointerOut={() => onHover(undefined)}
    >
      {wheelMounts.map(({ shaft, angle }, index) => (
        <group
          key={index}
          position={shaft as [number, number, number]}
          rotation={[0, angle, 0]}
        >
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.027, 0.027, 0.023, 32]} />
            <meshStandardMaterial
              color={selected ? '#d48039' : '#cdb270'}
              metalness={0.65}
              roughness={0.45}
            />
          </mesh>
          {Array.from({ length: 9 }, (_, n) => {
            const a = (n * 2 * Math.PI) / 9;
            return (
              <group
                key={n}
                position={[0, Math.sin(a) * 0.0318, Math.cos(a) * 0.0318]}
                rotation={[-a, 0, Math.PI / 4]}
              >
                <mesh castShadow scale={[0.0082, 0.011, 0.0082]}>
                  <capsuleGeometry args={[1, 1, 3, 8]} />
                  <meshStandardMaterial
                    color={selected ? '#7a452b' : '#272e2e'}
                    roughness={0.9}
                  />
                </mesh>
              </group>
            );
          })}
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * 0.012, 0, 0]}
              rotation={[0, 0, Math.PI / 2]}
              castShadow
            >
              <cylinderGeometry args={[0.019, 0.019, 0.003, 24]} />
              <meshStandardMaterial
                color="#a6a8a1"
                roughness={0.4}
                metalness={0.7}
              />
            </mesh>
          ))}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            {/* The hub ends sit 1 mm proud of the side plates. */}
            <cylinderGeometry args={[0.007, 0.007, 0.029, 12]} />
            <meshStandardMaterial
              color="#d2b17b"
              metalness={0.7}
              roughness={0.5}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function CameraFace({ onSelect }: { onSelect: () => void }) {
  const panel = useMemo(() => {
    const shape = new Shape();
    shape.moveTo(-0.066, -0.013);
    shape.lineTo(0.066, -0.013);
    shape.absarc(0.066, 0, 0.013, -Math.PI / 2, Math.PI / 2, false);
    shape.lineTo(-0.066, 0.013);
    shape.absarc(-0.066, 0, 0.013, Math.PI / 2, 1.5 * Math.PI, false);
    return shape;
  }, []);
  return (
    <group
      position={[0, 0.0523, -0.14772]}
      onClick={(event) => {
        if (event.delta > 5) return;
        event.stopPropagation();
        onSelect();
      }}
    >
      <mesh>
        <shapeGeometry args={[panel, 16]} />
        <meshStandardMaterial
          color="#1c1e22"
          side={DoubleSide}
          roughness={0.45}
        />
      </mesh>
      {[-0.0375, 0.0125, 0.0375].map((x) => (
        <group key={x} position={[x, 0, -0.0004]}>
          <mesh>
            <ringGeometry args={[0.0038, 0.0068, 32]} />
            <meshStandardMaterial
              color="#4d515b"
              side={DoubleSide}
              roughness={0.5}
            />
          </mesh>
          <mesh>
            <circleGeometry args={[0.0037, 24]} />
            <meshStandardMaterial
              color="#11132a"
              side={DoubleSide}
              roughness={0.18}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function EspBoard({ onSelect }: { onSelect: () => void }) {
  return (
    <group
      position={cadPoint(anchors.esp)}
      rotation={[0, anchors.espAngle, 0]}
      onClick={(event) => {
        if (event.delta > 5) return;
        event.stopPropagation();
        onSelect();
      }}
    >
      <RoundedBox args={[0.018, 0.0016, 0.0225]} radius={0.0003} castShadow>
        <meshStandardMaterial color="#24262a" roughness={0.64} />
      </RoundedBox>
      <RoundedBox
        args={[0.009, 0.0031, 0.0073]}
        radius={0.0008}
        position={[0, 0.0024, -0.0084]}
        castShadow
      >
        <meshStandardMaterial
          color="#9d9e9d"
          roughness={0.36}
          metalness={0.7}
        />
      </RoundedBox>
      <mesh position={[0, 0.0012, 0.003]} rotation={[0, Math.PI / 4, 0]}>
        <boxGeometry args={[0.005, 0.001, 0.005]} />
        <meshStandardMaterial color="#17181e" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.0015, 0.0095]}>
        <boxGeometry args={[0.006, 0.0014, 0.0025]} />
        <meshStandardMaterial color="#a96255" roughness={0.8} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.00762, 0.00084, 0]}>
          {Array.from({ length: 8 }, (_, row) => (
            <mesh
              key={row}
              position={[0, 0, -0.00972 + row * 0.00254]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[0.00046, 0.00088, 14]} />
              <meshStandardMaterial
                color="#bc8a45"
                metalness={0.65}
                roughness={0.45}
              />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function Platform(props: Props & { children: ReactNode }) {
  const ref = useRef<Group>(null);
  const position = useRef(0);
  const start = useRef({ time: 0, position: 0 });
  const settled = useRef<boolean | undefined>(undefined);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    start.current = { time: performance.now(), position: position.current };
    settled.current = undefined;
    invalidate();
  }, [props.detached, invalidate]);
  useFrame(() => {
    const target = props.detached ? 1 : 0;
    const elapsed = (performance.now() - start.current.time) / 1650;
    const direction = props.detached ? 1 : -1;
    position.current = props.reduced
      ? target
      : Math.min(1, Math.max(0, start.current.position + direction * elapsed));
    ref.current?.position.set(...platformOffset(position.current));
    if (position.current !== target) invalidate();
    else if (settled.current !== props.detached) {
      settled.current = props.detached;
      props.onPlatformSettled(props.detached);
    }
  });
  return <group ref={ref}>{props.children}</group>;
}

function Workbench() {
  return (
    <group>
      <RoundedBox
        args={[0.9, 0.012, 0.54]}
        radius={0.005}
        position={[0.015, -0.006, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color="#252d3b"
          roughness={0.8}
          metalness={0.18}
        />
      </RoundedBox>
      <gridHelper
        args={[0.64, 32, '#465366', '#354253']}
        position={[0.015, -0.0017, 0]}
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.14, 0]}
        receiveShadow
      >
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#111622" roughness={0.85} />
      </mesh>
      {[-0.27, 0.29].map((x) =>
        [-0.2, 0.2].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, -0.078, z]} castShadow>
            <boxGeometry args={[0.018, 0.12, 0.018]} />
            <meshStandardMaterial
              color="#1c2330"
              metalness={0.65}
              roughness={0.45}
            />
          </mesh>
        )),
      )}
      <group position={[-0.27, 0, 0.13]}>
        <mesh position={[0, 0.003, 0]} castShadow>
          <cylinderGeometry args={[0.034, 0.04, 0.008, 24]} />
          <meshStandardMaterial
            color="#384553"
            roughness={0.55}
            metalness={0.5}
          />
        </mesh>
        <mesh position={[0, 0.09, 0]} rotation={[0, 0, -0.18]} castShadow>
          <cylinderGeometry args={[0.004, 0.004, 0.18, 12]} />
          <meshStandardMaterial
            color="#526271"
            roughness={0.4}
            metalness={0.7}
          />
        </mesh>
        <group position={[0.016, 0.18, -0.015]} rotation={[0.5, 0, 0.3]}>
          <mesh castShadow>
            <coneGeometry args={[0.04, 0.035, 24, 1, true]} />
            <meshStandardMaterial
              color="#557f8b"
              roughness={0.5}
              metalness={0.4}
              side={2}
            />
          </mesh>
          <mesh position={[0, -0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.032, 24]} />
            <meshStandardMaterial
              color="#d7f4ff"
              emissive="#8cdefc"
              emissiveIntensity={2}
              side={2}
            />
          </mesh>
        </group>
      </group>
      {/* ponytail: procedural bench context only; replace when workshop scans exist. */}
      <group position={[-0.24, 0.002, -0.06]} rotation={[0, -0.23, 0]}>
        <RoundedBox args={[0.095, 0.008, 0.13]} radius={0.002} castShadow>
          <meshStandardMaterial color="#9398a4" roughness={1} />
        </RoundedBox>
        {[0, 1, 2, 3].map((n) => (
          <mesh
            key={n}
            position={[0.005, 0.0042, -0.035 + n * 0.014]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[0.055, 0.0006]} />
            <meshBasicMaterial color="#b3a68e" />
          </mesh>
        ))}
      </group>
      <group position={[-0.28, 0.006, -0.12]} rotation={[0, 0.18, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.006, 0.006, 0.065, 12]} />
          <meshStandardMaterial color="#c85931" roughness={0.7} />
        </mesh>
        <mesh
          position={[0, 0, -0.055]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry args={[0.0018, 0.0018, 0.055, 8]} />
          <meshStandardMaterial
            color="#a9afaa"
            metalness={0.8}
            roughness={0.4}
          />
        </mesh>
      </group>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0.28 + i * 0.012, 0.002, 0.19]} castShadow>
          <torusGeometry args={[0.003, 0.001, 6, 12]} />
          <meshStandardMaterial
            color="#626a67"
            metalness={0.7}
            roughness={0.5}
          />
        </mesh>
      ))}
    </group>
  );
}

function CameraRig(props: Props) {
  const controls = useRef<OrbitControlsType>(null);
  const { camera, invalidate, size, gl } = useThree();
  const motion = useRef<{
    from: Vector3;
    to: Vector3;
    start: Vector3;
    end: Vector3;
    started: number;
  } | null>(null);
  const frameDetachedDeck =
    props.detached && (!props.selected || props.selected === 'platform');
  useEffect(() => {
    const part = props.selected ? findPart(props.selected) : undefined;
    const target = part
      ? new Vector3(...part.position)
      : new Vector3(0, 0.065, 0);
    if (!part && frameDetachedDeck) target.x = 0.13;
    if (props.selected === 'platform' && frameDetachedDeck)
      target.add(new Vector3(...platformOffset(1)));
    const narrow = size.width < 700;
    let offset = part
      ? new Vector3(0.22, 0.2, -0.27)
      : new Vector3(0.41, 0.34, -0.51);
    if (!part && frameDetachedDeck) offset.multiplyScalar(1.13);
    if (props.view === 'top') offset = new Vector3(0, 0.65, -0.0001);
    if (props.view === 'front') offset = new Vector3(0, 0.1, -0.65);
    if (props.view === 'side') offset = new Vector3(0.65, 0.1, 0);
    if (narrow) {
      const frameWidth = frameDetachedDeck ? 730 : 600;
      offset.multiplyScalar(
        part ? 1.12 : Math.max(1.08, frameWidth / size.width),
      );
    }
    motion.current = {
      from: camera.position.clone(),
      to: target.clone().add(offset),
      start: controls.current?.target.clone() || new Vector3(),
      end: target,
      started: performance.now(),
    };
    invalidate();
  }, [
    props.selected,
    props.reset,
    props.view,
    frameDetachedDeck,
    size.width,
    camera,
    invalidate,
  ]);
  useFrame(() => {
    const m = motion.current;
    if (!m || !controls.current) return;
    const progress = props.reduced
      ? 1
      : Math.min(1, (performance.now() - m.started) / 850);
    const t = progress * progress * (3 - 2 * progress);
    camera.position.lerpVectors(m.from, m.to, t);
    controls.current.target.lerpVectors(m.start, m.end, t);
    controls.current.update();
    if (progress < 1) invalidate();
    else motion.current = null;
  });
  useEffect(() => {
    gl.domElement.setAttribute(
      'aria-label',
      'Interactive Columbot model. Use parts list for keyboard inspection.',
    );
  }, [gl]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={!props.reduced}
      dampingFactor={0.12}
      minDistance={0.18}
      maxDistance={1.2}
      maxPolarAngle={Math.PI / 2 - 0.03}
      enablePan={false}
      onStart={() => {
        motion.current = null;
      }}
    />
  );
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.45} />
      <hemisphereLight args={['#b9d1ef', '#19202f', 0.7]} />
      <directionalLight
        castShadow
        position={[-0.35, 0.8, -0.4]}
        intensity={2.6}
        color="#c3e3ff"
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-0.65}
        shadow-camera-right={0.65}
        shadow-camera-top={0.65}
        shadow-camera-bottom={-0.65}
        shadow-camera-near={0.01}
        shadow-camera-far={2}
        shadow-bias={-0.00008}
        shadow-normalBias={0.0003}
        shadow-radius={4}
      />
      <directionalLight
        position={[0.5, 0.3, 0.4]}
        intensity={2.5}
        color="#ad7be3"
      />
      <pointLight
        position={[-0.3, 0.17, 0.12]}
        intensity={0.7}
        distance={1}
        decay={2}
        color="#33c5f0"
      />
      <pointLight
        position={[0.27, 0.15, 0.25]}
        intensity={0.6}
        distance={1}
        decay={2}
        color="#ed62ac"
      />
    </>
  );
}

export default function Scene(props: Props) {
  const [lost, setLost] = useState(false);
  if (lost) throw new Error('WebGL context unavailable');
  return (
    <Canvas
      shadows={{ type: PCFSoftShadowMap }}
      frameloop="demand"
      dpr={[1, 1.6]}
      camera={{ position: [0.41, 0.385, -0.51], fov: 36, near: 0.005, far: 20 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
          setLost(true);
        });
      }}
    >
      <color attach="background" args={['#080b10']} />
      <fog attach="fog" args={['#080b10', 0.8, 2.8]} />
      <Lights />
      <Workbench />
      <Suspense fallback={null}>
        <Robot {...props} />
      </Suspense>
      <CameraRig {...props} />
    </Canvas>
  );
}
