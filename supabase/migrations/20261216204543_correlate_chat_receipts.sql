begin;

-- A sessão do operador consulta o histórico. A gravação é do serviço de mensagens.
revoke insert, update, delete, truncate on public.crm_chat_messages from public, anon, authenticated;
grant select, insert, update on public.crm_chat_messages to service_role;

-- A conversa é única por instância e contato. Não usar só o ID da mensagem,
-- nem trocar o destino de um registro existente para acomodar um recibo.
create function public.apply_chat_receipt(
    p_instance_name text, p_recipient_jid text, p_external_id text, p_status text
) returns boolean
language plpgsql security definer set search_path='' as $$
begin
    if nullif(trim(p_external_id),'') is null or nullif(trim(p_recipient_jid),'') is null
       or nullif(trim(p_instance_name),'') is null then return false; end if;

    -- A condição sobre o estado atual é reavaliada após esperar pelo bloqueio
    -- da linha. Repetições e regressões não disparam outra sincronização.
    update public.crm_chat_messages m
       set status=p_status,
           metadata=m.metadata || jsonb_build_object('receipt', jsonb_build_object(
               'status',p_status,'recorded_at',clock_timestamp()))
      from public.crm_chat_conversations c
      join public.crm_chat_instances i on i.id=c.instance_id
      join public.crm_chat_contacts t on t.id=c.contact_id
     where m.conversation_id=c.id and m.instance_id=c.instance_id and m.contact_id=c.contact_id
       and i.evolution_instance_name=p_instance_name
       and (
         (t.whatsapp_jid=p_recipient_jid and (m.recipient_jid is null or m.recipient_jid=p_recipient_jid))
         -- A Evolution pode devolver o LID ou o telefone discado. Exigir o
         -- mesmo contato e destino persistido pelo serviço, inclusive no legado.
         or (t.whatsapp_jid ~ '^[0-9]+@lid$' and m.metadata->>'source'='evolution-manager'
             and t.phone_number_normalized <> split_part(t.whatsapp_jid,'@',1)
             and p_recipient_jid in (t.whatsapp_jid,t.phone_number_normalized || '@s.whatsapp.net')
             and m.recipient_jid in (t.whatsapp_jid,t.phone_number_normalized || '@s.whatsapp.net')
             and coalesce(m.metadata->>'dialed_jid',m.recipient_jid)=t.phone_number_normalized || '@s.whatsapp.net')
       )
       and m.external_message_id=p_external_id and m.direction='outbound'
       and case p_status
             when 'sent' then m.status in ('queued','received')
             when 'failed' then m.status in ('queued','received','sent')
             when 'delivered' then m.status in ('queued','received','sent','failed')
             when 'read' then m.status in ('queued','received','sent','failed','delivered')
             else false
           end;
    return found;
end $$;
revoke all on function public.apply_chat_receipt(text,text,text,text) from public, anon, authenticated;
grant execute on function public.apply_chat_receipt(text,text,text,text) to service_role;
commit;
