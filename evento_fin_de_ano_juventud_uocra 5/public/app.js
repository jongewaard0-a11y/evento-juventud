'use strict';
(() => {
  document.querySelectorAll('form[data-confirm]').forEach(f => f.addEventListener('submit', e => {if(!window.confirm(f.getAttribute('data-confirm'))) e.preventDefault();}));
  const grid=document.getElementById('tables');
  if (!grid) return;
  const list=document.getElementById('seat-names');
  const switches=document.getElementById('table-switcher');
  const detail=document.getElementById('seat-detail');
  const roster=document.getElementById('roster-details');
  let activeTable=1;
  const onPhone=()=>window.matchMedia('(max-width:720px)').matches;
  if(roster && onPhone()) roster.open=false;
  const selector=document.getElementById('selected-seat');
  const summary=document.getElementById('selection-label');
  const submit=document.getElementById('confirm-button');
  const form=document.getElementById('booking-form');
  const total=document.getElementById('seat-count');
  const booked=new Map();
  let selected=null;
  function el(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=String(text);return node;}
  function updateSelection(){
    if (selected && booked.has(selected)) selected=null;
    selector.value=selected||'';
    submit.disabled=!selected;
    summary.textContent=selected ? `Mesa ${Math.ceil(selected/10)} · Asiento ${selected} — seleccionado` : 'Todavía no elegiste un asiento.';
    summary.classList.toggle('chosen',!!selected);
  }
  function choose(seat) {
    if (booked.has(seat)) return;
    selected=(selected===seat)?null:seat;
    draw();
    if (selected) {
      detail.textContent=`Elegiste el asiento ${selected}, mesa ${Math.ceil(selected/10)}. Completá tu canción para confirmar.`;
      detail.classList.add('selected');
      if (onPhone()) summary.scrollIntoView({behavior:'smooth',block:'center'});
    } else {
      detail.textContent='Elegí una silla azul disponible para reservar tu lugar.';
      detail.classList.remove('selected');
    }
  }
  function draw(){
    grid.replaceChildren();
    switches.replaceChildren();
    list.replaceChildren();
    for(let table=1;table<=7;table++){
      const start=(table-1)*10+1;
      const taken=Array.from({length:10},(_,i)=>booked.has(start+i)).filter(Boolean).length;
      const toggle=el('button',`table-tab ${activeTable===table?'active':''}`);
      toggle.type='button';toggle.setAttribute('aria-pressed',String(activeTable===table));
      toggle.append(el('strong',null,`Mesa ${table}`),el('small',null,`${10-taken} disponibles`));
      toggle.addEventListener('click',()=>{activeTable=table;draw();const active=switches.children[table-1];active?.scrollIntoView({behavior:'smooth',block:'nearest',inline:'center'});});
      switches.append(toggle);
      const card=el('section',`table-card ${activeTable===table?'is-active':''}`);
      const head=el('div','table-head');head.append(el('h3',null,`Mesa ${table}`),el('span',null,`${10-taken} libres · ${taken} ocupados`));card.append(head);
      const stage=el('div','seat-stage');stage.setAttribute('aria-label',`Mesa ${table}, asientos ${start} a ${start+9}`);
      const disk=el('div','table-disc');disk.append(el('small',null,'MESA'),el('strong',null,table));stage.append(disk);
      for(let i=0;i<10;i++) {
        const no=start+i;
        const name=booked.get(no);
        const chosen=selected===no;
        const chair=el('button',`chair ${name?'busy':chosen?'mine':''}`,no);
        chair.type='button';
        chair.title=name?`Asiento ${no}: ${name}`:`Asiento ${no}: libre`;
        chair.setAttribute('aria-label',chair.title);
        chair.setAttribute('aria-pressed',String(chosen));
        // Los asientos rodean cada mesa vistos desde arriba.
        const angle=(-90+i*36)*Math.PI/180;
        chair.style.left=`calc(50% + ${Math.cos(angle)*108}px - 21.5px)`;
        chair.style.top=`calc(50% + ${Math.sin(angle)*105}px - 21.5px)`;
        if(name){chair.setAttribute('aria-disabled','true'); chair.addEventListener('click',()=>{detail.textContent=`Asiento ${no}, mesa ${table}: reservado por ${name}.`;detail.classList.remove('selected');});}
        else chair.addEventListener('click',()=>choose(no));
        stage.append(chair);
      }
      card.append(stage);
      const footer=el('div','table-footer');footer.append(el('span',null,`Asientos ${start} – ${start+9}`),el('span','seat-roster-note',taken?`Incluye ${taken} confirmado${taken===1?'':'s'}`:'Toda la mesa disponible'));card.append(footer);grid.append(card);
      const group=el('section','roster-group');group.append(el('h3',null,`Mesa ${table}`));const ul=el('ul');
      for(let no=start;no<start+10;no++){
        const li=el('li');li.id=`seat-row-${no}`;
        li.append(el('b',null,`#${no}`));
        const name=booked.get(no);
        li.append(el('span',name?'':selected===no?'highlight-choice':'empty',name|| (selected===no?'Tu selección':'Libre')));
        ul.append(li);
      }
      group.append(ul);list.append(group);
    }
    list.className='roster-grid';
    total.textContent=`${70-booked.size} disponibles`;
    updateSelection();
  }
  async function refresh(){
    try{
      const response=await fetch('/api/asientos',{credentials:'same-origin',cache:'no-store'});
      if(!response.ok || response.redirected) throw new Error('Sesión no disponible');
      const data=await response.json();
      booked.clear();for(const item of data.asientos||[])booked.set(Number(item.asiento),String(item.nombre));
      draw();
    }catch(err){total.textContent='No se pudo actualizar la disponibilidad';submit.disabled=true;console.error(err);}
  }
  form.addEventListener('submit',event=>{
    if (!selected || booked.has(selected)) {event.preventDefault();window.alert('Elegí un asiento disponible antes de continuar.');return;}
    if(!window.confirm(`¿Confirmás tu asistencia al evento en la mesa ${Math.ceil(selected/10)}, asiento ${selected}? Tu canción quedará registrada y la clave dejará de funcionar. No podrás cambiar la reserva desde la página.`)) {event.preventDefault();return;}
    submit.disabled=true;
    submit.textContent='Confirmando…';
  });
  refresh();
  setInterval(refresh,16000);
})();
