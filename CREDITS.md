# Credits

**OMERTÀ: Isla Paraíso** is an original game. All characters, story, dialogue,
locations, weapons and vehicles are original creations.

## Code and procedural content

- Engine: [three.js](https://threejs.org) r187 (MIT) and [Vite](https://vitejs.dev) (MIT).
- All terrain, buildings, vegetation, vehicles, weapons, suit sleeves,
  textures, sky, water shading, UI, music and sound effects are generated
  procedurally in code. There are no third-party audio files.

## Fonts

- Oswald and Barlow (SIL Open Font License 1.1). The woff2 files are bundled from the `@fontsource` packages.

## 3D models and textures (in `public/assets`)

These come from the three.js examples repository (`examples/models` and
`examples/textures`):

| Asset | Origin |
| --- | --- |
| `Soldier.glb`, `Michelle.glb`, `Xbot.glb` | Characters and animations rigged with Adobe Mixamo. |
| `Parrot.glb`, `Flamingo.glb`, `Stork.glb`, `Horse.glb` | Animated animals originally made for the *ROME — "3 Dreams of Black"* project. |
| `waternormals.jpg` | Water normal map from the three.js examples. |

First-person hands (`hand_right.glb`, `hand_left.glb`): the generic skinned hand
meshes from the WebXR Input Profiles project
([`@webxr-input-profiles/assets`](https://github.com/immersive-web/webxr-input-profiles)
1.0.20), MIT License, Copyright (c) 2019 Amazon. The game rigs them to its own
finger-pose system and adds the skin shading, nails, ring and wrist deformation
in code.

> **Before a commercial release**, confirm the licence of each model above with
> its original source. Mixamo assets may be used royalty-free inside games, but
> the ROME animal models' licence should be verified. They can be swapped for
> CC0 alternatives (for example from Quaternius or Kenney) without code changes,
> as long as the animation clip names match.

## CrazyGames

- Integrates the [CrazyGames HTML5 SDK v3](https://docs.crazygames.com/).
