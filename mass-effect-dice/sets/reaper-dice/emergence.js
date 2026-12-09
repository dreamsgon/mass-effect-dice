import { DiceSFX } from "../../../dice-so-nice/api.js";
import { AdditiveBlending, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, SphereGeometry, 
         RingGeometry, Vector2, Vector3 } from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/carapace.py.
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
    // Value 20 occupies column 2, row 1 of the Reaper d20 atlas (zero-based).
    if (!corners.every(v => Math.floor(v.x) === 2 && Math.floor(v.y) === 1)) continue;
    const [a,b,c] = corners.map(v => v.sub(new Vector2(2,1)).multiplyScalar(512));
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const det = u.cross(v);
    if (Math.abs(det) < 42000) continue;
    const [p,q,r] = ids.map(id => new Vector3().fromBufferAttribute(position,id));
    q.sub(p); r.sub(p);
    const right = q.clone().multiplyScalar(v.y).addScaledVector(r,-u.y).divideScalar(det);
    const down = r.clone().multiplyScalar(u.x).addScaledVector(q,-v.x).divideScalar(det);
    const origin = p.addScaledVector(right,256-a.x).addScaledVector(down,246.395-a.y);
    const scale = right.length();
    const up = down.negate().normalize();
    const normal = right.normalize().clone().cross(up).normalize();
    const frame = { origin, scale, basis: new Matrix4().makeBasis(right,up,normal) };
    frames.set(geometry,frame);
    return frame;
  }
}

// Loft elliptical armor sections along a three-dimensional spine. The local
// lateral axis stays consistent through the bend in the mantle and each claw.
function spindle(stations, sides=12) {
  const centers=stations.map(([x,y,z])=>new Vector3(x,y,z));
  const vertices=[], indices=[];
  stations.forEach((station,i)=>{
    const tangent=centers[Math.min(i+1,centers.length-1)].clone()
      .sub(centers[Math.max(i-1,0)]).normalize();
    const across=new Vector3(1,0,0);
    across.addScaledVector(tangent,-across.dot(tangent)).normalize();
    const back=tangent.clone().cross(across).normalize();
    for(let j=0;j<sides;j++){
      const a=j*2*Math.PI/sides;
      const p=centers[i].clone().addScaledVector(across,station[3]*Math.cos(a))
        .addScaledVector(back,station[4]*Math.sin(a));
      vertices.push(p.x,p.y,p.z);
      if(i===0) continue;
      const lo=(i-1)*sides+j, next=(i-1)*sides+(j+1)%sides;
      indices.push(lo,next,lo+sides,next,next+sides,lo+sides);
    }
  });
  const end=(stations.length-1)*sides;
  for(let j=1;j<sides-1;j++) indices.push(0,j+1,j,end,end+j,end+j+1);
  const mesh=new BufferGeometry();
  mesh.setAttribute("position",new Float32BufferAttribute(vertices,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

function miniature(){
  const ship=new Group();
  ship.name="Reaper capital ship";
  const alloy=(color,roughness)=>new MeshStandardMaterial({
    color,roughness,metalness:.55,emissive:color,emissiveIntensity:.13
  });
  const hull=alloy(0x363442,.39), shell=alloy(0x69616e,.31), shadow=alloy(0x24212b,.49);
  const ember=new MeshBasicMaterial({color:0xff2830,toneMapped:false});
  function add(stations,material,sides){
    const part=new Mesh(spindle(stations,sides),material);
    ship.add(part);
    return part;
  }
  // The mantle hooks back from a heavy forward head into a long tapered spine.
  add([[0,-.28,.15,.22,.21],[0,-.06,.10,.37,.32],[0,.26,.03,.40,.34],
    [0,.54,-.12,.34,.29],[0,.82,-.37,.26,.23],[0,1.05,-.62,.16,.14],
    [0,1.18,-.88,.065,.075],[0,1.21,-1.01,.009,.012]],hull,20);
  for(let i=0;i<9;i++){
    const t=i/9,y=.04+1.16*t,z=.13-.98*t*t;
    const w=.43*(1-.83*t), top=.33*(1-.7*t);
    // Separate dorsal shells expose a strip of black hull between ridges.
    add([[0,y-.10,z,w*.70,top*.70],[0,y-.055,z,w,top],
         [0,y+.018,z-.012,w*1.02,top*1.04],[0,y+.090,z-.045,w*.82,top*.72]],shell,16);
  }
  for(const side of [-1,1]){
    // Forelimbs sweep out before hooking back beneath the head. The two
    // slimmer rear pairs are offset in both height and depth.
    for(let i=0;i<3;i++){
      const base=.10+i*.23, stretch=1-i*.12, depth=.17-i*.23;
      const shape=[[.20,base,depth,.11,.13],[.36+.08*i,base-.16,depth+.03,.135,.11],
        [.55+.13*i,-.34+.20*i,depth,.098,.085],[.65+.16*i,-.65+.18*i,depth+.08,.065,.064],
        [.51+.28*i,-1.03*stretch,depth+.23,.033,.034],[.43+.30*i,-1.19*stretch,depth+.30,.005,.005]];
      add(shape.map(([x,y,z,w,h])=>[side*x,y,z,w,h]),i%2===0?shell:hull,10);
    }
    add([[side*.16,-.10,.28,.095,.085],[side*.24,-.35,.33,.08,.07],
         [side*.17,-.57,.40,.039,.040],[side*.065,-.67,.43,.005,.006]],shadow,10);
  }
  const lens=new Mesh(new SphereGeometry(1,18,12),ember);
  lens.position.set(0,-.17,.375);
  lens.scale.set(.132,.063,.066);
  ship.add(lens);
  return ship;
}

export class ReaperEmergence extends DiceSFX {
  static id="MassEffectReaperEmergence";
  static specialEffectName="Reaper awakening";
  static system="reaper-dice";
  static duration=3.0;

  async play() {
    const die=this.dicemesh;
    if (!die.parent || die.userData.system!==this.constructor.system ||
        die.notation?.type!=="d20" || Number(die.forcedResult)!==20) return false;
    const frame=launchFrame(die.geometry);
    if(!frame) return false;
    this.root=new Group();
    this.root.name=this.constructor.specialEffectName;
    this.root.position.copy(frame.origin);
    this.root.quaternion.setFromRotationMatrix(frame.basis);
    this.root.scale.setScalar(frame.scale);
    this.build();
    this.root.traverse(o=>{o.layers.mask=die.layers.mask;o.raycast=()=>{};});
    die.add(this.root);
    this.started=performance.now();
    this.update(0);
  }

  build() {
    this.ship=miniature();
    this.gate=new Mesh(new RingGeometry(24,28,56),new MeshBasicMaterial({
      color:0xff2534,transparent:true,depthWrite:false,side:DoubleSide,
      blending:AdditiveBlending,toneMapped:false
    }));
    this.root.add(this.ship,this.gate);
  }

  update(t) {
    const rise=smooth((t-.12)/1.0), leave=smooth((t-2.23)/.70);
    const hover=Math.sin((t-1.1)*4)*smooth((t-1.1)/.35);
    this.ship.position.set(8*rise,176*rise+5*hover+65*leave,-21+199*rise+70*leave);
    this.ship.scale.setScalar((2+148*rise)*(1-leave));
    this.ship.rotation.set(.12+.46*rise,-.58+.20*rise+.12*hover,-.18-.14*rise);
    this.ship.visible=t>.12 && leave<1;
    this.gate.position.z=16;
    this.gate.scale.set(.64+1.7*rise,.48+1.15*rise,1);
    this.gate.material.opacity=smooth(t/.18)*(1-smooth((t-.83)/.67))*.88;
  }

  render() {
    const t=(performance.now()-this.started)/1000;
    if(t>=this.constructor.duration || !this.dicemesh.parent) return this.destroy();
    this.update(t);
  }

  destroy() {
    if(this.root){
      this.root.removeFromParent();
      const materials=new Set();
      this.root.traverse(o=>{o.geometry?.dispose();if(o.material) materials.add(o.material);});
      for(const material of materials) material.dispose();
      this.root=null;
    }
    this.destroyed=true;
  }
}
