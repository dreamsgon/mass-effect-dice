import { DiceSystem } from "../../../dice-so-nice/api.js";
import { JokerFlyby } from "./flyby.js";

Hooks.once("diceSoNiceReady", dice3d => {
  if (game.modules.get("joker-dice")?.active) return;

  const system = new DiceSystem("joker-dice", "Joker · Flight Deck");
  let registered = false;
  system.on(DiceSystem.DICE_EVENT_TYPE.RESULT, ({ dice }) => {
    if (dice.notation?.type !== "d20" || Number(dice.forcedResult) !== 20) return;
    // DSN initializes the SFX registry after its ready hook on older versions.
    if (!registered) {
      dice3d.addSFXMode(JokerFlyby);
      registered = true;
    }
    const effects = dice.specialEffects ?? [];
    if (!effects.some(effect => effect.specialEffect === JokerFlyby.id)) {
      dice.specialEffects = [...effects, { specialEffect: JokerFlyby.id, options: {} }];
    }
  });
  dice3d.addSystem(system);
  for (const type of ["d4", "d6", "d8", "d10", "d100", "d12", "d20"]) {
    dice3d.addDicePreset({
      type,
      system: system.id,
      modelFile: `modules/mass-effect-dice/sets/joker-dice/models/${type}.glb`
    });
  }
});
