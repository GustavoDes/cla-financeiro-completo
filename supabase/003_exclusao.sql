begin;
drop trigger if exists proteger on movimentacoes;
create function marcar_atualizacao() returns trigger language plpgsql as
$$ begin new.atualizado_em := now(); return new; end $$;
create trigger marcar before update on movimentacoes for each row execute function marcar_atualizacao();
do $$ declare t text; begin
  foreach t in array array['configuracoes','contas','categorias','eventos','investimentos','emprestimos','movimentacoes','rendimentos'] loop
    execute format('drop trigger if exists auditar on %I', t);
  end loop;
end $$;
truncate auditoria;
grant delete on movimentacoes, eventos, categorias, contas to authenticated;
alter table movimentacoes
  drop constraint movimentacoes_categoria_id_fkey,
  add constraint movimentacoes_categoria_id_fkey foreign key (categoria_id) references categorias on delete set null,
  drop constraint movimentacoes_evento_id_fkey,
  add constraint movimentacoes_evento_id_fkey foreign key (evento_id) references eventos on delete set null;
drop view if exists v_cdi;
drop table if exists status_cdi;
create function zerar_tudo() returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  truncate movimentacoes, rendimentos, investimentos, emprestimos, eventos, categorias, contas, cdi_diario, auditoria;
end $$;
revoke execute on function zerar_tudo from public, anon;
grant execute on function zerar_tudo to authenticated;
commit;
