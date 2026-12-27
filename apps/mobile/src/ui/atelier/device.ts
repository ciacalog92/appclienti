/** Modello in millimetri. +Z indica il dorso. Tutto il modello usa un solo buffer indicizzato.
 * L'ultimo attributo è lo spostamento della singola parte lungo l'asse di montaggio. */
export const STRIDE = 11;
export const material = {
  matte: 0, metal: 1, mirror: 2, rear: 3, lens: 4, screen: 5, circuit: 6, battery: 7, flash: 8,
};
const { matte, metal, mirror, rear, lens, screen, circuit, battery, flash } = material;
const pi = Math.PI;
const champagne = 0xe7bf92, titanium = 0xc3ac93, steel = 0xb9c0cc, gold = 0xe8a958;
const graphite = 0x38383c, black = 0x101116;
export function makeDevice() {
  const values: number[] = [];
  const indices: number[] = [];
  const batches: number[][] = [];
  let layer = 0;
  let axis = 0;
  // I comandi per i pulsanti laterali e la porta USB usano lo stesso profilo delle piastre.
  function part(cx: number, cy: number, cz: number, w: number, h: number, depth: number,
                radius: number, color: number, kind = matte, chamfer = 0, quality = 5) {
    if (radius > Math.min(w,h)*.5+1e-6) throw Error('Raggio del componente non valido');
    const bevel = Math.min(chamfer, depth * 0.49, radius * 0.96);
    const round = radius === w / 2 && w === h;
    if (radius < 1.5) quality=Math.min(quality,2);
    const count = (quality + (round ? 0 : 1)) * 4;
    const r = (color >> 16) / 255, g = (color >> 8 & 255) / 255, b = (color & 255) / 255;
    function vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
      if (axis === 1) values.push(cx + z, cy + y, cz - x, nz, ny, -nx);
      else if (axis === 2) values.push(cx + x, cy - z, cz + y, nx, -nz, ny);
      else values.push(cx + x, cy + y, cz + z, nx, ny, nz);
      values.push(r, g, b, kind, layer);
    }
    const first = values.length / STRIDE;
    const startFace = indices.length;
    const ring = (dz: number, inset: number, radial: number, vertical: number) => {
      const start = values.length / STRIDE;
      for (let k = 0; k < 4; k++) {
        const ox = (k === 1 || k === 2 ? -1 : 1) * (w / 2 - radius);
        const oy = (k > 1 ? -1 : 1) * (h / 2 - radius);
        for (let i = 0; i < quality + (round ? 0 : 1); i++) {
          const a = (k + i / quality) * pi / 2;
          const x = Math.cos(a), y = Math.sin(a);
          vertex(ox + x*(radius-inset), oy + y*(radius-inset), dz, x*radial, y*radial, vertical);
        }
      }
      if (start !== first) {
        for (let i = 0; i < count; i++) {
          const a = start + i, b = start + (i + 1) % count;
          indices.push(a-count, b-count, a, b-count, b, a);
        }
      }
    };
    const z = depth / 2;
    ring(-z, bevel, 0, -1);
    if (bevel) ring(-z + 0.293*bevel, 0.293*bevel, 0.707, -0.707);
    ring(-z + bevel, 0, 1, 0);
    ring(z - bevel, 0, 1, 0);
    if (bevel) ring(z - 0.293*bevel, 0.293*bevel, 0.707, 0.707);
    ring(z, bevel, 0, 1);
    const last = values.length / STRIDE - count;
    for (let i = 1; i < count - 1; i++) {
      indices.push(first, first+i+1, first+i, last, last+i, last+i+1);
    }
    batches.push(indices.splice(startFace));
  }
  function disk(x: number,y: number,z: number,r: number,d: number,color: number,m = metal,edge = 0.09) {
    part(x,y,z,2*r,2*r,d,r,color,m,edge,r > 7 ? 14 : r > 2 ? 8 : 3);
  }
  function screw(x: number, y: number, z: number) {
    disk(x,y,z,1.14,0.42,steel,mirror);
    disk(x,y,z+0.22,0.47,0.07,black,matte,0);
  }
  // OLED, vetro e retro in rame.
  layer = -50;
  part(0,0,-4.28,75.2,154.1,1.58,12.9,0x27272c,mirror,0.62,14);
  part(0,0,-5.06,72.1,151.1,0.22,11.67,black,screen,0.09,14);
  part(0,0,-3.39,72.8,151.3,0.31,11.7,0xb68762,metal,0.14,10);
  part(0,2,-3.17,66,136,0.19,8,graphite,metal,0.08);
  part(1,1,-3,57,110,0.26,6,0x212329,matte,0.1);
  part(-12,-47,-2.62,26,12,0.6,2,0x393336,circuit,0.19);
  for (let i=0;i<15;i++) part(-23+i*1.52,-41,-2.22,0.8,3,0.23,0.25,gold,metal,0,1);
  part(0,66.4,-5.21,23,6,0.3,3,0x040405,matte,0.1);
  disk(-7.6,66.4,-5.4,1.7,0.22,0x1d2544,mirror);

  // Telaio in titanio, pulsanti e griglia inferiore.
  layer = -21;
  part(0,0,-0.75,76,155,6.35,13.2,titanium,metal,0.94,14);
  part(0,0,-3.76,75.8,154.8,0.28,13.1,champagne,mirror,0.13,13);
  part(0,0,2.25,75.56,154.56,0.5,13,champagne,mirror,0.23,12);
  part(0,0,2.49,73.7,152.7,0.38,12.35,0x514d49,metal,0.18,11);
  part(0,0,2.7,71.8,150.5,0.35,11.55,0x191b21,circuit,0.16,11);
  axis = 1;
  for (const sign of [-1,1]) {
    for (const y of [-56,56]) part(sign*38,y,-0.7,5.1,1.28,0.1,0.1,0x60574e,matte,0,1);
    for (const [y,len] of sign<0 ? [[21,21],[-43,16]] : [[45,7],[28,14],[10,14]]) {
      part(sign*38.01,y,-0.75,3.8,len+0.8,0.4,1.86,black,matte,0.13);
      part(sign*38.42,y,-0.75,3.18,len,0.99,1.58,champagne,metal,0.46);
    }
  }
  axis = 2;
  part(0,-77.52,-0.7,13.1,4.4,0.24,2.17,steel,mirror,0.1);
  part(0,-77.69,-0.7,12,3.6,0.16,1.78,black,matte);
  part(0,-77.8,-0.7,8.35,0.69,0.1,0.3,0x716757);
  for(const s of [-1,1]) {
    for(let k=0;k<6;k++) disk(s*(13.9+k*2.35),-77.55,-0.72,0.84,0.21,black,matte,0);
    disk(s*9.5,-77.56,-0.7,0.83,0.25,0x5b4b42,metal);
  }
  axis = 0;
  for (const s of [-1,1]) for (const y of [-61,-29,23,61]) screw(s*34.8,y,2.97);
  part(1,-65,3.13,57,13,1.08,3,0x44464b,metal,0.45);
  part(-7,-65,3.67,32,10,0.36,1.4,0x212329,matte,0.32);
  for(let i=0;i<6;i++) disk(14+i*2.35,-65,3.82,0.89,0.23,black,matte,0);
  // Scheda, fotocamere e batteria si sollevano insieme.
  layer = 11;
  part(26,12,3.73,15.2,105,1.52,3,0x304441,circuit,0.43);
  for(let j=0;j<5;j++){
    const y = 52-j*20;
    part(25.5,y,4.69,11,13,0.77,1.1,j%2 ? steel : graphite,metal,0.29);
    for(const s of [-1,1]) for(let i=0;i<6;i++)
      part(25.5+s*6,y+i*2-5,4.52,1.4,0.98,0.5,0.2,gold,metal,0,1);
  }
  part(-8,-14,3.98,49,82.5,2.2,4.4,graphite,battery,0.87,8);
  part(-9,49,3.97,49,42,2.1,7,0x292a30,metal,0.73);
  for(const [x,y] of [[-21.7,61],[-21.7,37.7],[-2.15,49.35]]){
    disk(x,y,5.08,9.3,1.65,0x6f707a,mirror,0.47);
    disk(x,y,5.99,8.43,0.6,black,metal,0.23);
    disk(x,y,6.31,6.86,0.18,0x111424,lens);
  }
  for(const x of [-30,13,30]) for (const y of [62,-52]) screw(x,y,5);
  layer = 22;
  disk(-3,-8,5.8,22.72,1.04,black,matte);
  for(let i=0;i<10;i++)disk(-3,-8,6.35+i*0.055,22-i*0.92,0.16,i%2?0xefaa53:0xae582b,metal,0.065);
  disk(-3,-8,6.99,12.95,0.39,graphite,metal);
  disk(-3,-8,7.23,11.2,0.2,black,matte);

  // Dorso satinato e gruppo ottico.
  layer = 51;
  part(0,0,2.87,75,154,0.82,12.82,0x28272a,metal,0.28,14);
  part(0,0,3.43,74.9,153.9,0.77,12.86,champagne,mirror,0.33,14);
  part(0,0,3.76,73.6,152.6,0.84,12.4,0xdec09a,rear,0.39,14);
  part(-12,49.4,4.85,45.55,49.1,2.4,11.6,0xb89c7c,metal,1.06,12);
  part(-12,49.4,6.03,44.1,47.73,0.39,10.94,0xdbc0a0,metal,0.17,12);
  for(const [x,y] of [[-21.7,61],[-21.7,37.7],[-2.15,49.35]]){
    disk(x,y,6.45,11.6,0.6,0x665342,metal,0.27);
    disk(x,y,7.42,11.27,1.96,champagne,mirror,0.28);
    disk(x,y,8.50,10.86,0.44,0xfadcb3,metal,0.21);
    disk(x,y,8.71,10.05,0.3,0x131318,mirror);
    disk(x,y,8.92,9.56,0.24,black,lens);
  }
  disk(-1,66.5,6.3,4.15,0.42,0x988264,mirror);
  disk(-1,66.5,6.63,3.7,0.37,0xfaf2d8,flash);
  disk(-1,32,6.35,4.2,0.61,0x252327,mirror);
  disk(-1,32,6.78,3.6,0.34,0x14141b,matte);
  disk(6,37,6.38,0.99,0.54,black,matte);
  // Disegna prima le parti anteriori, così il test di profondità elimina quelle coperte.
  return { vertices: new Float32Array(values), triangles: new Uint32Array(batches.reverse().flat()) };
}
