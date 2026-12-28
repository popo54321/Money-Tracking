export default async (p,snap)=>{
 const more=async k=>{await p.click('[data-tour="tab-more"]');await p.click(`[data-tour="tile-${k}"]`);await p.waitForTimeout(300)};
 await more('bills'); await p.click('.list .row >> nth=0'); await snap('bill');
 await more('trips'); await p.click('.list .row >> nth=0'); await snap('trip');
 await more('debts'); await p.click('.list .row >> nth=0'); await snap('debt');
 await more('recurring'); await p.click('.row:has-text("Rent")'); await snap('recurringEdit'); await p.click('[aria-label=Back]');
 await more('recurring'); await p.click('.row:has-text("Payday")'); await snap('payday'); if(await p.locator('[aria-label=Back]').count())await p.click('[aria-label=Back]');
 await more('settings'); await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>/Update history/.test(b.innerText)).click()); await snap('changelog');
 await more('settings'); await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>/Open Family/.test(b.innerText)).click()); await snap('family');
 await p.click('[data-tour="tab-accounts"]'); await p.click('.row:has-text("Kbank")'); await p.click('[aria-label="Edit account"]'); await snap('accountEdit');
 await p.click('[aria-label=Back]'); await p.click('[data-tour="tab-accounts"]'); await p.click('.row:has-text("Visa card")'); await p.click('[aria-label="Edit account"]'); await snap('cardEdit');
 await p.click('[aria-label=Back]'); await p.click('[data-tour="tab-accounts"]'); await p.click('.row:has-text("S&P")'); await p.click('[aria-label="Edit account"]'); await snap('fundEdit');
 await p.click('[aria-label=Back]'); await p.click('[data-tour="tab-more"]'); await p.click('[data-tour="retire"]'); await p.waitForTimeout(1500); await snap('retire');
};
