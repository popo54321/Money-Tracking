export default async (p,snap)=>{
 const tab=n=>p.click(`[data-tour="tab-${n}"]`);
 await snap('home');
 await p.click('[data-tour="add"]'); await snap('entry'); await p.click('[aria-label=Back]');
 await tab('accounts'); await snap('accounts');
 const row=p.locator('.row:has-text("Kbank")').first(); if(await row.count()){await row.click(); await snap('account'); await tab('accounts');
  await p.click('.row:has-text("Visa card")'); await snap('card'); await tab('accounts');}
 await tab('summary'); await snap('summary');
 for (const k of ['recurring','bills','trips','debts','budget','goals','wealth','monthClose','convert','entries','categories','settings']){
  await tab('more'); if(k==='recurring')await snap('more'); await p.click(`[data-tour="tile-${k}"]`); await snap(k);}
};
