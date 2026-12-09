import { DiceSFX } from "../../../dice-so-nice/api.js";
import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SRGBColorSpace, TextureLoader, Shape, ShapeGeometry, Vector2, Vector3 } from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/interrupt_art.py.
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
    // Value 20 occupies column 2, row 1 of the interrupt d20 atlas (zero-based).
    if (!corners.every(v => Math.floor(v.x) === 2 && Math.floor(v.y) === 1)) continue;
    const [a,b,c] = corners.map(v => v.sub(new Vector2(2,1)).multiplyScalar(512));
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const det = u.cross(v);
    if (Math.abs(det) < 1000) continue;
    const [p,q,r] = ids.map(id => new Vector3().fromBufferAttribute(position,id));
    q.sub(p); r.sub(p);
    const right = q.clone().multiplyScalar(v.y).addScaledVector(r,-u.y).divideScalar(det);
    const down = r.clone().multiplyScalar(u.x).addScaledVector(q,-v.x).divideScalar(det);
    const origin = p.addScaledVector(right,256-a.x).addScaledVector(down,228.395-a.y);
    const scale = right.length();
    const up = down.negate().normalize();
    const normal = right.normalize().clone().cross(up).normalize();
    const frame = { origin, scale, basis: new Matrix4().makeBasis(right,up,normal) };
    frames.set(geometry,frame);
    return frame;
  }
}

// Each projection has a translucent fill and a bright contour for visibility on both finishes.
function hologram(points,base,tip) {
  const shape=new Shape(points.map(([x,y])=>new Vector2(x,y)));
  const geometry=new ShapeGeometry(shape), pos=geometry.attributes.position;
  const colorA=new Color(base),colorB=new Color(tip),colors=[];
  const ys=points.map(p=>p[1]),low=Math.min(...ys),span=Math.max(...ys)-low;
  const color=new Color();
  for(let i=0;i<pos.count;i++){
    color.copy(colorA).lerp(colorB,(pos.getY(i)-low)/span);
    colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
  const panel=new Mesh(geometry,new MeshBasicMaterial({vertexColors:true,transparent:true,
    depthWrite:false,side:DoubleSide,toneMapped:false}));
  const contour=new LineLoop(new BufferGeometry().setFromPoints(points.map(([x,y])=>new Vector3(x,y,.8))),
    new LineBasicMaterial({color:tip,transparent:true,depthWrite:false,blending:AdditiveBlending,toneMapped:false}));
  panel.add(contour);
  return panel;
}

function strength(panel,v) {
  panel.material.opacity=v*.81;
  panel.children[0].material.opacity=v;
}

// Cache immutable emblem textures across rolls, and allow a failed load to retry.
const textures=new Map();
function emblemTexture(name){
  if(!textures.has(name)){
    textures.set(name,new TextureLoader().loadAsync("modules/mass-effect-dice/sets/interrupt-dice/badges/"+name+".png")
      .then(texture=>{texture.colorSpace=SRGBColorSpace;return texture;})
      .catch(error=>{textures.delete(name);throw error;}));
  }
  return textures.get(name);
}

class InterruptEffect extends DiceSFX {
  async play() {
    const die=this.dicemesh;
    if (!die.parent || die.userData.system!==this.constructor.system ||
        die.notation?.type!=="d20" || Number(die.forcedResult)!==20) return false;
    const frame=launchFrame(die.geometry);
    if(!frame) return false;
    let texture;
    try {texture=await emblemTexture(this.constructor.system.slice("interrupt-".length));}
    catch(error){console.warn("Interrupt dice could not load their emblem.",error);return false;}
    if(!die.parent || this.destroyed) return false;
    this.root=new Group();
    this.badge=new Mesh(new PlaneGeometry(110,110),new MeshBasicMaterial({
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

class WingProjection extends InterruptEffect {
  static duration=2.4;

  build(){
    this.wings=[];
    for(const side of [-1,1]){
      const group=new Group();this.root.add(group);
      for(let i=0;i<5;i++){
        const length=390-i*44, sweep=168-i*28;
        const feather=hologram([[0,0],[length*.22,-12],[length*.61,sweep*.31-16],
          [length*.83,sweep*.72],[length,sweep],[length*.77,sweep*.40],
          [length*.51,sweep*.12-28],[length*.20,-32]],this.constructor.shadow,this.constructor.highlight);
        feather.position.set(0,-i*15,i*.9);
        group.add(feather);
      }
      this.wings.push({group,side});
    }
    this.halo=new Mesh(new RingGeometry(86,89,80),new MeshBasicMaterial({
      color:this.constructor.haloColor,blending:AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));
    this.root.add(this.halo);
  }

  update(t){
    const rise=smooth(t/.78),fade=1-smooth((t-1.51)/.84);
    const open=rise*fade;
    for(const {group,side} of this.wings){
      group.position.set(side*(9+14*open),31*rise,6+119*rise);
      group.scale.set(side*(.05+.95*open),.27+.73*open,1);
      group.rotation.y=-side*(.99-.80*open);
      group.rotation.z=side*(.29-.22*open+.035*Math.sin(4*t));
      group.children.forEach((panel,i)=>{
        panel.rotation.z=(.13-i*.047)*open;
        strength(panel,smooth((t-i*.045)/.36)*fade);
      });
    }
    this.badge.position.set(0,31*rise,8+120*rise);
    this.badge.scale.setScalar(.74+.63*open);
    this.badge.material.opacity=open;
    this.halo.position.z=9+60*rise;
    this.halo.scale.setScalar(.21+1.34*rise);
    this.halo.material.opacity=.76*open;
  }
}

class ImpactProjection extends InterruptEffect {
  static duration=2.05;

  build(){
    this.embers=[];
    for(let i=0;i<20;i++){
      const ember=hologram([[-2,0],[0,23+11*Math.sin(i)],[3,1],[0,-6]],this.constructor.shadow,this.constructor.highlight);
      this.root.add(ember);this.embers.push(ember);
    }
    this.wave=new Mesh(new RingGeometry(.947,1,10),new MeshBasicMaterial({
      color:this.constructor.waveColor,blending:AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));
    this.root.add(this.wave);
  }

  update(t){
    const strike=.80, impact=Math.max(0,t-strike),fade=1-smooth((t-1.28)/.65);
    const drop=smooth((t-.48)/.32);
    this.badge.position.set(0,143-112*drop,193-171*drop);
    this.badge.scale.setScalar((.6+1.15*smooth(t/.27))*(1-.43*smooth(impact/.40)));
    this.badge.material.opacity=smooth(t/.18)*fade;
    this.wave.position.z=12;
    this.wave.scale.setScalar(1+485*(1-Math.exp(-impact*4)));
    this.wave.material.opacity=smooth(impact/.045)*(1-smooth((impact-.1)/.69));
    this.embers.forEach((ember,i)=>{
      const a=i*2.4,r=(195+92*(1+Math.sin(i*3.6)))*(1-Math.exp(-impact*3.8));
      ember.position.set(r*Math.cos(a),r*Math.sin(a),9+Math.max(-4,impact*(155-122*impact)));
      ember.rotation.z=a-Math.PI*.5;
      ember.scale.setScalar(.7+.6*Math.sin(i*5.1)**2);
      strength(ember,smooth(impact/.04)*(1-smooth((impact-.16)/.76)));
    });
  }
}


export class ParagonAscend extends WingProjection {
  static id="MassEffectParagonAscend";
  static system="interrupt-paragon";
  static specialEffectName="Paragon · Guiding stars";
  static shadow=0x1456c9;
  static highlight=0xbceeff;
  static haloColor=0x549cff;

  build(){
    super.build();
    const star=[[0,14],[3,3],[11,0],[3,-3],[0,-14],[-3,-3],[-11,0],[-3,3]];
    this.stars=Array.from({length:6},()=>{
      const light=hologram(star,0x559fff,0xdff8ff);
      this.root.add(light);
      return light;
    });
  }

  update(t){
    super.update(t);
    const rise=smooth(t/.78);
    this.stars.forEach((star,i)=>{
      const angle=i*Math.PI/3+t*.96;
      const radius=38+82*rise;
      star.position.set(Math.cos(angle)*radius,31*rise+Math.sin(angle)*radius,12+121*rise);
      star.scale.setScalar(.7+.3*Math.cos(2*angle));
      strength(star,smooth((t-.25)/.45)*(1-smooth((t-1.6)/.66)));
    });
  }
}

export class RenegadeImpact extends ImpactProjection {
  static id="MassEffectRenegadeImpact";
  static system="interrupt-renegade";
  static specialEffectName="Renegade · Crimson strike";
  static shadow=0xbe0e27;
  static highlight=0xff7377;
  static waveColor=0xff344a;

  build(){
    super.build();
    this.chevrons=Array.from({length:2},()=>{
      const slash=hologram([[-82,12],[0,-26],[82,12],[72,26],[0,-4],[-72,26]],0xc41234,0xff7380);
      this.root.add(slash);
      return slash;
    });
  }

  update(t){
    super.update(t);
    this.chevrons.forEach((slash,i)=>{
      const elapsed=t-.80-i*.12;
      const travel=smooth(elapsed/.65);
      slash.position.set(0,-46-135*travel,25+12*travel);
      slash.scale.setScalar(.60+1.05*travel);
      strength(slash,smooth(elapsed/.07)*(1-smooth((elapsed-.30)/.42)));
    });
  }
}

export class ParagadeAscend extends WingProjection {
  static id="MassEffectParagadeAscend";
  static system="interrupt-paragade";
  static specialEffectName="Paragade · Violet wings";
  static shadow=0x6430bd;
  static highlight=0xc29aff;
  static haloColor=0xa365ff;
}

export class RenegonImpact extends ImpactProjection {
  static id="MassEffectRenegonImpact";
  static system="interrupt-renegon";
  static specialEffectName="Renegon · Magenta shockwave";
  static shadow=0xac147f;
  static highlight=0xff80dd;
  static waveColor=0xff30c6;
}
