(function(){'use strict';
const t=s=>(window.OC&&OC.L10N&&OC.L10N.translate)?OC.L10N.translate('kanzleicheck',s):s;
const f=document.getElementById('kzc-ulink-form'),s=document.getElementById('kzc-ulink-status');
const drop=document.getElementById('kzc-ulink-drop'),inp=document.getElementById('kzc-ulink-file');
const list=document.getElementById('kzc-ulink-list'),submit=document.getElementById('kzc-ulink-btn');
const errSpan=document.querySelector('.kzc-field-error[data-for="kzc-ulink-file"]');
if(!f||!drop||!inp)return;
const queue=[]; // {file,row,state}
const endpoint=location.pathname.replace('/portal/u/','/portal/api/u/')+'/files';
const fieldErr=m=>{if(errSpan){errSpan.textContent=m||'';errSpan.hidden=!m;}if(m)drop.setAttribute('aria-invalid','true');else drop.removeAttribute('aria-invalid');};
const fmtBytes=n=>{n=+n||0;const u=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++;}return (i?n.toFixed(n<10?1:0):Math.round(n))+' '+u[i];};
const sync=()=>{list.hidden=queue.length===0;submit.disabled=queue.length===0;};
const addFiles=files=>{
	fieldErr('');s.textContent='';
	[...files].forEach(file=>{
		const q={file,state:'pending'};
		const row=document.createElement('li');row.className='kzc-uplist__row';
		row.innerHTML='<span class="kzc-uplist__name"></span><span class="kzc-uplist__state kzc-muted"></span><button type="button" class="kzc-uplist__rm"></button>';
		row.querySelector('.kzc-uplist__name').textContent=file.name+' ('+fmtBytes(file.size)+')';
		const rm=row.querySelector('.kzc-uplist__rm');rm.textContent='×';rm.setAttribute('aria-label',t('Remove'));
		rm.addEventListener('click',()=>{queue.splice(queue.indexOf(q),1);row.remove();sync();});
		q.row=row;queue.push(q);list.appendChild(row);
	});
	sync();
};
drop.addEventListener('click',()=>inp.click());
drop.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inp.click();}});
inp.addEventListener('change',()=>{addFiles(inp.files);inp.value='';});
['dragover','dragenter'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('kzc-drop--over');}));
['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove('kzc-drop--over');}));
drop.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files.length)addFiles(e.dataTransfer.files);});
// uploads run sequentially — one POST per file; a failed row stays put so a
// retry re-sends only what did not land
f.addEventListener('submit',async e=>{
	e.preventDefault();
	if(!queue.length){fieldErr(t('Choose at least one file.'));return;}
	submit.disabled=true;inp.disabled=true;
	let fail=0;
	for(const q of queue){
		if(q.state==='done')continue;
		const st=q.row.querySelector('.kzc-uplist__state');st.textContent=t('Uploading…');
		const fd=new FormData();fd.append('file',q.file);
		const r=await fetch(endpoint,{method:'POST',body:fd}).then(x=>x.json()).catch(()=>({success:false}));
		if(r.success){q.state='done';st.textContent=t('Uploaded.');q.row.classList.add('kzc-uplist__row--done');q.row.querySelector('.kzc-uplist__rm').hidden=true;}
		else{q.state='fail';st.textContent=r.message||t('Upload failed');q.row.classList.add('kzc-uplist__row--fail');fail++;}
	}
	inp.disabled=false;
	if(fail===0){
		queue.length=0;list.innerHTML='';
		s.textContent=t('Uploaded. Thank you!');
	}else{
		s.textContent=t('Upload failed');
	}
	sync();
});
})();
