import { createFrames } from './frames.web';
import { createRenderer } from './renderer.web';

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function scrollContainer(node: HTMLElement) {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
}

/** Una sola animazione locale per gesto. Lo scroll non aggiorna l'albero React. */
export function connectScene(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  sheet: HTMLCanvasElement,
  toggle: HTMLButtonElement,
  turn: HTMLButtonElement,
  announce: (expanded: boolean, interactive: boolean) => void,
) {
  const box = scrollContainer(root);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const signalOwner = new AbortController();
  const options = { signal: signalOwner.signal };
  let scene: ReturnType<typeof createRenderer> = null;
  let frames: ReturnType<typeof createFrames> = null;
  let slowFrames=0;
  let entered = false, inView = true, canRender = false, open = false;
  let request = 0, previous = 0, width = 0, height = 0, travel = 1;
  let progress = 0, target = 0, spin = 0, goal = 0, tilt = 0, pitch = 0, hover = 0;
  let manual: boolean | null = null;
  let pointer: {id:number; x:number; y:number; start:number; moved:boolean} | null = null;
  let ignoreClick = false;
  const draw = () => {
    if (!width || !height) return;
    if (frames) {
      if (!frames.draw(width,height,progress,spin)) return;
      if (root.dataset.frames!=='true') {
        root.dataset.frames='true';
        scene?.dispose();
        scene=null;
      }
    } else scene?.draw(width,height,progress,spin,tilt);
    if (root.dataset.live!=='true') root.dataset.live='true';
  };
  function animate(now: number) {
    request = 0;
    if (!inView || document.hidden || !canRender) return;
    if (!frames && scene) {
      // Adattamento ai tempi effettivi dei fotogrammi. Non si identifica la GPU.
      slowFrames=now-previous>76 ? slowFrames+1 : 0;
      if (slowFrames>=2) useFrames();
    }
    const dt = clamp(now-previous || 16, 5, 90);
    previous = now;
    const damp = (a: number,b: number,ms: number) => Math.abs(b-a)<.001 ? b : b+(a-b)*Math.exp(-dt/ms);
    progress = damp(progress, target, manual === null ? 48 : 128);
    spin = damp(spin,goal+hover, pointer?.moved ? 30 : 105);
    tilt = damp(tilt,pitch,110);
    draw();
    if (progress!==target || spin!==goal+hover || tilt!==pitch) schedule();
  }
  function schedule() {
    if (!request && canRender && !document.hidden && inView) {
      if (performance.now()-previous > 95) previous = performance.now()-16;
      request = requestAnimationFrame(animate);
    }
  }
  function state(next: number) {
    target = next;
    const nextOpen = target > (open ? .38 : .58);
    if (nextOpen !== open) {
      open = nextOpen;
      announce(open,canRender);
    }
    if (!canRender) progress = next;
    schedule();
  }
  // I fogli di riserva mostrano la rotazione alle due estremità della corsa.
  // Se il dito si ferma a metà, completa la posa prima di girare il modello.
  function prepareTurn() {
    if (frames && target > 0 && target < 1) state(Number(open));
  }
  let lastY = 0;
  function onScroll() {
    const y = Math.max(0,box?.scrollTop ?? 0);
    if (y < lastY && y < 2) manual = null;
    if (manual === false && y > lastY && y>3) manual = null;
    if (y<64 || lastY<64) root.style.setProperty('--guide', String(clamp(1-y/32)));
    lastY = y;
    if (!canRender) return;
    const next = manual === null ? clamp(y/travel) : Number(manual);
    if (next === target) return;
    if (!pointer) {
      // Riporta il modello nella posizione iniziale per l'esploso.
      goal = 0;
      hover = 0;
      pitch = 0;
    }
    state(next);
  }
  function measure() {
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    travel=Math.max(1,root.clientHeight-height+39);
    onScroll();
    schedule();
  }
  function useFrames() {
    frames=createFrames(sheet,schedule,()=>{
      frames?.dispose();
      frames=null;
      canRender=!!scene;
      root.dataset.frames='false';
      root.dataset.motion=String(canRender);
      root.dataset.live='false';
      announce(open,canRender);
      schedule();
    });
  }
  function setup() {
    if (request) cancelAnimationFrame(request);
    request=0;
    scene?.dispose();
    scene=null;
    frames?.dispose();
    frames=null;
    slowFrames=0;
    root.dataset.frames='false';
    canRender=false;
    root.dataset.live='false';
    if (!reduce.matches) {
      try { scene=createRenderer(canvas); } catch { scene=null; }
    }
    if (!scene && !reduce.matches) useFrames();
    canRender=!!scene || !!frames;
    root.dataset.motion=String(canRender);
    announce(open,canRender);
    measure();
    if (!entered && scene) { spin=-.44; tilt=.13; }
    entered=true;
    schedule();
  }
  const visible = new IntersectionObserver(([entry])=>{
    inView=entry.isIntersecting;
    if (inView) { measure(); schedule(); }
  });
  const resize = new ResizeObserver(measure);
  resize.observe(canvas);
  resize.observe(root);
  visible.observe(root);
  box?.addEventListener('scroll', onScroll, {passive:true,...options});
  document.addEventListener('visibilitychange',schedule,options);
  reduce.addEventListener('change',setup,options);
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    scene=null;
    if (!frames && !reduce.matches) useFrames();
    canRender=!!frames;
    root.dataset.live='false';
    root.dataset.motion=String(canRender);
    announce(open,canRender);
    schedule();
  },options);
  canvas.addEventListener('webglcontextrestored',setup,options);
  toggle.addEventListener('click',()=>{
    manual=!open;
    goal=0; hover=0; pitch=0;
    state(Number(manual));
    if (!manual && canRender && box && box.scrollTop>1) box.scrollTo({top:0,behavior:'smooth'});
  },options);
  turn.addEventListener('pointerdown',e=>{
    if (!canRender || !e.isPrimary || e.button!==0) return;
    ignoreClick=false;
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY,start:spin,moved:false};
    turn.setPointerCapture(e.pointerId);
    hover=0;
  },options);
  turn.addEventListener('pointermove',e=>{
    if (!canRender) return;
    if (!pointer) {
      if (e.pointerType==='mouse') {
        const rect=turn.getBoundingClientRect();
        hover=clamp((e.clientX-rect.left)/rect.width-.5,-.5,.5)*.49;
        pitch=clamp((e.clientY-rect.top)/rect.height-.5,-.5,.5)*.25;
        schedule();
      }
      return;
    }
    if (pointer.id!==e.pointerId) return;
    const dx=e.clientX-pointer.x;
    if (!pointer.moved && (Math.abs(dx)<5 || Math.abs(dx)<Math.abs(e.clientY-pointer.y))) return;
    if (!pointer.moved) prepareTurn();
    pointer.moved=true;
    ignoreClick=true;
    goal=pointer.start+dx*2*Math.PI/Math.max(180,width*.7);
    pitch=clamp((e.clientY-pointer.y)/height*.48,-.17,.17);
    schedule();
  },options);
  function release() {
    if (pointer?.moved) {
      const turns=Math.round(goal/(Math.PI*2))*Math.PI*2;
      goal-=turns; spin-=turns;
    }
    pointer=null;
    hover=0; pitch=0;
    schedule();
  }
  turn.addEventListener('pointerup',release,options);
  turn.addEventListener('pointercancel',release,options);
  turn.addEventListener('lostpointercapture',release,options);
  turn.addEventListener('pointerleave',()=>{ if (!pointer) release(); },options);
  turn.addEventListener('click',e=>{
    if (ignoreClick && e.detail) { ignoreClick=false; return; }
    prepareTurn();
    goal+=Math.PI;
    if (goal>Math.PI+.01) {goal-=Math.PI*2; spin-=Math.PI*2;}
    schedule();
  },options);
  turn.addEventListener('keydown',e=>{
    if (e.key==='ArrowRight' || e.key==='ArrowLeft') {
      e.preventDefault();
      prepareTurn();
      goal+=(e.key==='ArrowRight'?1:-1)*Math.PI/6;
      schedule();
    } else if (e.key==='Home') {e.preventDefault(); goal=0; schedule();}
  },options);
  setup();
  return ()=>{
    signalOwner.abort();
    if (request) cancelAnimationFrame(request);
    resize.disconnect();
    visible.disconnect();
    scene?.dispose();
    frames?.dispose();
  };
}
