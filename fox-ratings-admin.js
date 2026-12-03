/* Only tail counts enter the public poker state. Never put scores or seed data there. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id),panel=el('foxRatingsAdmin');
  const player=el('foxRatingPlayer'),tier=el('foxRatingTier'),score=el('foxRatingScore');
  const quick=el('foxTailQuickDialog'),quickTier=el('foxTailQuickTier'),quickSave=el('foxTailQuickSave'),quickCancel=el('foxTailQuickCancel');
  let quickContext=null;
  const quickMessage=text=>{el('foxTailQuickStatus').textContent=text;};
  const scoreMessage=text=>{el('foxScoreStatus').textContent=text;};
  const titleMessage=text=>{el('foxTitleStatus').textContent=text;};
  const allowed=()=>canEditPokerSeason()&&window.clubAccounts?.canAdmin()===true;
  const ref=()=>firebase.database().ref('foxPokerPrivateRatings');
  const isScore=value=>Number.isFinite(value)&&Math.abs(value)<=10000;
  const validId=id=>/^[a-zA-Z0-9_-]{1,100}$/.test(id)&&!['__proto__','constructor','prototype'].includes(id);
  let ids=new Set(), rosterKey='', loaded=null, epoch=0, busy=false, titleBusy=false, stop=null;
  function roster(){
    const players=new Map();
    Object.values(appState.seasons).forEach(season=>season.players.forEach(p=>{if(validId(p.id))players.set(p.id,p.nickname);}));
    return [...players].sort((a,b)=>a[1].localeCompare(b[1],'uk'));
  }
  function syncTitleField(field,id){
    const original=Object.hasOwn(FOX_CLUB_TITLES,id)?FOX_CLUB_TITLES[id]:'не визначено';
    field.options[0].textContent='Початкове звання: '+original;
    const value=foxTailOverride(id);
    field.value=value===null?'default':String(value);
  }
  function syncTitle(){syncTitleField(tier,player.value);}
  quickTier.replaceChildren(...[...tier.options].map(option=>option.cloneNode(true)));
  function refresh(){
    panel.hidden=!allowed();
    if(panel.hidden){if(quick.open)quick.close();panel.open=false;disconnect();titleMessage('');return;}
    const rows=roster(),key=JSON.stringify(rows);
    if(key!==rosterKey){
      const current=player.value;
      rosterKey=key;ids=new Set(rows.map(([id])=>id));
      player.replaceChildren(...rows.map(([id,name])=>new Option(name,id)));
      if(ids.has(current))player.value=current;
      if(player.value!==current){disconnect();if(panel.open)connect();}
      syncTitle();
    }
  }
  function setScore(value){
    loaded=isScore(value)?value:null;
    score.value=loaded===null?'':String(loaded);
  }
  function disconnect(){
    ++epoch;
    if(stop){stop();stop=null;}
    setScore(null);el('foxScoreFile').value='';el('foxScoreControls').hidden=true;
    scoreMessage('');
  }
  function connect(){
    disconnect();
    if(!allowed()||!panel.open||!ids.has(player.value))return;
    const current=epoch,path=ref().child(player.value);
    scoreMessage('Завантажую приватну оцінку…');
    const handler=snapshot=>{
      if(current!==epoch||!allowed()||!panel.open)return;
      const value=snapshot.val();
      const incoming=isScore(value)?value:null;
      if(!el('foxScoreControls').hidden&&document.activeElement===score&&score.value!==(loaded===null?'':String(loaded))){
        if(incoming!==loaded)scoreMessage('Оцінку змінено в іншій вкладці. Вибери гравця знову, щоб перечитати значення.');
        return;
      }
      setScore(value);
      el('foxScoreControls').hidden=false;
      if(!busy)scoreMessage(incoming===null?'Приватну оцінку ще не задано.':'Оцінку бачить лише адміністратор.');
    };
    path.on('value',handler,()=>{
      if(current!==epoch)return;
      setScore(null);el('foxScoreControls').hidden=true;
      scoreMessage('Приватне сховище недоступне. Перевір правила доступу Firebase; хвостики можна зберігати окремо.');
    });
    stop=()=>path.off('value',handler);
  }
  function lockScores(locked){
    busy=locked;
    [score,el('foxScoreFile'),...panel.querySelectorAll('#foxScoreControls button')].forEach(control=>control.disabled=locked);
  }
  async function writeTitle(id,raw,report,base){
    const value=raw==='default'?null:Number(raw);
    if(!allowed()||!ids.has(id)||titleBusy||(value!==null&&(!Number.isInteger(value)||value<0||value>8)))return false;
    if(!cloudLoadedOnce||!cloudReady||!cloudConnected||cloudPending||cloudWriting){report('Спочатку дочекайся синхронізації та заверши незбережені зміни.');return false;}
    const current=foxTailOverride(id);
    if(base!==undefined&&current!==base){report('Звання змінилося в іншій вкладці. Закрий і відкрий редактор ще раз.');return false;}
    if(current===value){report('Звання вже таке.');return true;}
    titleBusy=true;
    const settings=appState.seasons.season3.settings,overrides={...settings.foxTailOverrides};
    if(value===null)delete overrides[id];else overrides[id]=value;
    settings.foxTailOverrides=overrides;
    report('Зберігаю хвостики…');
    try{
      const ok=await saveState('Публічне звання збережено');
      if(allowed()){if(player.value===id)syncTitle();report(ok?'Звання збережено на сервері.':'Сервер не підтвердив збереження. Перевір статус синхронізації.');}
      return Boolean(ok);
    }catch{if(allowed())report('Не вдалося зберегти звання. Перевір статус синхронізації.');return false;}
    finally{titleBusy=false;}
  }
  el('foxTitleForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const id=player.value,button=event.currentTarget.querySelector('button');
    if(titleBusy)return;
    button.disabled=true;
    try{await writeTitle(id,tier.value,text=>{if(allowed()&&panel.open&&player.value===id)titleMessage(text);});}
    finally{button.disabled=false;}
  });
  el('leaderboardContent').addEventListener('click',event=>{
    const button=event.target.closest('button[data-fox-tail-player]');
    if(!button||!allowed()||quick.open||titleBusy)return;
    const id=button.dataset.foxTailPlayer,p=state.players.find(p=>p.id===id&&!p.hidden);
    if(!p||!ids.has(id))return;
    quickContext={id,base:foxTailOverride(id)};
    el('foxTailQuickPlayer').textContent=p.nickname;
    syncTitleField(quickTier,id);quickMessage('');
    quick.showModal();quickTier.focus();
  });
  quickCancel.addEventListener('click',()=>quick.close());
  quick.addEventListener('cancel',event=>{if(titleBusy)event.preventDefault();});
  quick.addEventListener('close',()=>{
    const id=quickContext?.id;
    quickContext=null;
    if(allowed()&&id){
      const button=[...el('leaderboardContent').querySelectorAll('button[data-fox-tail-player]')].find(b=>b.dataset.foxTailPlayer===id);
      button?.focus({preventScroll:true});
    }
  });
  el('foxTailQuickForm').addEventListener('submit',async event=>{
    event.preventDefault();
    if(!quickContext||!allowed()||titleBusy||!quick.open)return;
    const {id,base}=quickContext;
    quickSave.disabled=quickCancel.disabled=quickTier.disabled=true;
    try{
      const ok=await writeTitle(id,quickTier.value,text=>{if(quick.open)quickMessage(text);},base);
      if(ok&&quick.open)quick.close();
    }finally{quickSave.disabled=quickCancel.disabled=quickTier.disabled=false;}
  });
  el('foxScoreForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const id=player.value,text=score.value.trim(),value=text===''?null:Number(text),base=loaded,current=epoch;
    if(!allowed()||!panel.open||el('foxScoreControls').hidden||!ids.has(id)||busy||(value!==null&&!isScore(value)))return;
    if(value===base){scoreMessage('Оцінка не змінилася.');return;}
    lockScores(true);scoreMessage('Зберігаю приватну оцінку…');
    try{
      const path=ref().child(id);
      // Prefetch avoids an initial uncached null abort in the SDK transaction.
      const snapshot=await path.once('value');
      if(!allowed()||epoch!==current)return;
      if(snapshot.val()!==base){setScore(snapshot.val());scoreMessage('Оцінку вже змінено. Показано поточне значення.');return;}
      const result=await path.transaction(previous=>previous===base?value:undefined,undefined,false);
      if(epoch!==current||!allowed())return;
      setScore(result.snapshot.val());scoreMessage(result.committed?'Приватну оцінку збережено.':'Оцінку вже змінено. Показано поточне значення.');
    }catch{if(epoch===current&&allowed())scoreMessage('Сервер не підтвердив збереження оцінки.');}
    finally{lockScores(false);}
  });
  el('foxScoreImportForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const file=el('foxScoreFile').files[0],current=epoch;
    if(!allowed()||!panel.open||el('foxScoreControls').hidden||busy||!file)return;
    lockScores(true);
    try{
      if(file.size>65536)throw new Error('format');
      const data=JSON.parse(await file.text());
      if(data?.version!==1||!data.scores||Array.isArray(data.scores)||typeof data.scores!=='object')throw new Error('format');
      const entries=Object.entries(data.scores);
      if(!entries.length||entries.length>500||entries.some(([id,value])=>!validId(id)||!isScore(value)))throw new Error('format');
      const matching=entries.filter(([id])=>ids.has(id));
      if(!matching.length)throw new Error('format');
      if(!allowed()||epoch!==current)return;
      const path=ref();
      await path.once('value');
      if(!allowed()||epoch!==current)return;
      let count=0;
      const result=await path.transaction(previous=>{
        const next={...previous};count=0;
        for(const [id,value] of matching)if(!Object.hasOwn(next,id)){next[id]=value;++count;}
        return count?next:undefined;
      },undefined,false);
      if(epoch===current&&allowed())scoreMessage(result.committed?'Додано приватних оцінок: '+count+'. Наявні не змінено.':'Нових оцінок у файлі немає; наявні не змінено.');
    }catch(error){if(epoch===current&&allowed())scoreMessage(error instanceof SyntaxError||error.message==='format'?'Некоректний файл початкових оцінок.':'Сервер не підтвердив імпорт оцінок.');}
    finally{el('foxScoreFile').value='';lockScores(false);}
  });
  player.addEventListener('change',()=>{syncTitle();titleMessage('');connect();});
  panel.addEventListener('toggle',()=>{if(panel.open){refresh();syncTitle();connect();}else disconnect();});
  window.foxRatingsEditor={refresh};
  refresh();
})();
