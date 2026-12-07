// Hand-authored layout of Isla Paraiso. North is -Z, east is +X. Units: metres.
export const WORLD_SIZE = 2048;
export const WORLD_HALF = WORLD_SIZE / 2;
export const HM_N = 1024;              // heightmap resolution
export const CELL = WORLD_SIZE / HM_N; // 2m per texel
export const SEA_LEVEL = 0;

// Land blobs (union) -> coastline. [cx, cz, rx, rz, rot]
export const ISLAND_BLOBS = [
  [-40, -40, 700, 620, 0.25],
  [-470, 255, 300, 212, 0.1],     // town lobe
  [-360, 140, 260, 260, 0],
  [40, 590, 170, 170, 0],         // fort peninsula
  [10, 420, 220, 180, 0],
  [620, -560, 240, 200, -0.4],    // marchetti cape
  [-150, -690, 170, 150, 0.2],    // lighthouse cape
  [360, 360, 400, 200, 0.05],     // airfield plains
  [-690, 100, 140, 200, 0],       // west docks
  [520, -130, 240, 300, 0],
  [-480, -380, 240, 220, 0.3],
];

// Named locations. h = flatten height (null = auto from terrain), r = flat radius, b = blend width
export const LOC = {
  town:          { name: 'Puerto Paraíso', x: -440, z: 340, r: 125, b: 55, h: 4.0 },
  pier:          { name: 'Harbour Pier', x: -440, z: 530 },
  plaza:         { name: 'Plaza de la Rosa', x: -440, z: 345 },
  villaValenti:  { name: 'Villa Valenti', x: -175, z: 285, r: 46, b: 65, h: null },
  sugarMill:     { name: 'Ingenio La Dulce', x: -290, z: 40, r: 62, b: 65, h: null },
  docks:         { name: 'Muelle de Pescadores', x: -720, z: 130, r: 55, b: 30, h: 2.4 },
  sanLucas:      { name: 'San Lucas', x: -540, z: -270, r: 70, b: 65, h: null },
  coffee:        { name: 'Finca Monteverde', x: 30, z: -70, r: 62, b: 65, h: null },
  radio:         { name: 'Radio Paraíso Tower', x: 170, z: -300, r: 26, b: 30, h: null },
  lumber:        { name: 'Aserradero Norte', x: 400, z: -360, r: 58, b: 65, h: null },
  lighthouse:    { name: 'Faro del Rey', x: -150, z: -760, r: 36, b: 30, h: null },
  quarry:        { name: 'Cantera Roja', x: 560, z: -20, r: 72, b: 65, h: null },
  depot:         { name: 'Depósito Marchetti', x: 130, z: 160, r: 52, b: 65, h: null },
  airfield:      { name: 'Aeródromo Santa Clara', x: 330, z: 410, r: 0, b: 0, h: 7.5 },
  fort:          { name: 'Fuerte San Marco', x: 40, z: 650, r: 74, b: 65, h: null },
  villaMarchetti:{ name: 'Villa Marchetti', x: 640, z: -590, r: 72, b: 65, h: null },
};

export const AIRFIELD_RECT = { x: 330, z: 410, w: 620, d: 150, rot: 0, blend: 50, h: 7.5 };

// Road network: polylines of control points. type: 'paved' | 'dirt'
export const ROADS = [
  { id: 'coast_s', type: 'paved', w: 8, pts: [[-600, 316], [-472, 316], [-352, 316], [-262, 318], [-190, 312], [-90, 340], [10, 360], [120, 352], [230, 340], [330, 328]] },
  { id: 'to_fort', type: 'paved', w: 7, pts: [[10, 360], [20, 450], [30, 540], [40, 600]] },
  { id: 'west', type: 'paved', w: 7, pts: [[-600, 316], [-650, 240], [-700, 165]] },
  { id: 'town_n', type: 'paved', w: 7, pts: [[-472, 316], [-472, 262], [-450, 200], [-380, 120], [-300, 62]] },
  { id: 'malecon', type: 'paved', w: 8, pts: [[-596, 440], [-520, 442], [-440, 442], [-360, 440], [-300, 436]] },
  { id: 'mill_sl', type: 'paved', w: 7, pts: [[-300, 60], [-360, -40], [-440, -150], [-520, -230]] },
  { id: 'sl_light', type: 'paved', w: 7, pts: [[-540, -290], [-470, -420], [-380, -560], [-260, -680], [-170, -730]] },
  { id: 'north', type: 'paved', w: 7, pts: [[-150, -740], [-20, -760], [140, -730], [300, -690], [450, -650], [580, -610]] },
  { id: 'ne', type: 'paved', w: 7, pts: [[640, -560], [600, -480], [520, -420], [430, -380]] },
  { id: 'east', type: 'paved', w: 7, pts: [[400, -330], [470, -240], [540, -140], [560, -40]] },
  { id: 'east_s', type: 'paved', w: 7, pts: [[560, 20], [560, 120], [510, 230], [420, 300], [330, 328]] },
  { id: 'central', type: 'dirt', w: 6, pts: [[-175, 285], [-100, 240], [0, 200], [100, 175], [130, 160]] },
  { id: 'up_coffee', type: 'dirt', w: 6, pts: [[130, 160], [110, 80], [70, 0], [30, -60]] },
  { id: 'radio_rd', type: 'dirt', w: 5, pts: [[30, -70], [80, -130], [140, -170], [190, -230], [175, -285]] },
  { id: 'mill_coffee', type: 'dirt', w: 6, pts: [[-290, 40], [-200, 10], [-100, -30], [-10, -60]] },
  { id: 'lumber_coffee', type: 'dirt', w: 5, pts: [[60, -90], [160, -110], [260, -170], [330, -260], [390, -340]] },
];

// Outposts (liberatable). size: guards count base
export const OUTPOSTS = [
  { id: 'sugarMill', loc: 'sugarMill', name: 'Ingenio La Dulce', kind: 'mill', guards: 9, level: 1, story: true },
  { id: 'docks', loc: 'docks', name: 'Muelle de Pescadores', kind: 'docks', guards: 8, level: 1 },
  { id: 'sanLucas', loc: 'sanLucas', name: 'San Lucas Garrison', kind: 'garrison', guards: 8, level: 1 },
  { id: 'coffee', loc: 'coffee', name: 'Finca Monteverde', kind: 'plantation', guards: 10, level: 2 },
  { id: 'radio', loc: 'radio', name: 'Radio Paraíso Tower', kind: 'radio', guards: 7, level: 2, story: true },
  { id: 'depot', loc: 'depot', name: 'Depósito Marchetti', kind: 'depot', guards: 10, level: 2, story: true },
  { id: 'lumber', loc: 'lumber', name: 'Aserradero Norte', kind: 'lumber', guards: 10, level: 3 },
  { id: 'lighthouse', loc: 'lighthouse', name: 'Faro del Rey', kind: 'lighthouse', guards: 7, level: 2 },
  { id: 'quarry', loc: 'quarry', name: 'Cantera Roja', kind: 'quarry', guards: 12, level: 3 },
  { id: 'airfield', loc: 'airfield', name: 'Aeródromo Santa Clara', kind: 'airfield', guards: 14, level: 4, story: true },
  { id: 'fort', loc: 'fort', name: 'Fuerte San Marco', kind: 'fort', guards: 16, level: 4, story: true },
  { id: 'villaMarchetti', loc: 'villaMarchetti', name: 'Villa Marchetti', kind: 'villa', guards: 18, level: 5, story: true },
];

// Road checkpoints (small outposts) [x, z, roadId]
export const CHECKPOINTS = [
  { id: 'cp1', x: -340, z: -20, name: 'Checkpoint Caña' },
  { id: 'cp2', x: -320, z: -600, name: 'Checkpoint Brisa' },
  { id: 'cp3', x: 220, z: -712, name: 'Checkpoint Corona' },
  { id: 'cp4', x: 548, z: 160, name: 'Checkpoint Sol' },
  { id: 'cp5', x: 25, z: 500, name: 'Checkpoint Muralla' },
  { id: 'cp6', x: 500, z: -260, name: 'Checkpoint Ceiba' },
];
