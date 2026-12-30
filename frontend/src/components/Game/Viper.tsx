import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeHead, makeVertebra } from './viperGeometry';

type Finish = { paint: string; accent: string };
type Path = (distance: number, target: THREE.Vector3, time: number) => void;

function useGeometry<T extends Record<string, THREE.BufferGeometry>>(geometry: T) {
  useEffect(() => () => Object.values(geometry).forEach((g) => g.dispose()), [geometry]);
  return geometry;
}

function Ceramic() {
  return <meshStandardMaterial vertexColors roughness={0.29} metalness={0.46} />;
}

const glowFragment = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 tint;
  void main(){
    vec2 p=vUv-.5;
    float f=max(0.,1.-dot(p,p)*4.);
    gl_FragColor=vec4(tint, f*f*f);
    #include <colorspace_fragment>
  }
`;

const glowVertex = `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
  }
`;

const eyeGlowVertex = `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

export function Glow({ color, shadow = false }: { color: string; shadow?: boolean }) {
  const uniforms = useMemo(() => ({ tint: { value: new THREE.Color(color) } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    uniforms.tint.value.set(color);
  }, [color, uniforms]);
  return (
    <shaderMaterial
      transparent
      depthWrite={false}
      uniforms={uniforms}
      blending={shadow ? THREE.NormalBlending : THREE.AdditiveBlending}
      vertexShader={glowVertex}
      fragmentShader={glowFragment}
    />
  );
}

export const ViperHead = React.memo(function ViperHead({
  paint,
  accent,
  display,
  score,
  paused = false,
  children,
}: Finish & {
  display?: boolean;
  score?: number;
  paused?: boolean;
  children?: React.ReactNode;
}) {
  // Only paint is baked into vertex colors; accent is driven by material color
  // so shield/slow transitions never trigger CPU geometry rebuilds.
  const parts = useGeometry(useMemo(() => makeHead(paint), [paint]));
  const eyeUniforms = useMemo(() => ({ tint: { value: new THREE.Color(accent) } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    eyeUniforms.tint.value.set(accent);
  }, [accent, eyeUniforms]);

  const jaw = useRef<THREE.Group>(null);
  const tongue = useRef<THREE.Group>(null);
  const bite = useRef(0);
  const lastScore = useRef(score);
  useFrame(({ clock }, delta) => {
    if (paused) return;
    const t = clock.elapsedTime;
    if ((score ?? 0) > (lastScore.current ?? 0)) bite.current = 1;
    lastScore.current = score;
    bite.current = Math.max(0, bite.current - delta * 3.8);
    const flick = Math.max(0, Math.cos(1.65 * t)) ** 10;
    if (jaw.current)
      jaw.current.rotation.x =
        (display ? 0.19 : 0.04) + 0.105 * flick + Math.sin(bite.current * Math.PI) * 0.26;
    if (tongue.current) {
      tongue.current.scale.z = (display ? 0.73 : 0.19) + flick * 0.55;
      tongue.current.rotation.y = 0.12 * Math.sin(t * 19) * flick;
    }
  });
  return (
    <group>
      <mesh geometry={parts.shell}>
        <Ceramic />
      </mesh>
      <mesh geometry={parts.trim}>
        <meshStandardMaterial color={accent} roughness={0.29} metalness={0.46} />
      </mesh>
      <mesh geometry={parts.leds}>
        <meshBasicMaterial color={accent} toneMapped={false} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.239, -0.208, 0.572]} rotation={[Math.PI - 0.27, 0, side * 0.115]}>
            <coneGeometry args={[0.05, 0.225, 10]} />
            <meshStandardMaterial color="#edf2ff" metalness={0.62} roughness={0.19} />
          </mesh>
          <mesh
            position={[side * 0.524, 0.053, 0.11]}
            rotation={[0, 0, 0.08]}
            scale={[0.023, 0.064, 0.016]}
          >
            <sphereGeometry args={[1, 12, 8]} />
            <meshBasicMaterial color="#fff8de" toneMapped={false} />
          </mesh>
          {display && (
            <mesh
              position={[side * 0.54, 0.052, 0.127]}
              rotation={[0, (side * Math.PI) / 2, 0.16]}
              scale={[0.9, 0.45, 1]}
            >
              <planeGeometry />
              <shaderMaterial
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                uniforms={eyeUniforms}
                vertexShader={eyeGlowVertex}
                fragmentShader={glowFragment}
              />
            </mesh>
          )}
          {display && (
            <group position={[side * 0.611, -0.038, -0.33]} rotation={[0, Math.PI / 2, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.079, 0.079, 0.035, 12]} />
                <meshStandardMaterial color="#182632" metalness={0.7} />
              </mesh>
              <mesh>
                <torusGeometry args={[0.07, 0.01, 6, 24]} />
                <meshBasicMaterial color={accent} toneMapped={false} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.036, 0.036, 0.05, 6]} />
                <meshStandardMaterial color="#9fa6b0" metalness={0.6} />
              </mesh>
            </group>
          )}
        </group>
      ))}
      <group ref={jaw} position={[0, -0.18, -0.35]}>
        <mesh position={[0, 0.18, 0.35]} geometry={parts.jaw}>
          <Ceramic />
        </mesh>
      </group>
      <group ref={tongue} position={[0, -0.172, 0.61]}>
        <mesh position={[0, -0.03, 0.182]} rotation={[Math.PI / 2 + 0.16, 0, 0]}>
          <cylinderGeometry args={[0.017, 0.026, 0.38, 8]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * 0.069, -0.062 + side * 0.03, 0.486]}
            rotation={[Math.PI / 2 - side * 0.21, 0, -side * 0.48]}
          >
            <coneGeometry args={[0.019, 0.293, 8]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
        ))}
      </group>
      {children}
    </group>
  );
});

interface BodyProps extends Finish {
  sample: Path;
  length: number;
  display?: boolean;
  detailed?: boolean;
  floor?: boolean;
  active?: boolean;
  streak?: number;
}

// Instanced draws for all the plates, trim, LEDs and optional contact shadows.
// The path supplies tangents between cells so joints bank through a bend.
export const ViperBody = React.memo(function ViperBody({
  sample,
  length,
  paint,
  accent,
  display,
  detailed = false,
  floor,
  active = true,
  streak = 0,
}: BodyProps) {
  const parts = useGeometry(
    useMemo(() => makeVertebra(paint, '#ffffff', detailed), [paint, detailed])
  );
  const shell = useRef<THREE.InstancedMesh>(null);
  const trim = useRef<THREE.InstancedMesh>(null);
  const leds = useRef<THREE.InstancedMesh>(null);
  const shadows = useRef<THREE.InstancedMesh>(null);
  const needsStaticSync = useRef(true);
  const spacing = display ? 0.39 : 0.5;
  const count = Math.round(length / spacing);
  const capacity = 2 ** Math.ceil(Math.log2(Math.max(16, count + 1)));

  useEffect(() => {
    needsStaticSync.current = true;
  }, [count, capacity, parts, floor]);

  const scratch = useMemo(
    () => ({
      prev: new THREE.Vector3(),
      next: new THREE.Vector3(),
      pose: new THREE.Object3D(),
      base: new THREE.Object3D(),
      tint: new THREE.Color(),
      mint: new THREE.Color('#54ffda'),
    }),
    []
  );
  useFrame(({ clock }) => {
    if (!shell.current || !trim.current || !leds.current) return;
    if (!active && !needsStaticSync.current) return;
    needsStaticSync.current = false;

    const t = clock.elapsedTime;
    const { prev, next, pose, base, tint } = scratch;
    shell.current.count = trim.current.count = leds.current.count = count;
    if (shadows.current) shadows.current.count = count + 1;
    for (let i = 0; i <= count; i++) {
      const d = i * spacing;
      sample(d, pose.position, t);
      const taper = Math.min(1, 0.23 + (length - d) / (display ? 3.3 : 2.3));
      const radius = (display ? 1.43 : 0.97) * taper;
      if (shadows.current) {
        base.position.set(pose.position.x, 0.013, pose.position.z);
        base.rotation.x = -Math.PI / 2;
        base.scale.setScalar(i ? 1.55 * radius : 2);
        base.updateMatrix();
        shadows.current.setMatrixAt(i, base.matrix);
      }
      if (!i) continue;
      sample(d - spacing * 0.48, prev, t);
      sample(d + spacing * 0.48, next, t);
      prev.sub(next);
      pose.scale.set(radius, radius, Math.min(1.15, prev.length() / 0.394) * (0.6 + 0.4 * taper));
      pose.lookAt(prev.add(pose.position));
      if (display) pose.rotateZ(Math.sin(d * 0.58) * 0.46);
      pose.updateMatrix();
      shell.current.setMatrixAt(i - 1, pose.matrix);
      trim.current.setMatrixAt(i - 1, pose.matrix);
      leds.current.setMatrixAt(i - 1, pose.matrix);
      if (display) {
        // Darken the rear coil where it passes under the raised neck.
        const depth = THREE.MathUtils.smoothstep(pose.position.z, -1.8, 1.6);
        tint.setScalar(0.39 + 0.61 * depth);
        shell.current.setColorAt(i - 1, tint);
      }
      tint.setScalar(1 + 0.75 * Math.sin(t * 4 - i * 0.5));
      if (streak) {
        const wave = (0.5 + 0.5 * Math.cos(t * 8 - i * 0.75)) ** 3;
        tint.lerp(scratch.mint, wave * Math.min(1, 0.4 + streak * 0.2));
      }
      leds.current.setColorAt(i - 1, tint);
    }
    shell.current.instanceMatrix.needsUpdate = true;
    if (shell.current.instanceColor) shell.current.instanceColor.needsUpdate = true;
    trim.current.instanceMatrix.needsUpdate = true;
    leds.current.instanceMatrix.needsUpdate = true;
    if (leds.current.instanceColor) leds.current.instanceColor.needsUpdate = true;
    if (shadows.current) shadows.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <instancedMesh ref={shell} args={[parts.shell, undefined, capacity]} frustumCulled={false}>
        <Ceramic />
      </instancedMesh>
      <instancedMesh ref={trim} args={[parts.trim, undefined, capacity]} frustumCulled={false}>
        <meshStandardMaterial color={accent} roughness={0.29} metalness={0.46} />
      </instancedMesh>
      <instancedMesh ref={leds} args={[parts.leds, undefined, capacity]} frustumCulled={false}>
        <meshBasicMaterial color={streak ? '#ffffff' : accent} toneMapped={false} />
      </instancedMesh>
      {floor && (
        <instancedMesh
          ref={shadows}
          args={[undefined, undefined, capacity]}
          frustumCulled={false}
          renderOrder={1}
        >
          <planeGeometry />
          <Glow color="#010205" shadow />
        </instancedMesh>
      )}
    </group>
  );
});
