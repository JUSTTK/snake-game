import { useFrame } from '@react-three/fiber';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Point } from '../../types/game';
import type { BarrierAlert } from '../../utils/barriers';
import { buildBarrierGeometry, surface } from './barrierGeometry';

const warn = `
 uniform vec2 target;
 uniform float severity;
 uniform float time;
 varying float danger;
 void alertCell(){
   float activeCell = 1. - step(.1, distance(target,instanceMatrix[3].xz));
   danger = activeCell * severity * (.91 + .09 * sin(17. * time));
 }
`;

const vertex = `
  ${warn}
  attribute float finish;
  varying vec3 panel;
  varying vec3 facing;
  varying float part;
  void main() {
    alertCell();
    panel = position;
    facing = mat3(instanceMatrix) * normal;
    part = finish;
    vec3 p = position;
    // Reduce occlusion of the lane behind a wall at shallow viewing angles.
    p.y *= mix(.57,1.,smoothstep(.25,.68,abs(viewMatrix[1].z)));
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p,1.);
  }
`;

const fragment = `
  varying vec3 panel;
  varying vec3 facing;
  varying float part;
  varying float danger;
  void main(){
    vec3 key = normalize(vec3(-.53,.87,.38));
    vec3 rim = normalize(vec3(.5,.3,-.7));
    float sky = max(0.,dot(facing,key));
    float edge = max(0.,dot(facing,rim));
    vec3 steel = vec3(.11,.15,.23) + sky * vec3(.19,.22,.24) + edge * vec3(.12,.21,.33);
    float red = smoothstep(.0,.7,danger);
    vec3 paint = mix(vec3(1.,.695,.145),vec3(1.,.11,.095),red);
    vec3 light = mix(vec3(1.,.53,.065),vec3(1.,.025,.045),red);
    float id = floor(part+.5);
    float line = (panel.x + .72 * panel.z)*3.3;
    float aa = clamp(fwidth(line)*.48,.002,.249);
    float band = smoothstep(.24-aa,.24+aa,abs(fract(line)-.5));
    vec3 color = steel*.28;
    if(id == ${surface.armor}.) color = steel*.74;
    if(id == ${surface.bevel}.) color = steel + vec3(.18,.16,.12)*pow(sky,8.);
    if(id == ${surface.vent}.) {
      float slat = smoothstep(.3,.48,abs(fract(panel.y*16.)-.5));
      color = steel*(.21+.53*slat) + light * (1. - smoothstep(.0,.059,min(abs(panel.y-.205),abs(panel.y-.421))))*.43;
    }
    if(id == ${surface.lamp}.) color = light + vec3(.23,.18,.12)*(.9+danger);
    if(id == ${surface.stripe}.) color = paint;
    if(id == ${surface.bolt}.) color = vec3(.72,.81,.9);
    if(id == ${surface.cap}.) {
      float inset = 1. - .29 * smoothstep(.24,.32,max(abs(panel.x),abs(panel.z)));
      color = mix(vec3(.065,.089,.135),paint,band)*inset;
      color += .075 * smoothstep(-.2,.4,panel.z-panel.x);
    }
    color += danger * vec3(.54,.045,.03);
    gl_FragColor = vec4(color,1.);
  }
`;

const spillVertex = `
  ${warn}
  varying vec2 offset;
  void main(){
    alertCell();
    offset = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position.x,.016,-position.y,1.);
  }
`;
const spillFragment = `
  varying vec2 offset;
  varying float danger;
  void main(){
    vec2 p = abs(offset);
    float d = max(max(p.x,p.y),.707*(p.x+p.y)+.1);
    float shadow = 1. - smoothstep(.44,.57,d);
    float glow = 1. - smoothstep(.45,.87,d);
    vec3 tint = mix(vec3(1.,.41,.07),vec3(1.,.018,.026),smoothstep(0.,.7,danger));
    gl_FragColor = vec4(mix(tint,vec3(.015,.02,.045),shadow), .7*shadow+glow*(.18+danger*.58));
  }
`;

interface BarrierProps {
  obstacles: Point[];
  alert?: BarrierAlert;
  cellSize: number;
  low: boolean;
}

export const ArenaBarriers = React.memo(function ArenaBarriers({
  obstacles,
  alert,
  cellSize,
  low,
}: BarrierProps) {
  const hull = useRef<THREE.InstancedMesh>(null);
  const glow = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(buildBarrierGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const uniforms = useMemo(
    () => ({
      target: { value: new THREE.Vector2(-1, -1) },
      severity: { value: 0 },
      time: { value: 0 },
    }),
    []
  );

  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const occupied = new Set(obstacles.map((p) => p.x + ',' + p.y));
    obstacles.forEach(({ x, y }, i) => {
      const vertical = occupied.has(x + ',' + (y - 1)) || occupied.has(x + ',' + (y + 1));
      matrix.makeRotationY(vertical ? Math.PI / 2 : 0).setPosition(x + 0.5, 0, y + 0.5);
      hull.current?.setMatrixAt(i, matrix);
      glow.current?.setMatrixAt(i, matrix);
    });
    for (const mesh of [hull.current, glow.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [obstacles, low]);

  useFrame(({ clock }) => {
    uniforms.time.value = clock.elapsedTime;
    uniforms.severity.value = alert ? 1 - alert.steps * 0.15 : 0;
    if (alert) uniforms.target.value.set(alert.cell.x + 0.5, alert.cell.y + 0.5);
  });
  return (
    <group scale={cellSize}>
      <instancedMesh ref={hull} args={[geometry, undefined, obstacles.length]}>
        <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} />
      </instancedMesh>
      {!low && (
        <instancedMesh ref={glow} args={[undefined, undefined, obstacles.length]}>
          <planeGeometry args={[1.76, 1.76]} />
          <shaderMaterial
            transparent
            depthWrite={false}
            uniforms={uniforms}
            vertexShader={spillVertex}
            fragmentShader={spillFragment}
          />
        </instancedMesh>
      )}
    </group>
  );
});
