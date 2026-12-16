begin;
alter table movimentacoes add column ajuste boolean not null default false;

-- Marca os ajustes que você já tem
update movimentacoes set ajuste = true
where descricao = 'Ajuste de saldo'
   or categoria_id in (select id from categorias where nome = 'Ajuste');

-- O painel público deixa de listar e somar ajustes; o saldo em conta continua considerando todos
create or replace view v_movimentacoes as
select m.id, m.tipo, m.valor, m.data,
  case m.tipo when 'emprestimo' then 'Empréstimo concedido'
    when 'devolucao' then 'Devolução de empréstimo' else m.descricao end as descricao,
  c.nome as categoria, m.evento_id, o.nome as conta_origem, d.nome as conta_destino,
  m.estornado_em is not null as estornado, m.atualizado_em
from movimentacoes m
left join categorias c on c.id = m.categoria_id
left join contas o on o.id = m.origem_id
left join contas d on d.id = m.destino_id
where not m.ajuste;

create or replace view v_eventos as
select e.*, r.receitas, r.despesas, r.receitas - r.despesas as resultado
from eventos e cross join lateral (
  select
    coalesce(sum(valor) filter (where tipo in ('receita','patrocinio') and destino_id is not null), 0) as receitas,
    coalesce(sum(valor) filter (where tipo in ('despesa','patrocinio') and origem_id is not null), 0) as despesas
  from movimentacoes where evento_id = e.id and estornado_em is null and not ajuste) r;
commit;
