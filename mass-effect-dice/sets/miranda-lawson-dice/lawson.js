import { DiceSFX, DiceSystem } from "../../../dice-so-nice/api.js";
import {
  AdditiveBlending, Group, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3
} from "../../../dice-so-nice/libs/three.module.min.js";

const systemId = "miranda-lawson-dice";
const vertex = `
  varying vec3 point;
  void main() {
    point = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`;

function fieldMaterial(fragment) {
  return new ShaderMaterial({
    uniforms: {time:{value:0},strength:{value:0}}, transparent:true, depthWrite:false,
    blending:AdditiveBlending, toneMapped:false, vertexShader:vertex,
    fragmentShader: `
      varying vec3 point;
      uniform float time, strength;
      void main() {
        ${fragment}
        #include <colorspace_fragment>
      }`
  });
}

const filaments = `
  vec3 p = normalize(point);
  float a = atan(p.y,p.x);
  float shell = 0.;
  float threads = 0.;
  for (int i=0; i<3; i++) {
    float k = float(i);
    float band = p.z - .66*sin(a+k*2.09+time*1.7)
      - .12*sin(4.*a-time*3.+k) - .043*sin(10.*a+time*6.);
    shell += exp(-abs(band)*9.);
    threads += exp(-abs(band)*77.) + .38*exp(-abs(band-.072)*92.);
  }
  float power = .23*shell + threads;
  vec3 tint = mix(vec3(.27,.035,.97),vec3(.57,.77,1.),min(1.,threads*.63));
  gl_FragColor = vec4(tint,clamp(power*strength,0.,1.));`;

const wave = `
  vec2 p = point.xy*2.;
  float a = atan(p.y,p.x);
  float r = length(p);
  float rim = r - (.81+.023*sin(5.*a+time*5.)+.014*sin(9.*a-time*6.));
  float thread = exp(-abs(rim)*135.);
  float wake = exp(-abs(rim+.032)*47.)+.38*exp(-abs(rim+.095)*78.);
  vec3 tint = mix(vec3(.38,.052,1.),vec3(.74,.86,1.),thread);
  gl_FragColor = vec4(tint,(thread+.43*wake)*strength);`;

function smooth(value) {
  const t=Math.min(1,Math.max(0,value));
  return t*t*(3-2*t);
}

export class WarpFlare extends DiceSFX {
  static id = "MirandaLawsonWarpFlare";
  static specialEffectName = "Miranda Lawson · Warp flare";

  async play() {
    const die=this.dicemesh;
    if (!die.parent || die.userData.system!==systemId ||
        die.notation?.type!=="d20" || Number(die.forcedResult)!==20) return false;
    die.geometry.computeBoundingSphere();
    this.radius=die.geometry.boundingSphere.radius;
    this.root=new Group();
    this.root.name="Miranda | Warp field";
    // Outward normal of the natural-20 triangle in this set's exported glTF.
    this.root.quaternion.setFromUnitVectors(new Vector3(0,0,1),new Vector3(-.93417236,-.35682209,0).normalize());
    this.shell=new Mesh(new SphereGeometry(1,56,32),fieldMaterial(filaments));
    this.wave=new Mesh(new PlaneGeometry(1,1),fieldMaterial(wave));
    this.wave.position.z=this.radius*.84;
    this.root.add(this.shell,this.wave);
    this.root.traverse(o=>{o.layers.mask=die.layers.mask;o.raycast=()=>{};});
    die.add(this.root);
    this.started=performance.now();
    this.update(0);
  }

  update(t) {
    const charge=smooth(t/.45), release=smooth((t-.66)/1.12);
    const pulse=charge*(1-smooth((t-.9)/1.05));
    this.shell.scale.setScalar(this.radius*(1.11-.09*charge+.44*release));
    this.shell.rotation.z=t*.42;
    this.shell.material.uniforms.time.value=t;
    this.shell.material.uniforms.strength.value=pulse*(.8+.2*Math.sin(8*t)**2);
    this.wave.scale.setScalar(this.radius*(.04+4.6*release));
    this.wave.material.uniforms.time.value=t;
    this.wave.material.uniforms.strength.value=smooth((t-.66)/.16)*(1-smooth((t-.95)/.91));
  }

  render() {
    const t=(performance.now()-this.started)/1000;
    if (t>=2 || !this.dicemesh.parent) return this.destroy();
    this.update(t);
  }

  destroy() {
    if (this.root) {
      this.root.removeFromParent();
      for (const mesh of this.root.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      this.root=null;
    }
    this.destroyed=true;
  }
}

Hooks.once("diceSoNiceReady",dice3d=>{
  if (game.modules.get("miranda-lawson-dice")?.active) return;

  const system=new DiceSystem(systemId,"Miranda Lawson · Biotic Weave");
  let registered=false;
  system.on(DiceSystem.DICE_EVENT_TYPE.RESULT,({dice})=>{
    if (dice.notation?.type!=="d20" || Number(dice.forcedResult)!==20) return;
    if (!registered) {
      dice3d.addSFXMode(WarpFlare);
      registered=true;
    }
    const effects=dice.specialEffects??[];
    if (!effects.some(effect=>effect.specialEffect===WarpFlare.id))
      dice.specialEffects=[...effects,{specialEffect:WarpFlare.id,options:{}}];
  });
  dice3d.addSystem(system);
  for (const type of ["d4","d6","d8","d10","d100","d12","d20"])
    dice3d.addDicePreset({type,system:systemId,modelFile:`modules/mass-effect-dice/sets/miranda-lawson-dice/models/${type}.glb`});
});
