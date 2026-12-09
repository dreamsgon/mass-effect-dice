import { DiceSFX } from "../../../dice-so-nice/api.js";
import { AdditiveBlending, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry,
         RingGeometry, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/visor_armor.py.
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
    // Value 20 occupies column 2, row 1 of the Garrus d20 atlas (zero-based).
    if (!corners.every(v => Math.floor(v.x) === 2 && Math.floor(v.y) === 1)) continue;
    const [a,b,c] = corners.map(v => v.sub(new Vector2(2,1)).multiplyScalar(512));
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const det = u.cross(v);
    if (Math.abs(det) < 1000) continue;
    const [p,q,r] = ids.map(id => new Vector3().fromBufferAttribute(position,id));
    q.sub(p); r.sub(p);
    const right = q.clone().multiplyScalar(v.y).addScaledVector(r,-u.y).divideScalar(det);
    const down = r.clone().multiplyScalar(u.x).addScaledVector(q,-v.x).divideScalar(det);
    const origin = p.addScaledVector(right,256-a.x).addScaledVector(down,412.395-a.y);
    const scale = right.length();
    const up = down.negate().normalize();
    const normal = right.normalize().clone().cross(up).normalize();
    const frame = { origin, scale, basis: new Matrix4().makeBasis(right,up,normal) };
    frames.set(geometry,frame);
    return frame;
  }
}

let emblemPromise;
function emblemTexture() {
  emblemPromise ??= new TextureLoader().loadAsync("modules/mass-effect-dice/sets/garrus-archangel-dice/archangel.png")
    .then(texture => { texture.colorSpace=SRGBColorSpace; return texture; })
    .catch(error => { emblemPromise=undefined; throw error; });
  return emblemPromise;
}

export class ArchangelProjection extends DiceSFX {
  static id="GarrusArchangelProjection";
  static specialEffectName="Archangel signal";
  static system="garrus-archangel-dice";
  static duration=2.4;

  async play() {
    const die=this.dicemesh;
    if (!die.parent || die.userData.system!==this.constructor.system ||
        die.notation?.type!=="d20" || Number(die.forcedResult)!==20) return false;
    const frame=launchFrame(die.geometry);
    if(!frame) return false;
    let texture;
    try {texture=await emblemTexture();}
    catch(error){console.warn("Garrus dice could not load their emblem.",error);return false;}
    if(!die.parent || this.destroyed) return false;
    this.root=new Group();
    this.badge=new Mesh(new PlaneGeometry(245,245),new MeshBasicMaterial({
      map:texture,transparent:true,depthWrite:false,toneMapped:false,side:DoubleSide
    }));
    this.root.add(this.badge);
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
    this.halo=new Mesh(new RingGeometry(29,32,56),new MeshBasicMaterial({
      color:0x65baff,transparent:true,depthWrite:false,side:DoubleSide,
      blending:AdditiveBlending,toneMapped:false
    }));
    this.root.add(this.halo);
  }

  update(t) {
    const rise=smooth(t/.72);
    const fade=1-smooth((t-1.77)/.58);
    const shimmer=Math.sin((t-.72)*4)*smooth((t-.72)/.4);
    this.badge.position.set(0,365*rise+4*shimmer,6+195*rise);
    this.badge.scale.setScalar(.32+.80*rise);
    this.badge.material.opacity=smooth(t/.20)*fade;
    this.halo.position.z=7+6*rise;
    this.halo.scale.setScalar(.45+1.3*rise);
    this.halo.material.opacity=.74*smooth(t/.18)*(1-smooth((t-.8)/.8));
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
