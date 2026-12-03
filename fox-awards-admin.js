(() => {
  'use strict';
  const get=id=>document.getElementById(id),panel=get('foxAwardsAdmin');
  const selector=get('foxAwardPlayer'),list=get('foxAwardList'),form=get('foxAwardForm');
  const kind=get('foxAwardKind'),reason=get('foxAwardReason'),save=get('foxAwardSave');
  const status=text=>{get('foxAwardStatus').textContent=text;};
  const allowed=()=>canEditPokerSeason()&&window.clubAccounts?.canAdmin()===true;
  const validId=id=>/^[a-zA-Z0-9_-]{1,100}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
  let roster=new Map(),rosterKey='',listKey='',editing=null,base=null,busy=false;
  for(const [id,type] of Object.entries(FOX_AWARD_TYPES))kind.add(new Option(type.label,id));
  function resetForm(){
    editing=null;base=null;form.reset();
    get('foxAwardAction').textContent='Додати нагороду';
    save.textContent='Додати плашку';
    get('foxAwardCancel').hidden=true;
  }
  function rows(){
    const p=roster.get(selector.value);
    return p?clubFoxAwards(p):[];
  }
  function button(action,caption,id){
    return '<button type="button" class="btn small secondary" data-award-action="'+action+'" data-award-id="'+escapeHtml(id)+'">'+caption+'</button>';
  }
  function draw(){
    const awards=rows(),key=JSON.stringify([selector.value,awards,busy]);
    if(listKey===key)return;
    listKey=key;
    list.innerHTML=awards.length?awards.map(a=>'<article class="club-admin-box" data-award-card="'+escapeHtml(a.id)+'">'+
      '<div class="actions">'+foxAwardBadgeHTML(a)+(a.hidden?'<span class="pill">Прихована</span>':'')+'</div>'+
      '<p>'+escapeHtml(a.reason)+'</p><div class="actions">'+button('edit','Редагувати',a.id)+
      button(a.hidden?'show':'hide',a.hidden?'Показати':'Приховати',a.id)+
      (a.changed&&a.source!=='manual'?button('restore','Повернути початкову',a.id):'')+
      '</div></article>').join(''):'<p class="muted">У цього гравця немає нагород.</p>';
    if(busy)list.querySelectorAll('button').forEach(b=>{b.disabled=true;});
  }
  function refresh(){
    panel.hidden=!allowed();
    if(panel.hidden){
      panel.open=false;resetForm();status('');list.replaceChildren();listKey='';return;
    }
    const players=new Map();
    Object.values(appState.seasons).forEach(s=>s.players.forEach(p=>{if(validId(p.id))players.set(p.id,p);}));
    roster=players;
    const options=[...players.values()].sort((a,b)=>a.nickname.localeCompare(b.nickname,'uk')).map(p=>[p.id,p.nickname+(p.hidden?' · прихований профіль':'')]);
    const key=JSON.stringify(options);
    if(key!==rosterKey){
      const selected=selector.value;rosterKey=key;
      selector.replaceChildren(...options.map(([id,name])=>new Option(name,id)));
      if(roster.has(selected))selector.value=selected;else resetForm();
    }
    save.disabled=busy||!roster.has(selector.value);
    if(panel.open)draw();
  }
  function startEdit(award){
    editing=award.id;base=JSON.stringify(award);
    kind.value=award.kind;reason.value=award.reason;
    get('foxAwardAction').textContent='Редагувати нагороду';
    save.textContent='Зберегти нагороду';
    get('foxAwardCancel').hidden=false;
    status('');reason.focus();
  }
  async function persist(id,patch,okText){
    const playerId=selector.value;
    if(!allowed()||!roster.has(playerId)||busy)return;
    if(!cloudLoadedOnce||!cloudReady||!cloudConnected||cloudPending||cloudWriting){
      status('Спочатку дочекайся синхронізації та заверши незбережені зміни.');return;
    }
    busy=true;selector.disabled=kind.disabled=reason.disabled=true;refresh();
    const settings=appState.seasons.season3.settings;
    const all={...settings.foxAwardOverrides},overrides={...foxAwardOverrides(playerId)};
    if(patch===null)delete overrides[id];else overrides[id]=patch;
    if(Object.keys(overrides).length)all[playerId]=overrides;else delete all[playerId];
    settings.foxAwardOverrides=all;
    status('Зберігаю нагороди…');
    try{
      const ok=await saveState('Нагороди оновлено');
      if(allowed()&&selector.value===playerId){
        if(ok)resetForm();
        status(ok?okText:'Сервер не підтвердив збереження. Перевір синхронізацію перед наступною зміною.');
      }
    }catch{if(allowed())status('Не вдалося підтвердити збереження. Перевір статус синхронізації.');}
    finally{busy=false;selector.disabled=kind.disabled=reason.disabled=false;refresh();}
  }
  selector.addEventListener('change',()=>{resetForm();status('');draw();});
  get('foxAwardCancel').addEventListener('click',()=>{resetForm();status('');});
  list.addEventListener('click',event=>{
    const control=event.target.closest('button[data-award-action]');
    if(!control||!allowed()||busy)return;
    const a=rows().find(item=>item.id===control.dataset.awardId);
    if(!a)return;
    switch(control.dataset.awardAction){
      case 'edit':startEdit(a);break;
      case 'hide':persist(a.id,{kind:a.kind,reason:a.reason,hidden:true},'Нагороду приховано. Її можна повернути.');break;
      case 'show':persist(a.id,{kind:a.kind,reason:a.reason},'Нагороду знову видно у профілі.');break;
      case 'restore':if(a.source!=='manual')persist(a.id,null,'Початкову нагороду відновлено.');break;
    }
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const text=reason.value.trim(),type=kind.value,awards=rows(),previous=awards.find(a=>a.id===editing);
    if(!Object.hasOwn(FOX_AWARD_TYPES,type)||!text||text.length>120){status('Вибери плашку й додай коротке пояснення.');return;}
    if(editing&&(!previous||JSON.stringify(previous)!==base)){
      status('Цю нагороду вже змінено. Відкрий її для редагування ще раз.');return;
    }
    if(!editing&&awards.some(a=>!a.hidden&&a.kind===type&&a.reason===text)){
      status('Така плашка з таким підписом уже є. Для іншої нагороди додай інший підпис.');return;
    }
    if(!editing&&awards.filter(a=>a.source==='manual').length>=50){status('Для цього гравця вже додано 50 нагород. Можна змінити наявну.');return;}
    persist(editing||uid('manual'),{kind:type,reason:text,...(previous?.hidden?{hidden:true}:{})},editing?'Нагороду оновлено.':'Нагороду додано.');
  });
  panel.addEventListener('toggle',()=>{if(panel.open)refresh();});
  new MutationObserver(refresh).observe(get('adminBox'),{attributes:true,attributeFilter:['class']});
  window.foxAwardsEditor={refresh};
  refresh();
})();
