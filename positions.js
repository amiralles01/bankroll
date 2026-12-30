// Current commitments are independent of historical performance filters.
const positions = (() => {
  let mapMode = false;
  let page = 0, selected = null, snapshot = [];
  const pageSize = 3;
  const money = n => fmt(n) + ' €';
  function collect() {
    const groups = [];
    function add(item, kind, legs) {
      if (item.status !== 'pending') return;
      const cp = kind === 'sb' && coPartOf(item);
      const amounts = new Map();
      legs.forEach((leg,i) => {
        if(cp && cp[i]!=null) return;
        const stake = kind==='nm' && item.type==='Freebet' ? 0 : Number(leg.stake)||0;
        const name = String(leg.house || '').trim() || 'Sin casa';
        const key = bkKey(name);
        const row = amounts.get(key) || {name, key, value:0};
        row.value += stake;
        amounts.set(key,row);
      });
      if(!amounts.size) return;
      const value = cents([...amounts.values()].reduce((s,l)=>s+l.value,0));
      groups.push({item,kind,amounts,value,key:kind+':'+item.id});
    }
    visibleBets().forEach(b=>add(b,'sb',b.legs||[]));
    visibleNormals().forEach(n=>add(n,'nm',[n]));
    function closing(g){
      const x=g.item;
      return (x.date||'9999-12-31')+'T'+(x.time||'24:00');
    }
    return groups.sort((a,b)=>closing(a).localeCompare(closing(b))||b.value-a.value);
  }

  function scenarios({item:x,kind}) {
    if(kind==='nm'){
      if(x.potentialWin==null && !x.odd) return [];
      const {win,loss}=nmShownProfit(x);
      return [['Ganada',win],['Perdida',loss]];
    }
    const cp=coPartOf(x);
    if(!x.totalStake || x.legs.some(l=>l.minReturn==null && !l.odd))return [];
    const bet={...x,legs:x.legs.map(l=>({...l,minReturn:l.minReturn??coLegRet(l)}))};
    const values=[],seen=new Set();
    function net(i){return cp ? coPartProfit(bet,i) : sbResultProfit(bet,i)}
    bet.legs.forEach((leg,i)=>{
      if(leg.g!=null && seen.has(leg.g))return;
      seen.add(leg.g);
      values.push([leg.result || leg.house || 'Selección '+(i+1),net(i)]);
    });
    if(x.mid && values.length===2)values.push(['Ambas aciertan',net('both')]);
    return values;
  }

  function inspector(g) {
    const name=g.item.event||'Sin evento';
    const rows=scenarios(g).filter(([,n])=>Number.isFinite(n));
    const legs=[...g.amounts.values()].map(l=>esc(l.name)+' '+money(l.value)).join(' + ');
    return '<div class="pv-inspect" aria-live="polite"><small>Neto por escenario</small><h3>'+esc(name)+'</h3><p>'+legs+'</p>'+
      (rows.length?rows.map(([label,n])=>'<div><span>'+esc(label)+'</span><b class="'+(n<0?'pv-loss':n>0?'pv-win':'')+'">'+esc(dSign(n))+'</b></div>').join(''):'<p>Faltan datos para estimar el resultado.</p>')+
      '<button data-dgo="pendientes">Ver pendientes</button></div>';
  }

  function ledger(shown,active){
    return '<div class="book-lines"><div class="book-label"><span>Fecha</span><span>Evento</span><span>Casas</span><span>En juego</span></div>'+
      shown.map((g,i)=>{
        const x=g.item;
        const names=[...g.amounts.values()].map(l=>l.name).join(' / ');
        const type=g.kind==='sb'?(x.mid?'Middle':'Surebet'):(x.type||'Simple');
        const date=x.date===todayLocalISO()?'Hoy':x.date?fmtDate(x.date):'Sin fecha';
        return '<button type="button" class="book-item" data-position="'+i+'" aria-pressed="'+(g===active)+'">'+
          '<span>'+esc(date)+(x.time?'<small>≈ '+esc(String(x.time))+'</small>':'')+'</span>'+
          '<span><b>'+esc(x.event||'Sin evento')+'</b><small>'+esc(type)+'</small></span>'+
          '<span>'+esc(names)+'</span><b>'+money(g.value)+'</b></button>';
      }).join('')+'</div>';
  }

  function draw(){
    const shown=snapshot.slice(page*pageSize,page*pageSize+pageSize);
    const active=shown.find(g=>g.key===selected)||shown[0];
    const byHouse=new Map();
    for(const g of shown)for(const l of g.amounts.values()){
      const h=byHouse.get(l.key)||{name:l.name,key:l.key,value:0,links:[]};
      h.value+=l.value;h.links.push([g,l.value]);byHouse.set(l.key,h);
    }
    const houses=[...byHouse.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));
    const total=shown.reduce((a,g)=>a+g.value,0);
    const height=Math.max(216,houses.length*66,shown.length*96);
    const ink=Math.min(height*.52,height-houses.length*39,height-shown.length*68);
    const scale=total?ink/total:0;
    function layout(rows){
      const gap=(height-total*scale)/rows.length;
      let y=gap/2;
      for(const row of rows){row.start=y;row.used=0;y+=row.value*scale+gap;}
    }
    layout(houses);layout(shown);
    const paths=[];
    for(const h of houses)for(const [g,n] of h.links){
      const a=h.start+h.used,b=g.start+g.used,w=n*scale;
      h.used+=w;g.used+=w;
      const curve=y=>' C 215 '+(a+y)+' 285 '+(b+y)+' 500 '+(b+y);
      paths.push('<g class="pv-c'+shown.indexOf(g)+(g===active?' pv-active':'')+'"><path d="M0 '+a+curve(0)+'v'+w+' C285 '+(b+w)+' 215 '+(a+w)+' 0 '+(a+w)+'Z" fill="currentColor" opacity=".19"/>'+
        Array.from({length:Math.max(1,Math.floor(w/4))},(_,j)=>{
          const y=w<4?w/2:2+j*4;
          return '<path fill="none" d="M0 '+(a+y)+curve(y)+'" stroke="currentColor" '+(!n?'stroke-dasharray="4 6"':'')+'/>'
        }).join('')+'<path d="M0 '+a+'v'+w+'M500 '+b+'v'+w+'" stroke="currentColor" stroke-width="8"/></g>');
    }
    const at=r=>'style="top:'+(r.start+r.value*scale/2)+'px"';
    const source=houses.map(h=>'<div '+at(h)+' title="'+esc(h.name)+'"><span>'+esc(h.name)+'</span><b>'+money(h.value)+'</b></div>').join('');
    const target=shown.map((g,i)=>{
      const x=g.item,accounts=[...g.amounts.values()].map(l=>l.name+' '+money(l.value)).join(', '),t=g.kind==='nm'?x.type||'Simple':x.mid?'Middle':'Surebet';
      return '<button aria-label="'+esc([x.event||'Sin evento',t,money(g.value),accounts].join(', '))+'" '+at(g)+' class="pv-c'+i+'" data-position="'+i+'" aria-pressed="'+(g===active)+'"><small>'+esc(t)+'</small><span title="'+esc(x.event||'')+'">'+esc(x.event||'Sin evento')+'</span><b>'+money(g.value)+'</b></button>'
    }).join('');
    const pagination=snapshot.length>pageSize?'<div class="pv-pager"><button data-shift="-1" aria-label="Anteriores" '+(!page?'disabled':'')+'>‹</button><small>'+(page*pageSize+1)+'–'+(page*pageSize+shown.length)+' de '+snapshot.length+' · '+money(total)+'</small><button data-shift="1" aria-label="Siguientes" '+((page+1)*pageSize>=snapshot.length?'disabled':'')+'>›</button></div>':'';
    const switcher='<div class="pv-views"><button data-layout="list" aria-pressed="'+!mapMode+'">Lista</button><button data-layout="map" aria-pressed="'+mapMode+'">Mapa</button></div>';
    const diagram='<div class="pv-flow" style="height:'+height+'px"><div>'+source+'</div><svg aria-hidden="true" viewBox="0 0 500 '+height+'" preserveAspectRatio="none">'+paths.join('')+'</svg><div>'+target+'</div></div>';
    return '<div class="pv-map"><div class="pv-title"><h3>Posiciones abiertas</h3>'+switcher+'</div>'+
      (mapMode?diagram:ledger(shown,active))+pagination+'</div>'+inspector(active);
  }
  function html(br){
    snapshot=collect();
    if(!snapshot.length){selected=null;page=0;return ''}
    page=Math.min(page,Math.floor((snapshot.length-1)/pageSize));
    const total=cents(snapshot.reduce((s,g)=>s+g.value,0));
    const note=total!==br.play?'<small class="pv-note">Selecciones pendientes: '+money(total)+'. En cuentas: '+money(br.play)+'. Revisa las casas asociadas.</small>':'';
    return note+'<section id="pv">'+draw()+'</section>';
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('#pv [data-position],#pv [data-shift],#pv [data-layout]');
    if(!button)return;
    const {position,shift,layout}=button.dataset;
    if(layout)mapMode=layout==='map';
    else if(shift){page+=Number(shift);selected=null;}
    else selected=snapshot[page*pageSize+Number(position)].key;
    const el=document.getElementById('pv');
    el.innerHTML=draw();
    const next=shift && el.querySelector('[data-shift="'+shift+'"]:not(:disabled)');
    (next || el.querySelector(layout?'[data-layout][aria-pressed=true]':'[data-position][aria-pressed=true]'))?.focus({preventScroll:true});
  });
  return {html};
})();
