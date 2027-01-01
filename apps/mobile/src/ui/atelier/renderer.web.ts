import { makeDevice, STRIDE } from './device';
import { vertex, fragment } from './shaders';

/** Un solo programma, una chiamata di disegno per fotogramma e nessuna rete. */
export function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram()!;
  const shaders: WebGLShader[] = [];
  const buffers: WebGLBuffer[] = [];
  const mark = gl.createTexture();
  function dispose() {
    for (const b of buffers) gl!.deleteBuffer(b);
    for (const shader of shaders) gl!.deleteShader(shader);
    gl!.deleteTexture(mark);
    gl!.deleteProgram(program);
  }
  function compile(type: number, src: string) {
    const shader = gl!.createShader(type)!;
    shaders.push(shader);
    gl!.shaderSource(shader, src);
    gl!.compileShader(shader);
    gl!.attachShader(program, shader);
  }
  try {
    compile(gl.VERTEX_SHADER, vertex);
    compile(gl.FRAGMENT_SHADER, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(shaders.map(s => gl.getShaderInfoLog(s)).join(' '));
    }
    gl.useProgram(program);
    const { vertices, triangles } = makeDevice();
    for (const [type, data] of [[gl.ARRAY_BUFFER, vertices], [gl.ELEMENT_ARRAY_BUFFER, triangles]] as const) {
      const buf = gl.createBuffer()!;
      buffers.push(buf);
      gl.bindBuffer(type, buf);
      gl.bufferData(type, data, gl.STATIC_DRAW);
    }
    [3,3,3,1,1].forEach((size,i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,size,gl.FLOAT,false,STRIDE*4,4*[0,3,6,9,10][i]);
    });
    const stamp = document.createElement('canvas');
    stamp.width = 512;
    stamp.height = 1024;
    const c = stamp.getContext('2d')!;
    c.fillStyle = '#000';
    c.fillRect(0,0,512,1024);
    c.translate(185,499);
    c.scale(3,3);
    c.fillStyle = '#fff';
    c.fill(new Path2D('M2 5h14c11 0 14 11 8 16 8 5 5 18-7 18H2V25l7 4v3h8a3.8 3.8 0 0 0 0-7H9l-7-4zm7 7v6h7a3 3 0 0 0 0-6zM23.5 5H48l-4 7h-5v27h-7V12h-2.5a15 15 0 0 0-6-7'), 'evenodd');
    gl.bindTexture(gl.TEXTURE_2D,mark);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,stamp);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const viewport = gl.getUniformLocation(program, 'viewport');
    const turn = gl.getUniformLocation(program, 'turn');
    const progress = gl.getUniformLocation(program, 'progress');
    function draw(width: number, height: number, opening: number, yaw: number, pitch: number) {
      const ratio = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1), 1040 / width);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl!.viewport(0,0,w,h);
      }
      gl!.uniform2f(viewport,width,height);
      gl!.uniform2f(turn,yaw,pitch);
      gl!.uniform1f(progress,opening);
      gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
      gl!.drawElements(gl!.TRIANGLES,triangles.length,gl!.UNSIGNED_INT,0);
    }
    return { draw, dispose };
  } catch (error) {
    dispose();
    if (__DEV__) console.warn('Grafica 3D non disponibile', error);
    return null;
  }
}
