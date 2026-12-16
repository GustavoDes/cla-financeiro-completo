import { FormEvent, useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { EyeOff, Pencil, Plus, Trash2, Undo2 } from 'lucide-react'

const TIPOS: Record<string, string> = { receita: 'Receita', despesa: 'Despesa', transferencia: 'Transferência',
  patrocinio_recebido: 'Patrocínio recebido', patrocinio_concedido: 'Patrocínio concedido' }
const ROTULO: Record<string, string> = { ...TIPOS, aplicacao: 'Aplicação', resgate: 'Retirada do investimento' }
const sai = (t: string) => ['despesa', 'transferencia', 'patrocinio_concedido'].includes(t)
const entra = (t: string) => ['receita', 'transferencia', 'patrocinio_recebido'].includes(t)
const tipoTela = (m: any) => m.tipo !== 'patrocinio' ? m.tipo : m.destino_id ? 'patrocinio_recebido' : 'patrocinio_concedido'
const novo = (): Record<string, string> => ({ id: crypto.randomUUID(), tipo: 'despesa', descricao: '', valor: '',
  data: new Date().toLocaleDateString('sv-SE'), origem_id: '', destino_id: '', categoria_id: '', evento_id: '', observacoes: '', ajuste: 'false' })
const campo = 'w-full rounded-md border border-slate-300 bg-white p-3'

function Escolha({ rotulo, valor, mudar, itens, obrigatorio }: { rotulo: string; valor: string;
  mudar: (v: string) => void; itens: any[]; obrigatorio?: boolean }) {
  return <select aria-label={rotulo} className={campo} value={valor} required={obrigatorio} onChange={e => mudar(e.target.value)}>
    <option value="">{rotulo}</option>
    {itens.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}
  </select>
}

export default function Movimentacoes() {
  const [contas, setContas] = useState<any[]>([])
  const [categorias, setCategorias] = useState<any[]>([])
  const [eventos, setEventos] = useState<any[]>([])
  const [lista, setLista] = useState<any[]>([])
  const [f, setF] = useState(novo)
  const [editando, setEditando] = useState(false)
  const [filtro, setFiltro] = useState({ de: '', ate: '', tipo: '', categoria: '', texto: '' })
  const [aviso, setAviso] = useState('')
  const [salvando, setSalvando] = useState(false)
  const set = (k: string) => (v: string) => setF(a => ({ ...a, [k]: v }))

  const carregar = useCallback(async () => {
    let q = supabase.from('movimentacoes').select().order('data', { ascending: false }).limit(100)
    if (filtro.de) q = q.gte('data', filtro.de)
    if (filtro.ate) q = q.lte('data', filtro.ate)
    if (filtro.tipo) q = q.eq('tipo', filtro.tipo)
    if (filtro.categoria) q = q.eq('categoria_id', filtro.categoria)
    if (filtro.texto) q = q.ilike('descricao', `%${filtro.texto}%`)
    const r = await Promise.all([q, supabase.from('contas').select().order('nome'),
      supabase.from('categorias').select().order('nome'), supabase.from('eventos').select().order('nome')])
    const erro = r.find(x => x.error)?.error
    if (erro) return setAviso('Falha ao carregar: ' + erro.message)
    setLista(r[0].data!); setContas(r[1].data!); setCategorias(r[2].data!); setEventos(r[3].data!)
  }, [filtro])
  useEffect(() => { carregar() }, [carregar])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setSalvando(true)
    const linha = { id: f.id, tipo: f.tipo.startsWith('patrocinio') ? 'patrocinio' : f.tipo,
      descricao: f.descricao.trim(), valor: Number(f.valor), data: f.data,
      origem_id: sai(f.tipo) ? f.origem_id : null, destino_id: entra(f.tipo) ? f.destino_id : null,
      categoria_id: f.categoria_id || null, evento_id: f.evento_id || null, observacoes: f.observacoes || null, ajuste: f.ajuste === 'true' }
    const t = supabase.from('movimentacoes')
    const { error } = editando ? await t.update(linha).eq('id', f.id).select().single() : await t.insert(linha)
    setSalvando(false)
    if (error) return setAviso(error.code === '23505' ? 'Este lançamento já foi salvo.' : 'Não salvo: ' + error.message)
    setAviso('Movimentação salva.'); setF(novo()); setEditando(false); carregar()
  }

  async function estornar(m: any) {
    const motivo = window.prompt(`Motivo do estorno de "${m.descricao}":`)?.trim()
    if (!motivo) return
    const { error } = await supabase.from('movimentacoes')
      .update({ estornado_em: new Date().toISOString(), motivo_estorno: motivo }).eq('id', m.id).select().single()
    setAviso(error ? 'Não estornado: ' + error.message : 'Movimentação estornada.')
    carregar()
  }

  async function apagar(tabela: string, id: string, nome: string) {
    if (!window.confirm(`Apagar "${nome}" definitivamente? Não há como desfazer.`)) return
    const { error } = await supabase.from(tabela).delete().eq('id', id).select().single()
    setAviso(!error ? 'Apagado.' : error.code === '23503' ? 'Apague antes as movimentações dessa conta.' : 'Não apagado: ' + error.message)
    carregar()
  }

  async function cadastrar(tabela: 'contas' | 'categorias', item?: any) {
    const nome = window.prompt(item ? 'Novo nome:' : 'Nome:', item?.nome)?.trim()
    if (!nome) return
    const { error } = item ? await supabase.from(tabela).update({ nome }).eq('id', item.id)
      : await supabase.from(tabela).insert(tabela === 'contas'
        ? { nome, saldo_inicial: Number(window.prompt('Saldo inicial (ex.: 1234,56, sem ponto de milhar):', '0')?.replace(',', '.')) || 0 }
        : { nome })
    setAviso(error ? 'Não salvo: ' + error.message : 'Salvo.')
    carregar()
  }

  const ativos = (l: any[], atual: string) => l.filter(i => i.ativo || i.id === atual)

  return <div className="space-y-6">
    <p role="status" className="sticky top-0 bg-[#f6f8f6] py-1 font-bold">{aviso}</p>
    <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
      <h2 className="sm:col-span-2">{editando ? 'Editar movimentação' : 'Nova movimentação'}</h2>
      <select aria-label="Tipo" className={campo} value={f.tipo} onChange={e => set('tipo')(e.target.value)}>
        {Object.entries(TIPOS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
      <input type="date" required value={f.data} onChange={e => set('data')(e.target.value)} />
      <input required placeholder="Descrição (pública, sem nomes)" value={f.descricao} onChange={e => set('descricao')(e.target.value)} />
      <input type="number" required min="0.01" step="0.01" placeholder="Valor (R$)" value={f.valor} onChange={e => set('valor')(e.target.value)} />
      {sai(f.tipo) && <Escolha obrigatorio rotulo="Sai da conta" valor={f.origem_id} mudar={set('origem_id')} itens={ativos(contas, f.origem_id)} />}
      {entra(f.tipo) && <Escolha obrigatorio rotulo="Entra na conta" valor={f.destino_id} mudar={set('destino_id')} itens={ativos(contas, f.destino_id)} />}
      <Escolha rotulo="Sem categoria" valor={f.categoria_id} mudar={set('categoria_id')} itens={ativos(categorias, f.categoria_id)} />
      <Escolha rotulo="Sem evento" valor={f.evento_id} mudar={set('evento_id')} itens={eventos} />
      <input placeholder="Observações (só você vê)" value={f.observacoes} onChange={e => set('observacoes')(e.target.value)} />
      <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" className="!w-auto !p-0" checked={f.ajuste === 'true'} onChange={e => set('ajuste')(String(e.target.checked))} /><EyeOff size={16} />Ajuste de saldo (aparece só na administração)</label>
      <button disabled={salvando}>{editando ? 'Salvar alterações' : 'Salvar movimentação'}</button>
      {editando && <button type="button" onClick={() => { setF(novo()); setEditando(false) }}>Cancelar edição</button>}
    </form>

    <section>
      <h2>Contas e categorias</h2>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => cadastrar('contas')}><Plus size={18} />Nova conta</button>
        <button onClick={() => cadastrar('categorias')}><Plus size={18} />Nova categoria</button>
      </div>
      {([['contas', contas], ['categorias', categorias]] as const).map(([tabela, itens]) =>
        <ul key={tabela} className="mt-3 divide-y">{itens.map(i => <li key={i.id} className="flex items-center justify-between">
          <span>{i.nome}</span>
          <span>
            <button className="acao" aria-label={'Renomear ' + i.nome} onClick={() => cadastrar(tabela, i)}><Pencil size={16} /></button>
            <button className="acao" aria-label={'Apagar ' + i.nome} onClick={() => apagar(tabela, i.id, i.nome)}><Trash2 size={16} /></button>
          </span>
        </li>)}</ul>)}
    </section>

    <section className="space-y-3">
      <h2>Histórico</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <input type="date" aria-label="De" value={filtro.de} onChange={e => setFiltro({ ...filtro, de: e.target.value })} />
        <input type="date" aria-label="Até" value={filtro.ate} onChange={e => setFiltro({ ...filtro, ate: e.target.value })} />
        <Escolha rotulo="Todos os tipos" valor={filtro.tipo} mudar={tipo => setFiltro({ ...filtro, tipo })}
          itens={['receita', 'despesa', 'transferencia', 'patrocinio'].map(id => ({ id, nome: TIPOS[id] ?? 'Patrocínio' }))} />
        <Escolha rotulo="Todas as categorias" valor={filtro.categoria} mudar={categoria => setFiltro({ ...filtro, categoria })} itens={categorias} />
        <input placeholder="Buscar na descrição" value={filtro.texto} onChange={e => setFiltro({ ...filtro, texto: e.target.value })} />
      </div>
      {!lista.length && <p>Nenhuma movimentação encontrada.</p>}
      <ul className="divide-y">{lista.map(m => <li key={m.id} className="py-3">
        <div className={'flex justify-between gap-3 ' + (m.estornado_em ? 'line-through opacity-60' : '')}>
          <span>{m.descricao}<small className="block">{m.data.split('-').reverse().join('/')}, {ROTULO[tipoTela(m)] ?? m.tipo}{m.ajuste ? ' · ajuste (oculto no painel)' : ''}</small></span>
          <strong>{Number(m.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>
        </div>
        {m.estornado_em ? <small>Estornada: {m.motivo_estorno}</small> : <div className="flex gap-4">
          {TIPOS[tipoTela(m)] && <button className="acao" onClick={() => {
            const base = novo()
            for (const k in base) base[k] = String(m[k] ?? '')
            setF({ ...base, tipo: tipoTela(m) }); setEditando(true); window.scrollTo(0, 0)
          }}><Pencil size={16} />Editar</button>}
          <button className="acao" onClick={() => estornar(m)}><Undo2 size={16} />Estornar</button>
        </div>}
        <button className="acao !text-red-800" onClick={() => apagar('movimentacoes', m.id, m.descricao)}><Trash2 size={16} />Apagar</button>
      </li>)}</ul>
      {lista.length === 100 && <p>Mostrando as 100 mais recentes. Use os filtros para ver as anteriores.</p>}
    </section>
  </div>
}
