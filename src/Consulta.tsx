import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Download } from 'lucide-react'
import { supabase } from './supabase'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d: string) => d.split('-').reverse().join('/')
const iso = (d: Date) => d.toLocaleDateString('sv-SE')
const entrada = (m: any) => m.tipo === 'receita' || (m.tipo === 'patrocinio' && m.conta_destino)
const saida = (m: any) => m.tipo === 'despesa' || (m.tipo === 'patrocinio' && m.conta_origem)
const cent = (l: any[]) => l.reduce((s, m) => s + Math.round(Number(m.valor) * 100), 0) / 100
const nomeCat = (m: any) => m.categoria ?? 'Sem categoria'
const hoje = new Date(), A = hoje.getFullYear(), M = hoje.getMonth()
const PERIODOS: [string, string, string][] = [
  ['Este mês', iso(new Date(A, M, 1)), iso(new Date(A, M + 1, 0))],
  ['Mês passado', iso(new Date(A, M - 1, 1)), iso(new Date(A, M, 0))],
  ['Este ano', `${A}-01-01`, `${A}-12-31`],
  ['Tudo', '', ''],
]
const chip = (ativo: boolean) => ativo ? '' : '!bg-slate-200 !text-slate-900'

async function buscar(de: string, ate: string) {
  const out: any[] = []
  for (let i = 0; ; i += 1000) {
    let q = supabase.from('v_movimentacoes').select().eq('estornado', false)
      .order('data', { ascending: false }).order('id').range(i, i + 999)
    if (de) q = q.gte('data', de)
    if (ate) q = q.lte('data', ate)
    const { data, error } = await q
    if (error) throw error
    out.push(...data)
    if (data.length < 1000) return out
  }
}

export default function Consulta() {
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [tipo, setTipo] = useState('todos')
  const [cats, setCats] = useState<string[]>([])
  const [evento, setEvento] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const [eventos, setEventos] = useState<any[]>([])
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')

  useEffect(() => {
    supabase.from('v_configuracao').select().single().then(({ data }) => {
      if (!data) return
      document.documentElement.style.setProperty('--destaque', data.cor_destaque); setNome(data.nome_cla)
    })
    supabase.from('v_eventos').select('id,nome').order('data', { ascending: false }).then(({ data }) => setEventos(data ?? []))
  }, [])
  useEffect(() => { buscar(de, ate).then(setRows).catch(e => setErro(e.message)) }, [de, ate])

  const { porCat, sel, rec, desp, maior } = useMemo(() => {
    const base = rows.filter(m => (entrada(m) || saida(m)) && (!evento || m.evento_id === evento)
      && (tipo === 'todos' || (tipo === 'receita' ? entrada(m) : saida(m))))
    const porCat = [...new Set(base.map(nomeCat))].map(nome => {
      const l = base.filter(m => nomeCat(m) === nome)
      const receitas = cent(l.filter(entrada)), despesas = cent(l.filter(saida))
      return { nome, receitas, despesas, saldo: receitas - despesas }
    }).sort((a, b) => (b.receitas + b.despesas) - (a.receitas + a.despesas))
    const sel = base.filter(m => !cats.length || cats.includes(nomeCat(m)))
    const rec = cent(sel.filter(entrada)), desp = cent(sel.filter(saida))
    const top = porCat.filter(c => cats.length === 0 || cats.includes(c.nome)).sort((a, b) => b.despesas - a.despesas)[0]
    return { porCat, sel, rec, desp, maior: top && desp > 0 ? { ...top, parte: Math.round(top.despesas / desp * 100) } : null }
  }, [rows, tipo, cats, evento])

  const volume = Math.max(...porCat.map(c => c.receitas + c.despesas), 1)
  const alternar = (n: string) => setCats(c => c.includes(n) ? c.filter(x => x !== n) : [...c, n])

  function baixar() {
    const q = (t: string) => `"${t.replace(/"/g, '""')}"`
    const linhas = sel.map(m => [dia(m.data), entrada(m) ? 'Receita' : 'Despesa', q(nomeCat(m)), q(m.descricao),
      (entrada(m) ? 1 : -1) * Number(m.valor)].join(';').replace(/(-?\d+)\.(\d+)$/, '$1,$2'))
    const blob = new Blob(['\uFEFF' + ['Data;Tipo;Categoria;Descrição;Valor', ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'consulta.csv' })
    a.click(); URL.revokeObjectURL(a.href)
  }

  if (erro) return <p className="p-6">Não foi possível carregar: {erro}</p>
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-destaque">{nome} · Consulta</h1>
        <a href="/" className="flex items-center gap-1 text-sm text-slate-600 underline"><ArrowLeft size={14} />Painel</a>
      </header>

      <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {PERIODOS.map(([n, a, b]) => <button key={n} className={chip(de === a && ate === b)} onClick={() => { setDe(a); setAte(b) }}>{n}</button>)}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label>De<input type="date" value={de} onChange={e => setDe(e.target.value)} /></label>
          <label>Até<input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          {([['todos', 'Receitas e despesas'], ['receita', 'Só receitas'], ['despesa', 'Só despesas']] as const).map(([v, n]) =>
            <button key={v} className={chip(tipo === v)} onClick={() => setTipo(v)}>{n}</button>)}
        </div>
        <select aria-label="Evento" value={evento} onChange={e => setEvento(e.target.value)}>
          <option value="">Todos os eventos</option>
          {eventos.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
        </select>
      </section>

      <section className="rounded-3xl bg-destaque p-6 text-white">
        <p>{cats.length ? cats.join(', ') : 'Todas as categorias'}</p>
        <p className="my-1 text-4xl font-bold tabular-nums">{brl(rec - desp)}</p>
        <p>Receitas {brl(rec)} · Despesas {brl(desp)} · {sel.length} lançamentos</p>
        {maior && <p className="mt-2 text-sm opacity-90">Maior despesa: {maior.nome}, {brl(maior.despesas)} ({maior.parte}% das despesas).</p>}
      </section>

      <section>
        <h2>Por categoria <small className="font-normal text-slate-600">(toque para filtrar)</small></h2>
        {!porCat.length && <p>Nenhum lançamento neste filtro.</p>}
        <ul className="divide-y">{porCat.map(c => <li key={c.nome}>
          <button className={'!block w-full !rounded-none !bg-transparent !px-2 text-left !text-[#241a1a] ' + (cats.includes(c.nome) ? '!bg-slate-200' : '')} onClick={() => alternar(c.nome)}>
            <span className="flex justify-between gap-3"><strong>{c.nome}</strong><strong className="tabular-nums">{brl(c.saldo)}</strong></span>
            <small className="block font-normal text-slate-600">Receitas {brl(c.receitas)} · Despesas {brl(c.despesas)}</small>
            <i className="mt-1 block h-2 rounded-full bg-destaque" style={{ width: `${(c.receitas + c.despesas) / volume * 100}%` }} />
          </button></li>)}</ul>
        {cats.length > 0 && <button className="acao" onClick={() => setCats([])}>Limpar categorias</button>}
      </section>

      <section>
        <div className="flex items-center justify-between"><h2>Lançamentos</h2>
          <button className="acao" onClick={baixar} disabled={!sel.length}><Download size={16} />Baixar CSV</button></div>
        <ul className="divide-y">{sel.slice(0, 200).map(m => <li key={m.id} className="flex justify-between gap-3 py-3">
          <span>{m.descricao}<small className="block text-slate-600">{dia(m.data)} · {nomeCat(m)}</small></span>
          <strong className="whitespace-nowrap tabular-nums">{entrada(m) ? '+ ' : '− '}{brl(Number(m.valor))}</strong></li>)}</ul>
        {sel.length > 200 && <p>Mostrando 200 de {sel.length}. O CSV traz todos.</p>}
      </section>
    </main>
  )
}
