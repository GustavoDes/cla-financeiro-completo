import { FormEvent, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { ChevronDown, Pencil, Trash2 } from 'lucide-react'

const STATUS: Record<string, string> = { planejado: 'Planejado', em_andamento: 'Em andamento', concluido: 'Concluído', cancelado: 'Cancelado' }
const brl = (v: unknown) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d: string) => d.split('-').reverse().join('/')
const vazio = () => ({ id: '', nome: '', descricao: '', data: new Date().toLocaleDateString('sv-SE'), status: 'planejado' })

export default function Eventos({ admin = false }: { admin?: boolean }) {
  const [lista, setLista] = useState<any[]>([])
  const [aberto, setAberto] = useState('')
  const [movs, setMovs] = useState<any[]>([])
  const [f, setF] = useState(vazio)
  const [aviso, setAviso] = useState('')

  async function carregar() {
    const { data, error } = await supabase.from('v_eventos').select().order('data', { ascending: false })
    if (error) return setAviso('Falha ao carregar eventos: ' + error.message)
    setLista(data)
  }
  useEffect(() => { carregar() }, [])

  async function abrir(id: string) {
    setMovs([])
    if (aberto === id) return setAberto('')
    setAberto(id)
    const { data, error } = await supabase.from('v_movimentacoes').select().eq('evento_id', id).order('data')
    if (error) return setAviso('Falha ao carregar movimentações: ' + error.message)
    setMovs(data)
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const { id, ...dados } = f
    const t = supabase.from('eventos')
    const { error } = id ? await t.update(dados).eq('id', id).select().single() : await t.insert(dados)
    if (error) return setAviso('Não salvo: ' + error.message)
    setAviso('Evento salvo.'); setF(vazio()); carregar()
  }

  return <section className="space-y-3">
    <h2>Eventos e projetos</h2>
    <p role="status">{aviso}</p>
    {admin && <form onSubmit={salvar} className="space-y-3">
      <input required placeholder="Nome do evento" value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} />
      <input placeholder="Descrição (pública)" value={f.descricao} onChange={e => setF({ ...f, descricao: e.target.value })} />
      <input type="date" required value={f.data} onChange={e => setF({ ...f, data: e.target.value })} />
      <select aria-label="Status" className="w-full rounded-md border bg-white p-3" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>
        {Object.entries(STATUS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
      <button>{f.id ? 'Salvar alterações' : 'Criar evento'}</button>
      {f.id && <button type="button" className="ml-2" onClick={() => setF(vazio())}>Cancelar edição</button>}
    </form>}
    {!lista.length && <p>Nenhum evento cadastrado.</p>}
    <ul className="divide-y">{lista.map(ev => <li key={ev.id} className="py-3">
      <div className="flex justify-between gap-3">
        <span>{ev.nome}<small className="block">{dia(ev.data)}, {STATUS[ev.status]}</small></span>
        <strong className={ev.resultado < 0 ? 'text-amber-700' : ''}>{brl(ev.resultado)}</strong>
      </div>
      <div className="flex gap-4">
        <button className="acao" onClick={() => abrir(ev.id)}><ChevronDown size={16} className={'transition ' + (aberto === ev.id ? 'rotate-180' : '')} />{aberto === ev.id ? 'Fechar' : 'Ver detalhes'}</button>
        {admin && <button className="acao" onClick={() => {
          setF({ id: ev.id, nome: ev.nome, descricao: ev.descricao ?? '', data: ev.data, status: ev.status })
          window.scrollTo(0, 0)
        }}><Pencil size={16} />Editar</button>}
        {admin && <button className="acao !text-red-800" onClick={async () => {
          if (!window.confirm(`Apagar o evento "${ev.nome}"? As movimentações dele continuam, sem vínculo.`)) return
          const { error } = await supabase.from('eventos').delete().eq('id', ev.id).select().single()
          setAviso(error ? 'Não apagado: ' + error.message : 'Evento apagado.'); carregar()
        }}><Trash2 size={16} />Apagar</button>}
      </div>
      {aberto === ev.id && <div className="entra mt-2 space-y-1 border-l-4 border-destaque pl-3">
        {ev.descricao && <p>{ev.descricao}</p>}
        <p>Receitas: {brl(ev.receitas)}. Despesas: {brl(ev.despesas)}.</p>
        {movs.map(m => <p key={m.id} className={'flex justify-between gap-3 ' + (m.estornado ? 'line-through opacity-60' : '')}>
          <span>{dia(m.data)} {m.descricao}</span>
          <span className="whitespace-nowrap">{m.conta_destino && !m.conta_origem ? '+ ' : m.conta_origem && !m.conta_destino ? '− ' : ''}{brl(m.valor)}</span>
        </p>)}
      </div>}
    </li>)}</ul>
  </section>
}
