import { DiceSystem } from "../../../dice-so-nice/api.js";
import { ParagonAscend, RenegadeImpact, ParagadeAscend, RenegonImpact } from "./effects.js";

Hooks.once("diceSoNiceReady",dice3d=>{
  if (game.modules.get("interrupt-dice")?.active) return;

  for(const [name,Effect] of [["Paragon",ParagonAscend],["Renegade",RenegadeImpact],["Paragade",ParagadeAscend],["Renegon",RenegonImpact]]){
    const system=new DiceSystem(Effect.system,name+" · Mass Effect");
    let registered=false;
    system.on(DiceSystem.DICE_EVENT_TYPE.RESULT,({dice})=>{
      if(dice.notation?.type!=="d20" || Number(dice.forcedResult)!==20) return;
      if(!registered){dice3d.addSFXMode(Effect);registered=true;}
      const effects=dice.specialEffects??[];
      if(!effects.some(effect=>effect.specialEffect===Effect.id))
        dice.specialEffects=[...effects,{specialEffect:Effect.id,options:{}}];
    });
    dice3d.addSystem(system);
    for(const type of ["d4","d6","d8","d10","d100","d12","d20"])
      dice3d.addDicePreset({type,system:system.id,
        modelFile:`modules/mass-effect-dice/sets/interrupt-dice/models/${name.toLowerCase()}/${type}.glb`});
  }
});
