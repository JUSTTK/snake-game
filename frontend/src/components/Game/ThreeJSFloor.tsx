import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

interface ThreeJSFloorProps {
  width: number;
  height: number;
  streak?: number;
  cellSize: number;
}

const deck = /* glsl */ `
  uniform vec2 grid;
  uniform float combo;
  uniform float phase;
  varying vec2 vUv;
  void main(){
    vec2 cells=vUv*grid;
    vec2 border=min(cells,grid-cells);
    vec2 d=abs(fract(cells-.5)-.5);
    vec2 pixel=max(fwidth(cells),vec2(.001));
    vec2 line=1.-smoothstep(vec2(.003),pixel*1.2+.003,d);
    vec2 sector=abs(fract(cells/5.-.5)-.5)*5.;
    vec2 major=1.-smoothstep(vec2(.008),pixel*1.4+.008,sector);
    float seam=max(line.x,line.y);
    float joint=max(major.x,major.y);
    float dotGrid=1.-smoothstep(.02,.03+length(pixel)*.5,length(d));
    float edge=min(border.x,border.y);
    float checker=mod(floor(cells.x)+floor(cells.y),2.);
    vec3 base=mix(vec3(.048,.075,.117),vec3(.065,.098,.145),checker);
    base+=vec3(.04,.064,.082)*exp(-2.8*length(vUv-.5));
    base+=vec3(.02,.07,.105)*exp(-min(d.x,d.y)*10.);
    base+=seam*vec3(.07,.14,.19)+joint*vec3(.044,.12,.16);
    base+=dotGrid*vec3(.32,.42,.47);
    // Unambiguous danger strip on the last playable row.
    base+=vec3(.26,.052,.012)*exp(-edge*1.75);
    base+=vec3(.51,.19,.033)*(1.-smoothstep(.018,.046,edge));
    float stripe=step(.5,fract((cells.x+cells.y)*1.8));
    base+=vec3(.34,.14,.018)*stripe*step(.085,edge)*step(edge,.17);
    if (combo > 0.) {
      float band = pow(.5+.5*cos(length(cells-grid*.5)*2.-phase*4.), 5.);
      base += vec3(.01,.45,.34)*combo*band*(.2*joint+exp(-edge*3.));
    }
    gl_FragColor=vec4(base,1.);
  }
`;

const wall = /* glsl */ `
  varying vec2 vUv;
  uniform float time;
  void main(){
    float light=pow(.5+.5*sin(vUv.x*70.-time*2.),9.);
    float rim=pow(vUv.y,12.);
    float bars=step(.7,fract(vUv.x*40.));
    float a=.03+rim*.57+exp(-6.*vUv.y)*.38+bars*.027;
    gl_FragColor=vec4(vec3(1.,.32+rim*.2+light*.22,.12),a);
  }
`;

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

export const ThreeJSFloor: React.FC<ThreeJSFloorProps> = ({ width, height, cellSize, streak = 0 }) => {
  const uniforms = useMemo(
    () => ({ grid: { value: new THREE.Vector2(width, height) }, combo: { value: 0 }, phase: { value: 0 } }),
    [width, height]
  );
  const time = useRef({ time: { value: 0 } });
  useFrame(({ clock }) => {
    time.current.time.value = clock.elapsedTime;
    uniforms.phase.value = clock.elapsedTime;
    uniforms.combo.value = Math.min(1, streak / 3);
  });
  return (
    <group scale={cellSize}>
      <mesh position={[width / 2, -0.44, height / 2]}>
        <boxGeometry args={[width + 0.9, 0.8, height + 0.9]} />
        <meshStandardMaterial color="#111825" roughness={0.55} metalness={0.5} />
      </mesh>
      <mesh position={[width / 2, -0.61, height / 2]}>
        <boxGeometry args={[width + 0.94, 0.07, height + 0.94]} />
        <meshBasicMaterial color="#ff6933" toneMapped={false} />
      </mesh>
      <mesh position={[width / 2, 0, height / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, height]} />
        <shaderMaterial vertexShader={vertex} fragmentShader={deck} uniforms={uniforms} />
      </mesh>
      {[
        [0, 0, width],
        [width, 0, height],
        [width, height, width],
        [0, height, height],
      ].map(([x, z, size], i) => (
        <group position={[x, 0, z]} rotation={[0, (-i * Math.PI) / 2, 0]} key={i}>
          <mesh position={[size / 2, 0.23, -0.054]}>
            <planeGeometry args={[size, 0.46]} />
            <shaderMaterial
              vertexShader={vertex}
              fragmentShader={wall}
              uniforms={time.current}
              transparent
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
          <mesh position={[size / 2, 0.02, -0.205]}>
            <boxGeometry args={[size, 0.11, 0.32]} />
            <meshStandardMaterial color="#334155" roughness={0.3} metalness={0.66} />
          </mesh>
          <mesh position={[-0.19, 0.21, -0.19]}>
            <cylinderGeometry args={[0.32, 0.38, 0.64, 8]} />
            <meshStandardMaterial color="#394657" metalness={0.5} />
          </mesh>
          <mesh position={[-0.19, 0.46, -0.19]}>
            <cylinderGeometry args={[0.34, 0.345, 0.085, 8]} />
            <meshBasicMaterial color="#ff7744" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
