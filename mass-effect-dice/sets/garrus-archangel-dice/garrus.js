import { DiceSystem } from "../../../dice-so-nice/api.js";
import { ArchangelProjection } from "./projection.js";

Hooks.once("diceSoNiceReady", dice3d => {
  if (game.modules.get("garrus-archangel-dice")?.active) return;

  const system = new DiceSystem("garrus-archangel-dice", "Garrus Vakarian · Archangel");
  let registered = false;
  system.on(DiceSystem.DICE_EVENT_TYPE.RESULT, ({ dice }) => {
    if (dice.notation?.type !== "d20" || Number(dice.forcedResult) !== 20) return;
    // DSN initializes the SFX registry after its ready hook on older versions.
    if (!registered) {
      dice3d.addSFXMode(ArchangelProjection);
      registered = true;
    }
    const effects = dice.specialEffects ?? [];
    if (!effects.some(effect => effect.specialEffect === ArchangelProjection.id)) {
      dice.specialEffects = [...effects, { specialEffect: ArchangelProjection.id, options: {} }];
    }
  });
  dice3d.addSystem(system);
  for (const type of ["d4", "d6", "d8", "d10", "d100", "d12", "d20"]) {
    dice3d.addDicePreset({
      type,
      system: system.id,
      modelFile: `modules/mass-effect-dice/sets/garrus-archangel-dice/models/${type}.glb`
    });
  }
});
