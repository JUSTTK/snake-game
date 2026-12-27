import { useFrame } from '@react-three/fiber';
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Point } from '../../types/game';
import type { BarrierAlert } from '../../utils/barriers';
import { buildBarrierGeometry, surface } from './barrierGeometry';

const signal = /* glsl */ `
  uniform vec2 target;
  uniform float severity;
  uniform float time;
  varying float danger;
  varying float charge;
  void signalState() {
    vec2 cell = instanceMatrix[3].xz;
    float selected = 1. - step(.1, distance(target, cell));
    danger = selected * severity * (.91 + .09 * sin(17. * time));
    // Offset each cell so a gentle pulse travels along the wall.
    charge = .5 + .5 * sin(dot(cell, vec2(1.2, .86)) - 2.6 * time);
  }
`;

const vertex = /* glsl */ `
  ${signal}
  attribute float finish;
  varying vec3 panel;
  varying vec3 facing;
  varying vec3 toEye;
  varying float part;
  void main() {
    signalState();
    panel = position;
    part = finish;
    vec3 p = position;
    // Keep the lane behind a wall visible from a low camera.
    float height = mix(.57, 1., smoothstep(.25, .68, abs(viewMatrix[1].z)));
    p.y *= height;
    facing = mat3(instanceMatrix) * vec3(normal.x, normal.y / height, normal.z);
    vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.);
    toEye = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  varying vec3 panel;
  varying vec3 facing;
  varying vec3 toEye;
  varying float part;
  varying float danger;
  varying float charge;

  // Antialias etched features even at full-board zoom.
  float stroke(float d, float radius, float aa) {
    return 1. - smoothstep(radius - aa, radius + aa, d);
  }

  void main() {
    vec3 n = normalize(facing);
    vec3 eye = normalize(toEye);
    vec3 key = normalize(vec3(-.56, .82, .32));
    float sky = max(0., dot(n, key));
    float rim = max(0., dot(n, normalize(vec3(.52, .25, -.72))));
    float spec = pow(max(0., dot(n, normalize(eye + key))), 24.);
    float fresnel = pow(1. - clamp(dot(eye, n), 0., 1.), 3.);
    // A thin skyline reflection breaks across facets as the camera orbits.
    vec3 reflection = reflect(-eye, n);
    float skyline = abs(dot(reflection, vec3(.42,.76,.47)) - .31);
    float sheen = 1. - smoothstep(.0,.17,skyline);
    vec3 metal = vec3(.047,.055,.099) + sky * vec3(.125,.16,.22)
      + rim * vec3(.15,.105,.26) + spec * vec3(.32,.4,.49) + fresnel * vec3(.1,.17,.25)
      + sheen * vec3(.14,.18,.24);
    float alarm = smoothstep(.03, .52, danger);
    vec3 plasma = mix(vec3(.94,.075,.87), vec3(1.,.055,.018), alarm);
    vec3 ice = mix(vec3(.12,.94,1.), vec3(1.,.29,.055), alarm);
    vec3 hot = mix(vec3(1.,.86,1.), vec3(1.,.96,.85), alarm);
    float energy = .82 + .18 * charge + danger * .45;
    vec2 p = abs(panel.xz);
    float u = min(p.x, p.y);
    float v = max(p.x, p.y);
    float h = panel.y;
    float aa = clamp(.54 * length(fwidth(panel)), .001, .038);
    float id = floor(part + .5);
    vec3 color = metal * .22;
    float filament = 0.;

    if (id == ${surface.armor}.) {
      float seam = stroke(abs(h-.512), .006, aa);
      color = metal * (.78 - seam*.52) + plasma * (.048 + .16 * stroke(abs(h-.579), .008, aa));
    } else if (id == ${surface.bevel}.) {
      // Catch the sky on the upper edge and reflect the light from the trench.
      float lip = min(abs(h-.649),min(abs(h-.575),abs(h-.128)));
      float polish = stroke(lip,.007,aa);
      color = metal * (.91 + .22 * sky + .27 * sheen) + vec3(.36,.46,.62) * polish;
      color += plasma * .46 * stroke(v-u, .128, aa) * step(.575, h) * energy;
    } else if (id == ${surface.conduit}.) {
      color = mix(plasma, hot, .33 * charge) * energy;
    } else if (id == ${surface.grille}.) {
      float rib = stroke(abs(fract((h-.19)*19.)-.5), .23, min(.44,aa*19.));
      color = mix(plasma * .83, metal * .4, rib) * energy;
    } else if (id == ${surface.coupler}.) {
      float bar = stroke(abs(h-.284), .024, aa) * stroke(u,.106,aa);
      float halo = stroke(abs(h-.284), .046, aa+.024) * stroke(u,.139,aa+.025);
      color = metal * .13 + ice * (.08 + .27 * halo + .83 * bar) * energy + vec3(.23)*bar;
    } else if (id == ${surface.guard}.) {
      float slit = stroke(v-u,.033,aa) * stroke(abs(h-.269),.085,aa);
      float rail = stroke(abs(v-u-.055),.007,aa);
      color = metal * (.73 + rail * .7) + plasma * (.053 + .96 * slit) * energy;
    } else if (id == ${surface.crown}.) {
      // A pair of cyan ID tabs across the wall, three cut vents along it.
      color = metal * (.51 + .45 * smoothstep(.17,.4,v));
      color += plasma * .26 * (1. - smoothstep(.112,.208,v-u)) * energy;
      float channel = stroke(abs(v-.329),.039,aa) * stroke(u,.14,aa);
      color *= 1. - .78 * channel;
      if (p.y > p.x) {
        float tab = stroke(abs(v-.329),.018,aa) * stroke(u,.095,aa);
        color += ice * (tab + .21 * channel) + vec3(.28)*tab;
      } else {
        float tooth = stroke(min(u,abs(u-.076)),.015,aa);
        color += metal * tooth * channel;
      }
      float bolt = length(vec2(u-.18,v-.367));
      color = mix(color, metal * 1.8, stroke(bolt,.014,aa));
      color += ice * (.08 * stroke(abs(v-.329),.075,aa) * stroke(u,.13,aa));
    } else if (id == ${surface.cap}.) {
      // Glass at the bottom of the X trench, with a bright filament inside.
      float d = (v-u) * .7071;
      float span = u + v;
      float light = stroke(d,.053,aa) * stroke(span,.56,aa);
      filament = stroke(d,.016,aa+.004) * stroke(span,.505,aa);
      float aura = 1. - smoothstep(.002,.068,d);
      vec3 pool = mix(plasma, vec3(.52,.12,1.), (1.-alarm)*span*.75);
      color = vec3(.042,.039,.085) + pool * (.21 + .58*light + .38*aura) * energy;
      color += vec3(.24,.12,.21) * aura;
    }

    float red = .16 + color.r * 1.9 + color.b * .48;
    color = mix(color, vec3(red, color.g*.44, color.b*.21), alarm * .86);
    color += danger * vec3(.20,.014,.008);
    color = mix(color, hot, filament * (.76 + .23 * charge));
    gl_FragColor = vec4(color, 1.);
  }
`;

const spillVertex = /* glsl */ `
  ${signal}
  varying vec2 offset;
  void main() {
    signalState();
    offset = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position.x,.016,-position.y,1.);
  }
`;

const spillFragment = /* glsl */ `
  varying vec2 offset;
  varying float danger;
  varying float charge;
  void main() {
    vec2 p = abs(offset);
    float u = min(p.x,p.y);
    float v = max(p.x,p.y);
    float edge = max(v, .707 * (p.x+p.y) - .1);
    float shadow = 1. - smoothstep(.42,.54,edge);
    float fade = 1. - smoothstep(.42,.84,edge);
    float cyan = 1. - smoothstep(.025,.18,u);
    vec3 tint = mix(vec3(.74,.045,1.),vec3(.04,.68,1.),cyan);
    tint = mix(tint,vec3(1.,.028,.018),smoothstep(.03,.52,danger));
    float glow = fade * fade * (.25 + charge*.09 + danger*.62);
    gl_FragColor = vec4(mix(tint,vec3(.012,.012,.042),shadow),min(1., .74*shadow+glow));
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
