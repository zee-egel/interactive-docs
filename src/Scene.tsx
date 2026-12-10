import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import {
  Environment,
  ContactShadows,
  Html,
  Lightformer,
  OrbitControls,
  RoundedBox,
  useGLTF,
} from '@react-three/drei';
import {
  Color,
  PCFSoftShadowMap,
  Mesh,
  MeshStandardMaterial,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import type { OrbitControls as OrbitControlsType } from 'three-stdlib';
import { asset, findPart, wheelMounts } from './parts';
import assembly from './assembly-v3.json';

type Props = {
  selected?: string;
  hovered?: string;
  onSelect: (id: string) => void;
  onHover: (id?: string) => void;
  reduced: boolean;
  reset: number;
  view: string;
  labels: boolean;
  onReady: () => void;
};

const colors: Record<string, string> = {
  chassis: '#68716b',
  'mid-deck': '#68716b',
  shell: '#3e4844',
  platform: '#89918c',
  fan: '#323941',
  power: '#3b4650',
  imu: '#434954',
  drivetrain: '#333b3d',
  camera: '#c4c6bf',
  esp32: '#24575b',
  pi: '#38725e',
  drivers: '#537f70',
  lidar: '#272d31',
  encoders: '#285e67',
  battery: '#983f34',
};

function Robot(props: Props) {
  const { scene } = useGLTF(asset('models/columbot-v3.glb'));
  const model = useMemo(() => {
    const model = scene.clone(true);
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const id = node.userData.partId;
      node.castShadow = true;
      node.receiveShadow = true;
      node.material = new MeshStandardMaterial({
        color: node.geometry.hasAttribute('color') ? '#fff' : colors[id],
        vertexColors: node.geometry.hasAttribute('color'),
        roughness: id === 'chassis' ? 0.46 : 0.58,
        metalness: id === 'chassis' ? 0.5 : 0.12,
      });
      // These CAD boxes are placement envelopes, not finished electronics.
      node.visible = !['pi', 'esp32', 'drivers', 'encoders'].includes(id);
    });
    return model;
  }, [scene]);

  useEffect(() => {
    props.onReady();
    return () => {
      model.traverse((node) => {
        if (node instanceof Mesh)
          (node.material as MeshStandardMaterial).dispose();
      });
    };
  }, [model]);

  useEffect(() => {
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const id = node.userData.partId;
      const material = node.material as MeshStandardMaterial;
      const active = id === props.selected || id === props.hovered;
      material.emissive = new Color(active ? '#b54e24' : '#000000');
      material.emissiveIntensity = active ? 0.25 : 0;
    });
  }, [model, props.selected, props.hovered]);

  function inspect(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 5) return;
    event.stopPropagation();
    props.onSelect(event.object.userData.partId || 'chassis');
  }

  return (
    <group position={[0, 0.015, 0]}>
      <group
        onClick={inspect}
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          props.onHover(event.object.userData.partId);
        }}
        onPointerOut={() => props.onHover(undefined)}
      >
        <primitive object={model} />
      </group>
      <Wheels
        selected={
          props.selected === 'drivetrain' || props.hovered === 'drivetrain'
        }
        onSelect={() => props.onSelect('drivetrain')}
        onHover={props.onHover}
      />
      <AssemblyDetails {...props} />
      {props.labels && (
        <>
          <Label
            at={[0, 0.085, -0.007]}
            title="RPLIDAR A2"
            number="01"
            onClick={() => props.onSelect('lidar')}
          />
          <Label
            at={[-0.055, 0.038, -0.126]}
            title="Depth camera"
            number="02"
            onClick={() => props.onSelect('camera')}
          />
          <Label
            at={[0.121, 0.04, -0.067]}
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
      <button className="model-label" onClick={onClick} aria-label={title}>
        <span>{number}</span>
        <span className="label-title">{title}</span>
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

function AssemblyDetails(props: Props) {
  return (
    <>
      {assembly
        .filter((part) =>
          [
            'pi',
            'esp32',
            'drivers',
            'encoders',
            'camera',
            'lidar',
            'drivetrain',
          ].includes(part.partId),
        )
        .map((part) => {
          const r = part.rotation;
          const matrix = new Matrix4().set(
            ...([
              r[0][0],
              r[0][1],
              r[0][2],
              0,
              r[1][0],
              r[1][1],
              r[1][2],
              0,
              r[2][0],
              r[2][1],
              r[2][2],
              0,
              0,
              0,
              0,
              1,
            ] as Parameters<Matrix4['set']>),
          );
          const active =
            props.selected === part.partId || props.hovered === part.partId;
          const [min, max] = part.localBoundsMm;
          const width = (max[0] - min[0]) / 1000;
          const depth = (max[1] - min[1]) / 1000;
          const pcb = ['pi', 'esp32', 'drivers', 'encoders'].includes(
            part.partId,
          );
          return (
            <group
              key={part.node}
              position={part.position as [number, number, number]}
              quaternion={new Quaternion().setFromRotationMatrix(matrix)}
              onClick={(event) => {
                if (event.delta > 5) return;
                event.stopPropagation();
                props.onSelect(part.partId);
              }}
              onPointerOver={(event) => {
                event.stopPropagation();
                props.onHover(part.partId);
              }}
              onPointerOut={() => props.onHover(undefined)}
            >
              {/* ponytail: cosmetic detail stays inside saved envelopes; replace with exact vendor parts when available. */}
              {pcb && (
                <group
                  position={[
                    (min[0] + max[0]) / 2000,
                    (part.partId === 'pi' ? max[2] - 1 : min[2] + 1) / 1000,
                    -(min[1] + max[1]) / 2000,
                  ]}
                >
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[width, 0.0016, depth]} />
                    <meshStandardMaterial
                      color={colors[part.partId]}
                      roughness={0.72}
                      emissive={active ? '#b54e24' : '#000'}
                      emissiveIntensity={0.3}
                    />
                  </mesh>
                  <mesh
                    position={[0, part.partId === 'pi' ? -0.003 : 0.002, 0]}
                    castShadow
                  >
                    <boxGeometry args={[width * 0.32, 0.003, depth * 0.35]} />
                    <meshStandardMaterial color="#242722" roughness={0.7} />
                  </mesh>
                  {[-1, 1].map((side) => (
                    <group key={side} position={[side * width * 0.4, 0.001, 0]}>
                      {Array.from(
                        { length: part.partId === 'pi' ? 20 : 8 },
                        (_, i) => (
                          <mesh
                            key={i}
                            position={[
                              0,
                              0,
                              -depth * 0.4 +
                                (i * depth * 0.8) /
                                  (part.partId === 'pi' ? 19 : 7),
                            ]}
                          >
                            <boxGeometry args={[0.001, 0.003, 0.001]} />
                            <meshStandardMaterial
                              color="#c5a35b"
                              metalness={0.7}
                              roughness={0.3}
                            />
                          </mesh>
                        ),
                      )}
                    </group>
                  ))}
                  {part.partId === 'pi' &&
                    [0, 1, 2].map((i) => (
                      <RoundedBox
                        key={i}
                        args={[0.016, 0.012, 0.013]}
                        radius={0.0006}
                        position={[
                          width / 2 - 0.008,
                          -0.007,
                          -0.019 + i * 0.018,
                        ]}
                        castShadow
                      >
                        <meshStandardMaterial
                          color="#a7aaa3"
                          metalness={0.72}
                          roughness={0.3}
                        />
                      </RoundedBox>
                    ))}
                </group>
              )}
              {part.partId === 'camera' && (
                <mesh position={[0.0824, 0.0403, -0.015]}>
                  <boxGeometry args={[0.132, 0.0007, 0.026]} />
                  <meshStandardMaterial color="#202622" roughness={0.28} />
                </mesh>
              )}
              {part.partId === 'camera' &&
                [0.045, 0.087, 0.12].map((x) => (
                  <group key={x} position={[x, 0.041, -0.015]}>
                    <mesh>
                      <cylinderGeometry args={[0.006, 0.006, 0.001, 32]} />
                      <meshStandardMaterial
                        color="#303633"
                        metalness={0.5}
                        roughness={0.3}
                      />
                    </mesh>
                    <mesh position={[0, 0.0006, 0]}>
                      <cylinderGeometry args={[0.0044, 0.0044, 0.0004, 32]} />
                      <meshStandardMaterial
                        color="#152632"
                        metalness={0.4}
                        roughness={0.08}
                      />
                    </mesh>
                  </group>
                ))}
              {part.partId === 'lidar' && (
                <mesh position={[0, 0.038, 0]}>
                  <cylinderGeometry args={[0.024, 0.024, 0.004, 64]} />
                  <meshStandardMaterial
                    color="#151a18"
                    roughness={0.28}
                    metalness={0.35}
                  />
                </mesh>
              )}
              {part.partId === 'drivetrain' &&
                [0, 1, 2, 3].map((i) => (
                  <mesh key={i} position={[0.012, 0.002, -(0.003 + i * 0.008)]}>
                    <boxGeometry args={[0.001, 0.004, 0.004]} />
                    <meshStandardMaterial
                      color="#9a9f96"
                      metalness={0.7}
                      roughness={0.4}
                    />
                  </mesh>
                ))}
            </group>
          );
        })}
    </>
  );
}

function Workbench() {
  return (
    <group>
      <gridHelper
        args={[2, 100, '#d1d3c9', '#e3e4db']}
        position={[0, -0.0003, 0]}
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.001, 0]}
        receiveShadow
      >
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#e9e9df" roughness={1} />
      </mesh>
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
  useEffect(() => {
    const part = props.selected ? findPart(props.selected) : undefined;
    const target = part
      ? new Vector3(...part.position)
      : new Vector3(0, 0.065, 0);
    const narrow = size.width < 700;
    let offset = part
      ? new Vector3(0.22, 0.2, -0.27)
      : new Vector3(0.34, 0.28, -0.42);
    if (props.view === 'top') offset = new Vector3(0, 0.65, -0.0001);
    if (props.view === 'front') offset = new Vector3(0, 0.1, -0.65);
    if (props.view === 'side') offset = new Vector3(0.65, 0.1, 0);
    if (narrow) {
      const frameWidth = 600;
      offset.multiplyScalar(
        part
          ? 1.12
          : Math.max(
              0.65,
              (frameWidth / size.width) * Math.min(1, size.height / 600),
            ),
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
    size.width,
    size.height,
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
      <ambientLight intensity={0.3} />
      <hemisphereLight args={['#ffffff', '#b6b4a6', 0.8]} />
      <Environment resolution={128} frames={1}>
        <Lightformer
          position={[-1, 2, -1]}
          rotation={[Math.PI / 3, 0, 0]}
          scale={[3, 2, 1]}
          intensity={3}
        />
        <Lightformer
          position={[2, 1, 0]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[2, 3, 1]}
          intensity={2}
        />
        <Lightformer
          position={[-1, 0.5, 2]}
          scale={[3, 1, 1]}
          intensity={1.5}
        />
      </Environment>
      <directionalLight
        castShadow
        position={[-0.35, 0.8, -0.4]}
        intensity={2.2}
        color="#fff5e6"
        shadow-mapSize={[2048, 2048]}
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
        intensity={1.2}
        color="#e3ecf2"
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
      <color attach="background" args={['#f3f2ee']} />
      <fog attach="fog" args={['#f3f2ee', 1.6, 4]} />
      <Lights />
      <Workbench />
      <Suspense fallback={null}>
        <Robot {...props} />
        <ContactShadows
          position={[0, 0.0001, 0]}
          opacity={0.28}
          scale={1}
          blur={2}
          far={0.25}
          resolution={512}
          frames={1}
        />
      </Suspense>
      <CameraRig {...props} />
    </Canvas>
  );
}
