import { database, readResult } from '../config/supabase.js';
const cfg = process.env;
export function kitchenMessage(order) {
  const fields = [
    order.id,
    order.items.map((i) => i.name + ' (' + i.variant + ') × ' + i.quantity).join(', '),
    String(order.grand_total),
    order.customer_name,
    order.phone,
    order.address + ' ' + order.pincode,
    order.notes || 'None',
  ];
  return {
    messaging_product: 'whatsapp',
    to: cfg.KITCHEN_WHATSAPP_TO,
    type: 'template',
    biz_opaque_callback_data: order.id,
    template: {
      name: cfg.KITCHEN_TEMPLATE,
      language: { code: cfg.KITCHEN_TEMPLATE_LANGUAGE || 'en' },
      components: [
        {
          type: 'body',
          parameters: fields.map((value) => ({
            type: 'text',
            text: String(value).replace(/\s+/g, ' ').trim(),
          })),
        },
      ],
    },
  };
}
export async function dispatchAlert() {
  if (!cfg.META_ACCESS_TOKEN || !cfg.KITCHEN_WHATSAPP_TO) return;
  const [order] = await readResult(database().rpc('claim_kitchen_alert'));
  if (!order) return;
  let updates;
  try {
    const res = await fetch(
      'https://graph.facebook.com/' +
        cfg.META_GRAPH_VERSION +
        '/' +
        cfg.META_PHONE_NUMBER_ID +
        '/messages',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + cfg.META_ACCESS_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(kitchenMessage(order)),
        signal: AbortSignal.timeout(15000),
      },
    );
    const result = await res.json();
    if (!res.ok || !result.messages?.[0]?.id) throw Error('Message rejected');
    updates = { alert_status: 'Sent', alert_message_id: result.messages[0].id, alert_after: null };
  } catch {
    const retry = order.alert_attempts < 5;
    updates = {
      alert_status: retry ? 'Queued' : 'Failed',
      alert_after: retry
        ? new Date(Date.now() + 30000 * 2 ** order.alert_attempts).toISOString()
        : null,
    };
  }
  await readResult(
    database()
      .from('orders')
      .update(updates)
      .eq('id', order.id)
      .eq('alert_status', 'Sending')
      .eq('alert_attempts', order.alert_attempts),
  );
}
export async function deliveryUpdates(event) {
  for (const entry of event.entry || [])
    for (const change of entry.changes || []) {
      if (change.value?.metadata?.phone_number_id !== cfg.META_PHONE_NUMBER_ID) continue;
      for (const s of change.value.statuses || []) {
        if (!s.biz_opaque_callback_data || s.recipient_id !== cfg.KITCHEN_WHATSAPP_TO) continue;
        const state = { delivered: 'Delivered', read: 'Delivered', failed: 'Failed' }[s.status];
        if (state)
          await readResult(
            database()
              .from('orders')
              .update({ alert_status: state, alert_message_id: s.id, alert_after: null })
              .eq('id', s.biz_opaque_callback_data)
              .in('alert_status', ['Sending', 'Sent'])
              .or('alert_message_id.is.null,alert_message_id.eq.' + s.id),
          );
      }
    }
}
