-- =============================================================================
-- 009 · Cartão de carimbos no telemóvel da cliente (ícone próprio + avisos)
--
-- Só acrescenta. Pode correr duas vezes. Os carimbos continuam a viver em
-- profiles.loyalty_points; aqui guarda-se só o que já foi avisado, por isso
-- qualquer origem (painel, WhatsApp, troca do prémio) fica coberta sem gatilhos.
-- =============================================================================
create table if not exists public.loyalty_cards (
  client_id       uuid primary key references public.profiles (id) on delete cascade,
  link_version    int not null default 1,   -- subir anula o link antigo
  notified_stamps int,                      -- último saldo avisado (null = avisos nunca ligados)
  rebook_sent_at  timestamptz,              -- última pergunta "já marcou a próxima?"
  created_at      timestamptz not null default now()
);

create table if not exists public.card_push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  locale     text not null default 'pt',
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists card_push_client_idx on public.card_push_subscriptions (client_id);

alter table public.loyalty_cards enable row level security;
alter table public.card_push_subscriptions enable row level security;
revoke all on table public.loyalty_cards, public.card_push_subscriptions from anon, authenticated;

-- Saldos que mudaram desde o último aviso. Marca-os como avisados na mesma
-- instrução: dois pedidos ao mesmo tempo nunca avisam duas vezes.
create or replace function public.card_claim_stamp_notices(p_client uuid)
returns table (client_id uuid, before int, after int)
language sql volatile security definer set search_path = '' as $$
  with due as (
    select c.client_id, c.notified_stamps as old_stamps, p.loyalty_points as new_stamps
      from public.loyalty_cards c
      join public.profiles p on p.id = c.client_id
     where (p_client is null or c.client_id = p_client)
       and c.notified_stamps is not null
       and c.notified_stamps <> p.loyalty_points
       and exists (select 1 from public.card_push_subscriptions s where s.client_id = c.client_id)
       for update of c skip locked
  ), done as (
    update public.loyalty_cards c set notified_stamps = due.new_stamps
      from due where c.client_id = due.client_id
    returning c.client_id
  )
  select due.client_id, due.old_stamps, due.new_stamps from due join done on done.client_id = due.client_id
$$;

-- Quem já passou do seu ritmo habitual e não tem marcação. Ritmo = mediana dos
-- dias entre visitas (entre 14 e 60); com menos de 3 visitas, 35 dias. Uma só
-- pergunta por visita, e nunca a quem não vem há mais de 6 meses.
create or replace function public.card_claim_rebook_notices()
returns table (client_id uuid)
language sql volatile security definer set search_path = '' as $$
  with salon as (
    select timezone as tz from public.salon_settings where id = 1
  ), days as (
    select distinct a.client_id, (a.start_time at time zone salon.tz)::date as d
      from public.appointments a cross join salon
     where a.end_time < now()
       and a.status in ('completed', 'confirmed', 'in_progress')
       and exists (select 1 from public.card_push_subscriptions s where s.client_id = a.client_id)
  ), gaps as (
    select days.client_id, days.d, days.d - lag(days.d) over (partition by days.client_id order by days.d) as gap from days
  ), rhythm as (
    select g.client_id, max(g.d) as last_day,
           case when count(g.gap) >= 2
                then least(60, greatest(14, round(percentile_cont(0.5) within group (order by g.gap))::int))
                else 35 end as every
      from gaps g group by g.client_id
  )
  update public.loyalty_cards c set rebook_sent_at = now()
    from rhythm r cross join salon
   where c.client_id = r.client_id
     and r.last_day + r.every <= (now() at time zone salon.tz)::date
     and r.last_day > (now() at time zone salon.tz)::date - 180
     and (c.rebook_sent_at is null or (c.rebook_sent_at at time zone salon.tz)::date < r.last_day)
     and not exists (
       select 1 from public.appointments f
        where f.client_id = c.client_id and f.status in ('pending', 'confirmed', 'in_progress') and f.end_time >= now())
  returning c.client_id
$$;

revoke execute on function public.card_claim_stamp_notices(uuid) from public, anon, authenticated;
revoke execute on function public.card_claim_rebook_notices() from public, anon, authenticated;
