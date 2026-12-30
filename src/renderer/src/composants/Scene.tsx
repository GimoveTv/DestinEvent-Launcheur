import { useEffect, useRef, useState } from 'react'
import IMAGE from './scene.glsl?raw'

const SOMMETS = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'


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
