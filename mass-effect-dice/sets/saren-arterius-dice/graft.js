import { DiceSFX } from "../../../dice-so-nice/api.js";
import { AdditiveBlending, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, SphereGeometry, 
         RingGeometry, Vector2, Vector3 } from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/graft_armor.py.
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
    // Value 20 occupies column 2, row 1 of the Saren d20 atlas (zero-based).
    if (!corners.every(v => Math.floor(v.x) === 2 && Math.floor(v.y) === 1)) continue;
    const [a,b,c] = corners.map(v => v.sub(new Vector2(2,1)).multiplyScalar(512));
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const det = u.cross(v);
    if (Math.abs(det) < 42000) continue;
    const [p,q,r] = ids.map(id => new Vector3().fromBufferAttribute(position,id));
    q.sub(p); r.sub(p);
    const right = q.clone().multiplyScalar(v.y).addScaledVector(r,-u.y).divideScalar(det);
    const down = r.clone().multiplyScalar(u.x).addScaledVector(q,-v.x).divideScalar(det);
    const origin = p.addScaledVector(right,256-a.x).addScaledVector(down,235.395-a.y);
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

export class SarenAscension extends DiceSFX {
  static id="MassEffectSarenAscension";
  static specialEffectName="Saren: Sovereign graft";
  static system="saren-arterius-dice";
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
    const alloy=(color,metalness)=>new MeshStandardMaterial({
      color,metalness,roughness:.36,emissive:color,emissiveIntensity:.16
    });
    const gunmetal=alloy(0x535369,.65), steel=alloy(0xaaaebe,.52);
    const charcoal=alloy(0x34303d,.45);
    const blue=new MeshBasicMaterial({color:0x73cfff,toneMapped:false});
    this.hand=new Group();
    this.hand.name="Saren's synthetic left hand";
    this.root.add(this.hand);
    const part=(parent,geometry,material)=>{
      const mesh=new Mesh(geometry,material);
      parent.add(mesh);
      return mesh;
    };
    const orb=(parent,mat,p,size)=>{
      const mesh=part(parent,new SphereGeometry(1,16,10),mat);
      mesh.position.set(...p);mesh.scale.set(...size);
      return mesh;
    };
    const rod=(parent,mat,path)=>part(parent,spindle(path,10),mat);
    // Two exposed forearm rails and an illuminated conduit feed a hinged wrist.
    for(const side of [-1,1]){
      rod(this.hand,gunmetal,[[side*.11,-1.21,0,.10,.08],[side*.19,-.92,.02,.12,.1],
          [side*.16,-.58,.04,.065,.055],[side*.12,-.35,.07,.075,.06]]);
      rod(this.hand,steel,[[side*.12,-1.15,.07,.05,.036],[side*.21,-.91,.10,.075,.036],
          [side*.17,-.64,.09,.042,.034],[side*.13,-.48,.10,.022,.022]]);
      rod(this.hand,blue,[[side*.08,-1.04,.09,.018,.015],[side*.06,-.77,.10,.026,.018],
          [side*.10,-.48,.10,.018,.012]]);
    }
    orb(this.hand,charcoal,[0,-.34,.06],[.20,.12,.13]);
    rod(this.hand,gunmetal,[[0,-.33,.04,.13,.085],[.01,-.19,.04,.25,.13],
        [0,.12,.05,.31,.14],[-.02,.28,.07,.25,.10]]);
    for(const side of [-1,1]){
      rod(this.hand,steel,[[side*.08,-.25,.14,.045,.034],[side*.16,-.04,.17,.067,.042],
          [side*.18,.18,.14,.055,.035]]);
    }
    this.talons=[];
    // Two long fingers share the upper knuckle line. The opposing thumb has a
    // separate low socket, so the silhouette reads as a turian hand.
    for(const [x,y,spread,length] of [[-.17,.24,.22,.88],[.14,.26,-.18,1.02],[.23,-.095,-1.03,.68]]){
      const finger=new Group();
      this.hand.add(finger);
      finger.position.set(x,y,.085);
      orb(finger,charcoal,[0,0,0],[.094,.082,.084]);
      orb(finger,blue,[0,.008,.073],[.043,.038,.018]);
      rod(finger,steel,[[0,0,0,.071,.057],[0,.12*length,.012,.083,.063],
          [0,.38*length,.015,.056,.05]]);
      const tip=new Group();
      finger.add(tip);tip.position.set(0,.38*length,.015);
      orb(tip,gunmetal,[0,0,0],[.064,.060,.065]);
      rod(tip,steel,[[0,0,0,.052,.045],[0,.19*length,.026,.054,.05],
          [-.025,.34*length,.095,.036,.035],[-.045,.41*length,.17,.005,.006]]);
      this.talons.push({finger,tip,spread});
    }
    this.field=new Group();
    this.hand.add(this.field);this.field.position.set(0,.40,.32);
    orb(this.field,blue,[0,0,0],[.102,.102,.102]);
    const rings=[[0x75bcff,.19,.32],[0xac91fa,.25,1.21]];
    for(const [color,radius,tilt] of rings){
      const loop=part(this.field,new RingGeometry(radius-.013,radius,32,1,0,5.6),
        new MeshBasicMaterial({color,side:DoubleSide,transparent:true,
          depthWrite:false,blending:AdditiveBlending,toneMapped:false}));
      loop.rotation.set(tilt,tilt*.68,0);
    }
  }

  update(t) {
    const rise=smooth(t/.85), retract=smooth((t-2.24)/.64);
    const charge=smooth((t-.52)/.62)*(1-smooth((t-1.91)/.36));
    this.hand.position.set(-16*rise,188*rise,-5+169*rise-116*retract);
    this.hand.scale.setScalar((2+146*rise)*(1-retract));
    this.hand.rotation.set(.30+.20*rise,-.35+.23*Math.sin(1.8*t),-.31+.19*rise);
    this.hand.visible=t>.015 && retract<1;
    for(const {finger,tip,spread} of this.talons){
      finger.rotation.z=spread*(.32+.86*rise-.26*charge);
      finger.rotation.x=.71*(1-rise)+.23*charge;
      tip.rotation.x=1.05*(1-rise)+.61*charge;
    }
    this.field.visible=charge>.001;
    this.field.scale.setScalar(charge*(1.02+.13*Math.sin(18*t)));
    this.field.rotation.z=3.2*t;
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
