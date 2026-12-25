// For webkit-run: with every combination of open and closed columns, no toggle may catch clicks outside its own strip.

const w=(ms)=>new Promise(r=>setTimeout(r,ms)); await w(800);
const st=document.createElement('style'); st.textContent='*{transition:none!important}'; document.head.append(st);
const N=['Menu','Inputs','Results'], T=(n)=>document.querySelector(`.side-toggle[aria-label="${n}"]`), P={Menu:'.sidebar',Inputs:'.panel.inputs',Results:'.panel.results'};
const bad=[]; let points=0;
for(let c=0;c<8;c++){
  for(let i=0;i<3;i++){const want=Boolean(c>>i&1); if((T(N[i]).getAttribute('aria-expanded')==='false')!==want){T(N[i]).click(); await w(60);}}
  let wrong=0;
  for(let x=5;x<innerWidth;x+=12)for(let y=5;y<innerHeight;y+=12){
    points++; const b=document.elementFromPoint(x,y)?.closest('.side-toggle'); if(!b)continue;
    const n=b.getAttribute('aria-label'), away=b.getAttribute('aria-expanded')==='false';
    const r=(away?document.querySelector(P[n]):b).getBoundingClientRect();
    if(x<r.left-1||x>r.right+1||y<r.top-1||y>r.bottom+1)wrong++;
  }
  if(wrong)bad.push(N.filter((_,i)=>c>>i&1).join('+')+' closed: '+wrong);
}
return {points,bad:bad.join(' | ')||'none'};
