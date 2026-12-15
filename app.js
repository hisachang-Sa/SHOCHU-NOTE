'use strict';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const inputGroups=[
 ['主な情報',[['name','銘柄'],['brewery','蔵元'],['pref','都道府県・産地'],['grade','主原料','select'],['date','飲んだ日','date'],['batch','製造年・ロット']]],
 ['基本スペック',[['materials','原材料・品種'],['abv','アルコール度数'],['koji','麹・酵母'],['distill','蒸留方法'],['age','貯蔵・熟成'],['size','容量']]],
 ['テイスティング',[['type','スタイル'],['body','ボディ感'],['aroma','香り','area'],['taste','味わい','area'],['mouth','口当たり・余韻','area'],['serve','おすすめの飲み方・割り方','area'],['pairing','ペアリング','area'],['summary','一言コメント','area'],['breweryNote','蔵元情報','area'],['drank','実際に飲んだ割り方・比率'],['rating','自分の評価'],['remark','自分の感想・補足','area']]]
];
const imageTypes=[['front','表ラベル'],['back','裏ラベル']];
const textFields=inputGroups.flatMap(g=>g[1]).map(x=>x[0]).concat(['archive','source','archivedAt','updatedAt']);
const imageKeys=imageTypes.map(x=>x[0]).concat('extra');
let db, entries=[], timer, dirty=false, saving=false;
const dialog=$('record'), panel=$('panel');
function warn(s){$('warning').textContent=s;$('warning').hidden=false;}
function toast(s){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,3800);}
function transact(mode,fn){return new Promise((resolve,reject)=>{const tx=db.transaction('bottles',mode);let req;tx.oncomplete=()=>resolve(req?.result);tx.onabort=tx.onerror=()=>reject(tx.error||Error('保存できませんでした'));try{req=fn(tx.objectStore('bottles'));}catch(e){tx.abort();reject(e);}});}
function normalize(v){return String(v||'').normalize('NFKC').toLocaleLowerCase('ja');}
function validImage(s){return typeof s==='string'&&s.length<3200000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s);}
function recordsJSON(records){return {format:'hisaco-shochu-notes',version:1,exportedAt:new Date().toISOString(),records};}
function dateDisplay(s){return s?.replaceAll('-','/');}
async function reload(){entries=await transact('readonly',s=>s.getAll());render();}
function button(text,fn,cls){const b=node('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;}
function heading(str){$('dialogTitle').textContent=str;panel.replaceChildren();dialog.scrollTop=0;if(!dialog.open)dialog.showModal();}
function render(){
 const pc=$('pref'),pv=pc.value;
 pc.replaceChildren(new Option('すべて',''),...Array.from(new Set(entries.map(x=>x.pref).filter(Boolean))).sort().map(x=>new Option(x,x)));
 pc.value=Array.from(pc.options).some(o=>o.value===pv)?pv:'';
 const query=normalize($('search').value).trim().split(/\s+/).filter(Boolean);
 const found=entries.filter(e=>(!pc.value||e.pref===pc.value)&&(!$('spiritType').value||e.grade===$('spiritType').value)&&query.every(q=>normalize([e.name,e.brewery,e.pref,e.grade,e.materials,e.type,e.body,e.aroma,e.taste,e.serve,e.drank,e.remark].join(' ')).includes(q))).sort((a,b)=>((b.date||b.archivedAt||b.updatedAt||'').localeCompare(a.date||a.archivedAt||a.updatedAt||''))||a.name.localeCompare(b.name,'ja'));
 $('count').textContent=found.length+'件'+(found.length!==entries.length?' / 全'+entries.length+'件':'');
 const target=$('cards');target.replaceChildren();
 if(!found.length){const empty=node('div',null,'empty');empty.append(node('strong',entries.length?'見つかりませんでした':'まだノートがありません'),node('p',entries.length?'検索語や産地を変えてみてね。':'「一本追加」で記録を始めるか、過去のノートを取り込めます。'));if(!entries.length)empty.append(button('過去のノートを取り込む',()=>{$('backup').open=true;$('import').click();}));target.append(empty);return;}
 for(const e of found){
   const card=button('',()=>show(e),'card');
   if(e.front||e.back){const img=node('img',null,'thumb');img.alt='';img.src=e.front||e.back;img.loading='lazy';card.append(img);}else card.append(node('span',e.grade||'焼酎','placeholder'));
   const wording=node('span');wording.append(node('strong',e.name));const meta=[e.brewery,e.pref,e.grade,dateDisplay(e.date)].filter(Boolean).join(' ・ ');if(meta)wording.append(node('small',meta));card.append(wording);target.append(card);
 }
}
function showPhoto(data,label){const img=$('enlarged');img.src=data;img.alt=label;$('photoTitle').textContent=label;$('photoDialog').showModal();}
function show(e){
 dirty=false;heading(e.name);
 const meta=[e.brewery,e.pref,e.grade,dateDisplay(e.date)].filter(Boolean).join(' ・ ');
 if(meta)panel.append(node('p',meta,'sub'));
 const actions=node('div',null,'buttons');actions.append(button('編集',()=>edit(e),'primary'),button('このノートを削除',async()=>{if(!confirm('「'+e.name+'」を写真ごとこの端末から削除しますか？'))return;try{await transact('readwrite',s=>s.delete(e.id));dialog.close();await reload();toast('削除しました');}catch{toast('削除できませんでした');}},'danger'));panel.append(actions);
 const photos=node('div',null,'photos');
 for(const [key,label] of imageTypes.concat([['extra','補足写真（首掛け）']])){
   if(!e[key])continue;
   const f=node('figure'),img=node('img'),b=button('',()=>showPhoto(e[key],label));img.src=e[key];img.alt=label;b.setAttribute('aria-label',label+'を拡大');b.append(img);f.append(b,node('figcaption',label));photos.append(f);
 }
 if(photos.childElementCount){panel.append(node('h3','ラベル写真'),photos);}
 const specs=node('dl',null,'speclist');
 for(const [key,label] of inputGroups[1][1].concat([['type','スタイル'],['body','ボディ感'],['batch','製造年・ロット']])){if(!e[key])continue;const d=node('div');d.append(node('dt',label),node('dd',e[key]));specs.append(d);}
 if(specs.childElementCount)panel.append(node('h3','スペックとスタイル'),specs);
 if(e.archive||e.source){const p=node('p','過去のチャットから移したノート。香味や採点は当時の解説・参考評価で、ご本人の感想とは分けています。数値・仕様はお手元のラベルを優先してください。','sub');panel.append(p);}
 const notes=node('div',null,'notes');
 for(const [key,label] of inputGroups[2][1].slice(2)){if(e[key])notes.append(node('h3',label),node('p',e[key]));}
 panel.append(notes);
 if(e.archive||e.source){const d=node('details',null,'panel');d.append(node('summary','過去のノート・出典'));if(e.archive)d.append(node('div',e.archive,'archive'));if(/^https:\/\/chatgpt\.com\/c\/[\w-]+\?messageId=[\w-]+$/.test(e.source||'')){const l=node('a','元のチャットを開く');l.href=e.source;l.target='_blank';l.rel='noopener noreferrer';const p=node('p');p.append(l);d.append(p);}panel.append(d);}
}
function compress(file){
 return new Promise((resolve,reject)=>{
  if(file.size>40*1024*1024)return reject(Error('写真が大きすぎます。40MB未満の画像を選んでください。'));
  const u=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{try{const k=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);cx.drawImage(img,0,0,c.width,c.height);let result=c.toDataURL('image/jpeg',.83);if(!validImage(result))result=c.toDataURL('image/jpeg',.65);if(!validImage(result))throw Error('画像を軽くできませんでした。');resolve(result);}catch(e){reject(e);}finally{URL.revokeObjectURL(u);}};
  img.onerror=()=>{URL.revokeObjectURL(u);reject(Error('この写真を読み込めません。JPEGかPNGで試してね。'));};img.src=u;
 });
}
function edit(e={}){
 dirty=false;heading(e.id?'ノートを編集':'一本追加');const form=node('form'),inputs={};const pics={front:e.front||'',back:e.back||''};let pending=0;const err=node('p',null,'danger');err.setAttribute('role','alert');err.hidden=true;
 const sections=[];
 for(const [index,[title,fields]] of inputGroups.entries()){
  const section=index===0?node('section'):node('details',null,'panel');
  section.append(node(index===0?'h3':'summary',title));
  const grid=node('div',null,'grid');
  for(const [key,label,kind] of fields){const l=node('label',label,'field'+(key==='name'||kind==='area'?' full':''));const i=node(kind==='area'?'textarea':kind==='select'?'select':'input');i.name=key;if(kind==='select')i.append(new Option('未指定',''),...['芋','麦','米','黒糖','そば','酒粕','ブレンド','その他'].map(v=>new Option(v,v)));i.maxLength=kind==='area'?12000:400;if(kind==='date')i.type='date';if(key==='name'){i.required=true;i.placeholder='例：一粒の麦';}if(key==='pref')i.setAttribute('list','prefHints');i.value=e[key]||'';inputs[key]=i;l.append(i);grid.append(l);}
  section.append(grid);sections.push(section);
 }
 const list=node('datalist');list.id='prefHints';for(const option of [...$('pref').options].slice(1))list.append(new Option(option.value));form.append(list,sections[0]);
 const photoHeading=node('h3','ラベル写真'), fileGrid=node('div',null,'fileGrid');form.append(photoHeading,node('p','表・裏を別々に登録できます。写真は任意です。','sub'),fileGrid);
 const save=button('保存する',()=>form.requestSubmit(),'primary'); const back=button('キャンセル',()=>leave(e));
 for(const [key,label] of imageTypes){
  const box=node('div',null,'photoBox'),l=node('label',label),i=node('input'),preview=node('img');i.type='file';i.accept='image/*';i.name=key;preview.alt=label+'のプレビュー';
  const remove=button('写真を外す',()=>{pics[key]='';i.value='';dirty=true;sync();});
  function sync(){preview.hidden=remove.hidden=!pics[key];if(pics[key])preview.src=pics[key];else preview.removeAttribute('src');}
  i.addEventListener('change',async()=>{const f=i.files?.[0];if(!f)return;pending++;save.disabled=remove.disabled=true;i.disabled=true;err.hidden=true;try{pics[key]=await compress(f);dirty=true;sync();}catch(ex){err.textContent=ex.message;err.hidden=false;}finally{pending--;i.disabled=false;remove.disabled=false;save.disabled=pending>0;i.value='';}});
  l.append(i);box.append(l,preview,remove);fileGrid.append(box);sync();
 }
 form.append(...sections.slice(1),err);
 const row=node('div',null,'buttons formactions');row.append(save,back);form.append(row);panel.append(form);
 form.addEventListener('input',()=>dirty=true);
 form.addEventListener('submit',async ev=>{
  ev.preventDefault();if(pending||saving)return;
  if(!inputs.name.value.trim()){inputs.name.focus();return;}
  const record={...e,...pics,id:e.id||crypto.randomUUID(),updatedAt:new Date().toISOString()};for(const [k,v] of Object.entries(inputs))record[k]=v.value.trim();
  saving=true;save.disabled=back.disabled=true;
  try{await transact('readwrite',s=>s.put(record));dirty=false;await reload();show(record);toast('保存しました');}catch{err.textContent='保存できませんでした。空き容量を確認して、もう一度試してください。';err.hidden=false;err.scrollIntoView({block:'nearest'});}finally{saving=false;save.disabled=back.disabled=false;}
 });
}
function leave(e){if(saving||dirty&&!confirm('保存していない変更があります。閉じますか？'))return;dirty=false;if(e?.id)show(e);else dialog.close();}
async function importFile(file){
 if(!file)return;
 try{
  if(file.size>180*1024*1024)throw Error('バックアップが大きすぎます。');
  const b=JSON.parse((await file.text()).replace(/^\ufeff/,''));
  if(b.format!=='hisaco-shochu-notes'||b.version!==1||!Array.isArray(b.records)||b.records.length>8000)throw Error('この焼酎ノートのJSONファイルを選んでね。');
  const seen=new Set(entries.map(e=>e.id));const add=[];let duplicates=0;
  for(const o of b.records){
   if(typeof o!=='object'||o===null||typeof o.id!=='string'||!/^[\w-]{1,120}$/.test(o.id)||typeof o.name!=='string'||!o.name.trim())throw Error('読めない記録が含まれています。取り込みは行いませんでした。');
   if(seen.has(o.id)){duplicates++;continue;}seen.add(o.id);
   const r={id:o.id};for(const k of textFields)if(typeof o[k]==='string')r[k]=o[k].slice(0,k==='archive'?70000:12000);
   for(const k of imageKeys)if(o[k]){if(!validImage(o[k]))throw Error('読めない写真が含まれています。取り込みは行いませんでした。');r[k]=o[k];}
   add.push(r);
  }
  if(add.length)await transact('readwrite',s=>{for(const r of add)s.add(r);});
  await reload();toast(add.length+'件追加'+(duplicates?'（重複 '+duplicates+'件はそのまま）':''));
 }catch(e){toast(e.message||'取り込みに失敗しました');}
}
$('add').onclick=()=>edit();$('search').oninput=render;$('pref').onchange=render;$('spiritType').onchange=render;$('close').onclick=()=>leave();
dialog.addEventListener('cancel',e=>{e.preventDefault();leave();});
$('closePhoto').onclick=()=>$('photoDialog').close();$('photoDialog').onclose=()=>$('enlarged').removeAttribute('src');
$('load').onclick=()=>$('import').click();$('import').onchange=()=>{const f=$('import').files?.[0];$('import').value='';importFile(f);};
$('export').onclick=async()=>{try{const fresh=await transact('readonly',s=>s.getAll());const url=URL.createObjectURL(new Blob([JSON.stringify(recordsJSON(fresh))],{type:'application/json'}));const a=node('a');a.href=url;a.download='shochu-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),12000);toast('写真付きバックアップを作成しました');}catch{toast('バックアップを作成できませんでした');}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&db&&!dialog.open)reload().catch(()=>{});});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
try{
 const req=indexedDB.open('hisaco-shochu-notes',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('bottles',{keyPath:'id'});
 req.onsuccess=()=>{db=req.result;reload().catch(()=>warn('記録を読み込めませんでした。'));};
 req.onerror=()=>{warn('このブラウザでは保存できません。Safariなど、通常のブラウザで開いてね。');$('add').disabled=$('export').disabled=$('load').disabled=true;};
}catch{warn('このブラウザでは保存できません。Safariなど、通常のブラウザで開いてね。');$('add').disabled=$('export').disabled=$('load').disabled=true;}
