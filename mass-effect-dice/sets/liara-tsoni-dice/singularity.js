import { DiceSFX } from "../../../dice-so-nice/api.js";
import { AdditiveBlending, DoubleSide, Group, Matrix4, Mesh, PlaneGeometry, ShaderMaterial,
         SphereGeometry, BufferGeometry, Float32BufferAttribute, Points, Vector2, Vector3 } from "../../../dice-so-nice/libs/three.module.min.js";

const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

// Coordinates use the same 512-pixel face design as source/asari_skin.py.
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
    // Value 20 occupies column 2, row 1 of the Liara d20 atlas (zero-based).
    if (!corners.every(v => Math.floor(v.x) === 2 && Math.floor(v.y) === 1)) continue;
    const [a,b,c] = corners.map(v => v.sub(new Vector2(2,1)).multiplyScalar(512));
    const u = b.clone().sub(a), v = c.clone().sub(a);
    const det = u.cross(v);
    if (Math.abs(det) < 42000) continue;
    const [p,q,r] = ids.map(id => new Vector3().fromBufferAttribute(position,id));
    q.sub(p); r.sub(p);
    const right = q.clone().multiplyScalar(v.y).addScaledVector(r,-u.y).divideScalar(det);
    const down = r.clone().multiplyScalar(u.x).addScaledVector(q,-v.x).divideScalar(det);
    const origin = p.addScaledVector(right,256-a.x).addScaledVector(down,424.395-a.y);
    const scale = right.length();
    const up = down.negate().normalize();
    const normal = right.normalize().clone().cross(up).normalize();
    const frame = { origin, scale, basis: new Matrix4().makeBasis(right,up,normal) };
    frames.set(geometry,frame);
    return frame;
  }
}

export class LiaraSingularity extends DiceSFX {
  static id="MassEffectLiaraSingularity";
  static specialEffectName="Biotic singularity";
  static system="liara-tsoni-dice";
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
    this.field=new Group();
    this.root.add(this.field);
    this.clock={value:0};
    const disk=new ShaderMaterial({
      uniforms:{clock:this.clock},transparent:true,depthWrite:false,side:DoubleSide,
      blending:AdditiveBlending,toneMapped:false,
      vertexShader:`varying vec2 coord;
        void main(){coord=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform float clock;
        varying vec2 coord;
        void main(){
          float r=length(coord), a=atan(coord.y,coord.x);
          float noise=sin(5.*a-8.*r+clock)*.25+sin(9.*a+13.*r-clock)*.11;
          float twist=3.*a+13.*r+3.1*clock+noise;
          float arm=pow(.5+.5*cos(twist),5.);
          float threads=pow(.5+.5*cos(5.*twist+6.*r+noise),8.);
          float edge=1.-smoothstep(.68,1.,r);
          float envelope=smoothstep(.15,.28,r)*edge;
          float hot=exp(-17.*abs(r-.26));
          float light=envelope*(.18+1.3*arm+.42*threads*arm)+hot;
          vec3 col=mix(vec3(.25,.045,.97),vec3(.47,.73,1.),clamp(hot+threads*.55,0.,1.));
          gl_FragColor=vec4(col,clamp(light,0.,1.));
          #include <colorspace_fragment>
        }`
    });
    this.disk=new Mesh(new PlaneGeometry(285,285),disk);
    this.disk.rotation.set(.42,-.16,-.28);
    this.field.add(this.disk);
    const core=new ShaderMaterial({
      toneMapped:false,
      vertexShader:`varying vec3 n; varying vec3 eye;
        void main(){vec4 p=modelViewMatrix*vec4(position,1.);eye=-p.xyz;
          n=normalMatrix*normal;gl_Position=projectionMatrix*p;}`,
      fragmentShader:`varying vec3 n; varying vec3 eye;
        void main(){float rim=pow(1.-max(dot(normalize(n),normalize(eye)),0.),2.4);
          gl_FragColor=vec4(mix(vec3(.007,.002,.024),vec3(.43,.19,1.),rim),1.);
          #include <colorspace_fragment>
        }`
    });
    this.field.add(new Mesh(new SphereGeometry(36,36,24),core));
    // Each mote sweeps inward along a tilted orbit and disappears at the core.
    this.motes=new BufferGeometry();
    this.positions=new Float32BufferAttribute(new Float32Array(55*3),3);
    this.motes.setAttribute("position",this.positions);
    const points=new Points(this.motes,new ShaderMaterial({
      uniforms:{strength:{value:0}},transparent:true,depthWrite:false,blending:AdditiveBlending,
      vertexShader:`void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=2.8;}`,
      fragmentShader:`uniform float strength;
        void main(){float r=length(gl_PointCoord*2.-1.);gl_FragColor=vec4(.68,.58,1.,strength*(1.-smoothstep(.05,1.,r)));}`
    }));
    points.frustumCulled=false;
    this.sparks=points.material;
    this.field.add(points);
  }

  update(t) {
    const lift=smooth(t/.76), collapse=smooth((t-2.30)/.61);
    const size=lift*(1-collapse);
    this.field.visible=size>.003;
    this.field.position.set(0,348*lift,5+210*lift);
    this.field.scale.setScalar(size*(1+.035*Math.sin(10*t)));
    this.disk.rotation.z=-.28+.30*Math.sin(t*2.2);
    this.clock.value=t;
    this.sparks.uniforms.strength.value=size*.94;
    for(let i=0;i<this.positions.count;i++){
      const phase=(i*.618034+t*(.43+.045*(i%5)))%1;
      const radius=34+132*(1-phase)**1.35;
      const a=i*2.39996+5.9*phase+2.4*phase*phase;
      this.positions.setXYZ(i,radius*Math.cos(a),radius*.78*Math.sin(a),
        (1-phase)*38*Math.sin(a+.86*i)+radius*.23*Math.sin(a));
    }
    this.positions.needsUpdate=true;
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
