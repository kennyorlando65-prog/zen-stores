import { supabase } from '../../lib/supabase';

/** Append an entry to the admin audit log. Never throws \u2014 logging must not break an action. */
export async function logAction(action, entity, entityId, detail = null) {
  try {
    const { data } = await supabase.auth.getUser();
    await supabase.from('admin_actions').insert({
      actor_id: data?.user?.id ?? null,
      actor_email: data?.user?.email ?? null,
      action,
      entity,
      entity_id: entityId ? String(entityId) : null,
      detail,
    });
  } catch {
    /* audit logging is best-effort */
  }
}
