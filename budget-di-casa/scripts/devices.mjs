/* Schermate di avvio per iOS (apple-touch-startup-image): una per formato di iPhone, in verticale.
   w/h in punti CSS, dpr = densità. Usato da icons.mjs (genera i PNG) e da build.mjs (scrive i <link>). */
export const STARTUP_DEVICES = [
  { w: 440, h: 956, dpr: 3 }, // iPhone 16 Pro Max
  { w: 402, h: 874, dpr: 3 }, // iPhone 16 Pro
  { w: 430, h: 932, dpr: 3 }, // iPhone 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  { w: 393, h: 852, dpr: 3 }, // iPhone 14 Pro, 15, 15 Pro, 16
  { w: 428, h: 926, dpr: 3 }, // iPhone 12/13 Pro Max, 14 Plus
  { w: 390, h: 844, dpr: 3 }, // iPhone 12, 13, 14, 12/13 Pro
  { w: 375, h: 812, dpr: 3 }, // iPhone X, XS, 11 Pro, 12/13 mini
  { w: 414, h: 896, dpr: 3 }, // iPhone XS Max, 11 Pro Max
  { w: 414, h: 896, dpr: 2 }, // iPhone XR, 11
  { w: 375, h: 667, dpr: 2 }  // iPhone 8, SE (2a e 3a gen.)
];

export const startupFile = d => 'splash-' + d.w * d.dpr + 'x' + d.h * d.dpr + '.png';
export const startupMedia = d => 'screen and (device-width: ' + d.w + 'px) and (device-height: ' + d.h + 'px) and (-webkit-device-pixel-ratio: ' + d.dpr + ') and (orientation: portrait)';
