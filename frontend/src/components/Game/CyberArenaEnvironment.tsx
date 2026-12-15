import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';

interface CyberArenaEnvironmentProps {
  width: number;
  height: number;
  cellSize: number;
}

// Batch the entire skyline into a single draw. Vary floor/window density by
// the physical dimensions of each building, and fade distant facades into haze.
const vertex = /* glsl */ `
  varying vec2 facade;
  varying vec3 pos;
  varying vec3 tint;
  varying float light;
  varying float depth;
  varying float roof;
  void main(){
    pos=(instanceMatrix*vec4(position,1.)).xyz;
    roof=max(normal.y,0.);
    facade=vec2(abs(normal.x)>.5?pos.z:pos.x,pos.y);
    light=.54+dot(normal,vec3(.21,.32,-.12));
    tint=instanceColor;
    vec4 mv=modelViewMatrix*vec4(pos,1.);
    depth=-mv.z;
    gl_Position=projectionMatrix*mv;
  }
`;
const fragment = /* glsl */ `
  varying vec2 facade;
  varying vec3 pos;
  varying vec3 tint;
  varying float light;
  varying float depth;
  varying float roof;
  float hash(vec2 p) {
    vec3 v=fract(p.xyx*.1031);
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  void main() {
    vec2 grid=mix(facade*vec2(4.,3.),pos.xz*2.,roof);
    vec2 f=abs(fract(grid)-.5);
    float rnd=hash(floor(grid));
    float lit=step(.74+roof*.23,rnd);
    float window=(1.-smoothstep(.22,.43,f.x))*(1.-smoothstep(.12,.35,f.y));
    float fade=smoothstep(-13.,2.,pos.y);
    vec3 dark=vec3(.053,.085,.143)*light;
    vec3 color=dark+tint*(window*lit*.62+.022)*fade;
    gl_FragColor=vec4(mix(color,vec3(.059,.087,.15),smoothstep(20.,64.,depth)),1.);
  }
`;

export function CyberArenaEnvironment({ width, height, cellSize }: CyberArenaEnvironmentProps) {
  const towers = useRef<THREE.InstancedMesh>(null);
  const count = 240;
  useLayoutEffect(() => {
    const mesh = towers.current;
    if (!mesh) return;
    let seed = 373;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const matrix = new THREE.Matrix4();
    const palette = ['#78ccff', '#c6d8f7', '#ef9e73', '#7f89e9'].map((c) => new THREE.Color(c));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x = Math.cos(a),
        z = Math.sin(a);
      const edge = Math.min(width / 2 / Math.abs(x), height / 2 / Math.abs(z));
      const range = 4 + 30 * rng();
      const top = -2.5 + rng() * range * 0.52;
      const h = 19 + top;
      matrix
        .makeScale(1.2 + rng() * 2.2, h, 1.2 + rng() * 2.2)
        .setPosition(width / 2 + x * (edge + range), top - h * 0.5, height / 2 + z * (edge + range));
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, palette[Math.floor(rng() * palette.length)]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [width, height]);

  return (
    <instancedMesh ref={towers} scale={cellSize} args={[undefined, undefined, count]}>
      <boxGeometry />
      <shaderMaterial vertexShader={vertex} fragmentShader={fragment} />
    </instancedMesh>
  );
}
