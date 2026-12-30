import { useEffect, useRef, useState } from 'react'

const SOMMETS = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'

/** Une rue de Val-Cendre, la nuit, et le manoir au bout. « avance » nous en rapproche ; « porte » allume l'entrée. */
const IMAGE = `
precision highp float;
uniform vec2 taille, souris;
uniform float temps, avance, porte, coupure;

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float bruit(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
float nuages(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * bruit(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
float boite(vec2 p, vec2 c, vec2 d) { vec2 q = abs(p - c) - d; return max(q.x, q.y); }
float toit(vec2 p, vec2 c, float l, float h) { p -= c; return max(-p.y, abs(p.x) * h / l + p.y - h); }

// Le manoir : corps, deux ailes, trois tours, cheminées
float manoir(vec2 p) {
  float d = boite(p, vec2(0, 1.7), vec2(4.3, 1.7));
  d = min(d, toit(p, vec2(0, 3.4), 4.8, 1.5));
  d = min(d, boite(p, vec2(0, 3.1), vec2(1.05, 3.1)));
  d = min(d, toit(p, vec2(0, 6.2), 1.4, 2.6));
  float x = abs(p.x);
  d = min(d, boite(vec2(x, p.y), vec2(4.5, 2.4), vec2(.8, 2.4)));
  d = min(d, toit(vec2(x, p.y), vec2(4.5, 4.8), 1.1, 2.1));
  d = min(d, boite(vec2(x, p.y), vec2(2.6, 4.5), vec2(.17, 1.)));
  d = min(d, boite(vec2(x, p.y), vec2(6.3, 1.1), vec2(1.5, 1.1)));
  return min(d, toit(vec2(x, p.y), vec2(6.3, 2.2), 1.8, 1.));
}

void main() {
  vec2 uv = gl_FragCoord.xy / taille, p = (gl_FragCoord.xy - taille * vec2(.47, .43)) / taille.y;
  p += souris * vec2(.022, -.012);
  float cam = avance * 13. + .5 * sin(temps * .045), W = 3.5, H = .85, VILLE = 15., FIN = 31.;
  float allume = 1. - coupure;

  // Ciel : couvercle de nuages, rougeur derrière la colline
  float n = nuages(vec2(p.x * 2.4 + temps * .012, p.y * 5. - temps * .004));
  vec3 rouge = vec3(.42, .075, .06);
  vec3 col = mix(vec3(.030, .026, .036), rouge * .62, exp(-max(p.y, 0.) * 5.2) * (.55 + .45 * n));
  col += vec3(.055, .04, .045) * smoothstep(.45, .9, n) * smoothstep(-.05, .3, p.y);

  // Un dirigeable passe, son projecteur fouille la rue
  vec2 z = p - vec2(mod(temps * .011 + .55, 2.6) - 1.3, .43 + .008 * sin(temps * .3));
  float incl = .35 * sin(temps * .21), cone = z.y < 0. ? abs(z.x - z.y * incl) + z.y * .13 : 1.;
  col += vec3(.75, .62, .48) * smoothstep(.012, -.05, cone) * .17 * exp(z.y * 2.2) * allume;
  float ballon = length(z * vec2(1., 2.9)) - .058;
  col = mix(col, vec3(.016, .013, .017), smoothstep(.003, 0., min(ballon, boite(z, vec2(0, -.023), vec2(.015, .005)))));
  col += vec3(1., .12, .08) * .00012 / (dot(z - vec2(.056, 0), z - vec2(.056, 0)) + .00005) * step(.5, fract(temps * .7));

  // Colline et manoir
  float loin = FIN - cam, dm = 1e3;
  vec2 m = p * loin - vec2(0, 1.6);
  float crete = 1.6 - .012 * m.x * m.x + .25 * bruit(vec2(m.x * .7, 3.)) - 1.6;
  dm = manoir(m);
  float brume = 1. - exp(-loin * .034);
  vec3 ombre = mix(vec3(.012, .010, .014), rouge * .5, brume * .5);
  float net = loin / taille.y;
  if (dm < net) {
    vec3 c = ombre;
    vec2 g = vec2(m.x / .62, m.y / 1.05), cell = floor(g), f = fract(g);
    float fen = step(.3, f.x) * step(f.x, .7) * step(.28, f.y) * step(f.y, .78) * step(dm, -.14) * step(.9, m.y);
    float vit = step(.5, h2(cell + 3.)) * (.55 + .45 * sin(temps * (.3 + h2(cell)) + h2(cell) * 40.));
    c += vec3(1., .30, .13) * fen * vit * .85 * allume;
    col = mix(c, col, smoothstep(-net, net, dm));
  }
  if (m.y < crete) col = mix(ombre * .85, col, smoothstep(crete - net * 2., crete, m.y));
  // La porte
  vec2 q = m - vec2(0, .62);
  float entree = boite(q, vec2(0), vec2(.34, .62));
  vec3 chaud = mix(vec3(1., .16, .08), vec3(1., .78, .5), porte);
  col += chaud * (smoothstep(net, -net, entree) * (.35 + 1.3 * porte) + .10 * (.4 + 2.2 * porte) / (1. + 3. * dot(q, q))) * (.6 + .4 * allume);

  // La rue : façades à droite et à gauche, chaussée mouillée
  float t = W / max(abs(p.x), 1e-4), sol = p.y < 0. ? H / -p.y : 1e4, cote = sign(p.x);
  float zf = t + cam, yf = p.y * t + H, id = floor(zf / 2.7);
  float haut = 2.1 + 3.4 * h1(id * 1.7 + cote * 13.);
  float prof = 1e3;
  if (sol < t && sol < loin) {
    float zs = sol + cam, xs = p.x * sol;
    prof = sol;
    vec3 c = vec3(.030, .027, .032) * (.7 + .6 * bruit(vec2(xs * 5., zs * 3.)));
    float route = W - 1.15;
    c = mix(c, vec3(.050, .045, .048), smoothstep(route, route + .04, abs(xs)));
    c += vec3(.20, .18, .16) * smoothstep(.07, .05, abs(xs)) * step(.5, fract(zs * .55)) * (.35 + .65 * bruit(vec2(xs * 30., zs * 9.)));
    float flaque = smoothstep(.45, .75, bruit(vec2(xs * 1.3, zs * .6)));
    c += chaud * (.05 + .30 * porte) * exp(-abs(xs) * 1.5) * (.35 + flaque) * smoothstep(0., 22., sol);
    c += rouge * .16 * flaque;
    if (zs > VILLE) c = mix(c, ombre, smoothstep(VILLE, VILLE + 2., zs) * smoothstep(1.2, 2.2, abs(xs)));
    for (int i = 0; i < 5; i++) {
      float zl = (floor(cam / 4.2) + float(i) + .5) * 4.2, xl = mod(zl / 4.2 - .5, 2.) < 1. ? -2.6 : 2.6;
      vec2 e = vec2(xs - xl, zs - zl);
      if (zl < VILLE) c += vec3(1., .47, .2) * .17 * exp(-dot(e, e) * .5) * (1. + flaque) * allume;
    }
    col = c;
  } else if (zf < VILLE && yf < haut) {
    prof = t;
    vec2 g = vec2(fract(zf / 2.7) * 3., yf / .74), cell = vec2(floor(g.x) + id * 3., floor(g.y)), f = fract(g);
    vec3 c = mix(vec3(.034, .029, .036), vec3(.052, .036, .034), h1(id + cote * 5.)) * (.75 + .5 * bruit(vec2(zf * 6., yf * 6.)));
    float fen = step(.24, f.x) * step(f.x, .76) * step(.22, f.y) * step(f.y, .82) * step(.74, yf) * step(yf, haut - .3);
    float tire = h2(cell + cote * 17.);
    c = mix(c, vec3(.010, .009, .013), fen);
    c += mix(vec3(1., .56, .24), vec3(.95, .12, .07), step(.93, tire)) * fen * step(.84, tire) * .42 * allume * step(.08, abs(f.x - .5));
    c *= 1. - .55 * step(.955, fract(zf / 2.7));
    for (int i = 0; i < 5; i++) {
      float zl = (floor(cam / 4.2) + float(i) + .5) * 4.2, xl = mod(zl / 4.2 - .5, 2.) < 1. ? -1. : 1.;
      vec2 e = vec2(zf - zl, (yf - 1.5) * .8);
      if (zl < VILLE && xl == cote) c += vec3(1., .45, .18) * .13 * exp(-dot(e, e) * .7) * allume;
    }
    col = c;
  }
  // Lampadaires
  for (int i = 0; i < 5; i++) {
    float zl = (floor(cam / 4.2) + float(i) + .5) * 4.2, d = zl - cam, xl = mod(zl / 4.2 - .5, 2.) < 1. ? -2.6 : 2.6;
    if (d < .4 || zl > VILLE || d > prof + .8) continue;
    vec2 e = p * d - vec2(xl, 0);
    float mat = boite(e, vec2(0, .35), vec2(.022, 1.2)), bras = boite(e, vec2(-sign(xl) * .2, 1.54), vec2(.2, .02));
    col = mix(col, vec3(.010, .009, .011), smoothstep(.012, -.006, min(mat, bras)));
    vec2 b = e - vec2(-sign(xl) * .38, 1.5);
    float vac = i == 2 ? step(.12, fract(sin(floor(temps * 9.)) * 91.7)) : 1.;
    col += vec3(1., .50, .22) * (.0045 / (dot(b, b) + .004) + .035 / (1. + 4. * dot(b, b))) * allume * vac * smoothstep(.4, 1.6, d);
  }
  // Brume au ras du sol
  float d = min(prof, loin), nappe = nuages(vec2(p.x * 3. - temps * .03, p.y * 9. + temps * .01));
  col = mix(col, rouge * (.26 + .30 * porte), (1. - exp(-d * .052)) * nappe * exp(-abs(p.y + .02) * 6.5));

  // Cendre
  for (int i = 0; i < 3; i++) {
    float k = float(i), e = 9. + k * 7.;
    vec2 g = p * e + vec2(temps * (.10 + .05 * k) + .5 * sin(temps * .25 + k), temps * (.42 - .07 * k));
    vec2 c = floor(g), o = vec2(h2(c + k), h2(c + k + 9.)) * .7 + .15;
    float r = length(fract(g) - o);
    col += vec3(.62, .52, .48) * smoothstep(.055, .0, r) * step(.72, h2(c + 31. + k)) * (.34 - .08 * k);
  }
  col *= 1. - .62 * smoothstep(.35, 1.05, length((uv - .5) * vec2(1.05, .95)));
  col = col * 1.55 / (1. + col * .75);
  col += (h2(gl_FragCoord.xy + fract(temps) * 61.) - .5) * .028;
  gl_FragColor = vec4(col, 1.);
}`

interface Props { anime: boolean; avance: number; porte: number }

/** Décor animé, dessiné à trente images par seconde et à taille réduite : la carte graphique reste au repos. */
export function Scene({ anime, avance, porte }: Props): React.JSX.Element {
  const toile = useRef<HTMLCanvasElement>(null), but = useRef({ avance, porte }), redessiner = useRef<() => void>(() => {})
  const [panne, setPanne] = useState(false)
  but.current = { avance, porte }
  useEffect(() => { redessiner.current() }, [avance, porte])
  useEffect(() => {
    const c = toile.current!, gl = c.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' })
    if (!gl) { setPanne(true); return }
    const prog = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, SOMMETS], [gl.FRAGMENT_SHADER, IMAGE]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(prog, s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
    }
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { setPanne(true); return }
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0)
    const u = Object.fromEntries(['taille', 'souris', 'temps', 'avance', 'porte', 'coupure'].map(n => [n, gl.getUniformLocation(prog, n)]))
    let id = 0, dernier = 0, av = but.current.avance, po = but.current.porte, sx = 0, sy = 0, mx = 0, my = 0, noir = 0, prochain = 14000
    const dessiner = (t: number): void => {
      if (anime) id = requestAnimationFrame(dessiner)
      if (anime && (t - dernier < 32 || document.hidden)) return
      dernier = t
      const v = anime ? 0.035 : 1
      av += (but.current.avance - av) * v; po += (but.current.porte - po) * v
      sx += (mx - sx) * 0.06; sy += (my - sy) * 0.06
      if (t > prochain) { noir = t + 160; prochain = t + 16000 + Math.random() * 22000 }
      gl.uniform2f(u.taille!, c.width, c.height); gl.uniform2f(u.souris!, sx, sy)
      gl.uniform1f(u.temps!, anime ? t / 1000 + 20 : 33); gl.uniform1f(u.avance!, av); gl.uniform1f(u.porte!, po)
      gl.uniform1f(u.coupure!, anime && (t < noir - 90 || (t > noir - 50 && t < noir)) ? 0.8 : 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const tailler = (): void => {
      const e = Math.min(1, 1120 / innerWidth)
      c.width = Math.round(innerWidth * e); c.height = Math.round(innerHeight * e)
      gl.viewport(0, 0, c.width, c.height)
      if (!anime) dessiner(performance.now())
    }
    const bouger = (e: MouseEvent): void => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1 }
    const perdu = (e: Event): void => { e.preventDefault(); cancelAnimationFrame(id); setPanne(true) }
    redessiner.current = () => { if (!anime) dessiner(performance.now()) }
    tailler()
    if (anime) id = requestAnimationFrame(dessiner)
    addEventListener('resize', tailler); addEventListener('mousemove', bouger); c.addEventListener('webglcontextlost', perdu)
    return () => { cancelAnimationFrame(id); removeEventListener('resize', tailler); removeEventListener('mousemove', bouger); c.removeEventListener('webglcontextlost', perdu); gl.deleteProgram(prog) }
  }, [anime])
  return <div className={`decor ${panne ? 'secours' : ''}`} aria-hidden="true"><canvas ref={toile} /><i /></div>
}
