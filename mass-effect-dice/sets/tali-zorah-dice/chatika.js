import { DiceSFX } from "../../../dice-so-nice/api.js";
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Float32BufferAttribute, Group,
  IcosahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, RingGeometry, ShaderMaterial,
  Sprite, SpriteMaterial, Vector2, Vector3
} from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/hood.py.
// Find the numbered triangle after glTF export so its frame follows any roll pose and scale.
const frames = new WeakMap();
function launchFrame(geometry) {
  if (frames.has(geometry)) return frames.get(geometry);
  const { position, uv } = geometry.attributes;
  const index = geometry.index;
  const uvScale = 1024 / 204;
  for (let i = 0; i < index.count; i += 3) {
    const ids = [0, 1, 2].map(k => index.getX(i + k));
    const corners = ids.map(id => new Vector2().fromBufferAttribute(uv, id).multiplyScalar(uvScale));
    // Value 20 occupies column 2, row 1 of the Tali d20 atlas (zero-based).
    if (!corners.every(v => Math.floor(v.x) === 2 && Math.floor(v.y) === 1)) continue;
    const [a,b,c] = corners.map(v => v.sub(new Vector2(2,1)).multiplyScalar(512));
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const det = u.cross(v);
    if (Math.abs(det) < 1000) continue;
    const [p,q,r] = ids.map(id => new Vector3().fromBufferAttribute(position,id));
    q.sub(p); r.sub(p);
    const right = q.clone().multiplyScalar(v.y).addScaledVector(r,-u.y).divideScalar(det);
    const down = r.clone().multiplyScalar(u.x).addScaledVector(q,-v.x).divideScalar(det);
    const origin = p.addScaledVector(right,256-a.x).addScaledVector(down,230.395-a.y);
    const scale = right.length();
    const up = down.negate().normalize();
    const normal = right.normalize().clone().cross(up).normalize();
    const frame = { origin, scale, basis: new Matrix4().makeBasis(right,up,normal) };
    frames.set(geometry,frame);
    return frame;
  }
}

// Truncating the icosahedron makes twenty hexagonal and twelve pentagonal plates.
// Shrink each plate about its own center to expose the luminous field in the gaps.
function projectorShell() {
  const ico=new IcosahedronGeometry(1,0), source=ico.attributes.position;
  const vertices=[], neighbors=[], plates=[];
  function vertexIndex(point) {
    const existing=vertices.findIndex(v=>v.distanceToSquared(point)<1e-8);
    if (existing>=0) return existing;
    neighbors.push(new Set());
    return vertices.push(point)-1;
  }
  const cut=(a,b)=>vertices[a].clone().lerp(vertices[b],1/3).normalize();
  for (let i=0;i<source.count;i+=3) {
    const ids=[0,1,2].map(k=>vertexIndex(new Vector3().fromBufferAttribute(source,i+k)));
    const hex=[];
    for (let j=0;j<3;j++) {
      const a=ids[j],b=ids[(j+1)%3];
      neighbors[a].add(b);neighbors[b].add(a);
      hex.push(cut(a,b),cut(b,a));
    }
    plates.push(hex);
  }
  ico.dispose();
  for (const [i,n] of vertices.entries()) {
    const pent=[...neighbors[i]].map(j=>cut(i,j));
    const x=pent[0].clone().addScaledVector(n,-n.dot(pent[0])).normalize();
    const y=n.clone().cross(x);
    pent.sort((a,b)=>Math.atan2(a.dot(y),a.dot(x))-Math.atan2(b.dot(y),b.dot(x)));
    plates.push(pent);
  }
  const positions=[], relief=[], normals=[];
  function add(point,edge,normal) {
    positions.push(...point.toArray());relief.push(edge);normals.push(...normal.toArray());
  }
  for (const plate of plates) {
    const center=plate.reduce((p,q)=>p.add(q),new Vector3()).divideScalar(plate.length);
    const normal=center.clone().normalize();
    const rim=plate.map(p=>center.clone().lerp(p,.91));
    for (let i=0;i<rim.length;i++) {
      add(center,1,normal); add(rim[i],0,normal); add(rim[(i+1)%rim.length],0,normal);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(positions,3));
  g.setAttribute("normal",new Float32BufferAttribute(normals,3));
  g.setAttribute("inset",new Float32BufferAttribute(relief,1));
  return g;
}

function shellMaterial() {
  return new ShaderMaterial({
    toneMapped:false,uniforms:{time:{value:0}},
    vertexShader:`
      attribute float inset; varying float cell; varying vec3 facing,local;
      void main(){
        cell=inset; local=position; facing=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float time; varying float cell; varying vec3 facing,local;
      void main(){
        float rim=exp(-cell*17.);
        float trace=exp(-abs(cell-.24)*54.);
        float sweep=exp(-abs(local.z-.85*sin(time*3.1)) * 12.);
        float light=max(0.,dot(normalize(facing),normalize(vec3(-.35,.56,.78))));
        vec3 plate=mix(vec3(.065,.011,.14),vec3(.43,.055,.59),light);
        vec3 tint=plate+rim*vec3(.61,.19,.64)+trace*vec3(.14,.025,.28)
                      +sweep*vec3(.25,.075,.29);
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`
  });
}

function halo() {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext("2d"), gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,"rgba(244,103,255,.55)");
  gradient.addColorStop(.57,"rgba(225,64,255,.39)");
  gradient.addColorStop(.76,"rgba(172,39,255,.19)");
  gradient.addColorStop(1,"rgba(121,16,255,0)");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const sprite=new Sprite(new SpriteMaterial({map:new CanvasTexture(canvas),blending:AdditiveBlending,
    depthWrite:false,toneMapped:false,transparent:true}));
  sprite.scale.setScalar(3.45);
  return sprite;
}

function ring(inner,outer,color) {
  return new Mesh(new RingGeometry(inner,outer,64),
    new MeshBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false,blending:AdditiveBlending}));
}

export class DroneSummon extends DiceSFX {
  static id="TaliZorahChatika";
  static specialEffectName="Tali’Zorah · Summon Chatika";

  async play() {
    const die=this.dicemesh;
    if (!die.parent || die.userData.system!=="tali-zorah-dice" ||
        die.notation?.type!=="d20" || Number(die.forcedResult)!==20) return false;
    const frame=launchFrame(die.geometry);
    if (!frame) return false;
    this.root=new Group();
    this.root.name="Tali | Visor projection";
    this.root.position.copy(frame.origin);
    this.root.quaternion.setFromRotationMatrix(frame.basis);
    this.root.scale.setScalar(frame.scale);
    this.drone=new Group();
    this.drone.name="Chatika vas Paus";
    this.shell=new Mesh(projectorShell(),shellMaterial());
    this.core=new Mesh(new IcosahedronGeometry(.92,2),new MeshBasicMaterial({color:0xffa5fa,toneMapped:false}));
    this.aura=halo();
    this.lens=ring(.13,.23,0xffc7ff);
    this.lens.position.z=.975;
    const pupil=new Mesh(new IcosahedronGeometry(.10,1),new MeshBasicMaterial({color:0xfff2ff,toneMapped:false}));
    pupil.position.z=.986;
    this.drone.add(this.aura,this.core,this.shell,this.lens,pupil);
    this.aperture=ring(.76,1,0xdc96ff);
    this.aperture.position.z=1.3;
    this.root.add(this.aperture,this.drone);
    this.root.traverse(o=>{o.layers.mask=die.layers.mask;o.raycast=()=>{};});
    die.add(this.root);
    this.started=performance.now();
    this.update(0);
  }

  update(t) {
    const rise=smooth((t-.14)/.65), recall=smooth((t-1.98)/.63);
    const open=rise*(1-recall);
    const shift=smooth((t-.32)/.9)*(1-recall);
    const hover=Math.sin((t-.59)*7.2)*open;
    this.drone.scale.setScalar((109+6*hover)*open);
    this.drone.visible=open>.001;
    this.drone.position.set(84*shift,130*shift+8*hover,210*open+20*hover);
    this.drone.rotation.set(-.39+.14*hover,.32*Math.sin(3*t),.28*Math.sin(2.8*t));
    this.shell.rotation.set(.21*t,.53*t,-.34*t);
    this.shell.material.uniforms.time.value=t;
    this.aura.material.opacity=.71+.17*Math.sin(8*t);
    const pulse=smooth(t/.18)*(1-smooth((t-2.50)/.18));
    this.aperture.scale.set(30+17*open,13+6*open,1);
    this.aperture.material.opacity=pulse*(.32+.53*(1-open));
  }

  render() {
    const t=(performance.now()-this.started)/1000;
    if(t>=2.7 || !this.dicemesh.parent) return this.destroy();
    this.update(t);
  }

  destroy() {
    if(this.root) {
      this.root.removeFromParent();
      this.aura.material.map.dispose();
      this.root.traverse(o=>{
        // Three.js shares sprite geometry across every sprite in the renderer.
        if(o.isMesh) o.geometry.dispose();
        if(o.material) o.material.dispose();
      });
      this.root=null;
    }
    this.destroyed=true;
  }
}

