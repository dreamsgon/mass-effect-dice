import { DiceSFX } from "../../../dice-so-nice/api.js";
import {
  AdditiveBlending, BufferGeometry, ConeGeometry, ExtrudeGeometry,
  Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Shape, Vector2, Vector3
} from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/face_art.py.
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
    // Value 20 occupies column 2, row 1 of the Joker d20 atlas (zero-based).
    if (!corners.every(v => Math.floor(v.x) === 2 && Math.floor(v.y) === 1)) continue;
    const [a,b,c] = corners.map(v => v.sub(new Vector2(2,1)).multiplyScalar(512));
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const det = u.cross(v);
    if (Math.abs(det) < 42000) continue;
    const [p,q,r] = ids.map(id => new Vector3().fromBufferAttribute(position,id));
    q.sub(p); r.sub(p);
    const right = q.clone().multiplyScalar(v.y).addScaledVector(r,-u.y).divideScalar(det);
    const down = r.clone().multiplyScalar(u.x).addScaledVector(q,-v.x).divideScalar(det);
    const origin = p.addScaledVector(right,256-a.x).addScaledVector(down,232.395-a.y);
    const scale = right.length();
    const up = down.negate().normalize();
    const normal = right.normalize().clone().cross(up).normalize();
    const frame = { origin, scale, basis: new Matrix4().makeBasis(right,up,normal) };
    frames.set(geometry,frame);
    return frame;
  }
}

// A faceted loft along the ship's longitudinal axis. Each station is
// [fore/aft position, half-beam, half-height, center height].
function hullGeometry(stations) {
  const vertices = [], indices = [];
  const section = [[1,0],[.65,.74],[0,1],[-.65,.74],[-1,0],[-.62,-.7],[0,-1],[.62,-.7]];
  for (const [y,w,h,z] of stations) {
    for (const [x,dz] of section) vertices.push(x*w,y,z+dz*h);
  }
  const n = section.length;
  for (let row=0; row<stations.length-1; row++) {
    for (let i=0; i<n; i++) {
      const a=row*n+i, b=row*n+(i+1)%n;
      indices.push(a,a+n,b, b,a+n,b+n);
    }
  }
  const last=(stations.length-1)*n;
  for (let i=1; i<n-1; i++) indices.push(0,i,i+1, last,last+i+1,last+i);
  const geo = new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(vertices,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildShip() {
  const ship = new Group();
  ship.name = "Normandy SR-2";
  const paint = (color,metalness=.34) => new MeshStandardMaterial({color,metalness,roughness:.38});
  const pearl=paint(0xe2e9ed), graphite=paint(0x283742), silver=paint(0x899cac), stripe=paint(0xa72b39);
  const glass=paint(0x30576a,.59);
  const windows=new MeshBasicMaterial({color:0x95edff,toneMapped:false});
  const exhaust=new MeshBasicMaterial({color:0x43cfff,blending:AdditiveBlending,
    transparent:true,depthWrite:false,toneMapped:false});
  const jets=[];
  function add(geometry,material,x=0,y=0,z=0) {
    const part=new Mesh(geometry,material);
    part.position.set(x,y,z);
    ship.add(part);
    return part;
  }
  function plate(points,height,depth,material) {
    const shape=new Shape(points.map(([x,y])=>new Vector2(x,y)));
    return add(new ExtrudeGeometry(shape,{depth,bevelEnabled:false}),material,0,0,height);
  }
  add(hullGeometry([[-.77,.036,.032,0],[-.58,.112,.077,.01],[-.16,.146,.11,.025],
    [.22,.11,.106,.04],[.57,.067,.075,.037],[.91,.012,.019,.018],[.98,.003,.005,.014]]),pearl);
  add(hullGeometry([[-.56,.06,.035,.066],[-.17,.102,.081,.109],[.10,.084,.064,.131],
    [.36,.058,.048,.118],[.62,.012,.013,.084]]),graphite);
  add(hullGeometry([[.07,.054,.021,.185],[.22,.059,.034,.169],
    [.42,.043,.028,.135],[.55,.007,.007,.105]]),glass);
  for (const s of [-1,1]) {
    const mirror=points=>points.map(([x,y])=>[s*x,y]);
    plate(mirror([[.075,.26],[.21,.013],[.56,-.20],[.73,-.34],[.94,-.50],
      [.91,-.57],[.56,-.48],[.29,-.32],[.105,-.29]]),-.018,.05,silver);
    plate(mirror([[.13,.13],[.55,-.244],[.86,-.473],[.62,-.426],[.22,-.208]]),.034,.008,pearl);
    plate(mirror([[.22,-.105],[.58,-.341],[.65,-.40],[.53,-.343]]),.044,.004,stripe);
    // Two staggered nacelles per wing, with dark exhaust bells and blue cores.
    for (const [x,y,length,width] of [[.57,-.32,1,.080],[.30,-.49,.67,.060]]) {
      const nacelle=add(hullGeometry([[-.42,width*.79,.065,.008],[-.32,width,.085,.016],
        [.01,width,.075,.027],[.27,width*.62,.064,.033],[.37,width*.17,.021,.028]]),pearl,s*x,y);
      nacelle.scale.y=length;
      const aft=y-.42*length;
      add(hullGeometry([[-.05,width*.75,.052,0],[0,width*.83,.067,.008]]),graphite,s*x,aft);
      add(hullGeometry([[-.059,width*.55,.034,0],[-.048,width*.64,.044,0]]),windows,s*x,aft);
      const plume=add(new ConeGeometry(width*.55,1,10),exhaust,s*x,aft-.057);
      plume.rotation.z=Math.PI;
      plume.geometry.translate(0,.5,0);
      jets.push(plume);
    }
    for (let i=0;i<4;i++) {
      plate(mirror([[.055+i*.002,.45-i*.044],[.064+i*.002,.438-i*.044],
        [.066+i*.002,.416-i*.044],[.057+i*.002,.427-i*.044]]),.112+i*.007,.005,windows);
    }
  }
  return {ship,jets,exhaust};
}

export class JokerFlyby extends DiceSFX {
  static id="MassEffectJokerFlyby";
  static specialEffectName="Joker · Normandy flyby";
  static system="joker-dice";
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
    Object.assign(this,buildShip());
    this.root.add(this.ship);
  }

  update(t) {
    const form=smooth((t-.08)/.72), bank=smooth((t-.76)/1.25), leave=smooth((t-2.07)/.91);
    this.ship.visible=t>.08 && leave<1;
    this.ship.scale.setScalar((1+145*form)*(1-.83*leave));
    this.ship.position.set(-59*form+70*bank+345*leave,80*form+30*bank+177*leave,7+169*form+116*leave);
    this.ship.rotation.set(.24+.20*bank,.12+.47*bank,-.30-.95*bank-.22*leave,"ZYX");
    this.exhaust.opacity=.38+.53*form;
    this.jets.forEach((jet,i)=>jet.scale.y=(.16+.28*form+.80*leave)*(1+.06*Math.sin(t*38+i)));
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
