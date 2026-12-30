(() => {
  // Keep the original controls and event handlers in place during editing.
  for (const id of ['psFormTitle','blFormTitle']) {
    const title = document.getElementById(id);
    const card = title.closest('.card');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'br-fold';
    function update(open) {
      toggle.textContent = title.textContent;
      toggle.setAttribute('aria-expanded',String(open));
    }
    toggle.onclick = () => update(toggle.getAttribute('aria-expanded') !== 'true');
    update(false);
    card.prepend(toggle);
    new MutationObserver(() => update(id === 'psFormTitle' ? psEditId != null : blEditId != null)).observe(title,{childList:true,subtree:true,characterData:true});
  }
  for (const item of document.querySelectorAll('#sidebar .ni[data-page]')) {
    item.tabIndex = 0;
    item.setAttribute('role','button');
    item.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); }
    });
  }

  const fields = document.querySelector('.q-grid');
  const more = document.createElement('button');
  more.className = 'br-options';
  more.type = 'button';
  more.textContent = 'Mercado, hora y categoría';
  more.setAttribute('aria-controls','q-market q-hour q-cat-w');
  fields.after(more);
  function expand(on) {
    fields.classList.toggle('br-basic',!on);
    more.setAttribute('aria-expanded',String(on));
  }
  more.onclick = () => expand(fields.classList.contains('br-basic'));
  // Presets and duplicate actions can fill the optional fields programmatically.
  function reveal() {
    if (['q-market','q-hour','q-cat','q-cat2'].some(id => document.getElementById(id).value)) expand(true);
  }
  expand(false);
  reveal();
  document.addEventListener('click',e => { if(e.target !== more) requestAnimationFrame(reveal); });
  fields.addEventListener('change',reveal);
  document.addEventListener('change', e => {
    if (e.target.matches('.br-period')) {
      const group = e.target.closest('.dx-bl');
      group.querySelector('[data-dper="' + CSS.escape(e.target.value) + '"]')?.click();
    }
  });
  const panel = document.getElementById('page-profit');
  new MutationObserver(() => {
    for(const table of panel.querySelectorAll('.dtab')) {
      const headers = Array.from(table.querySelectorAll('th'), h => h.textContent);
      for(const cell of table.querySelectorAll('td')) cell.dataset.caption = headers[cell.cellIndex] || '';
    }
  }).observe(panel,{childList:true,subtree:true});
})();
document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('.br-actions[open]')) {
    if (!menu.contains(event.target) || event.target.closest('button')) menu.open = false;
  }
});
for (const id of ['m-odd','m-stake']) {
  const input = document.getElementById(id);
  const hint = document.createElement('span');
  hint.className = 'br-error';
  hint.id = id + '-hint';
  hint.setAttribute('role','status');
  input.after(hint);
  input.setAttribute('aria-describedby',hint.id);
  function check(show) {
    const value = Number(input.value.trim().replace(',','.'));
    const bad = show && input.value.trim() && !(Number.isFinite(value) && value > (id === 'm-odd' ? 1 : 0));
    input.setAttribute('aria-invalid',bad ? 'true' : 'false');
    hint.textContent = bad ? (id === 'm-odd' ? 'Introduce una cuota superior a 1.' : 'Introduce un importe positivo.') : '';
  }
  input.addEventListener('blur',()=>check(true));
  input.addEventListener('input',()=>check(false));
  new MutationObserver(()=>check(false)).observe(document.getElementById('addModal'),{attributes:true,attributeFilter:['style']});
}
const ledgerFold = document.querySelector('.ledger-fold');
function showTools(open) {
  ledgerFold.setAttribute('aria-expanded',String(open));
}
showTools(false);
ledgerFold.addEventListener('click',()=>showTools(ledgerFold.getAttribute('aria-expanded')!=='true'));
new MutationObserver(()=>{
  if(document.querySelector('.ledger-fold ~ .ni.active')) showTools(true);
}).observe(ledgerFold.parentElement,{subtree:true,attributes:true,attributeFilter:['class']});
document.querySelectorAll('.book-filter').forEach(button=>{
  button.addEventListener('click',()=>{
    button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));
  });
});
document.getElementById('betsDays').addEventListener('click',e=>{
  if(e.target.id==='betsDayPick' && e.target.showPicker){
    try { e.target.showPicker(); } catch { /* use the browser's own date control */ }
  }
});
