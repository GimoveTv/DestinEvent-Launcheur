import { Component, type ReactNode } from 'react'

interface Props { bouton: string; reprendre(): void; children: ReactNode }

/** Une page qui tombe en panne le dit, et n'emporte pas le reste de la fenêtre avec elle. */
export class Filet extends Component<Props, { erreur: string | null }> {
  override state: { erreur: string | null } = { erreur: null }
  static getDerivedStateFromError(e: unknown): { erreur: string } { return { erreur: e instanceof Error ? e.message : String(e) } }
  override render(): ReactNode {
    if (this.state.erreur === null) return this.props.children
    return <main className="page"><h1>Cette page n'a pas pu s'afficher</h1><div className="erreur" role="alert"><p>{this.state.erreur}</p></div><div className="boutons"><button className="plein" onClick={() => { this.setState({ erreur: null }); this.props.reprendre() }}>{this.props.bouton}</button></div></main>
  }
}