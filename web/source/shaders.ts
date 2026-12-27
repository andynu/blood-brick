// Two passes print the picture.
//
// The ink pass draws into a small texture with one texel for each dot of the
// page's fixed grid. It works out what lies under that dot and writes the ink
// color and how big the dot should be.
//
// The print pass covers the canvas and draws each dot as a square.
//
// `wet_light` is adapted from `light` in site/Finale.tsx, and `dry_light` from
// `shade` in site/Beat.blood, both in https://github.com/anomalyco/blood
// (MIT License, Copyright (c) 2026 Anomaly). See THIRD-PARTY-LICENSE-blood.txt.
import {
  BALL_CAPACITY, BRICK_COLUMNS, BRICK_ROWS, NEEDLE_CAPACITY, PICKUP_CAPACITY, POWER_COUNT, RING_CAPACITY, SCENE_FIELDS,
} from "./engine.ts"
import { BOARD_HEIGHT, BOARD_LEFT, BOARD_TOP, BOARD_WIDTH, STAGE_COLUMNS, STAGE_ROWS, TEXT_AREAS } from "./layout.ts"
import { PICTURES } from "./pictures.ts"
import { ADRENALINE, ANEMIA, FEVER, HEMORRHAGE, LEECH, SCAB, SYRINGE } from "./powers.ts"

const SCENE_UNIFORMS = SCENE_FIELDS.map(field => {
  const type = field.type === "point" ? "vec2" : "float"
  return `uniform ${type} ${field.name}${field.count > 1 ? `[${field.count}]` : ""};`
}).join("\n")

export const COVER_VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2. * corner - 1., 0., 1.);
}`

const TOOLS = `
/** The same number every time for the same place, so the grain never boils. */
float random_at(vec2 position) {
  vec3 mixed = fract(position.xyx * vec3(.1031, .1030, .0973));
  mixed += dot(mixed, mixed.yzx + 33.33);
  return fract((mixed.x + mixed.y) * mixed.z);
}

/** Joins two distances with a neck of the given width. */
float smooth_minimum(float first, float second, float neck_width) {
  float overlap = max(neck_width - abs(first - second), 0.) / max(neck_width, 1e-4);
  return min(first, second) - overlap * overlap * neck_width * .25;
}

/** 1 at zero, falling smoothly to nothing within a few widths. */
float bell(float distance, float width) {
  float scaled = distance / width;
  return exp(-scaled * scaled);
}

float rounded_box_distance(vec2 offset, vec2 half_size, float corner_radius) {
  vec2 beyond = abs(offset) - half_size + corner_radius;
  return length(max(beyond, 0.)) + min(max(beyond.x, beyond.y), 0.) - corner_radius;
}

/** Height of a rounded cushion, from the distance to its edge. */
float cushion_height(float edge_distance, float bevel) {
  float climbed = clamp(-edge_distance / bevel, 0., 1.);
  return bevel * sqrt(climbed * (2. - climbed));
}

vec3 normal_from_heights(float here, float right, float below, float spacing) {
  return normalize(vec3(here - right, here - below, spacing));
}
`

const LIGHT = `
const vec3 PAPER = vec3(.97, .951, .912);
const vec3 GRAY = vec3(.54, .53, .51);
const vec3 RED = vec3(.86, .12, .23);
const vec4 NO_INK = vec4(0.);

float highlight(vec3 reflected, vec3 direction, vec3 spread) {
  vec3 offset = (reflected - direction) / spread;
  return exp(-dot(offset, offset));
}

/** Fresh blood: ink color, and dot size in alpha. */
vec4 wet_light(vec3 normal) {
  vec3 reflected = 2. * normal * normal.z - vec3(0., 0., 1.);
  float key = max(0., dot(normal, vec3(-.56, -.77, .30)));
  float rim = pow(1. - normal.z, 2.);
  float underlight = pow(max(0., dot(normal.xy, vec2(.36, .91))), 3.);
  float body = .43 + .48 * key * key + .45 * underlight + .31 * rim;
  float gloss = 1.28 * highlight(reflected, vec3(-.41, -.78, .47), vec3(.38, .109, .6))
              + .42 * highlight(reflected, vec3(-.46, -.76, .54), vec3(.68, .29, .82))
              + .91 * highlight(reflected, vec3(-.88, -.18, -.17), vec3(.095, .31, .70))
              + .64 * highlight(reflected, vec3(.62, .63, -.44), vec3(.31, .11, .65))
              + rim * key * 1.4;
  vec3 red = vec3(.97, .037, .114) * (.65 + .35 * body);
  return vec4(mix(red, PAPER, smoothstep(.07, 1., gloss)), .1 + .87 * body + .42 * gloss);
}

/** Tone of a solid block: 0 is dark, 1 is full ink. */
float dry_light(vec3 normal) {
  float key = dot(normal, vec3(-.56, -.58, .59));
  float wrapped = clamp((key + .12) / 1.12, 0., 1.);
  float diffuse = .11 + .89 * wrapped * (.30 + .70 * wrapped);
  float gloss = pow(clamp(dot(normal, vec3(-.314, -.325, .892)), 0., 1.), 28.);
  float rim = pow(1. - normal.z, 2.) * clamp(dot(normal, vec3(.58, .54, .22)), 0., 1.) * .26;
  return clamp(diffuse * .92 + rim + gloss * .45, 0., 1.);
}

const vec3 KIND_COLORS[9] = vec3[9](
  vec3(0.),
  vec3(.90, .885, .85),   // 1: paper
  vec3(.56, .55, .53),    // 2: gray
  vec3(.76, .085, .18),   // 3: red, with a pit
  vec3(.72, .71, .68),    // 4: pale stripes
  vec3(.80, .10, .20),    // 5: red stripes
  vec3(.52, .055, .125),  // 6: dark red
  vec3(.97, .951, .912),  // bone
  vec3(.36, .355, .35)    // callus
);
const float KIND_TONES[9] = float[9](0., 1.05, 1., 1., 1., 1., 1.05, 1.25, .9);
const int BONE = 7;
const int CALLUS = 8;
const int CYST = 9;
const int TUMOR = 10;
const int INFECTED = 11;
const int SCAR = 12;
const float BONE_HITS = 2.;

/** Ink for a dry brick. within_brick runs from -1 to 1 across, and -0.5 to 0.5 down. */
vec4 dry_ink(int kind, vec3 normal, vec2 within_brick, float hits_left) {
  if (kind == SCAR) {
    // Pale healed skin, with a seam along the middle and stitches across it.
    float seam = smoothstep(.07, .03, abs(within_brick.y + .05 * sin(within_brick.x * 9.)));
    float stitch = smoothstep(.07, .03, abs(fract(within_brick.x * 2.5) - .5) / 2.5) * step(abs(within_brick.y), .24);
    float thread = max(seam, stitch);
    return vec4(mix(vec3(.93, .62, .60), vec3(.55, .02, .10), thread), mix(dry_light(normal) * 1.1, .95, thread));
  }
  float tone = dry_light(normal) * KIND_TONES[kind];
  vec3 color = KIND_COLORS[kind];
  if (kind == 3) {
    float from_middle = length(within_brick);
    float pit = smoothstep(.20, .14, from_middle);
    float lip = smoothstep(.07, 0., abs(from_middle - .22)) * step(within_brick.x + within_brick.y, 0.);
    tone = mix(tone, .08, pit) + .35 * lip;
  }
  if (kind == 4 || kind == 5) {
    float along = kind == 4 ? within_brick.x + within_brick.y : within_brick.x - within_brick.y;
    tone *= mix(.42, 1.1, step(.5, fract(along * 2.5)));
  }
  if (kind == BONE) {
    // A groove along the middle, and a crack across once it has been hit.
    tone *= mix(.35, 1., smoothstep(.02, .07, abs(within_brick.y)));
    if (hits_left < BONE_HITS) {
      float zigzag = abs(fract(within_brick.y * 3.) - .5) * .5 - .12;
      float crack = min(abs(within_brick.x + zigzag), abs(within_brick.x - .5 - zigzag + within_brick.y * .5));
      tone *= smoothstep(.02, .08, crack);
      color = mix(color, RED, smoothstep(.16, .06, crack));
    }
  }
  if (kind == CALLUS) {
    float rivet = length(abs(within_brick) - vec2(.76, .26));
    tone = mix(tone * (.7 + .3 * step(.5, fract(within_brick.y * 6.))), .95, smoothstep(.10, .05, rivet));
    color = mix(color, PAPER, smoothstep(.10, .05, rivet) * .5);
  }
  return vec4(color, tone);
}
`

/** The widest a picture may be on its pickup, in cells. */
const PICTURE_SIZE = 0.84

/** All the pictures in one table, and for each power where its picture starts and how large it is. */
const ALL_PICTURES = Array.from({ length: POWER_COUNT }, (_, i) => PICTURES[i + 1]!)
const PICTURE_DOTS = ALL_PICTURES.flatMap(picture => picture.flatMap(row => [...row].map(dot => ".#g".indexOf(dot))))
let nextStart = 0
const PICTURE_PLACES = ALL_PICTURES.map(picture => {
  const width = picture[0]!.length
  const start = nextStart
  nextStart += width * picture.length
  return `ivec3(${start}, ${width}, ${picture.length})`
})

const PICKUPS = `
const int PICTURE_DOTS[${PICTURE_DOTS.length}] = int[${PICTURE_DOTS.length}](${PICTURE_DOTS.join(", ")});
const ivec3 PICTURE_PLACES[${POWER_COUNT}] = ivec3[${POWER_COUNT}](${PICTURE_PLACES.join(", ")});

/** 0 is nothing, 1 is ink and 2 is pale ink. */
int picture_at(int power, vec2 within) {
  ivec3 place = PICTURE_PLACES[power - 1];
  float dot_size = ${PICTURE_SIZE} / float(max(place.y, place.z));
  ivec2 picture_dot = ivec2(floor(within / dot_size + vec2(place.yz) * .5));
  if (any(lessThan(picture_dot, ivec2(0))) || any(greaterThanEqual(picture_dot, place.yz))) return 0;
  return PICTURE_DOTS[place.x + picture_dot.y * place.y + picture_dot.x];
}

/** Good powers are pale and glow. Bad ones are dark with a red edge. */
vec4 pickup_ink(vec2 point) {
  // Below the board there are words.
  if (point.y > BOARD_SIZE.y) return NO_INK;
  for (int i = 0; i < ${PICKUP_CAPACITY}; i++) {
    int power = int(pickup_power[i]);
    if (power == 0) continue;
    // It sways as it falls.
    vec2 within = point - pickup_centre[i] - vec2(sin(pickup_centre[i].y * .9) * .12, 0.);
    float edge_distance = rounded_box_distance(within, vec2(.62), .22);
    if (edge_distance > 0.) continue;
    int mark = picture_at(power, within);
    float pulse = .5 + .5 * sin(goo_seconds * 7.);
    if (power >= ${ADRENALINE}) {
      if (mark == 1) return vec4(1., .28, .38, 1.);
      if (mark == 2) return vec4(PAPER, .8);
      return edge_distance > -.10 ? vec4(RED, .65 + .35 * pulse) : vec4(RED, .10);
    }
    if (mark == 1) return vec4(.80, .04, .13, 1.);
    if (mark == 2) return vec4(GRAY * .8, 1.);
    return vec4(PAPER, edge_distance > -.07 ? 1. : .72 + .2 * pulse);
  }
  return NO_INK;
}
`

const BRICKS = `
const vec2 BRICK_SIZE = vec2(2., 1.);
const float BRICKS_TOP = 2.;
const float BRICK_INSET = .035;
const float BRICK_CORNER_RADIUS = .17;
const float BRICK_BEVEL = .30;
const int NEIGHBOR_COUNT = 9;

bool neighbor_filled[NEIGHBOR_COUNT];
uvec4 neighbor_texel[NEIGHBOR_COUNT];
vec2 neighbor_centre[NEIGHBOR_COUNT];
vec2 neighbor_half_size[NEIGHBOR_COUNT];

/** A wobbling brick can reach over its edges, so the ones around count too. */
bool find_neighbors(vec2 point) {
  ivec2 middle = ivec2(floor((point - vec2(0., BRICKS_TOP)) / BRICK_SIZE));
  bool any_filled = false;
  for (int i = 0; i < NEIGHBOR_COUNT; i++) {
    ivec2 place = middle + ivec2(i % 3, i / 3) - 1;
    neighbor_filled[i] = false;
    if (any(lessThan(place, ivec2(0))) || any(greaterThanEqual(place, ivec2(${BRICK_COLUMNS}, ${BRICK_ROWS})))) continue;
    uvec4 texel = texelFetch(brick_texture, place, 0);
    if (texel.r == 0u || texel.b < 12u) continue;
    float size = float(texel.b) / 128.;
    neighbor_filled[i] = true;
    neighbor_texel[i] = texel;
    neighbor_centre[i] = (vec2(place) + .5) * BRICK_SIZE + vec2(0., BRICKS_TOP);
    // Squeezed one way, jelly bulges the other. A brick still growing is small both ways.
    float width = mix(size, 1.5 - .5 * size, smoothstep(.6, .9, size));
    neighbor_half_size[i] = vec2(width, .5 * size) - BRICK_INSET;
    any_filled = true;
  }
  return any_filled;
}

float bricks_distance(vec2 point) {
  float nearest = 1e3;
  for (int i = 0; i < NEIGHBOR_COUNT; i++) {
    if (!neighbor_filled[i]) continue;
    nearest = min(nearest, rounded_box_distance(point - neighbor_centre[i], neighbor_half_size[i], BRICK_CORNER_RADIUS));
  }
  return nearest;
}

/** A tumor is black with a red core that throbs. What it grows is dark and veined. */
vec4 sick_ink(int kind, vec2 within_brick, float edge_distance) {
  vec2 squeezed = within_brick * vec2(.6, 1.);
  float from_middle = length(squeezed);
  float angle = atan(squeezed.y, squeezed.x);
  float throb = .5 + .5 * sin(goo_seconds * 4.);
  bool is_tumor = kind == TUMOR;
  // Veins wind outward from the middle.
  float winding = angle * (is_tumor ? 7. : 5.) + sin(from_middle * 17. + goo_seconds * .9) * 1.3;
  float vein = smoothstep(.72, .98, cos(winding)) * smoothstep(.06, .16, from_middle);
  vec3 vein_color = vec3(.80, .05, .16);
  float rim = smoothstep(-.08, -.02, edge_distance);
  if (!is_tumor) return vec4(mix(vec3(.45, .08, .13), vein_color, vein), max(mix(.30, .85, vein), rim * .5));
  float core = 1. - smoothstep(.13 + .05 * throb, .19 + .06 * throb, from_middle);
  float lit = max(max(core, vein * .8), rim * .75);
  return vec4(mix(vein_color, vec3(1., .62, .66), core * throb), max(lit, .03));
}

/** Shockwaves push the bricks as they pass through. */
vec2 undo_shockwaves(vec2 point) {
  vec2 pushed = vec2(0.);
  for (int i = 0; i < ${RING_CAPACITY}; i++) {
    vec2 from_centre = point - ring_centre[i];
    float reached = length(from_centre);
    pushed += from_centre / max(reached, .1) * ring_brightness[i] * .15 * bell(reached - ring_radius[i], .55);
  }
  return point - pushed;
}

vec4 brick_ink(vec2 drawn_point) {
  if (drawn_point.y > BRICKS_TOP + ${BRICK_ROWS}.5) return NO_INK;
  vec2 point = undo_shockwaves(drawn_point);
  if (!find_neighbors(point)) return NO_INK;
  float edge_distance = bricks_distance(point);
  if (edge_distance > 0.) return NO_INK;
  int owner = 4;
  float owner_distance = 1e3;
  for (int i = 0; i < NEIGHBOR_COUNT; i++) {
    if (!neighbor_filled[i]) continue;
    float distance = rounded_box_distance(point - neighbor_centre[i], neighbor_half_size[i], BRICK_CORNER_RADIUS);
    if (distance < owner_distance) { owner_distance = distance; owner = i; }
  }
  int kind = int(neighbor_texel[owner].r);
  vec2 within_brick = point - neighbor_centre[owner];
  if (kind == TUMOR || kind == INFECTED) return sick_ink(kind, within_brick, edge_distance);
  float spacing = 1. / dots_per_cell;
  // A cyst is a sac of fresh blood that breathes.
  float bevel = kind == CYST ? .5 : BRICK_BEVEL;
  float swell = kind == CYST ? .06 * sin(point.x * 4. + goo_seconds * 3.) * sin(point.y * 5. - goo_seconds * 2.3) : 0.;
  vec3 normal = normal_from_heights(
    cushion_height(edge_distance, bevel) + swell,
    cushion_height(bricks_distance(point + vec2(spacing, 0.)), bevel) + swell * 1.12,
    cushion_height(bricks_distance(point + vec2(0., spacing)), bevel) + swell * .9,
    spacing
  );
  vec4 wet = wet_light(normal);
  if (kind == CYST) return vec4(wet.rgb, wet.a * (.8 + .2 * sin(goo_seconds * 5. + neighbor_centre[owner].x)));
  vec4 dried = dry_ink(kind, normal, within_brick, float(neighbor_texel[owner].a));
  float wetness = smoothstep(0., .8, float(neighbor_texel[owner].g) / 255.);
  // Blood lands in blotches and dries from their edges in.
  float blotch = .5 + .25 * sin(point.x * 5.1 + point.y * 2.3) + .25 * sin(point.y * 6.7 - point.x * 3.1);
  return mix(dried, wet, smoothstep(blotch - .25, blotch + .25, wetness * 1.5 - .25));
}
`

const GOO = `
const float PADDLE_TOP = 19.8;
const float PADDLE_HEIGHT = .72;
/** Balls and the paddle are the same stuff, and stretch toward each other when close. */
const float NECK_WIDTH = .62;
const float GOO_BEVEL = .42;

float ball_distance(vec2 point, int i) {
  vec2 from_centre = point - ball_centre[i];
  float grown = 1. + ball_stretch[i];
  float along = dot(from_centre, ball_axis[i]) / grown;
  float across = dot(from_centre, vec2(-ball_axis[i].y, ball_axis[i].x)) * sqrt(grown);
  // Slightly larger than the rules say, because the dots at its edge are small.
  return length(vec2(along, across)) - ball_radius[i] * 1.12;
}

float paddle_distance(vec2 point) {
  if (paddle_visible < .5) return 1e3;
  float below_top = point.y - PADDLE_TOP;
  // The top sways, the bottom stays. A blow pushes the skin down where it landed.
  float share = clamp(1. - below_top / PADDLE_HEIGHT, 0., 1.);
  float dent = paddle_dent * (bell(point.x - paddle_dent_x, .8) - .35 * bell(abs(point.x - paddle_dent_x) - 1.5, .7));
  vec2 middle = vec2(paddle_x + paddle_lean * share * 1.4, PADDLE_TOP + PADDLE_HEIGHT * .5 + dent);
  return rounded_box_distance(point - middle, vec2(paddle_half_width, PADDLE_HEIGHT * .5), PADDLE_HEIGHT * .48);
}

float goo_distance(vec2 point) {
  float nearest = paddle_distance(point);
  for (int i = 0; i < ${BALL_CAPACITY}; i++) {
    if (ball_radius[i] <= 0.) continue;
    float ball = ball_distance(point, i);
    if (ball < 1.5) nearest = smooth_minimum(nearest, ball, NECK_WIDTH);
  }
  return nearest;
}

/** A slow swell under the skin catches the light, but never reaches the outline. */
float goo_height(vec2 point) {
  float edge_distance = goo_distance(point);
  float swell = sin((point.x - paddle_x) * 2.9 + goo_seconds * 1.9) * sin(point.y * 3.4 - goo_seconds * 1.4);
  return cushion_height(edge_distance, GOO_BEVEL) + swell * .03 * smoothstep(0., -.3, edge_distance);
}

vec4 goo_ink(vec2 point) {
  if (goo_distance(point) > 0.) return NO_INK;
  float spacing = 1. / dots_per_cell;
  vec4 lit = wet_light(normal_from_heights(
    goo_height(point), goo_height(point + vec2(spacing, 0.)), goo_height(point + vec2(0., spacing)), spacing
  ));
  float nearest_ball = 1e3;
  for (int i = 0; i < ${BALL_CAPACITY}; i++) {
    if (ball_radius[i] > 0.) nearest_ball = min(nearest_ball, ball_distance(point, i));
  }
  // The ball is the only pale thing that flies, so it is never lost among the blood.
  float is_ball = smoothstep(.10, -.02, nearest_ball);
  if (is_ball > 0.) {
    float inside = smoothstep(-.02, -.22, nearest_ball);
    vec4 pale = vec4(mix(vec3(1., .62, .62), PAPER, inside), max(lit.a, .97));
    if (power_share[${FEVER}] > 0.) {
      // The pattern goes with the ball. Fixed to the board, it would flicker even in a calm game.
      float flicker = .5 + .5 * sin(goo_seconds * 23. + nearest_ball * 9.);
      pale.rgb = mix(vec3(1., .22, .10), vec3(1., .85, .55), inside * (.45 + .55 * flicker));
    }
    if (power_share[${HEMORRHAGE}] > 0.) {
      float pulse = fract(goo_seconds * 2.5 + nearest_ball * 3.);
      pale.rgb = mix(pale.rgb, vec3(.75, 0., .10), step(.5, pulse));
    }
    return mix(lit, pale, is_ball);
  }
  if (power_share[${ANEMIA}] > 0.) return vec4(mix(lit.rgb, PAPER, .72), lit.a * .8);
  // A leech has rings along its body.
  if (power_share[${LEECH}] > 0.) {
    float ring = step(.66, fract((point.x - paddle_x) * 2.2));
    return vec4(lit.rgb, min(lit.a * 1.2, 1.) * mix(1., .28, ring));
  }
  return lit;
}

/** Two needles stand on the paddle while there is a syringe. */
vec4 syringe_ink(vec2 point) {
  for (int i = 0; i < ${NEEDLE_CAPACITY}; i++) {
    vec2 below_tip = point - needle_tip[i];
    if (below_tip.y < 0. || below_tip.y > 1.1) continue;
    if (abs(below_tip.x) < .04 + .05 * below_tip.y) return vec4(mix(PAPER, RED, below_tip.y * .9), 1. - below_tip.y * .5);
  }
  if (power_share[${SYRINGE}] <= 0. || paddle_visible < .5) return NO_INK;
  float from_barrel = abs(abs(point.x - paddle_x) - paddle_half_width + .35);
  float above = PADDLE_TOP - point.y;
  if (above < -.1 || above > .75) return NO_INK;
  if (above < .32 && from_barrel < .17) return vec4(PAPER, .85);
  return from_barrel < .05 ? vec4(PAPER, 1.) : NO_INK;
}

/** A row of drops that shows where a held ball would go. */
vec4 aim_ink(vec2 point) {
  if (dot(aim_heading, aim_heading) < .5) return NO_INK;
  vec2 from_start = point - aim_start;
  float along = dot(from_start, aim_heading);
  float across = dot(from_start, vec2(-aim_heading.y, aim_heading.x));
  if (along < .7 || along > 7.5) return NO_INK;
  float within = (fract(along / .62 - goo_seconds * 1.6) - .5) * .62;
  float size = mix(.17, .05, along / 7.5);
  return length(vec2(within, across)) < size ? vec4(mix(PAPER, RED, along / 9.), 1. - along / 10.) : NO_INK;
}

/** A crust along the bottom. It flickers when it is about to fall off. */
vec4 scab_ink(vec2 point) {
  float share = power_share[${SCAB}];
  if (share <= 0. || abs(point.x - BOARD_SIZE.x * .5) > BOARD_SIZE.x * .5) return NO_INK;
  if (share < .2 && fract(goo_seconds * 5.) < .35) return NO_INK;
  float below = point.y - 21.2;
  float ragged = .05 * sin(point.x * 7.3) + .04 * sin(point.x * 17.1 + 2.) + .03 * sin(point.x * 31.);
  if (below < ragged * .4 || below > .42 + ragged) return NO_INK;
  float crust = random_at(floor(point * vec2(5., 7.)));
  float lip = smoothstep(.14, .02, below);
  return vec4(mix(vec3(.50, .04, .10), vec3(.95, .35, .40), lip), .45 + .4 * crust + .4 * lip);
}
`

const BLOOD = `
const float CELL_INSET = .02;
/** After the game ends the board fills from the floor, still rocking a little. */
float flood_height(vec2 point) {
  float wave = sin(point.x * 1.1 + goo_seconds * 3.1) * .16 + sin(point.x * 2.3 - goo_seconds * 4.3) * .07;
  float depth = flood_level + wave * smoothstep(0., 1.5, flood_level);
  float below_surface = point.y - (BOARD_SIZE.y - depth);
  float edge_distance = max(-below_surface, abs(point.x - BOARD_SIZE.x * .5) - BOARD_SIZE.x * .5 + CELL_INSET);
  float swell = sin(point.x * 1.7 + point.y * .9 + goo_seconds * .8) * sin(point.y * 1.3 - point.x * .6 - goo_seconds * .6);
  return edge_distance > 0. ? -1. : cushion_height(edge_distance, .7) + swell * .10;
}

vec4 flood_ink(vec2 point) {
  if (flood_level <= 0. || point.y > BOARD_SIZE.y || point.y < BOARD_SIZE.y - flood_level - 1.) return NO_INK;
  float here = flood_height(point);
  if (here < -.5) return NO_INK;
  float spacing = 1. / dots_per_cell;
  vec4 lit = wet_light(normal_from_heights(
    here, max(flood_height(point + vec2(spacing, 0.)), 0.), max(flood_height(point + vec2(0., spacing)), 0.), spacing
  ));
  // Deep blood is dark, so the words over it stay easy to read.
  float under = smoothstep(.2, 2.5, point.y - (BOARD_SIZE.y - flood_level));
  return vec4(lit.rgb * mix(1., .62, under), lit.a * mix(1., .62, under));
}

const float SPRAY_THRESHOLD = .20;

float spray_height(vec2 stage_point) {
  float mass = texture(spray_texture, stage_point / STAGE_SIZE).r;
  float depth = max(mass - SPRAY_THRESHOLD, 0.);
  // Steep at the edge and round on top, like a bead. Thick sheets level off.
  return .62 * sqrt(depth / (depth + 2.2));
}

vec4 spray_ink(vec2 stage_point) {
  if (!has_spray) return NO_INK;
  float here = spray_height(stage_point);
  if (here <= 0.) return NO_INK;
  float spacing = 1. / dots_per_cell;
  vec4 lit = wet_light(normal_from_heights(
    here, spray_height(stage_point + vec2(spacing, 0.)), spray_height(stage_point + vec2(0., spacing)), spacing
  ));
  // The dots shrink away toward the edge of the stage, so nothing is cut off in a line.
  vec2 to_edge = min(stage_point, STAGE_SIZE - stage_point);
  float faded = smoothstep(0., 1.8, to_edge.x) * smoothstep(0., .9, STAGE_SIZE.y - stage_point.y);
  // Darker than what you have to watch.
  return vec4(lit.rgb * .82, lit.a * faded * .85);
}

/** A dithered glow with a thin white cross. */
vec4 star_ink(vec2 point) {
  if (star_brightness < .01) return NO_INK;
  vec2 from_centre = abs(point - star_centre);
  float distance = length(from_centre);
  float nearer_axis = min(from_centre.x, from_centre.y);
  float core = 1.9 * exp(-distance / .55);
  float halo = .5 * exp(-distance / 1.5);
  float cross = 1.7 * exp(-nearer_axis * 16. - distance / 2.6);
  return vec4(vec3(1., .985, .96), (core + halo + cross) * star_brightness);
}
`

const BACKDROP = `
const float WALL_GAP = .14;
const float WALL_WIDTH = .10;

vec4 board_ink(vec2 point) {
  vec2 past_side = abs(point - BOARD_SIZE * .5) - BOARD_SIZE * .5;
  float outer = WALL_GAP + WALL_WIDTH;
  bool in_wall = point.y > -outer && point.y < BOARD_SIZE.y && past_side.x > WALL_GAP && past_side.x < outer;
  bool in_ceiling = past_side.x < outer && point.y < -WALL_GAP && point.y > -outer;
  if (in_wall || in_ceiling) {
    // A score multiplier heats the walls, and light runs up them.
    float running = pow(.5 + .5 * sin(point.y * 1.3 + goo_seconds * 7.), 3.) * boost_shimmer;
    vec3 hot = mix(vec3(.96, .20, .32), PAPER, running * .8);
    // They fade out at the bottom, where there is nothing to stop a ball.
    float tone = .62 * smoothstep(BOARD_SIZE.y, BOARD_SIZE.y - 7., point.y);
    float glowing = step(.01, boost_heat);
    return vec4(mix(GRAY, hot, glowing), tone * (1. + glowing * .6 * boost_heat) + running * .4 * tone);
  }
  if (past_side.x > 0. || past_side.y > 0.) return NO_INK;
  // One faint dot at each corner of a coarse grid, to judge angles by.
  vec2 from_corner = abs(point - round(point * .5) * 2.) * dots_per_cell;
  return from_corner.x <= .5 && from_corner.y <= .5 ? vec4(GRAY, .45) : NO_INK;
}

vec4 dust_ink(vec2 stage_point, vec2 dot_index) {
  if (random_at(dot_index) < .9976) return NO_INK;
  vec2 past_side = abs(stage_point - BOARD_ORIGIN - BOARD_SIZE * .5) - BOARD_SIZE * .5;
  if (is_phone && max(past_side.x, past_side.y) > 0.) return NO_INK;
  for (int i = 0; i < TEXT_AREAS.length(); i++) {
    if (all(greaterThan(stage_point, TEXT_AREAS[i].xy)) && all(lessThan(stage_point, TEXT_AREAS[i].zw))) return NO_INK;
  }
  float fade = max(past_side.x, past_side.y) < .3 ? .35 : 1.;
  return vec4(PAPER * (.35 + .5 * random_at(dot_index + 71.)), fade * (.4 + .6 * random_at(dot_index + 13.)));
}

vec4 ring_ink(vec2 point) {
  float brightest = 0.;
  for (int i = 0; i < ${RING_CAPACITY}; i++) {
    float from_ring = length(point - ring_centre[i]) - ring_radius[i];
    brightest = max(brightest, ring_brightness[i] * bell(from_ring, .09));
  }
  return vec4(mix(RED, PAPER, smoothstep(.3, .9, brightest)), brightest);
}
`

export const INK_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

const vec2 STAGE_SIZE = vec2(${STAGE_COLUMNS}., ${STAGE_ROWS}.);
const vec2 BOARD_ORIGIN = vec2(${BOARD_LEFT}., ${BOARD_TOP}.);
const vec2 BOARD_SIZE = vec2(${BOARD_WIDTH}., ${BOARD_HEIGHT}.);
const vec4 TEXT_AREAS[${TEXT_AREAS.length}] = vec4[${TEXT_AREAS.length}](
  ${TEXT_AREAS.map(area => `vec4(${area.map(edge => edge.toFixed(2)).join(", ")})`).join(",\n  ")}
);

${SCENE_UNIFORMS}
uniform float dots_per_cell;
/** The place on the stage at the canvas's top left corner. */
uniform vec2 view_origin;
uniform bool is_phone;
uniform usampler2D brick_texture;
uniform float boost_heat;
uniform float boost_shimmer;
uniform bool has_spray;
uniform highp sampler2D spray_texture;

out vec4 ink;
${TOOLS}${LIGHT}${PICKUPS}${BRICKS}${GOO}${BLOOD}${BACKDROP}
vec4 lay_over(vec4 above, vec4 below) { return above.a > .02 ? above : below; }
vec4 larger_dot(vec4 first, vec4 second) { return first.a > second.a ? first : second; }

void main() {
  vec2 dot_index = floor(gl_FragCoord.xy);
  float stagger = mod(dot_index.y, 2.) * .5;
  vec2 stage_point = (dot_index + vec2(.5 + stagger, .5)) / dots_per_cell + view_origin;
  vec2 point = stage_point - BOARD_ORIGIN;
  vec2 dipped_point = point - vec2(0., board_dip);

  vec4 printed = dust_ink(stage_point, dot_index);
  printed = lay_over(board_ink(dipped_point), printed);
  printed = lay_over(aim_ink(point), printed);
  printed = larger_dot(ring_ink(point), printed);
  printed = lay_over(brick_ink(dipped_point), printed);
  printed = lay_over(scab_ink(point), printed);
  printed = lay_over(spray_ink(stage_point), printed);
  printed = lay_over(syringe_ink(point), printed);
  // Whatever you have to catch or hit stays in front of the mess.
  printed = lay_over(goo_ink(point), printed);
  printed = lay_over(pickup_ink(point), printed);
  printed = lay_over(flood_ink(dipped_point), printed);
  printed = larger_dot(star_ink(point), printed);

  // A little uneven inking, fixed to the page.
  printed.a *= 1. + .10 * (random_at(dot_index + 5.) - .5);
  ink = clamp(printed, 0., 1.);
}`

export const PRINT_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D ink_texture;
uniform vec2 canvas_size;
uniform float dot_pitch;

out vec4 color;

/** Dots slightly larger than their pitch close up into solid ink. */
const float LARGEST_DOT = 1.05;

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, canvas_size.y - gl_FragCoord.y) / dot_pitch;
  float row = floor(pixel.y);
  float stagger = mod(row, 2.) * .5;
  float column = floor(pixel.x - stagger);
  if (column < 0.) { color = vec4(0.); return; }
  vec4 ink = texelFetch(ink_texture, ivec2(column, row), 0);
  float side = LARGEST_DOT * ink.a;
  vec2 from_middle = abs(pixel - vec2(column + stagger, row) - .5);
  vec2 covered = clamp((side * .5 - from_middle) * dot_pitch + .5, 0., min(1., side * dot_pitch));
  float coverage = covered.x * covered.y;
  color = vec4(ink.rgb * coverage, coverage);
}`
