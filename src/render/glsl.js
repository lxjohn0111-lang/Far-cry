// Shared GLSL snippets: hashing, tileable noise, voronoi, helpers.
export const NOISE_GLSL = /* glsl */`
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash32(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yzz) * p3.zyx); }
float vnoise(vec2 x){ vec2 i = floor(x), f = fract(x); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p, int oct){ float s = 0., a = .5, n = 0.; for (int o = 0; o < 8; o++){ if (o >= oct) break; s += a * vnoise(p); n += a; a *= .5; p = p * 2.03 + vec2(13.1, 7.7); } return s / n; }
// tileable variants: uv in [0,1], per = integer lattice frequency
float tnoise(vec2 x, float per){ vec2 i = floor(x), f = fract(x); vec2 u = f*f*(3.-2.*f);
  float a = hash12(mod(i, per)), b = hash12(mod(i + vec2(1,0), per)), c = hash12(mod(i + vec2(0,1), per)), d = hash12(mod(i + vec2(1,1), per));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y); }
float tfbm(vec2 uv, float per, int oct){ float s = 0., a = .5, n = 0.; for (int o = 0; o < 8; o++){ if (o >= oct) break; s += a * tnoise(uv * per, per); n += a; a *= .5; per *= 2.; } return s / n; }
// returns x: F1, y: F2-F1 (edge), z: cell hash
vec3 tvoronoi(vec2 uv, float per){ vec2 x = uv * per; vec2 i = floor(x), f = fract(x); float f1 = 9., f2 = 9.; float id = 0.;
  for (int y = -1; y <= 1; y++) for (int xx = -1; xx <= 1; xx++){ vec2 g = vec2(float(xx), float(y)); vec2 c = mod(i + g, per); vec2 o = hash22(c) * .85 + .075; vec2 r = g + o - f; float d = dot(r, r);
    if (d < f1){ f2 = f1; f1 = d; id = hash12(c * 1.7 + 3.1); } else if (d < f2) f2 = d; }
  f1 = sqrt(f1); f2 = sqrt(f2); return vec3(f1, f2 - f1, id); }
float luma(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
`;
