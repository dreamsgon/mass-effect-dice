import { DiceSFX } from "../../../dice-so-nice/api.js";
import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Group,
  InstancedMesh, Mesh, MeshPhongMaterial, Object3D, PlaneGeometry, ShaderMaterial, Vector3
} from "../../../dice-so-nice/libs/three.module.min.js";

const duration=2.15, rupture=.63;
const smooth=v=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
// Direction of the natural 20 in the exported Nihlus d20's local coordinates.
const faceNormal=new Vector3(-.93417236,-.35682209,0).normalize();
const vertex=`
  varying vec3 local;
  void main() {
    local=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

function frostMaterial(radius) {
  return new ShaderMaterial({
    uniforms:{time:{value:0},radius:{value:radius},pole:{value:faceNormal}},
    vertexShader:vertex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
    fragmentShader:`
      varying vec3 local;
      uniform vec3 pole;
      uniform float time,radius;
      vec2 hash(vec2 p) {
        return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);
      }
      void main() {
        vec3 q=local/radius;
        vec2 p=vec2(q.x+.62*q.z,q.y-.59*q.z)*7.;
        vec2 cell=floor(p), f=fract(p);
        float first=8.,second=8.;
        for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) {
          vec2 k=vec2(float(i),float(j));
          vec2 r=k+.17+.66*hash(cell+k)-f;
          float d=dot(r,r);
          if(d<first){second=first;first=d;} else {second=min(second,d);}
        }
        float crack=1.-smoothstep(.012,.095,second-first);
        float fern=.5+.5*cos(29.*p.y+10.*abs(fract(p.x)-.5));
        float distanceFromBadge=distance(q,.80*pole);
        float front=smoothstep(-.16,.11,time*3.8-distanceFromBadge+.055*fern);
        float hold=1.-smoothstep(.68,1.55,time);
        float alpha=front*hold*(.12+.53*crack+.12*pow(fern,5.));
        gl_FragColor=vec4(mix(vec3(.12,.44,.70),vec3(.74,.96,1.),crack),alpha);
        #include <colorspace_fragment>
      }`
  });
}

function vaporMaterial() {
  return new ShaderMaterial({
    uniforms:{time:{value:0},opacity:{value:0}},vertexShader:vertex,
    transparent:true,depthWrite:false,blending:AdditiveBlending,toneMapped:false,
    fragmentShader:`
      varying vec3 local;
      uniform float time,opacity;
      void main() {
        vec2 p=local.xy*2.;
        float r=length(p),a=atan(p.y,p.x);
        float turbulence=.038*sin(7.*a-time*3.)+.024*sin(13.*a+time*5.)+.016*cos(19.*a);
        float edge=r-.74-turbulence;
        float veil=exp(-edge*edge*53.)*(.55+.25*sin(9.*a+time*4.)+.2*cos(r*19.-a*4.));
        float rim=exp(-abs(edge)*91.);
        float flash=exp(-7.*r*r)*exp(-time*15.);
        gl_FragColor=vec4(mix(vec3(.25,.61,.88),vec3(.81,.98,1.),rim+flash),
          opacity*(.45*veil+.60*rim+flash));
        #include <colorspace_fragment>
      }`
  });
}

function crystal() {
  const points=[],colors=[];
  const shade=new Color();
  function facet(a,b,c,light) {
    points.push(...a,...b,...c);
    shade.setRGB(.23+.64*light,.54+.42*light,.76+.24*light);
    for(let i=0;i<3;i++) colors.push(shade.r,shade.g,shade.b);
  }
  const ring=Array.from({length:5},(_,i)=>{
    const a=i*Math.PI*2/5;
    return [.33*Math.cos(a),.23*Math.sin(a),.17+.06*Math.cos(2*a)];
  });
  for(let i=0;i<5;i++){
    const a=ring[i],b=ring[(i+1)%5];
    facet(a,b,[.12,-.05,1.1],.28+.16*i);
    facet(b,a,[-.10,.03,-.62],.12+.13*i);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(points,3));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}

export class CryoBurst extends DiceSFX {
  static id="NihlusSpectreCryoBurst";
  static specialEffectName="Nihlus · Cryo shatter";

  async play() {
    const die=this.dicemesh;
    if(!die.parent || die.userData.system!=="nihlus-spectre-dice" ||
       die.notation?.type!=="d20" || Number(die.forcedResult)!==20) return false;
    if(!die.geometry.boundingSphere) die.geometry.computeBoundingSphere();
    this.radius=die.geometry.boundingSphere.radius;
    this.root=new Group();
    this.root.name="Nihlus | Cryo shatter";
    // The frost borrows only the die's geometry. Each roll owns its overlay material.
    this.frost=new Mesh(die.geometry,frostMaterial(this.radius));
    this.frost.scale.setScalar(1.003);
    this.root.add(this.frost);
    const emitter=new Group();
    emitter.quaternion.setFromUnitVectors(new Vector3(0,0,1),faceNormal);
    emitter.position.copy(faceNormal).multiplyScalar(.83*this.radius);
    emitter.scale.setScalar(this.radius);
    this.root.add(emitter);
    this.vapor=new Mesh(new PlaneGeometry(1,1),vaporMaterial());
    this.vapor.position.z=.06;
    emitter.add(this.vapor);
    this.paths=Array.from({length:62},(_,i)=>{
      const major=i<22;
      const a=i*2.399963+.13*Math.sin(i*3.4);
      const varied=(Math.sin(i*7.13+2)+1)*.5;
      const radial=.72+1.08*varied+(!major?.28:0);
      return {x:Math.cos(a),y:Math.sin(a),radial,lift:.48+.83*(.5+.5*Math.sin(i*4.2)),
        size:(major?.21:.068)*(.6+.8*varied),delay:(i%5)*.012,spin:(i%2?1:-1)*(1.1+varied*2),
        twist:a,major};
    });
    this.shards=new InstancedMesh(crystal(),new MeshPhongMaterial({
      vertexColors:true,color:0xe9fdff,emissive:0x173b50,specular:0xffffff,shininess:90
    }),this.paths.length);
    this.shards.frustumCulled=false;
    this.pose=new Object3D();
    emitter.add(this.shards);
    this.root.traverse(o=>{o.layers.mask=die.layers.mask;o.raycast=()=>{};});
    die.add(this.root);
    this.started=performance.now();
    this.update(0);
  }

  update(t) {
    this.frost.material.uniforms.time.value=t;
    const time=Math.max(0,t-rupture);
    this.vapor.scale.setScalar(.06+5.1*(1-Math.exp(-time*2.6)));
    this.vapor.material.uniforms.time.value=time;
    this.vapor.material.uniforms.opacity.value=smooth(time/.06)*(1-smooth((time-.12)/.85));
    for(let i=0;i<this.paths.length;i++) {
      const p=this.paths[i], age=Math.max(0,time-p.delay);
      const frozen=p.major?smooth((t-.16-p.delay)/.44):0;
      const pop=p.major?frozen:smooth(age/.07);
      const scale=p.size*pop*(1-smooth((age-.43)/.88));
      const reach=(p.major?.22:.09)+p.radial*(1-Math.exp(-2.8*age));
      const h=(p.major?.14:.06)*frozen+age*(2.1*p.lift-1.53*age);
      this.pose.position.set(p.x*reach,p.y*reach,Math.max(-.71,h));
      this.pose.rotation.set(-p.y*.72+age*p.spin,p.x*.72+age*.78*p.spin,p.twist+age*p.spin);
      this.pose.scale.set(scale,scale,scale*(1.08+.28*p.lift));
      this.pose.updateMatrix();
      this.shards.setMatrixAt(i,this.pose.matrix);
    }
    this.shards.instanceMatrix.needsUpdate=true;
  }

  render() {
    const t=(performance.now()-this.started)/1000;
    if(t>=duration || !this.dicemesh.parent) return this.destroy();
    this.update(t);
  }

  destroy() {
    if(this.root) {
      this.root.removeFromParent();
      this.frost.material.dispose();
      this.vapor.geometry.dispose();this.vapor.material.dispose();
      this.shards.geometry.dispose();this.shards.material.dispose();this.shards.dispose();
      this.root=null;
    }
    this.destroyed=true;
  }
}
