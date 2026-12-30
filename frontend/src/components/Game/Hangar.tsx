import { memo } from 'react';

// Two layers of towers share a lit-window pattern. Keep the industrial frame
// separate from the WebGL scene so the showroom still needs just one canvas.
export const Hangar = memo(function Hangar() {
  return (
    <svg
      className="garage-city"
      viewBox="0 0 1440 860"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <pattern id="tower-lights" width="29" height="47" patternUnits="userSpaceOnUse">
          <path stroke="#74c6ef" strokeWidth="3" d="M3 8h5m3 0h5m3 0h4M3 16h5m11 8h5M3 32h13m3 7h4" />
          <path stroke="currentColor" strokeWidth="3" d="M11 24h5M3 39h5m11-23h5" />
        </pattern>
        <linearGradient id="dock-sky" x2="0" y2="1">
          <stop stopColor="#060a13" />
          <stop offset=".6" stopColor="#233855" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".36" />
        </linearGradient>
        <linearGradient id="dock-edge" x2=".4" y2="1">
          <stop stopColor="#314052" />
          <stop offset=".35" stopColor="#151d2b" />
          <stop offset="1" stopColor="#060911" />
        </linearGradient>
        <path
          id="highrise"
          d="M0 680V405H90V490H218V280H255V272H288V495H357V450H450V281H482V426H560V380H580V252H638V429H677V330H755V380H829V519H890V465H1020V429H1170V386H1190V305H1245V417H1278V369H1324V230H1343V215H1378V434H1410V364H1440V680Z"
        />
      </defs>
      <path fill="url(#dock-sky)" d="M0 0h1440v649H0z" />
      <g opacity=".42" transform="translate(20 -65) skewX(-3)">
        <use href="#highrise" fill="#0c1423" />
        <use href="#highrise" fill="url(#tower-lights)" opacity=".45" />
      </g>
      <use href="#highrise" fill="#0b101d" />
      <use href="#highrise" fill="url(#tower-lights)" opacity=".39" />
      <path fill="#0c1320" d="M580 252h24v186h-24zm744-22h26v231h-26zm-134 75h16v142h-16z" />
      <path stroke="#4b7898" strokeWidth="2" d="M608 253v-51m13 51v-84m599 137v-54m135-36v-82" />
      <path stroke="currentColor" strokeWidth="4" d="M608 204v-5m13-26v-6m599 87v-6m135-110v-7" />
      <path stroke="#5eeaf5" strokeWidth="2" opacity=".8" d="M590 257v113m607-59v114m134-182v106" />
      <g transform="translate(1356 245) skewY(-12)">
        <path fill="#0d1521" stroke="#5eeaf5" d="M0 0h39v110H0z" />
        <path stroke="currentColor" strokeWidth="6" d="M9 16h21M9 27h21M9 38h21" />
        <path stroke="#b8e2ed" strokeWidth="2" d="M10 90V54h18l-18 34h18" />
      </g>
      <path fill="#070b14" d="M0 602H1440V860H0z" />
      <path stroke="#304157" strokeWidth="3" d="M0 597h1440M0 613h1440M0 660h1440M0 748h1440" />
      <path stroke="currentColor" strokeDasharray="126 28 18 6 8 76" strokeWidth="4" d="M0 621h1440" />
      <g transform="translate(1440 620)">
        <path fill="#080d16" stroke="#303b4b" strokeWidth="2" d="M15 0H-98l12-33 23-5v-82l-15-23v-51l70 8L9-93Z" />
        <g className="service-arm">
          <path d="M-34-121 -137-253 -153-294 -127-316 -97-309 -1-178Z" stroke="#48566c" strokeWidth="3" fill="url(#dock-edge)"/>
          <path d="M-45-146 -126-263" stroke="#141922" strokeWidth="13" />
          <path d="M-45-146 -126-263" stroke="currentColor" strokeWidth="5" strokeDasharray="37 7 5 7 5 7 25 60"/>
          <path d="M-138-281 -206-391 -186-400 -102-309Z" fill="url(#dock-edge)" stroke="#34445f" strokeWidth="2" />
          <circle cx="-122" cy="-288" r="30" fill="#111927" stroke="#39475e" strokeWidth="4"/>
          <circle cx="-122" cy="-288" r="17" stroke="currentColor" strokeDasharray="20 5" strokeWidth="3" />
          <path d="M-186-381 -242-418 -228-431 -170-407Z" fill="#161e2b" stroke="#364253" strokeWidth="3"/>
          <path d="M-203-397 -222-410" stroke="#9ee1fa" strokeWidth="5" />
        </g>
        <circle cx="-31" cy="-154" r="46" stroke="#3c4c63" strokeWidth="3" fill="#121725" />
        <circle cx="-31" cy="-154" r="28" stroke="#6ebddc" strokeWidth="5" fill="#070c12" />
      </g>
      <path fill="url(#dock-edge)" stroke="#384253" d="M0 0h1440v38h-194l-34 30H830l-75 89H0Z" />
      <path stroke="#070b15" strokeWidth="11" d="M0 139h739l75-94h406" />
      <path stroke="currentColor" strokeWidth="4" d="M632 140h106l75-94h40m12 0h9m12 0h9" />
      <path d="M650 153Q690 348 757 153M656 153Q704 265 760 144" stroke="#080d14" strokeWidth="4" fill="none" />
    </svg>
  );
});
