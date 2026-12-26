// Snapshot shapes with an unexpanded invoice parent and expanded latest charge.
export const single=item=>({object:'list',has_more:false,data:[item]})
const obj=(object,id,extra={})=>({object,id,livemode:false,...extra})
export const invoice=i=>obj('invoice','in_'+i,{created:1700000000+i,customer:'cus_A',
  parent:{type:'subscription_details',subscription_details:{subscription:'sub_A'}},
  status:'paid',collection_method:'charge_automatically',amount_due:1000,amount_paid:1000,
  amount_remaining:0,currency:'pln'})
export function mock(state){
  return async path=>{
    if(state.offline)throw Error('offline')
    if(path==='charges/ch_B')return obj('charge','ch_B',{payment_intent:'pi_B',customer:'cus_B'})
    if(path==='invoice_payments?status=paid&payment[type]=payment_intent&payment[payment_intent]=pi_B')
      return single(obj('invoice_payment','inpay_B',{invoice:'in_B',status:'paid',payment:{type:'payment_intent',payment_intent:'pi_B'}}))
    if(path==='invoices/in_B')return {...invoice(1),id:'in_B',customer:'cus_B',
      parent:{type:'subscription_details',subscription_details:{subscription:'sub_B'}}}
    const i=state.i
    if(path==='account')return {id:'acct_A',object:'account'}
    if(path==='subscriptions/sub_A?expand[]=latest_invoice')return obj('subscription','sub_A',{
      customer:'cus_A',status:state.canceled?'canceled':'active',cancel_at_period_end:!!state.cancel,latest_invoice:invoice(i),
      items:single({current_period_end:state.start+i*86400,quantity:1,price:obj('price','price_A',{
        unit_amount:state.amount??1000,currency:'pln',recurring:{interval:'month',interval_count:1,usage_type:'licensed'}})})})
    if(path==='invoice_payments?invoice=in_'+i+'&status=paid')return single(obj('invoice_payment','inpay_'+i,{
      invoice:'in_'+i,status:'paid',amount_paid:1000,currency:'pln',payment:{type:'payment_intent',payment_intent:'pi_'+i}}))
    if(path==='payment_intents/pi_'+i+'?expand[]=latest_charge')return obj('payment_intent','pi_'+i,{
      customer:'cus_A',status:'succeeded',latest_charge:obj('charge','ch_'+i,{payment_intent:'pi_'+i,
        customer:'cus_A',paid:true,amount:1000,currency:'pln',amount_refunded:0,refunded:false})})
    throw Error('unexpected GET')
  }
}
