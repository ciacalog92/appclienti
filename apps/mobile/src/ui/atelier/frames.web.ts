/** Vista a fotogrammi generati dallo stesso modello, per browser lenti o senza WebGL.
 * Ogni foglio è 8 × 4. Le pose vengono selezionate dalla posizione del dito.
 */
const sheets = [
  require('../../../assets/atelier-opening.webp'),
  require('../../../assets/atelier-back.webp'),
  require('../../../assets/atelier-inside.webp'),
];

export function createFrames(element: HTMLCanvasElement, repaint: ()=>void, fail: ()=>void) {
  const ctx=element.getContext('2d');
  if (!ctx) return null;
  let index=-1, disposed=false;
  const images=sheets.map(asset=>{
    const image=new Image();
    image.onload=()=>{ if (!disposed) repaint(); };
    image.onerror=()=>{ if (!disposed) fail(); };
    image.src=String(asset);
    return image;
  });
  return {
    draw(width:number,height:number,p:number,yaw:number) {
      const spin=Math.round((yaw / (2*Math.PI))*32);
      const rotating=Math.abs(spin)>0 && (p<.1 || p>.9);
      const sheet=rotating ? (p>.5?2:1) : 0;
      const frame=rotating ? ((spin%32)+32)%32 : Math.round(p*31);
      const source=images[sheet];
      if (!source?.naturalWidth) return false;
      const w=Math.round(width*1.6), h=Math.round(height*1.6);
      if (w!==element.width || h!==element.height) {
        element.width=w;
        element.height=h;
        index=-1;
      }
      if (index!==sheet*32+frame) {
        index=sheet*32+frame;
        const t=rotating?sheet-1:frame/31;
        const center=.686-.020*t*t*(3-2*t);
        const zoom=Math.min(w*.61,h*.916)/(624*.61);
        ctx.clearRect(0,0,w,h);
        ctx.drawImage(source,(frame%8)*440,Math.floor(frame/8)*448,440,448,
          Math.round(center*w-(center*624-184)*zoom),Math.round(h*.486-448*.486*zoom),
          440*zoom,448*zoom);
      }
      return true;
    },
    dispose() {
      disposed=true;
      images.length=0;
    },
  };
}
