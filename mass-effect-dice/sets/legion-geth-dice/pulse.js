import { DiceSFX } from "../../../dice-so-nice/api.js";
import { AdditiveBlending, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, 
         RingGeometry, Vector2, Vector3 } from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/chassis.py.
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
    // Value 20 occupies column 2, row 1 of the Legion d20 atlas (zero-based).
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

export class ConsensusPulse extends DiceSFX {
  static id="LegionConsensusPulse";
  static specialEffectName="Consensus pulse";
  static system="legion-geth-dice";
  static duration=2.4;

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
    this.pulses=Array.from({length:3},(_,i)=>{
      const band=new Group();
      for(let j=0;j<3;j++){
        const geometry=new RingGeometry(27,31,32,1,j*2*Math.PI/3,1.75);
        const material=new MeshBasicMaterial({color:i===1?0xa9fbff:0x42bfff,
          transparent:true,depthWrite:false,side:DoubleSide,blending:AdditiveBlending,toneMapped:false});
        band.add(new Mesh(geometry,material));
      }
      this.root.add(band);
      return band;
    });
  }

  update(t) {
    this.pulses.forEach((band,i)=>{
      const phase=Math.min(1,Math.max(0,(t-.27*i)/1.45));
      const travel=1-(1-phase)**2;
      band.position.set(0,30*travel,17+135*travel);
      band.rotation.z=i*.71+2.1*travel;
      band.scale.setScalar(.62+3.6*travel);
      const opacity=smooth(phase/.12)*(1-smooth((phase-.55)/.45));
      for (const arc of band.children) arc.material.opacity=opacity;
    });
  }

  render() {
    const t=(performance.now()-this.started)/1000;
    if(t>=this.constructor.duration || !this.dicemesh.parent) return this.destroy();
    this.update(t);
  }

  destroy() {
    if(this.root){
      this.root.removeFromParent();
      this.root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
      this.root=null;
    }
    this.destroyed=true;
  }
}
