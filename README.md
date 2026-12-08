# OMERTÀ: Isla Paraíso

An open-world, first-person action game about family, loyalty and taking back a
sun-drenched Caribbean island, built for the browser with three.js and the
**CrazyGames SDK v3**.

You are **Luca Valenti**, home after ten years in Palermo. The island your
grandmother Donna Rosa protected is now run by Don Aurelio Marchetti — *the
Serpent* — and his militia. With Zio Sal and your cousin Lucia you liberate
outposts, run contracts, climb the family ranks and bring the Serpent down.

The game drops you straight into play after loading. The menu only appears when
you leave it (Esc, M or TAB).

## Age rating (PEGI 12 design)

- Enemies are **knocked out** (cartoon stars, no blood). Nobody dies on screen.
- Civilians and animals cannot be harmed: cars swerve around people.
- No drugs, alcohol or gambling. The "contraband" is ammunition and stolen gold.

## Features

- **Open world:** a 2 km × 2 km island with a colonial port town, sugar mill,
  airfield, fortress, lighthouse, jungle, cane fields, beaches and reefs.
  It has a dynamic time of day and weather, and wildlife: parrots, storks,
  flamingos and horses.
- **Story:** 10 story missions with dialogue scenes, chases, convoys, defend
  waves, an air-strip assault and a finale.
- **Contracts:** endless repeatable jobs (hits, street races, sabotage and
  deliveries).
- **Outposts:** 12 outposts and 6 road checkpoints to liberate. Alarm runners call
  reinforcements, and liberating undetected pays a 1.5× bonus. Liberated
  outposts become fast-travel points.
- **Stealth:** tagging, a detection meter, takedowns, crouch and slide.
- **Heat:** a 1–5 heat system with militia pursuit vehicles.
- **Arsenal:** 8 weapons with upgrades: pistols, a shotgun, an SMG, a carbine,
  a sniper, a crossbow and the "Festa" firework launcher. Plus petardos and med kits.
- **First-person animation:** full IK arms (reload, inspect, takedown and heal).
  There are three heal animations: pulling a dart from the forearm, popping a dislocated finger back, and wrapping a bandage.
- **Vehicles:** cars with arcade physics, chase and cockpit cameras, a car
  radio with 3 procedurally composed stations, and AI traffic.
- **Progression:** 8 ranks from *Picciotto* to *Don*, each with a perk, plus
  12 family relics to collect.
- **Audio:** fully procedural WebAudio. Weapons, ambience and an adaptive
  Latin soundtrack that shifts between explore, tension and combat.
- **Saves:** auto-save via the CrazyGames data module, with a localStorage
  fallback.

## Controls

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| WASD | Move | Shift | Sprint |
| Mouse | Aim / shoot (RMB: aim) | R | Reload |
| C | Crouch / slide | Space | Jump / vault |
| F | Takedown | Q | Tag (camera) |
| G | Throw petardo | H | Heal |
| E | Interact / drive | 1–4, wheel | Weapons |
| M | Map | TAB | Jobs |
| V (car) | Camera | B / R (car) | Horn / radio |
| Enter | Next dialogue line (hold: skip the scene) | Space / E / click | Next line in cutscenes |

Dialogue can always be skipped: tap to advance one line, hold for about half a
second to skip the rest of the conversation. You can also click or tap the
**Next line** button above the subtitles (hold it to skip the scene).

## CrazyGames SDK integration (`src/core/sdk.js`)

| SDK call | When |
| --- | --- |
| `loadingStart` / `loadingStop` | Around the asset and world build. |
| `gameplayStart` / `gameplayStop` | Gameplay vs. menus, knock-out screen and ad breaks. |
| `happytime` | Promotions, liberations and mission completions. |
| Midgame ads | Natural breaks only: after a mission completes or on waking at a safehouse. Rate-limited to one per 2 minutes. |
| Rewarded ad | "Second chance" revive on the knock-out screen. |
| Data module | Save game, with a `localStorage` fallback when running standalone. |
| Mute | Respects `game.settings.muteAudio` and mutes during ads. |

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # -> dist/
npm run zip        # -> omerta-crazygames.zip (upload this to CrazyGames)
```

### Claude artifact build

```bash
npm run build:artifact   # -> dist-artifact/
```

This build runs inside a strict content-security-policy viewer:
- three.js loads from the jsDelivr CDN through an import map.
- Fonts come from Google Fonts.
- Models ship as standard glTF JSON (`.gltf.json`) and are rebuilt into a GLB in memory.
- The CrazyGames SDK tag is removed.

If the viewer refuses pointer lock, the game falls back to free mouse-look. Moving the cursor near the frame edges keeps the camera turning, and Esc opens and closes the menu.

### URL parameters for testing

| Parameter | Effect |
| --- | --- |
| `?q=low\|medium\|high\|ultra` | Graphics quality. |
| `?at=x,z,yaw` | Spawn position. |
| `?norender=1` | Run logic without rendering, for automated tests. |

## Credits

See [CREDITS.md](CREDITS.md).
