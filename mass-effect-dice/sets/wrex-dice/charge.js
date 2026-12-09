import { DiceSFX } from "../../../dice-so-nice/api.js";
import { AdditiveBlending, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, SphereGeometry, 
         RingGeometry, Vector2, Vector3 } from "../../../dice-so-nice/libs/three.module.min.js";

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
    // Value 20 occupies column 2, row 1 of the Wrex d20 atlas (zero-based).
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

function buildWrex() {
  const runner=new Group();
  runner.name="Urdnot Wrex";
  const body=new Group(); runner.add(body);
  const paint=(color,metalness=0)=>new MeshStandardMaterial({color,metalness,roughness:.69});
  const hide=paint(0x917354), brow=paint(0xac3929), ridge=paint(0x812a21);
  const armor=paint(0x96362b,.38), edge=paint(0x706e62,.57), dark=paint(0x393c3c,.4);
  const joint=paint(0x272623), jaw=paint(0xa68760), scar=paint(0xe4b09b);
  const amber=new MeshBasicMaterial({color:0xffb34b});
  function oval(parent,material,x,y,z,w,h,d) {
    const obj=new Mesh(new SphereGeometry(1,18,12),material);
    obj.position.set(x,y,z); obj.scale.set(w,h,d); parent.add(obj);return obj;
  }
  function segment(parent,material,a,b,r,depth=r){
    const p=new Vector3(...a), q=new Vector3(...b);
    const v=q.clone().sub(p), c=p.addScaledVector(v,.5);
    const o=oval(parent,material,c.x,c.y,c.z,r,v.length()*.56,depth);
    o.quaternion.setFromUnitVectors(new Vector3(0,1,0),v.normalize());
    return o;
  }
  function pivot(parent,x,y,z){
    const g=new Group();g.position.set(x,y,z);parent.add(g);return g;
  }
  // The high back hump and low-set, forward skull define the krogan silhouette.
  oval(body,dark,0,.13,-.04,.52,.64,.35);
  oval(body,ridge,0,.57,-.30,.53,.62,.38);
  for(let i=0;i<4;i++)
    oval(body,armor,0,.59+i*.13,-.28,.565-i*.071,.17,.40-i*.042);
  oval(body,armor,0,.20,.18,.50,.39,.26);
  for(let i=0;i<3;i++)
    oval(body,i===2?edge:dark,0,-.11-i*.10,.13,.42-i*.034,.12,.25);
  for(const s of [-1,1]){
    segment(body,edge,[s*.11,.33,.385],[s*.44,.41,.265],.029);
    segment(body,edge,[s*.21,.11,.412],[s*.31,.14,.382],.011);
  }
  const head=pivot(body,0,.49,.32);
  oval(head,hide,0,.10,.10,.343,.30,.30);
  oval(head,jaw,0,-.07,.29,.28,.17,.245);
  oval(head,hide,0,-.027,.416,.245,.086,.151);
  oval(head,joint,0,-.097,.485,.18,.016,.036);
  for(const s of [-1,1]){
    oval(head,hide,s*.232,-.115,.26,.098,.15,.16);
    oval(head,joint,s*.216,.102,.340,.086,.055,.077);
    oval(head,amber,s*.234,.108,.385,.050,.027,.045);
    oval(head,joint,s*.24,.107,.422,.013,.022,.005);
    oval(head,joint,s*.093,.018,.531,.028,.013,.017);
  }
  // Stack the cranial plates from the nape to the projecting brow.
  for(let i=0;i<5;i++){
    const y=.265+.047*Math.sin(i*.9)-i*.014, z=-.12+i*.115;
    oval(head,i%2?ridge:brow,0,y,z,.31+.040*Math.sin(i*.8),.144-.015*i,.14);
    for(const s of [-1,1])
      oval(head,brow,s*(.27+.033*Math.sin(i*.7)),y-.052,z,.087,.084,.105);
  }
  const cuts=[[-.13,.367,-.02],[-.106,.393,.068],[-.087,.39,.13],[-.065,.36,.185],[-.05,.342,.218],[-.014,.315,.272],[.006,.292,.33],[.045,.255,.374],[.053,.224,.434]];
  cuts.slice(1).forEach((p,i)=>segment(head,scar,cuts[i],p,.018));
  const arms=[],legs=[];
  for(const s of [-1,1]){
    const arm=pivot(body,s*.47,.36,-.025); arms.push(arm);
    oval(arm,dark,s*.074,-.15,0,.175,.275,.17);
    oval(arm,edge,s*.035,.028,0,.242,.205,.25);
    oval(arm,armor,s*.059,.069,.006,.241,.186,.255);
    segment(arm,armor,[s*.11,-.23,.03],[s*.17,-.42,.17],.139);
    oval(arm,hide,s*.17,-.455,.19,.143,.14,.14);
    for(let n=0;n<3;n++)oval(arm,jaw,s*(.08+n*.066),-.49,.28,.035,.061,.047);
    const leg=pivot(runner,s*.255,-.30,0);legs.push(leg);
    segment(leg,dark,[0,0,0],[s*.042,-.36,.10],.18);
    oval(leg,armor,s*.048,-.34,.12,.173,.16,.18);
    segment(leg,edge,[s*.05,-.37,.07],[s*.09,-.64,-.03],.119);
    oval(leg,dark,s*.09,-.66,.086,.163,.112,.24);
  }
  return {runner,body,arms,legs};
}

export class WrexCharge extends DiceSFX {
  static id="MassEffectWrexCharge";
  static specialEffectName="Wrex · Battlemaster charge";
  static system="wrex-dice";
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
    Object.assign(this,buildWrex());
    this.gate=new Mesh(new RingGeometry(28,35,56),new MeshBasicMaterial({
      color:0xf28542,transparent:true,depthWrite:false,side:DoubleSide,blending:AdditiveBlending
    }));
    this.root.add(this.gate,this.runner);
  }
  update(t) {
    const emerge=smooth((t-.10)/.63), wind=smooth((t-.70)/.40);
    const run=smooth((t-1.08)/1.76), exit=smooth((t-2.48)/.48);
    const stride=Math.sin((t-1.08)*15)*smooth((t-1.06)/.18);
    const lift=emerge*(1-exit);
    this.runner.visible=t>.10 && exit<1;
    this.runner.position.set(-72*emerge+412*run,100*emerge-15*wind+43*run+6*Math.abs(stride),-18+160*emerge+78*run);
    this.runner.scale.setScalar(124*lift+.01);
    this.runner.rotation.set(.25+.15*wind,.36+.65*run,-.10-.14*run);
    this.body.position.y=.037*Math.abs(stride)-.08*wind;
    this.body.rotation.x=.12*wind;
    for(let i=0;i<2;i++){
      const step=i?stride:-stride;
      this.arms[i].rotation.x=-.34+.72*step;
      this.legs[i].rotation.x=-.10-.77*step;
    }
    this.gate.position.z=12;
    this.gate.scale.setScalar(.65+2.1*emerge);
    this.gate.material.opacity=smooth(t/.15)*(1-smooth((t-.45)/.52))*.76;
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
