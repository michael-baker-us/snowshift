import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { paints } from './career.ts'

// The offline bake stores one interleaved mesh per ride. Keep the decoder
// and the studio shaders out of both the home and gameplay bundles.
export async function decode(response: Response) {
  if (!response.ok) throw new Error('Garage model unavailable')
  const [bytes] = await Promise.all([response.arrayBuffer(), MeshoptDecoder.ready])
  const [count, indices, length] = new Uint32Array(bytes, 0, 3)
  if (count > 150000 || indices > 500000 || length + 24 >= bytes.byteLength)
    throw new Error('Invalid garage model')
  const vertices = new Uint8Array(count * 16),
    faces = new Uint8Array(indices * 4)
  MeshoptDecoder.decodeVertexBuffer(vertices, count, 16, new Uint8Array(bytes, 24, length))
  MeshoptDecoder.decodeIndexBuffer(faces, indices, 4, new Uint8Array(bytes, 24 + length))
  return { vertices, faces, dimensions: new Float32Array(bytes, 12, 3).slice() }
}
type Mesh = Awaited<ReturnType<typeof decode>>

// A single small WebGL2 program keeps startup independent of the simulation
// renderer and its material graph. The same projection draws the floor mirror.
const common = `#version 300 es
precision highp float;
uniform vec3 size;
uniform vec2 scale;
uniform vec2 spin;
uniform float layer;
const float pitch=.23;
const float tilt=.97319;
`
const vertex =
  common +
  `
layout(location=0) in vec3 point;
layout(location=1) in vec4 normalAO;
layout(location=2) in vec4 pigment;
out vec3 local, n, view;
out vec4 color;
out float ao;
void main(){
  if(layer==0.){
    vec2 xy = vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
    gl_Position = vec4(xy, .99, 1.);
    return;
  }
  mat2 turn=mat2(spin.x,spin.y,-spin.y,spin.x);
  local=point/16384.;
  view=local;
  view.xz=turn*view.xz;
  n=normalAO.xyz;
  n.xz=turn*n.xz;
  ao=normalAO.w;
  color=pigment;
  float y=view.y*layer-size.y*.5;
  float depth=y*pitch+view.z*tilt;
  gl_Position=vec4(vec2(view.x, y*tilt-view.z*pitch)*scale,-depth,1.-.27*depth);
}`
const fragment =
  common +
  `
in vec3 local, n, view;
in vec4 color;
in float ao;
uniform vec3 team;
uniform vec2 pixels;
out vec4 outputColor;
float band(float d, float w, float blur){return 1.-smoothstep(w,w+blur,abs(d));}

vec3 floorLight(vec2 xy){
  float h=size.y*.5;
  float z=-(xy.y*(1.+.27*h*pitch)+h*tilt)/max(.001,pitch-.27*xy.y*tilt);
  vec2 p=vec2(xy.x*(1.+.27*(h*pitch-z*tilt)),z);
  float r=length(p);
  vec3 dark=vec3(.032,.065,.106);
  vec3 c=dark+vec3(.23,.285,.345)*exp(-2.3*dot(xy,xy));
  c+=vec3(.065,.077,.095)*exp(-30.*pow(abs(xy.y+.02),2.));
  if(r>1.1)return c;
  vec2 foot = mat2(spin.x,-spin.y,spin.y,spin.x)*p/size.xz;
  vec2 q=max(abs(foot)-vec2(.27,.31),0.);
  c*=1.-.84*exp(-10.*dot(q,q));
  c*=1.-.42*exp(-5.*r*r);
  float width=length(fwidth(p))*.5;
  float ring=band(r-.61,.0008,width);
  float angle=atan(p.y,p.x);
  float tick=band(sin(angle*60.),.05,min(1.,width*95.))*band(r-.627,.006,width);
  vec3 trim=vec3(1.,.33,.095);
  c+=vec3(.19,.25,.3)*(ring+tick*.68);
  c+=trim*band(r-.61,.003,width)*smoothstep(.74,.8,cos(angle*4.));
  return c;
}
void main(){
  vec2 xy=(gl_FragCoord.xy/pixels*2.-1.)/scale;
  if(layer==0.){
    outputColor=vec4(floorLight(xy),1.);
    return;
  }
  vec3 N=normalize(n);
  vec3 V=normalize(vec3(0.,pitch,tilt)*3.7-view+vec3(0.,size.y*.5,0.));
  if(dot(V,N)<0.)N=-N;
  vec3 R=reflect(-V,N);
  vec3 base=color.rgb*color.rgb;
  int kind=int(color.a*255.+.5);
  bool factory=team.r<0.;
  bool glass=kind==4;
  if(kind==1&&!factory)base=team*max(base.r,max(base.g,base.b));
  if(kind==6){
    vec3 body=local*4.566+vec3(0.,-.065,.026);
    float s=body.x+body.z*.48+body.y*.26;
    base=s<-.13?vec3(.007,.023,.052):(factory?vec3(.96):team);
    if(abs(s-.04)<.16)base=factory?vec3(1.,.081,.007):vec3(.96);
    if(abs(s+.26)<.052)base=vec3(.005,.63,.62);
    // Apex 17 door plate, projected directly onto the side panels.
    vec2 uv=vec2(-body.z*sign(body.x),body.y-.63)/.55+.5;
    if(abs(body.x)>.92&&all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))){
      base=uv.y>.82?vec3(1.,.12,.014):vec3(.005,.01,.022);
      float x=uv.x-.13*uv.y;
      if(uv.y>.12&&uv.y<.72&&((x>.18&&x<.31)||(x>.39&&x<.78&&uv.y>.61)||abs(x-.38-.45*uv.y)<.073||
        (x>.076&&x<.2&&abs(uv.y-x-.49)<.065)))base=vec3(.9);
    }
  }
  vec3 key=normalize(vec3(-.62,.82,.48));
  float rim=pow(1.-clamp(dot(N,V),0.,1.),4.);
  float gloss=glass?1.:(kind==6?.55:.12);
  vec3 light=mix(vec3(.16,.19,.23),vec3(.56,.66,.82),N.y*.5+.5);
  light+=vec3(1.25,1.17,1.08)*max(0.,dot(N,key));
  light+=vec3(.88,1.05,1.4)*max(0.,dot(N,normalize(vec3(.8,.52,-.68))));
  // Reflected long softboxes over a cool fill and warm edge light.
  float panel=band(R.y-.67,.075,.075)+band(R.x+.87,.04,.04)*smoothstep(-.5,.3,R.y);
  vec3 spec=vec3(.81,.9,1.)*(panel*.74+.09*max(0.,R.y)+rim*.66);
  spec+=vec3(.52,.38,.3)*band(R.x-.94,.015,.034)*smoothstep(-.4,.1,R.y);
  vec3 rgb=(base*light+gloss*spec)*mix(.21,1.,ao*ao);
  if(kind==5)rgb+=base*2.6;
  rgb=sqrt(clamp(rgb*(1.36/(1.+.55*rgb)),0.,1.));
  if(layer<0.)rgb=mix(floorLight(xy),rgb,.28*exp(-local.y*14.));
  outputColor=vec4(rgb,1.);
}`

export function turntable(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'low-power',
  })
  if (!context) throw new Error('WebGL unavailable')
  const gl = context
  const program = gl.createProgram()!
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  gl.linkProgram(program)
  const location = (name: string) => gl.getUniformLocation(program, name)
  let uniforms: Record<string, WebGLUniformLocation | null>
  let disposed = false
  async function ready() {
    const deadline = performance.now() + 10000
    while (!disposed && parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) {
      if (performance.now() > deadline) throw new Error('Garage shader timeout')
      await new Promise(requestAnimationFrame)
    }
    if (disposed) return
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? 'Shader failed')
    gl.useProgram(program)
    uniforms = Object.fromEntries(
      ['size', 'scale', 'spin', 'layer', 'team', 'pixels'].map((name) => [name, location(name)]),
    )
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, 0)
    gl.vertexAttribPointer(1, 4, gl.BYTE, true, 16, 8)
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12)
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i)
    gl.enable(gl.DEPTH_TEST)
  }
  let uploaded: Mesh | undefined
  return {
    ready: ready(),
    draw(mesh: Mesh, angle: number, paint: number) {
      const { size, scale, spin, layer, team, pixels } = uniforms
      if (uploaded !== mesh) {
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW)
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.faces, gl.STATIC_DRAW)
        gl.uniform3fv(size, mesh.dimensions)
        uploaded = mesh
      }
      const dpr = Math.min(devicePixelRatio, 2)
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)),
        h = Math.max(1, Math.round(canvas.clientHeight * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        gl.viewport(0, 0, w, h)
      }
      const fit = Math.min(w * 0.76, (h * 0.82) / (mesh.dimensions[1] + 0.18))
      gl.uniform2f(pixels, w, h)
      gl.uniform2f(scale, (fit * 2) / w, (fit * 2) / h)
      gl.uniform2f(spin, Math.cos(angle), Math.sin(angle))
      const hex = parseInt(paints[paint].color.slice(1), 16)
      const channel = (shift: number) => (((hex >> shift) & 255) / 255) ** 2.2
      gl.uniform3f(team, paint ? channel(16) : -1, channel(8), channel(0))
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.uniform1f(layer, 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      for (const side of [-1, 1]) {
        gl.clear(gl.DEPTH_BUFFER_BIT)
        gl.uniform1f(layer, side)
        gl.drawElements(gl.TRIANGLES, mesh.faces.byteLength / 4, gl.UNSIGNED_INT, 0)
      }
    },
    dispose() {
      disposed = true
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
