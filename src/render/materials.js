// Procedural PBR material layer definitions (GLSL) baked once at startup.
// Each layer: void layer(vec2 uv, out vec3 col, out float rough, out float h)  (col in sRGB)

export const TERRAIN_LAYERS = [
  { name: 'grass', nstrength: 5, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float n1 = tfbm(uv, 4., 5);
  float n2 = tfbm(uv + .37, 16., 4);
  float blades = tfbm(vec2(uv.x, uv.y) + .1, 96., 2);
  float clump = tvoronoi(uv, 20.).x;
  vec3 c1 = vec3(.16, .24, .07), c2 = vec3(.30, .36, .12), c3 = vec3(.46, .42, .22);
  col = mix(c1, c2, smoothstep(.3, .72, n1));
  col = mix(col, c3, smoothstep(.6, .82, n2) * .55);
  col *= .72 + .55 * blades;
  col *= .85 + .3 * smoothstep(.0, .5, clump);
  float sp = step(.82, tnoise(uv * 128., 128.));
  col = mix(col, vec3(.33, .24, .14), sp * .35);
  h = blades * .55 + (1. - clump) * .3 + n2 * .15;
  rough = .88 - blades * .1;
}` },
  { name: 'sand', nstrength: 3, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float n = tfbm(uv, 8., 5);
  float grain = hash12(mod(floor(uv * 512.), 512.));
  float warp = tfbm(uv, 4., 3);
  float ripple = sin((uv.x + uv.y * .25 + warp * .35) * 6.2831 * 14.) * .5 + .5;
  col = mix(vec3(.80, .71, .55), vec3(.95, .89, .76), n);
  col *= .9 + grain * .14;
  float shell = step(.985, hash12(mod(floor(uv * 128.), 128.) + 7.));
  col = mix(col, vec3(.98, .95, .9), shell * .6);
  h = ripple * .45 + n * .35 + grain * .2;
  rough = .96;
}` },
  { name: 'dirt', nstrength: 7, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  vec3 v = tvoronoi(uv, 22.);
  float peb = smoothstep(.42, .18, v.x);
  float n = tfbm(uv, 6., 5);
  float n2 = tfbm(uv + .2, 24., 3);
  col = mix(vec3(.40, .26, .16), vec3(.56, .40, .26), n);
  col *= .85 + n2 * .3;
  col = mix(col, vec3(.52, .48, .42) * (.75 + .45 * v.z), peb * .6);
  h = n * .45 + n2 * .15 + peb * .45 * (.6 + .4 * v.z);
  rough = .93 - peb * .15;
}` },
  { name: 'rock', nstrength: 9, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  vec3 v = tvoronoi(uv, 5.);
  vec3 v2 = tvoronoi(uv + .3, 13.);
  float cracks = smoothstep(0., .07, v.y) * (.5 + .5 * smoothstep(0., .05, v2.y));
  float n = tfbm(uv, 4., 6);
  float strata = sin((uv.y + n * .18) * 6.2831 * 7.) * .5 + .5;
  col = mix(vec3(.42, .40, .37), vec3(.66, .63, .57), n);
  col *= .84 + strata * .16 + v.z * .08;
  col *= mix(.45, 1., cracks);
  float moss = smoothstep(.55, .78, tfbm(uv + .5, 3., 4));
  col = mix(col, vec3(.22, .30, .10), moss * .55);
  h = n * .6 + strata * .1 + cracks * .3;
  rough = .82 - moss * .05;
}` },
  { name: 'cobble', nstrength: 3, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  vec2 p = uv * vec2(14., 20.);
  float row = floor(p.y);
  p.x += mod(row, 2.) * .5 + hash11(row) * .3;
  vec2 cell = floor(p); vec2 f = fract(p);
  float id = hash12(mod(cell, vec2(14., 20.)));
  vec2 d = abs(f - .5) * vec2(1., 1.05);
  float edge = max(d.x, d.y) + tnoise(uv * 96., 96.) * .07;
  float stone = smoothstep(.5, .36, edge);
  vec3 sc = mix(vec3(.56, .52, .47), vec3(.66, .52, .42), id) * (.82 + .35 * tfbm(uv, 10., 3));
  col = mix(vec3(.26, .23, .20), sc, stone);
  h = stone * (.75 + .25 * sqrt(max(0., 1. - edge * edge * 4.)));
  rough = mix(.95, .62, stone);
}` },
];

export const PROP_LAYERS = [
  { name: 'stucco', nstrength: 4, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float n = tfbm(uv, 6., 6);
  float n2 = tfbm(uv + .5, 24., 3);
  vec3 v = tvoronoi(uv, 3.);
  float crack = 1. - smoothstep(0., .012, v.y) * 1.;
  crack *= smoothstep(.55, .7, tfbm(uv + .1, 4., 3));
  float patchy = smoothstep(.66, .72, tfbm(uv + .8, 5., 4));
  col = vec3(.90, .88, .84) * (.92 + n * .1 + n2 * .04);
  col = mix(col, vec3(.78, .72, .64), patchy * .3);
  col *= 1. - crack * .45;
  h = n * .5 + n2 * .3 - crack * .4 - patchy * .2;
  rough = .9;
}` },
  { name: 'rooftile', nstrength: 10, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  vec2 p = uv * vec2(8., 12.);
  float row = floor(p.y);
  vec2 f = fract(p);
  float id = hash12(mod(floor(p), vec2(8., 12.)) + 1.3);
  float arc = sqrt(max(0., 1. - pow(f.x * 2. - 1., 2.)));
  float overlap = smoothstep(0., .25, f.y);
  h = arc * (.6 + .4 * f.y) * overlap;
  vec3 terr = mix(vec3(.62, .30, .18), vec3(.76, .44, .27), id);
  terr *= .8 + .25 * tfbm(uv, 16., 3);
  col = terr * (.55 + .45 * arc) * mix(.6, 1., overlap);
  float lich = smoothstep(.6, .8, tfbm(uv + .3, 4., 4));
  col = mix(col, vec3(.45, .45, .30), lich * .35);
  rough = .78;
}` },
  { name: 'wood', nstrength: 5, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float plank = floor(uv.x * 6.);
  float px = fract(uv.x * 6.);
  float id = hash11(plank + 3.);
  float grain = tnoise(vec2(uv.x * 160., uv.y * 6. + id * 10.), 6.) ;
  grain = sin(uv.x * 900. + grain * 6. + id * 20.) * .5 + .5;
  float gap = smoothstep(0., .04, px) * smoothstep(1., .96, px);
  col = mix(vec3(.52, .40, .28), vec3(.68, .56, .42), id) * (.8 + .25 * grain);
  col *= mix(.35, 1., gap);
  col *= .85 + .2 * tfbm(uv, 4., 4);
  h = gap * (.7 + .2 * grain);
  rough = .8;
}` },
  { name: 'metal', nstrength: 6, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float w = sin(uv.x * 6.2831 * 20.) * .5 + .5;
  float rust = smoothstep(.5, .75, tfbm(uv, 5., 5) + (1. - uv.y) * .0);
  float streak = tfbm(vec2(uv.x * 4., uv.y * .5), 8., 4);
  col = mix(vec3(.62, .64, .66), vec3(.48, .26, .14), rust * .9);
  col *= .75 + .3 * streak;
  col *= .8 + .25 * w;
  h = w;
  rough = mix(.45, .9, rust);
}` },
  { name: 'stoneblock', nstrength: 9, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  vec2 p = uv * vec2(4., 8.);
  float row = floor(p.y);
  p.x += mod(row, 2.) * .5;
  vec2 f = fract(p);
  float id = hash12(mod(floor(p), vec2(4., 8.)) + .7);
  vec2 d = abs(f - .5);
  float edge = max(d.x * 1., d.y * 1.) + tnoise(uv * 64., 64.) * .05;
  float stone = smoothstep(.5, .43, edge);
  float n = tfbm(uv, 8., 5);
  vec3 sc = mix(vec3(.66, .60, .50), vec3(.78, .72, .62), id) * (.8 + .3 * n);
  col = mix(vec3(.45, .42, .38), sc, stone);
  float grime = smoothstep(.5, .9, tfbm(uv + .4, 3., 4));
  col *= 1. - grime * .3;
  h = stone * (.7 + .3 * n);
  rough = .88;
}` },
  { name: 'concrete', nstrength: 4, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float n = tfbm(uv, 6., 6);
  float pores = step(.93, hash12(mod(floor(uv * 256.), 256.)));
  float stain = smoothstep(.55, .8, tfbm(uv + .3, 3., 4));
  col = vec3(.62, .61, .58) * (.85 + n * .25);
  col = mix(col, vec3(.40, .38, .34), stain * .5);
  col *= 1. - pores * .3;
  h = n * .6 - pores * .4;
  rough = .9;
}` },
  { name: 'asphalt', nstrength: 4, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float n = tfbm(uv, 8., 5);
  float agg = hash12(mod(floor(uv * 512.), 512.));
  vec3 v = tvoronoi(uv, 6.);
  float crack = (1. - smoothstep(0., .01, v.y)) * smoothstep(.55, .7, tfbm(uv + .2, 4., 3));
  float patchy = smoothstep(.5, .7, tfbm(uv + .6, 3., 4));
  col = vec3(.20, .20, .21) * (.8 + agg * .4) * (.85 + n * .3);
  col = mix(col, vec3(.13, .13, .14), patchy * .6);
  col *= 1. - crack * .6;
  h = agg * .5 + n * .3 - crack * .5;
  rough = .86 - patchy * .1;
}` },
  { name: 'paint', nstrength: 2, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float n = tfbm(uv, 6., 5);
  float chip = smoothstep(.68, .72, tfbm(uv + .9, 8., 4));
  col = vec3(.92) * (.93 + n * .08);
  col = mix(col, vec3(.55, .45, .38), chip * .7);
  h = n * .3 - chip * .3;
  rough = mix(.45, .85, chip);
}` },
  { name: 'canvas', nstrength: 4, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float wx = sin(uv.x * 6.2831 * 128.) * .5 + .5, wy = sin(uv.y * 6.2831 * 128.) * .5 + .5;
  float weave = mix(wx, wy, step(.5, fract(uv.x * 64. + uv.y * 64.)));
  float dirt = tfbm(uv, 5., 5);
  col = vec3(.88, .85, .76) * (.85 + weave * .12) * (.8 + dirt * .3);
  h = weave * .6 + dirt * .2;
  rough = .95;
}` },
  { name: 'bark', nstrength: 10, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  vec2 p = uv * vec2(6., 10.);
  p.x += mod(floor(p.y), 2.) * .5;
  vec2 f = fract(p);
  float id = hash12(mod(floor(p), vec2(6., 10.)));
  float scale = smoothstep(.0, .5, f.y) * (1. - pow(abs(f.x - .5) * 2., 2.));
  float n = tfbm(uv, 8., 4);
  col = mix(vec3(.36, .30, .22), vec3(.55, .48, .38), id * .6 + n * .4);
  col *= .6 + .45 * scale;
  h = scale * .8 + n * .2;
  rough = .92;
}` },
  { name: 'glass', nstrength: 1, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  float n = tfbm(uv, 4., 4);
  col = vec3(.10, .13, .15) * (.8 + n * .4);
  float dirt = smoothstep(.5, .9, tfbm(uv + .3, 6., 4));
  col = mix(col, vec3(.3, .28, .22), dirt * .3);
  h = .5; rough = .06 + dirt * .3;
}` },
  { name: 'tiles', nstrength: 4, code: `
void layer(vec2 uv, out vec3 col, out float rough, out float h){
  vec2 p = uv * 8.; vec2 f = fract(p); vec2 c = floor(p);
  float rnd = fract(sin(dot(mod(c, 8.), vec2(12.9898, 78.233))) * 43758.5453);
  float chk = mod(c.x + c.y, 2.);
  float edge = max(abs(f.x - .5), abs(f.y - .5));
  float tile = smoothstep(.5, .46, edge);
  float n = tfbm(uv, 8., 4), n2 = tfbm(uv * 4., 32., 3);
  vec3 a = vec3(.62, .40, .28), b = vec3(.55, .33, .22);
  vec3 tc = mix(a, b, chk * .6 + rnd * .4) * (.86 + n * .22) * (.94 + n2 * .1);
  tc = mix(tc, vec3(.66, .58, .48), smoothstep(.55, .8, n) * .35);
  col = mix(vec3(.46, .43, .38), tc, tile);
  h = tile * (.85 + rnd * .15); rough = mix(.92, .55, tile);
}` },
];

export const PROP_LAYER = Object.fromEntries(PROP_LAYERS.map((l, i) => [l.name, i]));
export const TERRAIN_LAYER = Object.fromEntries(TERRAIN_LAYERS.map((l, i) => [l.name, i]));
