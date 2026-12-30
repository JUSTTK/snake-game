import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ViperBody, ViperHead } from './Viper';
import { useSettingsStore } from '../../store/settingsStore';

function WebGLContextGuard() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (event: Event) => {
      event.preventDefault();
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    return () => canvas.removeEventListener('webglcontextlost', onLost, false);
  }, [gl]);
  return null;
}

type Finish = { paint: string; accent: string; closeUp: boolean };

const length = 21;
const curve = new THREE.CatmullRomCurve3(
  [
    [-1.19, 1.48, 1.48],
    [-0.35, 1.82, 0.63],
    [0.84, 2.04, -0.23],
    [1.96, 1.82, -0.67],
    [2.47, 1.09, -0.66],
    [2.28, 0.15, -0.46],
    [1.31, -0.54, 0.04],
    [-0.26, -1, 1.05],
    [-1.48, -1.58, 1.59],
    [-1.65, -2.07, 1.72],
    [-0.8, -2.51, 1.78],
    [0.92, -2.54, 1.57],
    [2.39, -2.14, 0.83],
    [2.7, -1.7, -0.58],
    [1.49, -1.36, -1.74],
    [-0.85, -1.64, -1.98],
    [-2.68, -1.99, -1.25],
    [-3.49, -2.44, 0.15],
    [-3.29, -2.66, 1.67],
    [-2.54, -2.36, 2.12],
  ].map((v) => new THREE.Vector3(...v))
);
// Resample the spline once so animation never has to search by arc length.
const path = curve.getSpacedPoints(512);

function sample(distance: number, v: THREE.Vector3, time: number) {
  const u = Math.min(511.999, Math.max(0, (distance / length) * 512));
  const i = Math.floor(u);
  v.lerpVectors(path[i], path[i + 1], u - i);
  const breath = Math.max(0, 1 - distance / 10);
  v.y += breath * Math.sin(time * 1.24 + distance * 0.4) * 0.089;
  v.x += breath * Math.sin(time * 0.8 + distance * 0.65) * 0.11;
}

function Sculpture({ paint, accent, closeUp, reduce }: Finish & { reduce: boolean }) {
  const head = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const focus = useRef(0);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [closeUp, invalidate]);
  useFrame(({ clock, pointer }, delta) => {
    const t = reduce ? 0 : clock.elapsedTime;
    if (!head.current || !root.current) return;
    sample(0, head.current.position, t);
    head.current.rotation.set(
      0.22 + 0.045 * Math.sin(t * 1.22),
      -0.65 + 0.055 * Math.sin(t * 0.75) + 0.14 * Math.sin(t * 0.39),
      0.11,
      'YXZ'
    );
    // Reframe the same sculpture for the workshop, keeping the head near center.
    const k = reduce ? 1 : 1 - Math.exp(-6 * delta);
    focus.current += (Number(closeUp) - focus.current) * k;
    const zoom = focus.current;
    root.current.scale.setScalar(1 + 1.05 * zoom);
    root.current.position.set(2.55 * zoom, -3 * zoom, -zoom);
    root.current.rotation.y += (pointer.x * 0.1 - root.current.rotation.y) * k;
    root.current.rotation.x += (-pointer.y * 0.08 - root.current.rotation.x) * k;
    if (light.current) light.current.intensity = 1.3 + 0.35 * Math.sin(t * 2.2);
  });
  return (
    <group ref={root}>
      <ViperBody sample={sample} length={length} detailed accent={accent} paint={paint} display />
      <group ref={head} scale={1.69}>
        <ViperHead paint={paint} accent={accent} display paused={reduce}>
          <pointLight ref={light} position={[0.69, 0.02, 0.31]} distance={1.24} color={accent} />
          <pointLight position={[0, -0.26, 0.38]} distance={1.05} intensity={0.44} color={accent} />
        </ViperHead>
      </group>
    </group>
  );
}

export default function Showroom({ paint, accent, closeUp }: Finish) {
  const quality = useSettingsStore((s) => s.graphicsQuality);
  const reduce = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );
  return (
    <Canvas
      camera={{ position: [0, -0.28, 15.7], fov: 34, near: 0.2, far: 30 }}
      dpr={[1, quality === 'high' ? 1.65 : 1]}
      frameloop={reduce ? 'demand' : 'always'}
      gl={{ alpha: true, antialias: true }}
    >
      <WebGLContextGuard />
      <hemisphereLight args={['#c3d6ee', '#64565d', 1.05]} />
      <directionalLight position={[-5, 7, 4]} color="#fcfaff" intensity={3.2} />
      <directionalLight position={[2, 4, -6]} color={accent} intensity={7} />
      <directionalLight position={[6, -1, 1]} color="#94beff" intensity={1.25} />
      <pointLight position={[-3, -0.5, 3]} color={accent} intensity={7} distance={6} />
      <Sculpture paint={paint} accent={accent} closeUp={closeUp} reduce={reduce} />
    </Canvas>
  );
}
