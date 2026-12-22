import fs from 'node:fs';
import { createRequire } from 'node:module';
const src=fs.readFileSync('/home/user/Progettini-personali/budget-di-casa/src/ui/icons.js','utf8');
const IC={};for(const m of src.matchAll(/^  (\w+): '(<.*>)',?$/gm))IC[m[1]]=m[2];
const i=(n,s=22,w=1.9)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
const f=p=>`url(data:font/woff2;base64,${fs.readFileSync('node_modules/'+p).toString('base64')}) format("woff2")`;
const cards=[['Conto corrente','4821','1.068,50','a'],['Carta quotidiana','7730','300,00','b'],['Contanti di casa','','70,00','c']];
const tx=[['cart','Supermercato','Alimentari','Oggi','−32,50','ali'],['fork','Pizza con amici','Ristoranti','Ieri','−41,00','ris'],['swap','Giroconto','Verso Carta quotidiana','19 dic','−150,00','neu'],['up','Stipendio','Ricarica','18 dic','+1.250,00','inc'],['bolt','Luce','Bollette','16 dic','−58,20','bol']];
const acts=[['swap','Giroconto'],['wallet','Prelievo'],['scan','Importa'],['card','Gestisci'],['reorder','Riordina']];
const cats=[['cart','Alimentari','ali'],['home','Casa','cas'],['bolt','Bollette','bol'],['car','Auto','aut'],['heart','Salute','sal'],['ticket','Svago','sva'],['fork','Ristoranti','ris'],['shirt','Abbigliamento','abb']];
const eur='<i>€</i>';
const top=`<div class="hd"><div><small>Ciao, Alessandro</small><span class="syn">${i('cloud',15,2)}Sincronizzato</span></div><b class="av">A</b></div>`;
const actions=`<div class="acts">${acts.map(a=>`<button>${i(a[0],22)}<span>${a[1]}</span></button>`).join('')}</div>`;
const dock=`<div class="dock"><button class="pri">${i('plus',20,2.6)}Aggiungi spesa</button><button class="sec">Ricarica</button></div><div class="nav"><button class="on">${i('navHome',24)}Home</button><button>${i('navInsight',24)}Insight</button><button>${i('navSettings',24)}Impostazioni</button></div>`;
const list=n=>`<div class="lh"><h2>Ultimi movimenti</h2><a>Vedi tutti</a></div>${tx.slice(0,n).map(t=>`<div class="tx k-${t[5]}"><em>${i(t[0],20)}</em><div><b>${t[1]}</b><small>${t[2]}, ${t[3].toLowerCase()}</small></div><strong class="${t[4][0]=='+'?'pos':''}">${t[4]} €</strong></div>`).join('')}`;
const tot=`<div class="tot"><small>Totale personale</small><h1>1.368,50${eur}</h1></div>`;
const chip=`<svg class="chip" width="42" height="32" viewBox="0 0 42 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#F6E3A8"/><stop offset=".5" stop-color="#C9A24B"/><stop offset="1" stop-color="#EBD28C"/></linearGradient></defs><rect width="42" height="32" rx="6" fill="url(#g)"/><path d="M0 11h13v10H0M42 11H29v10h13M13 0v32M29 0v32M13 16h16" stroke="#7A5C1E" stroke-width="1" fill="none" opacity=".7"/></svg>`;
const nfc=`<svg class="nfc" width="22" height="24" viewBox="0 0 22 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8a8 8 0 0 1 0 8M9 5a13 13 0 0 1 0 14M14 2a19 19 0 0 1 0 20"/></svg>`;
const home={
wallet:`${top}<div class="ti">${tot}<button class="addc">${i('plus',18,2.4)}Carta</button></div>
<div class="stack"><div class="pc m-c"><span>Contanti di casa</span><span>70,00 €</span></div><div class="pc m-b"><span>Carta quotidiana</span><span>300,00 €</span></div>
<div class="pc m-a"><div class="r"><span>Conto corrente</span>${nfc}</div>${chip}<div class="r e"><div><small>Saldo disponibile</small><p>1.068,50 €</p></div><span class="l4">•••• 4821</span></div><button class="ed">${i('pencil',17,2)}</button></div></div>
<div class="pocket">${actions}</div><div class="paper">${list(4)}</div>${dock}`,
minimal:`${top}${tot}<div class="rows">${cards.map((c,k)=>`<div class="cr ${k?'':'sel'}"><u class="s-${c[3]}"></u><div><b>${c[0]}</b><small>${c[1]?'•••• '+c[1]:'Con Giulia'}</small></div><strong>${c[2]} €</strong>${k?'':`<button>${i('pencil',18)}</button>`}</div>`).join('')}<div class="cr add">${i('plus',18,2.2)}Aggiungi carta</div></div>${actions}${list(3)}${dock}`,
notte:`${top}${tot}<div class="car">${cards.slice(0,2).map(c=>`<div class="bl b-${c[3]}"><div class="r"><b>${c[0]}</b><span>•••• ${c[1]}</span></div><div class="r e"><div><small>Saldo disponibile</small><p>${c[2]} €</p></div><button>${i('pencil',18,2.1)}</button></div></div>`).join('')}</div><div class="pg"><i></i><i></i><i></i><i></i></div>${actions}${list(3)}${dock}`};
const types=['Spesa','Ricarica','Giroconto','Prelievo'];
const seg=`<div class="seg">${types.map((t,k)=>`<button class="${k?'':'on'}">${t}</button>`).join('')}</div>`;
const eh=`<div class="eh"><a>Annulla</a><h2>Nuova spesa</h2><span></span></div>`;
const catb=`<div class="cats">${cats.map((c,k)=>`<button class="k-${c[2]} ${k?'':'on'}"><em>${i(c[0],20)}</em><span>${c[1]}</span></button>`).join('')}</div>`;
const meta=`<div class="meta"><button>${i('calendar',18)}Oggi</button><div class="note">Supermercato</div></div>`;
const kp=`<div class="kp">${['1','2','3','4','5','6','7','8','9',',','0','del'].map(k=>`<button>${k=='del'?i('del',26):k}</button>`).join('')}</div>`;
const save=`<div class="sv"><button class="pri">Salva spesa</button></div>`;
const cc=k=>`<button class="cc"><u class="s-a"></u>Conto corrente<small>1.068,50 €</small>${i('chev',16,2.2)}</button>`;
const entry={
wallet:`${eh}${seg}<div class="slip"><div class="amt">32,50${eur}</div>${cc()}${meta}</div>${catb}<div class="pos">${kp}</div>${save}`,
minimal:`${eh}${seg}<div class="amt">32,50${eur}</div>${cc()}${catb}${meta}${kp}${save}`,
notte:`<div class="flood">${eh}${seg}<div class="amt">32,50${eur}</div>${cc()}</div>${catb}${meta}${kp}${save}`};
const css=`
@font-face{font-family:Barlow;font-weight:500;src:${f('@fontsource/barlow/files/barlow-latin-500-normal.woff2')}}
@font-face{font-family:Barlow;font-weight:600;src:${f('@fontsource/barlow/files/barlow-latin-600-normal.woff2')}}
@font-face{font-family:Barlow;font-weight:700;src:${f('@fontsource/barlow/files/barlow-latin-700-normal.woff2')}}
@font-face{font-family:Hanken;font-weight:100 900;src:${f('@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2')}}
@font-face{font-family:Lexend;font-weight:100 900;src:${f('@fontsource-variable/lexend/files/lexend-latin-wght-normal.woff2')}}
*{box-sizing:border-box;margin:0}body{background:#fff}
.pair{display:flex;gap:28px;padding:28px;width:max-content;background:#C9CDD3}
.ph{position:relative;width:390px;height:844px;border-radius:44px;overflow:hidden;background:var(--bg);color:var(--ink);padding-top:50px;font-variant-numeric:tabular-nums;display:flex;flex-direction:column}
button{font:inherit;color:inherit;background:none;border:0;padding:0;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px}
i,em,u{font-style:normal;text-decoration:none}small{font-size:13px;color:var(--mut);display:block;font-weight:500}h2{font-size:17px;font-weight:600}
.hd{display:flex;justify-content:space-between;align-items:center;padding:0 20px}.hd small{font-size:15px}.syn{display:flex;gap:5px;align-items:center;font-size:13px;color:var(--mut)}
.av{width:44px;height:44px;border-radius:22px;display:grid;place-items:center;background:var(--av);color:var(--avi);font-size:17px}
.tot{padding:0 20px}.tot h1 i,.amt i{margin-left:.18em}
.acts{display:grid;grid-template-columns:repeat(5,1fr);padding:0 12px}.acts button{flex-direction:column;gap:5px;font-size:12.5px;font-weight:600;min-height:56px}
.lh{display:flex;justify-content:space-between;align-items:center;padding:0 20px}.lh a,.eh a{color:var(--acc);font-weight:600;font-size:15px}
.tx{display:flex;align-items:center;gap:12px;padding:8px 20px}.tx div{flex:1}.tx b{font-size:16px;font-weight:600}.tx strong{font-size:16px;font-weight:600}.tx strong.pos{color:var(--pos)}.tx em{display:grid;place-items:center}
.dock{position:absolute;left:0;right:0;bottom:84px;display:flex;gap:10px;padding:10px 20px 6px;background:var(--dk)}.dock .pri{flex:1.7}.dock .sec{flex:1}
.dock button,.sv button{height:54px;font-weight:700;font-size:17px;border-radius:var(--br)}.pri{background:var(--acc);color:var(--on)}.sec{background:var(--sec);color:var(--seci,var(--ink))}
.nav{position:absolute;left:0;right:0;bottom:0;height:84px;display:flex;justify-content:space-around;padding:6px 10px 0;background:var(--dk)}.nav button{flex-direction:column;gap:2px;font-size:12px;font-weight:600;color:var(--mut);height:48px;width:110px}.nav .on{color:var(--nav,var(--acc))}
.eh{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 20px;height:44px}
.seg{display:flex;margin:4px 20px 0}.seg button{flex:1;font-size:15px;font-weight:600}
.amt{font-weight:700;white-space:nowrap}.cc{gap:8px;font-weight:600;font-size:15px}.cc small{font-size:15px}.cc u{width:26px;height:18px;border-radius:4px}
.meta{display:flex;gap:8px;padding:0 20px}.meta button{padding:0 14px;font-weight:600;font-size:15px}.note{flex:1;display:flex;align-items:center;padding:0 14px;font-size:16px;min-height:44px}
.kp{display:grid;grid-template-columns:repeat(3,1fr);padding:0 20px}.sv{margin-top:auto;padding:8px 20px 36px;display:flex}.sv button{flex:1;height:56px}
/* ---- WALLET ---- */
.wallet{--bg:radial-gradient(120% 70% at 50% 0,#235848,#143F33 70%);--ink:#F4F7F2;--mut:#D3E3DB;--acc:#F2C14E;--on:#2B1E00;--av:#0F342A;--avi:#F2C14E;--sec:#F4F7F2;--seci:#12382D;--dk:#0F342A;--br:12px;--pos:#13694B;font-family:Barlow}
.wallet .ti{display:flex;justify-content:space-between;align-items:flex-end;padding-right:20px;margin-top:8px}.wallet .tot h1{font-size:36px;font-weight:700;line-height:1.1}.addc{font-weight:600;font-size:15px;border:1.5px solid #8DB5A5;border-radius:22px;padding:0 14px;gap:5px}
.stack{position:relative;margin:12px 20px 0;height:236px}.pc{position:absolute;left:0;right:0;border-radius:14px;color:#fff;font-weight:600;font-size:15px;box-shadow:0 -1px 0 #ffffff66 inset,0 1px 0 #ffffff80 inset,0 -3px 10px #0005}
.m-c{top:0;height:120px;padding:9px 18px;display:flex;justify-content:space-between;background:linear-gradient(100deg,#E9E1C5,#CFC39A);color:#2F2A17!important;left:14px!important;right:14px!important}.m-b{top:36px;height:120px;padding:9px 18px;display:flex;justify-content:space-between;background:linear-gradient(110deg,#A8243B,#7C1630);left:7px!important;right:7px!important}
.m-a{top:72px;height:212px;padding:16px 18px;background:repeating-radial-gradient(circle at 110% -10%,#ffffff12 0 1px,transparent 1px 9px),linear-gradient(120deg,#34506F 0,#1B2E48 45%,#2A4565 60%,#14233A)}
.r{display:flex;justify-content:space-between;align-items:center}.r.e{align-items:flex-end}.m-a .r:first-child span{font-size:17px}.chip{display:block;margin:4px 0 6px}.m-a small{color:#D5DFEA}.m-a p{font-size:32px;font-weight:700;line-height:1.05;text-shadow:0 1px 0 #ffffff40,0 -1px 0 #0008}.l4{font-size:17px;letter-spacing:.06em;margin-right:50px;padding-bottom:4px;text-shadow:0 -1px 0 #0008}.ed{position:absolute;right:12px;bottom:58px;width:44px;height:44px;border-radius:22px;background:#0005;border:1px solid #ffffff59!important}
.pocket{position:relative;margin:0 8px;padding:15px 0 9px;border-radius:10px 10px 22px 22px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.55' numOctaves='3'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .28 0'/%3E%3C/filter%3E%3Crect width='60' height='60' filter='url(%23n)'/%3E%3C/svg%3E"),linear-gradient(#1D5546,#123F33);box-shadow:0 -5px 12px #0006,0 1px 0 #ffffff40 inset,0 8px 16px #0004}.pocket:before{content:"";position:absolute;inset:6px;border:1.6px dashed #D9B45B;border-radius:7px 7px 17px 17px;opacity:.75}.wallet .acts{position:relative}
.paper{margin:12px 20px 0;background:#FDFDFA;color:#1D2320;--mut:#5A625D;--acc:#17614A;padding:8px 0 40px;flex:1;clip-path:polygon(0 6px,${Array.from({length:35},(_,k)=>`${(k+.5)/35*100}% ${k%2?6:0}px`).join(',')},100% 6px,100% 100%,0 100%)}.paper .lh{padding:0 16px;height:42px}.paper .tx{padding:7px 16px;border-top:1.5px dashed #C9CDC7;gap:12px}.paper em{color:#17614A}
.wallet .seg{background:#0F342A;border-radius:12px;padding:3px}.wallet .seg .on{background:#F4F7F2;color:#12382D;border-radius:10px}
.slip{margin:14px 20px 0;background:#FDFDFA;color:#1D2320;--mut:#5A625D;padding:16px 0 14px;text-align:center;clip-path:polygon(0 6px,${Array.from({length:35},(_,k)=>`${(k+.5)/35*100}% ${k%2?6:0}px`).join(',')},100% 6px,100% calc(100% - 6px),${Array.from({length:35},(_,k)=>`${100-(k+.5)/35*100}% calc(100% - ${k%2?6:0}px)`).join(',')},0 calc(100% - 6px))}.wallet .amt{font-size:62px;line-height:1}.slip .meta{padding:6px 16px 0;margin-top:2px;border-top:1.5px dashed #C9CDC7;gap:0}.slip .meta button{padding:0 14px 0 0}.slip .note{border-left:1.5px dashed #C9CDC7}
.s-a{background:#1B2E48}.s-b{background:#A8243B}.s-c{background:#CFC39A}
.wallet .cats{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:10px 14px 0}.wallet .cats button{flex-direction:column;gap:3px;font-size:13px;font-weight:600;border-radius:12px;min-height:58px}.wallet .cats .on{background:var(--acc);color:var(--on)}
.pos{margin:10px 12px 0;background:#0F342A;border-radius:20px;padding:10px 0}.wallet .kp{gap:8px;padding:0 10px}.wallet .kp button{height:50px;background:linear-gradient(#F7F8F4,#DCE3DC);color:#12382D;border-radius:10px;font-size:25px;font-weight:600;box-shadow:0 3px 0 #7F9A8E}
/* ---- MINIMAL ---- */
.minimal{--bg:#fff;--ink:#101319;--mut:#5B616E;--acc:#1B3FE4;--on:#fff;--av:#EEF0F4;--avi:#101319;--sec:#EEF0F4;--dk:#fff;--br:27px;--pos:#0B6B45;--nav:#101319;font-family:Hanken}
.minimal .tot{margin-top:18px}.minimal .tot h1{font-size:68px;font-weight:600;letter-spacing:-.03em;line-height:1.05;margin-left:-3px}.minimal .tot i,.minimal .amt i{font-weight:400;color:var(--mut)}
.rows{margin:14px 0 0}.cr{display:flex;align-items:center;gap:12px;height:54px;padding:0 20px;font-size:16px}.cr div{flex:1}.cr b,.cr strong{font-weight:500}.cr u{width:10px;height:10px;border-radius:5px}.cr.sel{background:#EEF0F4;margin:0 8px;padding:0 6px 0 12px;border-radius:16px}.cr.sel b,.cr.sel strong{font-weight:700}.cr button{width:44px}.cr.add{height:44px;color:var(--acc);font-weight:600;font-size:15px;gap:6px}
.minimal .s-a{background:#1B3FE4}.minimal .s-b{background:#E2533B}.minimal .s-c{background:#1E9E68}
.minimal .acts{margin:6px 0 8px}.minimal .lh{height:44px}.minimal .lh h2{font-weight:700}.minimal .tx em{width:24px;color:var(--mut)}.minimal .tx{padding:6px 20px}
.minimal .seg{border-bottom:1px solid #DDE0E6}.minimal .seg button{color:var(--mut)}.minimal .seg .on{color:var(--ink);box-shadow:0 2.5px 0 var(--ink)}
.minimal .amt{font-size:98px;font-weight:600;letter-spacing:-.035em;line-height:1;padding:22px 20px 0;margin-left:-4px}.minimal .cc{align-self:flex-start;margin-left:20px}.minimal .cc u{width:10px;height:10px;border-radius:5px}
.minimal .cats{display:grid;grid-template-columns:repeat(4,auto);justify-content:space-between;padding:6px 14px 0}.minimal .cats em{display:none}.minimal .cats button{font-size:15px;font-weight:500;padding:0 8px;border-radius:22px;color:#3A404C}.minimal .cats .on{background:var(--ink);color:#fff;font-weight:600;padding:0 12px}
.minimal .meta{margin-top:4px;gap:0}.minimal .meta button{padding:0 14px 0 0}.minimal .note{border-left:1px solid #DDE0E6}.minimal .kp{margin-top:8px}.minimal .kp button{height:62px;font-size:31px;font-weight:500}
/* ---- NOTTE ---- */
.notte{--bg:#000;--ink:#fff;--mut:#B4B4C0;--acc:#fff;--on:#000;--av:#8F7BFF;--avi:#000;--sec:#2A2A33;--dk:#000;--br:18px;--pos:#3DF0A5;font-family:Lexend}
.k-ali{--k:#3DF0A5}.k-ris{--k:#FF8A3D}.k-neu{--k:#B4B4C0}.k-inc{--k:#3DF0A5}.k-bol{--k:#FFD83D}.k-cas{--k:#5CC8FF}.k-aut{--k:#FF6B6B}.k-sal{--k:#FF7AC6}.k-sva{--k:#A48DFF}.k-abb{--k:#FFB0A0}
.notte h2,.notte .tx b,.notte .tx strong{font-weight:500}.notte .tot{margin-top:14px}.notte .tot h1{font-size:46px;font-weight:600;letter-spacing:-.03em;line-height:1.1}
.car{display:flex;gap:10px;padding:0 20px;margin-top:12px;overflow:hidden}.bl{flex:0 0 318px;height:178px;border-radius:30px;padding:20px 20px 16px 22px;color:#000;display:flex;flex-direction:column;justify-content:space-between}.b-a{background:#8F7BFF}.b-b{background:#FF6B4A}.bl b{font-weight:600;font-size:18px}.bl span{font-size:15px;font-weight:500}.bl small{color:#000}.bl p{font-size:38px;font-weight:600;letter-spacing:-.03em;line-height:1.1}.bl button{width:44px;height:44px;border-radius:22px;background:#000;color:#fff}
.pg{display:flex;gap:7px;justify-content:center;padding:12px}.pg i{width:7px;height:7px;border-radius:4px;background:#6A6A78}.pg i:first-child{width:22px;background:#8F7BFF}
.notte .acts button{font-size:11.5px;font-weight:500}.notte .lh{height:44px;margin-top:4px}.notte .tx{padding:6px 20px}.notte .tx em{width:42px;height:42px;border-radius:21px;background:var(--k);color:#000}
.flood{background:#3DF0A5;color:#000;--ink:#000;--mut:#0B3B28;--acc:#000;margin-top:-50px;padding:50px 0 12px;border-radius:0 0 34px 34px;display:flex;flex-direction:column}.notte .seg{gap:2px}.notte .seg button{font-size:14px;font-weight:500;border-radius:22px}.notte .seg .on{background:#000;color:#fff}.notte .amt{font-size:76px;font-weight:600;letter-spacing:-.03em;line-height:1;text-align:center;padding:20px 0 6px}.notte .cc{align-self:center;font-weight:500}.notte .s-a{background:#8F7BFF}.notte .flood .s-a{box-shadow:0 0 0 1.5px #000}
.notte .cats{display:grid;grid-template-columns:repeat(4,1fr);padding:12px 12px 0;gap:6px 0}.notte .cats button{flex-direction:column;gap:4px;font-size:11.5px;font-weight:500}.notte .cats em{width:44px;height:44px;border-radius:22px;display:grid;place-items:center;background:#24242C;color:var(--k)}.notte .cats .on em{background:var(--k);color:#000}
.notte .meta{margin-top:10px}.notte .meta>*{background:#24242C;border-radius:16px}.notte .kp{margin-top:6px}.notte .kp button{height:51px;font-size:27px;font-weight:500}.notte .sv .pri{background:#3DF0A5}
.cuoio,.blu{--gr:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.55' numOctaves='3'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .28 0'/%3E%3C/filter%3E%3Crect width='60' height='60' filter='url(%23n)'/%3E%3C/svg%3E")}
/* cuoio */
.cuoio{--bg:linear-gradient(#EDEDEB,#DEDEDC);--ink:#241812;--mut:#5C534D;--acc:#8A431F;--on:#fff;--av:#3B2217;--avi:#fff;--sec:#E9E4DF;--seci:#3B2217;--dk:#FFFFFF;--nav:#8A431F}
.cuoio .addc{border-color:#A79C94}
.cuoio .m-c{background:linear-gradient(100deg,#D5E0E8,#B4C4D0);color:#1C2A34!important}.cuoio .m-b{background:linear-gradient(110deg,#3A3D42,#1D1F23)}
.cuoio .m-a{background:repeating-radial-gradient(circle at 110% -10%,#ffffff14 0 1px,transparent 1px 9px),linear-gradient(120deg,#1F5F8B 0,#123E63 45%,#1D5A86 60%,#0D2F4D)}
.cuoio .s-a{background:#1F5F8B}
.cuoio .pocket{color:#fff;background:var(--gr),linear-gradient(#A35A32,#7F4021)}.cuoio .pocket:before{border-color:#F3D9BF;opacity:.85}
.cuoio .paper,.cuoio .slip{--acc:#8A431F;filter:none}.cuoio .paper em{color:#8A431F}.cuoio .paper{--pos:#1B6A4C}
.cuoio .seg{background:#D3CFCB}.cuoio .seg .on{background:#fff;color:#241812}
.cuoio .pos{background:var(--gr),linear-gradient(#A35A32,#7F4021)}.cuoio .kp button{background:linear-gradient(#fff,#EFECE8);color:#241812;box-shadow:0 3px 0 #5E2E16}
/* blu */
.blu{--bg:radial-gradient(120% 70% at 50% 0,#2A3F70,#17233F 70%);--ink:#F5F7FC;--mut:#C6D0E6;--acc:#2B66EA;--on:#fff;--av:#101A31;--avi:#A9C6FF;--nav:#A9C6FF;--sec:#F5F7FC;--seci:#17233F;--dk:#101A31}
.blu .nav button{color:#8E9BBB}.blu .nav .on{color:#fff}
.blu .addc{border-color:#8696BC}
.blu .m-c{background:linear-gradient(100deg,#BFD3EE,#96B2D8);color:#13213C!important}.blu .m-b{background:linear-gradient(110deg,#2C2E33,#111215)}
.blu .m-a{color:#16181D;background:repeating-linear-gradient(90deg,#ffffff1f 0 1px,transparent 1px 3px),linear-gradient(120deg,#E9EBEE 0,#B9BEC6 42%,#DFE2E7 58%,#A9AFB9)}.blu .m-a small{color:#2F343D}.blu .m-a p,.blu .l4{text-shadow:0 1px 0 #ffffffb0}.blu .ed{background:#16181D;color:#fff}
.blu .s-a{background:#B9BEC6}
.blu .pocket{background:var(--gr),linear-gradient(#35508C,#263B69)}.blu .pocket:before{border-color:#C9D6F2}
.blu .paper,.blu .slip{--acc:#2F4E96;--mut:#575D69;color:#171A21}.blu .paper em{color:#2F4E96}
.blu .seg,.blu .pos{background:#101A31}.blu .seg .on{color:#17233F}.blu .eh a{color:#A9C6FF}.blu .kp button{background:linear-gradient(#2A3E70,#203059);color:#fff;box-shadow:0 1px 0 #ffffff2e inset,0 3px 0 #060C1A}.blu .pos{background:#0B1326}
`;
for(const [t,k,n] of [['wallet','wallet cuoio','A'],['wallet','wallet blu','B']])fs.writeFileSync('wallet-'+n+'.html',`<!doctype html><meta charset=utf-8><style>${css}</style><div class=pair><div class="ph ${k} h">${home[t]}</div><div class="ph ${k} e">${entry[t]}</div></div>`);
const {chromium}=createRequire('/')('playwright');
const b=await chromium.launch();const p=await b.newPage({viewport:{width:900,height:910},deviceScaleFactor:2});
for(const t of ['wallet-A','wallet-B']){await p.goto('file://'+process.cwd()+'/'+t+'.html');await p.evaluate(()=>document.fonts.ready);await p.locator('.pair').screenshot({path:'tema-'+t+'.png'});
console.log(t,await p.evaluate(()=>[...document.querySelectorAll('.ph *')].filter(e=>e.scrollWidth>e.clientWidth+1&&e.clientWidth&&!e.closest('svg,.car')&&getComputedStyle(e).display!='inline').map(e=>e.className||e.tagName).slice(0,6)),await p.evaluate(()=>{const s=document.querySelector('.e .kp').getBoundingClientRect(),v=document.querySelector('.e .sv').getBoundingClientRect(),q=document.querySelector('.e').getBoundingClientRect();return{gap:v.top-s.bottom,sv:q.bottom-v.bottom}}))}
await b.close();
