const $=s=>document.querySelector(s);
let state=null,workflow='download',toastTimer,welcomeBusy=false;
const sizes=n=>!Number.isFinite(n)||n<=0?'Size unavailable':n>=1e9?`${(n/1e9).toFixed(1)} GB`:n>=1e6?`${(n/1e6).toFixed(1)} MB`:n>=1000?`${(n/1000).toFixed(0)} KB`:`${Math.ceil(n)} B`;
const mbps=bytesPerSecond=>`${(bytesPerSecond*8/1e6).toFixed(1)} Mbps`;
const fileSize=f=>f?.filesize?`${f.sizeEstimate?'~ ':''}${sizes(f.filesize)}`:'Size unavailable';
const timeText=n=>{if(!Number.isFinite(n)||n<0)return 'Calculating…';const total=Math.round(n),minutes=Math.floor(total/60),seconds=total%60;return `${minutes?`${minutes} min${seconds?` ${seconds} sec`:''}`:`${seconds} sec`} (${total} seconds)`;};
const durationText=n=>Number.isFinite(n)&&n>0?timeText(n):'Not reported';
function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function button(text,callback,cls='quiet'){const el=element('button',cls,text);el.type='button';el.addEventListener('click',()=>action(callback));return el;}
function template(markup){const t=document.createElement('template');t.innerHTML=markup;return t.content;}
function notify(text){$('#toast').textContent=text;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,4500);}
async function action(work){try{await work();}catch(error){notify(error.message);}}
$('#theme-toggle').remove();$('#open-folder').remove();document.querySelector('.workflow-switch').remove();
const settingsNav=$('[data-view="settings"]');settingsNav.classList.add('nav-settings');document.querySelector('.sidebar').insertBefore(settingsNav,document.querySelector('.sidebar-bottom'));
const playlistNav=button('Playlists',()=>view('playlists'),'nav');playlistNav.dataset.view='playlists';playlistNav.prepend($('[data-view="bulk"] svg').cloneNode(true));document.querySelector('nav').insertBefore(playlistNav,$('[data-view="activity"]'));
const clipNav=element('button','nav','Video Clipper');clipNav.type='button';clipNav.dataset.view='clipper';
clipNav.prepend($('[data-view="download"] svg').cloneNode(true));document.querySelector('nav').insertBefore(clipNav,playlistNav);
$('#link-form').before(template('<div class="destination-picker"><div><strong>Save to</strong><span data-folder></span></div><button type="button" class="quiet" data-choose-folder>Change</button><button type="button" class="quiet" data-default-folder hidden>Use default</button><button type="button" class="quiet" data-open-folder>Open folder ↗</button></div>'));
$('#download').before(template('<button class="quiet" type="button" data-choose-folder>Change folder</button>'));
$('#thumbnail-placeholder').textContent='Preview unavailable';$('#media-thumbnail').after(template('<button type="button" class="preview-retry quiet" data-retry-preview>Retry preview</button>'));
const batchPanel=$('#bulk-panel'),single=$('#view-download'),batch=single.cloneNode(true);batch.id='view-bulk';batch.hidden=true;
batch.querySelector('#bulk-panel').remove();batch.querySelector('#guide').remove();batch.querySelector('#mini-activity').remove();
for(const el of batch.querySelectorAll('[id]'))el.id='batch-'+el.id;
for(const el of batch.querySelectorAll('[for],[aria-labelledby],[aria-describedby]'))for(const name of ['for','aria-labelledby','aria-describedby'])if(el.hasAttribute(name))el.setAttribute(name,el.getAttribute(name).split(' ').map(id=>'batch-'+id).join(' '));
batch.querySelector('#batch-composer-lead').textContent='Choose a quality for each link, review your list, then start the batch.';
batchPanel.hidden=false;batch.querySelector('footer').before(batchPanel);single.after(batch);$('#bulk-steps').remove();batch.querySelector('#batch-bulk-steps').hidden=false;
const playlistView=element('section','view');playlistView.id='view-playlists';playlistView.hidden=true;
playlistView.append(template('<p class="lead">Preview a YouTube playlist. Choose your videos and one quality target.</p><form id="playlist-form" class="link-card"><label for="playlist-url">YouTube playlist link</label><div class="input-row"><input id="playlist-url" type="url" required placeholder="https://www.youtube.com/playlist?list=…" autocomplete="off"><button type="button" id="playlist-paste" class="paste">Paste</button></div><div class="form-bottom"><span class="engine-label">100 entries per page · up to 1,000 per import</span><button class="primary" id="playlist-fetch">Preview playlist →</button></div></form><p id="playlist-message" role="status" class="message" hidden></p><article id="playlist-preview" class="settings-card stack" hidden><h2 id="playlist-title"></h2><div class="playlist-options"><label>Save as<select id="playlist-kind"><option value="video">Video with sound</option><option value="audio">MP3 audio</option></select></label><label>Quality target<select id="playlist-height"><option value="0">Best available</option><option value="2160">Up to 2160p</option><option value="1440">Up to 1440p</option><option value="1080" selected>Up to 1080p</option><option value="720">Up to 720p</option><option value="480">Up to 480p</option></select></label></div><p>Uses the best available quality at or below your target. No upscaling; unavailable entries are reported.</p><div class="destination-picker"><div><strong>Save to</strong><span id="playlist-folder"></span></div><button type="button" class="quiet" id="playlist-change-folder">Change</button></div><div class="section-top"><label class="setting-check"><input type="checkbox" id="playlist-select-all"> Select all loaded videos</label><span id="playlist-selected"></span></div><div id="playlist-entries" class="playlist-entries"></div><div class="section-top"><button id="playlist-more" type="button" class="quiet">Load next 100</button><button id="playlist-start" type="button" class="primary">Start selected downloads</button></div></article><div id="playlist-groups"></div>'));
batch.after(playlistView);
$('#view-settings').prepend(template('<article class="settings-card"><div><h2>Quick guide</h2><p>Replay the tutorial without changing your setup.</p></div><button id="settings-guide" type="button" class="quiet">Replay tutorial</button></article>'));
$('#download-profile option[value="fast"]').textContent='High — up to 8 media fragments';$('#theme option[value="system"]').textContent='Follow device theme';
const setupPanel=element('section','settings-card stack');
setupPanel.id='tool-setup';setupPanel.hidden=true;setupPanel.setAttribute('aria-labelledby','setup-title');
setupPanel.append(template('<h2 id="setup-title">Set up download tools</h2><p>TurboSave downloads and verifies missing tools. You can also use original publisher files copied from another PC.</p><p id="setup-status" role="status" aria-live="polite"></p><button id="setup-retry" class="primary" type="button" hidden>Retry setup</button>'));
$('main').prepend(setupPanel);
$('#setup-retry').addEventListener('click',()=>action(()=>window.turbo.repairTools()));
document.body.append(template('<dialog id="tutorial-offer" class="welcome"><h2>Want a quick tour?</h2><p>Three short steps cover downloads, batches and playlists.</p><div class="guide-actions"><button id="tutorial-skip" class="quiet" type="button">Skip</button><button id="tutorial-show" class="primary" type="button">Show tutorial</button></div></dialog><dialog id="source-choice" class="welcome"><h2>Video or playlist?</h2><p>This link includes a playlist. Choose what you want to save.</p><div class="guide-actions"><button id="source-single" class="quiet" type="button">Just this video</button><button id="source-playlist" class="primary" type="button">Preview playlist</button></div></dialog>'));
const systemTheme=window.matchMedia?.('(prefers-color-scheme: dark)');
function applyTheme(preference='system'){document.documentElement.dataset.theme=preference==='system'?(systemTheme?.matches?'dark':'light'):preference;$('#theme').value=preference;}
systemTheme?.addEventListener?.('change',()=>applyTheme(state?.settings?.theme||'system'));
const guidePages=[['Your next save starts with a link.','Paste a public link in New download, choose a quality and check Save to before starting.','Ctrl + L focuses the current link. Change folder applies to this download; Settings changes the default.'],['A batch or a whole playlist.','Batch download keeps a quality and folder for each link. Playlists previews YouTube entries and applies one quality target to your selection.','Nothing starts until you choose Start. Playlist entries keep their original order.'],['See exactly what is happening.','Downloads shows speed, elapsed time and time remaining. Pause keeps resumable parts in an isolated working folder.','Ctrl + J opens Downloads. Replay this guide and manage engines in Settings.']];let guidePage=0;
function renderGuide(){const [title,description,tip]=guidePages[guidePage];$('#guide-title').textContent=title;$('#guide-description').textContent=description;$('#guide-tip').textContent=tip;$('#guide-step').textContent=`QUICK GUIDE · ${guidePage+1} / 3`;$('#guide-back').disabled=guidePage===0;$('#guide-next').textContent=guidePage===2?'Got it ✓':'Next →';$('#guide-title').focus();}
function showGuide(){guidePage=0;$('#guide-dialog').showModal();renderGuide();}
$('#quick-guide').addEventListener('click',showGuide);$('#settings-guide').addEventListener('click',showGuide);
$('#guide-close').addEventListener('click',()=>$('#guide-dialog').close());$('#guide-back').addEventListener('click',()=>{guidePage--;renderGuide();});$('#guide-next').addEventListener('click',()=>{if(guidePage===2)$('#guide-dialog').close();else{guidePage++;renderGuide();}});
$('#tutorial-skip').addEventListener('click',()=>$('#tutorial-offer').close());$('#tutorial-show').addEventListener('click',()=>{$('#tutorial-offer').close();showGuide();});
function view(name){if(!['download','bulk','playlists','clipper','activity','settings'].includes(name))return;if(['download','bulk','playlists'].includes(name))workflow=name;
  if(name!=='clipper'&&!$('#clip-player').hidden)$('#clip-player').pause();
  document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!==`view-${name}`);document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  $('#page-title').textContent={download:'New download',bulk:'Batch download',playlists:'Playlists',clipper:'Video Clipper',activity:'Your downloads',settings:'Settings'}[name];$('#breadcrumb').textContent={download:'YOUR NEXT SAVE',bulk:'BUILD YOUR LIST',playlists:'CHOOSE WHAT TO KEEP',clipper:'CUSTOM VIDEO RANGE',activity:'DOWNLOAD HISTORY',settings:'MAKE IT YOURS'}[name];
}
let duplicateReply=null;const duplicateAlerts=new Set();
const duplicateDialog=element('dialog','welcome');duplicateDialog.id='duplicate-dialog';duplicateDialog.append(template('<h2 id="duplicate-title">Already in your download folder</h2><p id="duplicate-description"></p><p class="duplicate-file"></p><p>Keep the existing file, or save another copy.</p><div class="duplicate-actions"><button id="duplicate-keep" type="button" class="primary">Keep existing</button><button id="duplicate-save" type="button" class="quiet">Save another copy</button></div>'));duplicateDialog.setAttribute('aria-labelledby','duplicate-title');document.body.append(duplicateDialog);
function finishDuplicate(save){duplicateDialog.close();const reply=duplicateReply;duplicateReply=null;reply?.(save);}
$('#duplicate-keep').addEventListener('click',()=>finishDuplicate(false));$('#duplicate-save').addEventListener('click',()=>finishDuplicate(true));duplicateDialog.addEventListener('cancel',event=>{event.preventDefault();finishDuplicate(false);});
async function confirmDuplicate(matches,{nameConflict=false}={}){if(duplicateReply)throw Error('Finish the current duplicate decision first.');$('#duplicate-title').textContent=nameConflict?'Same filename in your download folder':'Already in your download folder';$('#duplicate-description').textContent=matches[0]?.message||'This media is already saved here.';duplicateDialog.querySelector('.duplicate-file').textContent=matches[0]?.path||'';$('#duplicate-keep').textContent=nameConflict?'Cancel download':'Keep existing';$('#duplicate-save').textContent=nameConflict?'Save another copy':'Save another copy';duplicateDialog.showModal();$('#duplicate-keep').focus();return new Promise(resolve=>duplicateReply=resolve);}
let sourceReply=null;for(const [id,choice]of [['source-single','single'],['source-playlist','playlist']])$('#'+id).addEventListener('click',()=>{$('#source-choice').close();sourceReply?.(choice);sourceReply=null;});
$('#source-choice').addEventListener('cancel',()=>{sourceReply?.(null);sourceReply=null;});
class Composer{
  constructor(root,prefix,bulk){this.root=root;this.prefix=prefix;this.bulk=bulk;this.media=null;this.kind='video';this.sound='with';this.busy=false;this.submitting=false;this.directoryOverride=null;this.generation=0;this.q=id=>root.querySelector('#'+prefix+id);
    root.querySelectorAll('[data-choose-folder]').forEach(b=>b.addEventListener('click',()=>action(async()=>{const result=await window.turbo.chooseFolder({directory:this.directory,makeDefault:false});if(result.changed){this.directoryOverride=result.directory;this.renderDestination();}})));
    root.querySelector('[data-default-folder]').addEventListener('click',()=>{this.directoryOverride=null;this.renderDestination();});
    root.querySelector('[data-open-folder]').addEventListener('click',()=>action(()=>window.turbo.openFolder(this.directory)));
    this.q('paste').addEventListener('click',()=>action(async()=>{this.q('source-url').value=(await window.turbo.paste()).trim();this.invalidate();this.q('source-url').focus();}));
    this.q('source-url').addEventListener('input',()=>this.invalidate());
    this.q('link-form').addEventListener('submit',event=>{event.preventDefault();void this.fetch();});this.q('download').addEventListener('click',()=>action(()=>this.add()));this.q('quick-duplicate').addEventListener('click',()=>action(()=>this.quickDuplicate()));
    this.q('format').addEventListener('change',()=>this.selectionNote());root.querySelectorAll('[data-kind]').forEach(b=>b.addEventListener('click',()=>{this.kind=b.dataset.kind;this.renderFormats();}));root.querySelector('[data-retry-preview]').addEventListener('click',()=>this.retryPreview());
  }
  message(text,error=false){const el=this.q('message');el.textContent=text;el.classList.toggle('error',error);el.hidden=!text;}
  invalidate(){this.media=null;this.generation++;this.q('result').hidden=true;this.q('quick-duplicate-status').hidden=true;this.sync();}
  get directory(){return this.directoryOverride??state?.downloadsDir??null;}
  renderDestination(){const label=this.directoryOverride?'Save to (custom)':'Save to';this.root.querySelector('[data-folder]').textContent=this.directory||'';this.root.querySelector('.destination-picker strong').textContent=label;this.root.querySelector('[data-default-folder]').hidden=this.directoryOverride===null;this.q('destination').textContent=`${label}: ${this.directory||''}`;this.q('destination').title=this.directory||'';if(this.media)this.selectionNote();}
  sync(){this.renderDestination();this.q('download').textContent=this.submitting?'Adding…':this.bulk?'Add to batch +':'Start download ↓';this.q('download').disabled=this.submitting||this.busy||!this.media||!this.formats().length||!state?.ready||!state?.onboardingComplete;this.q('quick-duplicate').disabled=this.submitting||this.busy||!this.media||this.kind!=='video'||!state?.ready||!!state?.visualChecking;this.q('fetch').disabled=this.busy||this.submitting||!state?.ready||!state?.onboardingComplete;this.q('source-url').disabled=this.busy||this.submitting;this.q('paste').disabled=this.busy||this.submitting;}
  formats(){return this.kind==='image'?this.media?.thumbnail?[{id:'thumbnail',quality:'Source thumbnail',extension:'jpg',kind:'image',mode:'thumbnail',filesize:this.media.thumbnailFilesize,sizeEstimate:true}]:[]:(this.media?.formats||[]).filter(f=>f.kind===this.kind&&(this.kind!=='video'||f.sound===this.sound));}
  async fetch(){if(this.busy||this.submitting||!state?.onboardingComplete)return;this.busy=true;this.media=null;this.autoPreviewTried=false;const generation=++this.generation;this.sync();this.q('result').hidden=true;this.q('fetch').textContent='Finding formats…';this.message('Checking the source on your computer…');
    try{let source=this.q('source-url').value;let url;try{url=new URL(source);}catch{}
      if(url&&['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'].includes(url.hostname)&&url.searchParams.has('list')){
        if(url.searchParams.has('v')||url.hostname==='youtu.be'){if(sourceReply)throw Error('Choose video or playlist in the open dialog.');$('#source-choice').showModal();const choice=await new Promise(resolve=>sourceReply=resolve);if(!choice)return;if(choice==='single'){url.searchParams.delete('list');source=url.href;}else{$('#playlist-url').value=source;view('playlists');void loadPlaylist();return;}}
        else{$('#playlist-url').value=source;view('playlists');void loadPlaylist();return;}}
      const result=await window.turbo.inspect(source,this.directory);if(generation!==this.generation)return;this.media=result;this.kind=result.formats.some(f=>f.kind==='video')?'video':'audio';this.sound=['with','without','unknown'].find(sound=>result.formats.some(f=>f.kind==='video'&&f.sound===sound))||'unknown';this.renderMedia();this.q('result').hidden=false;if(!this.bulk)$('#guide').hidden=true;this.renderFormats();this.message(`${result.formats.length} real formats found. Choose what you want to save.`);
      if(result.thumbnail&&!result.preview)void this.retryPreview();
    }catch(error){this.message(error.message,true);}finally{this.busy=false;this.sync();this.q('fetch').textContent='Find formats →';}}
  renderMedia(){const m=this.media;this.q('media-title').textContent=m.title;this.q('media-platform').textContent=m.platform.toUpperCase();this.q('media-creator').textContent=m.creator?`By ${m.creator}`:'Creator not reported';this.q('media-meta').textContent=new URL(m.source).hostname;this.q('media-duration').textContent=durationText(m.duration);this.q('media-views').textContent=Number.isFinite(m.viewCount)?m.viewCount.toLocaleString():'Not reported';this.q('media-date').textContent=m.uploadDate?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(m.uploadDate+'T00:00:00Z')):'Not reported';this.q('media-description').textContent=m.description||'';this.q('media-description').hidden=!m.description;this.q('video-count').textContent=String(m.formats.filter(f=>f.kind==='video').length);this.q('audio-count').textContent=String(m.formats.filter(f=>f.kind==='audio').length);this.setPreview(m.preview);}
  setPreview(preview){const image=this.q('media-thumbnail'),placeholder=this.q('thumbnail-placeholder'),id=this.media?.id;image.hidden=true;placeholder.hidden=false;placeholder.textContent='Preview unavailable';image.removeAttribute('src');image.alt=`Thumbnail for ${this.media?.title||'media'}`;image.onload=()=>{if(this.media?.id===id){image.hidden=false;placeholder.hidden=true;}};image.onerror=()=>{image.hidden=true;placeholder.hidden=false;if(!this.autoPreviewTried){this.autoPreviewTried=true;void this.retryPreview(true);}};if(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(preview||''))image.src=preview;}
  async retryPreview(skipCurrent=false){
    const media=this.media;
    if(!media||this.previewRequest===media)return;
    this.previewRequest=media;
    const button=this.root.querySelector('[data-retry-preview]');
    button.disabled=true;
    button.textContent='Loading…';
    this.q('thumbnail-placeholder').textContent='Loading preview…';
    try{
      const result=await window.turbo.retryPreview({id:media.id,skipCurrent});
      if(this.media!==media)return;
      media.preview=result.preview;
      if(result.preview){
        media.thumbnailFilesize=result.thumbnailFilesize;
        if(this.kind==='image')this.selectionNote();
      }
      this.setPreview(result.preview);
    }catch{
      if(this.media===media)this.setPreview(null);
    }finally{
      if(this.previewRequest===media){
        this.previewRequest=null;
        button.disabled=false;
        button.textContent='Retry preview';
      }
    }
  }
  async quickDuplicate(){
    if(!this.media||this.busy||this.submitting)return;
    const button=this.q('quick-duplicate'),status=this.q('quick-duplicate-status');
    const mediaId=this.media.id,formatId=this.q('format').value,directory=this.directory;
    button.disabled=true;
    button.textContent='Checking short samples…';
    status.hidden=false;
    status.textContent='Downloading temporary video samples…';
    let text;
    try{
      const result=await window.turbo.quickDuplicate({mediaId,formatId,directory});
      text=result.matches?.length?`Possible saved copy: ${result.matches[0].name}. ${result.message}`:result.message;
    }finally{
      button.textContent='Quick visual duplicate check';
      this.sync();
    }
    if(this.media?.id===mediaId&&this.q('format').value===formatId&&this.directory===directory){
      status.textContent=text;
      status.hidden=false;
    }
  }
  renderFormats(){const m=this.media;this.root.querySelectorAll('[data-kind]').forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.kind===this.kind));b.disabled=b.dataset.kind==='image'?!m.thumbnail:!m.formats.some(f=>f.kind===b.dataset.kind);});const tabs=this.q('sound-tabs');tabs.replaceChildren();tabs.hidden=this.kind!=='video';if(this.kind==='video')for(const sound of ['with','without','unknown'])if(m.formats.some(f=>f.kind==='video'&&f.sound===sound)){const b=button({with:'With sound',without:'Without sound',unknown:'Sound not specified'}[sound],()=>{this.sound=sound;this.renderFormats();});b.setAttribute('role','tab');b.setAttribute('aria-selected',String(this.sound===sound));tabs.append(b);}this.q('format').replaceChildren();for(const f of this.formats()){const option=element('option',null,`${f.quality} · ${f.extension.toUpperCase()} · ${fileSize(f)}${f.mode==='merge'?' · Video + audio':''}${f.mode==='mp3'?' · Converted MP3':''}`);option.value=f.id;this.q('format').append(option);}this.selectionNote();this.sync();}
  selectionNote(){const f=this.formats().find(f=>f.id===this.q('format').value);this.q('format-badge').textContent=f?.extension.toUpperCase()||'—';this.q('format-note').textContent=!f?'No format is available.':f.mode==='merge'?'Video and audio combine locally. Temporary tracks are removed after the file is saved.':f.mode==='mp3'?'Converts locally to MP3 at 192 kbps.':f.kind==='image'?'Saves the source thumbnail as JPEG.':f.sound==='without'?'Video without sound.':f.sound==='unknown'?'The source has not reported whether this includes sound.':'Original source quality.';this.q('storage-label').textContent=f?.filesize&&!f.sizeEstimate?'Reported file size':'Estimated file size';this.q('storage-size').textContent=fileSize(f);this.q('storage-detail').textContent=f?.filesize?'Allow extra free space for temporary processing.':'The source has not provided a size estimate.';this.q('quick-duplicate-status').hidden=true;const normalize=folder=>String(folder||'').replaceAll('/','\\').replace(/[\\]+$/,'').toLowerCase();const match=this.media?.duplicates?.find(m=>m.kind===this.kind&&normalize(m.directory)===normalize(this.directory));this.q('duplicate-notice').hidden=!match;this.q('duplicate-notice').textContent=match?`Already saved here: ${match.name}. You’ll be asked before saving another copy.`:'';}
  async add(){
    if(!this.media||this.busy||this.submitting)return;
    this.submitting=true;
    this.sync();
    const selection={mediaId:this.media.id,formatId:this.q('format').value,directory:this.directory};
    const add=this.bulk?window.turbo.addDraft:window.turbo.download;
    try{
      for(;;){
        try{await add(selection);break;}
        catch(error){
          const flag={DUPLICATE_MEDIA:'allowDuplicate',OUTPUT_NAME_CONFLICT:'allowOutputCollision'}[error.code];
          if(!flag||selection[flag])throw error;
          if(!await confirmDuplicate(error.duplicates||[],{nameConflict:flag==='allowOutputCollision'})){
            this.message('Cancelled. No download was added.');
            return;
          }
          selection[flag]=true;
        }
      }
      if(this.bulk){
        this.media=null;
        this.q('result').hidden=true;
        this.q('source-url').value='';
        this.message('Added to your batch. Paste the next link, or start below.');
      }else{
        notify('Added to Downloads.');
        view('activity');
      }
    }finally{
      this.submitting=false;
      this.sync();
      renderDrafts();
      if(this.bulk)this.q('source-url').focus();
    }
  }
}
const composers={download:new Composer(single,'',false),bulk:new Composer(batch,'batch-',true)};
function message(text,error=false){composers[workflow==='bulk'?'bulk':'download'].message(text,error);}
let batchStarting=false,draftKey='';
function renderDrafts(){const drafts=[...(state?.jobs||[])].filter(j=>j.status==='draft').sort((a,b)=>(a.queueOrder||0)-(b.queueOrder||0)||a.createdAt-b.createdAt);$('#batch-count').textContent=String(drafts.length);$('#batch-total').textContent=String(drafts.length);$('#batch-empty').hidden=!!drafts.length;$('#start-batch').disabled=!drafts.length||batchStarting||!state?.ready;const key=JSON.stringify(drafts.map(j=>[j.id,j.directory,j.formatLabel]));if(key===draftKey)return;draftKey=key;$('#draft-list').replaceChildren();for(const [index,job]of drafts.entries()){const card=element('article','draft-card'),copy=element('div','draft-copy'),controls=element('div','job-controls');copy.append(element('h3',null,job.title),element('p','draft-quality',`${job.formatLabel} · ${fileSize({filesize:job.estimatedBytes,sizeEstimate:job.sizeEstimate})}`),element('p','draft-source',job.source),element('p',null,`Save to: ${job.directory}`));for(const [label,direction]of [['↑','up'],['↓','down']])controls.append(button(label,()=>window.turbo.move(job.id,direction)));controls.append(button('Folder',async()=>{const choice=await window.turbo.chooseFolder({directory:job.directory,makeDefault:false});if(choice.changed)await window.turbo.updateDraft({id:job.id,directory:choice.directory});}));const remove=button('Remove',()=>window.turbo.removeDraft(job.id));remove.setAttribute('aria-label',`Remove ${job.title} from batch`);controls.append(remove);card.append(element('span','draft-number',String(index+1)),copy,controls);$('#draft-list').append(card);}}
$('#start-batch').addEventListener('click',()=>action(async()=>{if(batchStarting)return;batchStarting=true;renderDrafts();try{await window.turbo.startBatch();view('activity');}finally{batchStarting=false;renderDrafts();}}));
function renderWelcome(){const dialog=$('#welcome');$('#welcome-folder').textContent=state?.downloadsDir||'';$('#welcome-choose').disabled=welcomeBusy||!!state?.initializing;$('#welcome-continue').disabled=welcomeBusy||!!state?.initializing;if(state?.ready&&state?.onboardingComplete===false&&!dialog.open){dialog.showModal();$('#welcome-title').focus();}else if((state?.onboardingComplete||!state?.ready)&&dialog.open)dialog.close();}
$('#welcome').addEventListener('cancel',event=>event.preventDefault());
async function welcomeAction(work){if(welcomeBusy)return;welcomeBusy=true;$('#welcome-error').hidden=true;renderWelcome();try{await work();}catch(error){$('#welcome-error').textContent=error.message;$('#welcome-error').hidden=false;}finally{welcomeBusy=false;renderWelcome();}}
$('#welcome-choose').addEventListener('click',()=>welcomeAction(()=>window.turbo.chooseFolder()));
$('#welcome-continue').addEventListener('click',()=>welcomeAction(async()=>{update(await window.turbo.finishOnboarding());$('#tutorial-offer').showModal();}));
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>view(b.dataset.view)));

let clipMedia=null,clipDuration=0,clipFolder=null,clipRequest=0,clipBusy=false,clipPreviewBusy=false,clipSubmitting=false,clipPreviewUrl=null,clipPreviewStart=0;
function clipTimestamp(ms){
  const seconds=Math.floor(ms/1000),pieces=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(value=>String(value).padStart(2,'0'));
  return pieces.join(':')+(ms%1000?'.'+String(ms%1000).padStart(3,'0'):'');
}
function parseClipTimestamp(value){
  const fields=value.trim().split(':');
  if(fields.length>3||!/^\d+(?:\.\d{1,3})?$/.test(fields.at(-1))||
     fields.slice(0,-1).some(part=>!/^\d+$/.test(part)))return NaN;
  const values=fields.map(Number);
  if(values.slice(1).some(part=>part>=60))return NaN;
  return Math.round(values.reduce((total,part)=>total*60+part,0)*1000);
}
function clipStatus(text,error=false){
  const status=$('#clip-status');status.textContent=text;status.hidden=!text;status.classList.toggle('error',error);
}
function clipSelection(){
  const startMs=parseClipTimestamp($('#clip-start').value),endMs=parseClipTimestamp($('#clip-end').value);
  if(!clipMedia||!Number.isSafeInteger(startMs)||!Number.isSafeInteger(endMs)||startMs<0||
     endMs>clipDuration||endMs-startMs<100||endMs-startMs>7_200_000)return null;
  return {startMs,endMs,mode:$('#clip-mode').value};
}
function syncClipper(){
  $('#clip-fetch').disabled=clipBusy||!state?.ready||!state?.onboardingComplete;
  const clip=clipSelection();
  $('#clip-folder').textContent=clipFolder||state?.downloadsDir||'';
  $('#clip-download').disabled=!clip||!$('#clip-format').value||clipSubmitting||!state?.ready;
  $('#clip-play').disabled=!clip||!$('#clip-format').value||clipPreviewBusy||!state?.ready;
  if(!clipMedia)return;
  const start=parseClipTimestamp($('#clip-start').value),end=parseClipTimestamp($('#clip-end').value);
  if(Number.isFinite(start))$('#clip-start-marker').value=String(start);
  if(Number.isFinite(end))$('#clip-end-marker').value=String(end);
  const bar=$('#clip-selection');
  bar.style.left=`${clip?100*clip.startMs/clipDuration:0}%`;
  bar.style.width=`${clip?100*(clip.endMs-clip.startMs)/clipDuration:0}%`;
  $('#clip-range-info').textContent=clip?`Selected duration · ${clipTimestamp(clip.endMs-clip.startMs)}`:'Enter a range between 0.1 seconds and 2 hours, within the video.';
  $('#clip-mode-info').textContent=$('#clip-mode').value==='accurate'?'Re-encodes the range for closer boundaries. Processing takes longer.':'Copies existing frames. Boundaries may move to nearby keyframes.';
}
function clearClipPreview(){
  const player=$('#clip-player');
  if(clipPreviewUrl){player.pause();player.removeAttribute('src');URL.revokeObjectURL(clipPreviewUrl);clipPreviewUrl=null;}
  player.hidden=true;$('#clip-position').hidden=true;
}
function resetClipper(){
  clipRequest++;clipMedia=null;clipDuration=0;clearClipPreview();$('#clip-editor').hidden=true;clipStatus('');syncClipper();
}
$('#clip-url').addEventListener('input',resetClipper);
$('#clip-paste').addEventListener('click',()=>action(async()=>{$('#clip-url').value=(await window.turbo.paste()).trim();resetClipper();$('#clip-url').focus();}));
$('#clip-form').addEventListener('submit',async event=>{
  event.preventDefault();if(clipBusy||!state?.ready||!state.onboardingComplete)return;
  resetClipper();const request=clipRequest;clipBusy=true;syncClipper();clipStatus('Fetching video and formats…');
  try{
    const media=await window.turbo.inspect($('#clip-url').value,clipFolder||state.downloadsDir);
    if(request!==clipRequest)return;
    if(!Number.isFinite(media.duration)||media.duration<0.1)throw Error('This source does not report a usable video duration.');
    if(!media.formats.some(format=>format.kind==='video'))throw Error('This link has no available video.');
    const formats=media.formats.filter(format=>format.clipCapable&&(format.kind==='audio'||format.sound==='with'||format.sound==='without'))
      .sort((a,b)=>(b.kind==='video')-(a.kind==='video')||b.height-a.height||(b.sound==='with')-(a.sound==='with'));
    clipMedia=media;clipDuration=Math.floor(media.duration*1000);
    $('#clip-title').textContent=media.title;$('#clip-platform').textContent=media.platform;$('#clip-duration').textContent=clipTimestamp(clipDuration);
    $('#clip-start').value=clipTimestamp(0);$('#clip-end').value=clipTimestamp(Math.min(clipDuration,30000));
    for(const id of ['clip-start-marker','clip-end-marker'])$('#'+id).max=String(clipDuration);
    $('#clip-format').replaceChildren(...formats.map(format=>{
      const option=element('option',null,`${format.quality} · ${format.extension.toUpperCase()} · ${format.kind==='audio'?'Audio':format.sound==='with'?'With sound':'Silent video'}`);
      option.value=format.id;return option;
    }));
    $('#clip-editor').hidden=false;$('#clip-poster').hidden=true;$('#clip-poster-status').hidden=false;
    const hlsVideo=media.formats.some(format=>format.kind==='video'&&format.clipUnsupportedReason==='hls');
    clipStatus(formats.length?'':hlsVideo?
      'This video uses HLS streaming. TurboSave can only trim direct media files reliably. Try saving the full video from New download.':
      'This source offers no formats compatible with section downloads.',!formats.length);
    if(media.thumbnail)void window.turbo.retryPreview({id:media.id}).then(result=>{
      if(clipMedia!==media||!result.preview||!/^data:image\//.test(result.preview))return;
      $('#clip-poster').src=result.preview;$('#clip-poster').hidden=false;$('#clip-poster-status').hidden=true;
    }).catch(()=>{});
  }catch(error){if(request===clipRequest)clipStatus(error.message,true);}
  finally{clipBusy=false;syncClipper();}
});
for(const side of ['start','end']){
  const marker=$(`#clip-${side}-marker`),field=$(`#clip-${side}`);
  marker.addEventListener('input',()=>{
    const other=parseClipTimestamp($(`#clip-${side==='start'?'end':'start'}`).value);
    let value=Number(marker.value);
    if(Number.isFinite(other))value=side==='start'?Math.min(value,other-100):Math.max(value,other+100);
    field.value=clipTimestamp(Math.max(0,Math.min(clipDuration,value)));clearClipPreview();syncClipper();
  });
  field.addEventListener('input',()=>{clearClipPreview();syncClipper();});
}
for(const id of ['clip-mode','clip-format'])$('#'+id).addEventListener('change',()=>{clearClipPreview();syncClipper();});
$('#clip-destination').addEventListener('click',()=>action(async()=>{
  const result=await window.turbo.chooseFolder({directory:clipFolder||state.downloadsDir,makeDefault:false});
  if(result.changed){clipFolder=result.directory;syncClipper();}
}));
$('#clip-play').addEventListener('click',async()=>{
  const clip=clipSelection(),media=clipMedia,formatId=$('#clip-format').value;
  if(!clip||!formatId||clipPreviewBusy)return;
  clearClipPreview();clipPreviewBusy=true;syncClipper();clipStatus('Loading up to six seconds from the start marker…');
  try{
    const result=await window.turbo.clipPreview({mediaId:media.id,formatId,clip});
    if(media!==clipMedia||formatId!==$('#clip-format').value||JSON.stringify(clip)!==JSON.stringify(clipSelection()))return;
    clipPreviewStart=result.startMs;clipPreviewUrl=URL.createObjectURL(new Blob([result.bytes],{type:'video/mp4'}));
    const player=$('#clip-player');player.src=clipPreviewUrl;player.hidden=false;$('#clip-position').hidden=false;
    clipStatus('Preview starts at '+clipTimestamp(clipPreviewStart)+'.');
  }catch{if(media===clipMedia)clipStatus('Playback is unavailable for this source. You can still select a range using the timeline or timestamps.',true);}
  finally{clipPreviewBusy=false;syncClipper();}
});
$('#clip-player').addEventListener('timeupdate',()=>{
  $('#clip-position').textContent='Video position · '+clipTimestamp(clipPreviewStart+Math.round($('#clip-player').currentTime*1000));
});
$('#clip-player').addEventListener('error',()=>{clearClipPreview();clipStatus('Playback is unavailable. You can still use the timeline and timestamps.',true);});
$('#clip-download').addEventListener('click',async()=>{
  const clip=clipSelection(),formatId=$('#clip-format').value;
  if(!clip||!formatId||clipSubmitting||!state?.ready)return;
  const selection={clip,formatId,mediaId:clipMedia.id,directory:clipFolder||state.downloadsDir};
  clipSubmitting=true;syncClipper();
  try{
    for(let attempt=0;attempt<3;attempt++){
      try{await window.turbo.download(selection);view('activity');clipStatus('Clip added to downloads.');break;}
      catch(error){
        const nameConflict=error.code==='OUTPUT_NAME_CONFLICT';
        if(!nameConflict&&error.code!=='DUPLICATE_MEDIA')throw error;
        if(!await confirmDuplicate(error.duplicates||[],{nameConflict}))break;
        selection[nameConflict?'allowOutputCollision':'allowDuplicate']=true;
      }
    }
  }catch(error){clipStatus(error.message,true);}
  finally{clipSubmitting=false;syncClipper();}
});
$('#choose-folder').addEventListener('click',()=>action(()=>window.turbo.chooseFolder()));document.querySelectorAll('[data-project]').forEach(b=>b.addEventListener('click',()=>action(()=>window.turbo.project(b.dataset.project))));$('#clear-history').addEventListener('click',()=>action(()=>window.turbo.clearHistory()));
const privacy=element('article','settings-card stack');privacy.append(element('h2',null,'Avoid saving the same video twice'),element('p',null,'Source IDs, file hashes and small video signatures stay on this PC. Clearing download history keeps this memory. Resetting it does not delete media.'),button('Reset duplicate memory',async()=>{await window.turbo.clearDuplicateMemory();for(const c of Object.values(composers))if(c.media){c.media.duplicates=[];c.selectionNote();}notify('Duplicate memory reset. Your files are unchanged.');}));$('#view-settings').append(privacy);
const playlistState={preview:null,selected:new Set(),directory:null,busy:false};
function playlistMessage(text,error=false){$('#playlist-message').textContent=text;$('#playlist-message').hidden=!text;$('#playlist-message').classList.toggle('error',error);}
async function loadPlaylist(more=false){if(playlistState.busy)return;playlistState.busy=true;$('#playlist-fetch').disabled=true;$('#playlist-more').disabled=true;playlistMessage('Loading playlist entries…');try{const previous=playlistState.preview;if(!more){playlistState.preview=null;playlistState.selected.clear();$('#playlist-preview').hidden=true;}const result=await window.turbo.inspectPlaylist(more?{id:previous.id,offset:previous.nextOffset}:{source:$('#playlist-url').value});for(const row of result.entries)if(row.available&&(!more||!previous.entries.some(e=>e.key===row.key)))playlistState.selected.add(row.key);playlistState.preview=result;renderPlaylistPreview();playlistMessage(result.limitReached?'Import limit reached: 1,000 entries.':'Choose your videos and quality target.');}catch(error){playlistMessage(error.message,true);}finally{playlistState.busy=false;$('#playlist-fetch').disabled=!state?.ready;$('#playlist-more').disabled=false;playlistSelection();}}
function renderPlaylistPreview(){const p=playlistState.preview;if(!p)return;$('#playlist-preview').hidden=false;$('#playlist-title').textContent=p.title;$('#playlist-folder').textContent=playlistState.directory||state?.downloadsDir||'';$('#playlist-more').hidden=!p.hasMore;$('#playlist-entries').replaceChildren();for(const row of p.entries){const label=element('label','playlist-entry'),input=document.createElement('input');input.type='checkbox';input.checked=playlistState.selected.has(row.key);input.disabled=!row.available;input.addEventListener('change',()=>{input.checked?playlistState.selected.add(row.key):playlistState.selected.delete(row.key);playlistSelection();});label.append(input,element('span',null,`${row.index}. ${row.title}${row.available?'':' — Unavailable'}`));$('#playlist-entries').append(label);}playlistSelection();}
function playlistSelection(){const available=playlistState.preview?.entries.filter(row=>row.available)||[],count=playlistState.selected.size;$('#playlist-selected').textContent=`${count} selected`;$('#playlist-select-all').checked=!!available.length&&count===available.length;$('#playlist-select-all').indeterminate=count>0&&count<available.length;$('#playlist-start').disabled=!count||playlistState.busy||!state?.ready;}
$('#playlist-form').addEventListener('submit',event=>{event.preventDefault();void loadPlaylist();});$('#playlist-more').addEventListener('click',()=>loadPlaylist(true));$('#playlist-paste').addEventListener('click',()=>action(async()=>$('#playlist-url').value=(await window.turbo.paste()).trim()));
$('#playlist-kind').addEventListener('change',()=>$('#playlist-height').disabled=$('#playlist-kind').value==='audio');$('#playlist-select-all').addEventListener('change',()=>{playlistState.selected=new Set($('#playlist-select-all').checked?playlistState.preview.entries.filter(row=>row.available).map(row=>row.key):[]);renderPlaylistPreview();});
$('#playlist-change-folder').addEventListener('click',()=>action(async()=>{const result=await window.turbo.chooseFolder({directory:playlistState.directory||state.downloadsDir,makeDefault:false});if(result.changed){playlistState.directory=result.directory;renderPlaylistPreview();}}));
$('#playlist-start').addEventListener('click',()=>action(async()=>{if(playlistState.busy)return;playlistState.busy=true;playlistSelection();try{await window.turbo.startPlaylist({id:playlistState.preview.id,keys:[...playlistState.selected],kind:$('#playlist-kind').value,height:Number($('#playlist-height').value),directory:playlistState.directory||state.downloadsDir});playlistMessage('Playlist added. Follow its progress below.');playlistState.preview=null;$('#playlist-preview').hidden=true;}finally{playlistState.busy=false;playlistSelection();}}));
let groupKey='';
function renderPlaylistGroups(){const groups=state?.playlists||[],key=JSON.stringify(groups);if(key===groupKey)return;groupKey=key;$('#playlist-groups').replaceChildren();for(const group of groups){const card=element('article','settings-card stack'),done=group.entries.filter(row=>['completed','skipped'].includes(row.status)).length,errors=group.entries.filter(row=>['failed','unavailable'].includes(row.status)).length;card.append(element('h2',null,group.title),element('p',null,`${group.status} · ${done}/${group.entries.length} saved${errors?` · ${errors} unavailable or failed`:''}`),element('p',null,group.directory));const controls=element('div','about-links');if(!['completed','cancelled'].includes(group.status))controls.append(button(group.status==='running'?'Pause playlist':'Resume playlist',()=>window.turbo.controlPlaylist(group.id,group.status==='running'?'pause':'resume')),button('Cancel playlist',()=>window.turbo.controlPlaylist(group.id,'cancel')));card.append(controls);const details=document.createElement('details');details.append(element('summary',null,'Entries and results'));for(const row of group.entries){const line=element('div','playlist-entry');line.append(element('span',null,`${row.index}. ${row.title} — ${row.status}${row.quality?' · '+row.quality:''}${row.error?' · '+row.error:''}`));if(row.status==='failed'&&group.status!=='cancelled')line.append(button('Retry',()=>window.turbo.retryPlaylistEntry(group.id,row.key)));details.append(line);}card.append(details);$('#playlist-groups').append(card);}}
function renderJobs(){
  const focused=document.activeElement?.closest('[data-job-id]'),focusAction=document.activeElement?.dataset.action,focusJob=focused?.dataset.jobId;
  const target=$('#job-list');target.replaceChildren();const allJobs=(state.jobs||[]).filter(job=>job.status!=='draft'),query=$('#history-search').value.trim().toLowerCase(),status=$('#history-status').value,kindFilter=$('#history-kind').value;
  const groups={active:['queued','refreshing','downloading','processing','duplicate'],paused:['paused','interrupted'],completed:['completed','skipped'],failed:['failed','cancelled']};
  const jobs=allJobs.filter(job=>(!query||[job.title,job.source,job.filePath].filter(Boolean).join(' ').toLowerCase().includes(query))&&(status==='all'||groups[status]?.includes(job.status))&&(kindFilter==='all'||job.kind===kindFilter));
  const rank=job=>job.id===state.activeId?0:job.status==='queued'?1:['paused','interrupted'].includes(job.status)?2:3;
  jobs.sort((a,b)=>rank(a)-rank(b)||(a.status==='queued'&&b.status==='queued'?(a.queueOrder||0)-(b.queueOrder||0):b.createdAt-a.createdAt));$('#activity-empty').hidden=jobs.length>0;
  const active=allJobs.filter(j=>['queued','refreshing','downloading','processing','duplicate','paused','interrupted'].includes(j.status));$('#queue-count').textContent=String(active.length);
  $('#summary-all').textContent=String(allJobs.length);$('#summary-active').textContent=String(allJobs.filter(job=>groups.active.includes(job.status)).length);$('#summary-completed').textContent=String(allJobs.filter(job=>groups.completed.includes(job.status)).length);
  document.querySelectorAll('[data-summary]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.summary===status)));
  $('#mini-activity').hidden=!active.length;$('#mini-activity').replaceChildren();
  if(active.length){const first=active.find(j=>j.id===state.activeId)||active[0];const span=document.createElement('span');span.textContent=`${{queued:'Queued',refreshing:'Checking source',processing:'Finishing',paused:'Paused',interrupted:'Interrupted',duplicate:'Needs a choice'}[first.status]||`${Math.round(first.progress||0)}%`} · ${first.title}`;const b=document.createElement('button');b.className='quiet';b.textContent=`View downloads (${active.length})`;b.addEventListener('click',()=>view('activity'));$('#mini-activity').append(span,b);}
  for(const job of jobs){const card=document.createElement('article');card.className='job-card';card.dataset.jobId=job.id;card.dataset.status=job.status;
    const heading=document.createElement('div');heading.className='job-heading';const copy=document.createElement('div');const title=document.createElement('h2');title.textContent=job.title;const meta=document.createElement('span');meta.className='job-meta';meta.textContent=`${job.formatLabel} · ${new Date(job.completedAt||job.createdAt).toLocaleString()}`;copy.append(title,meta);
    if(job.clip)copy.append(element('p','job-meta',`Clip · ${clipTimestamp(job.clip.startMs)}–${clipTimestamp(job.clip.endMs)} · ${clipTimestamp(job.clip.endMs-job.clip.startMs)} selected · ${job.clip.mode==='accurate'?'Accurate Trim':'Fast Trim'} · ${job.platform||''}${job.outputBytes?' · '+sizes(job.outputBytes):''}`));
    if(job.status==='completed'&&job.savedDimensions){
      const {width,height,rotation}=job.savedDimensions;
      copy.append(element('p','job-meta',`Saved ${width}×${height}${rotation?` (${rotation}° rotation)`:''}`));
      if(job.dimensionWarning)copy.append(element('p','job-meta',job.dimensionWarning));
    }
    const tag=document.createElement('span');tag.className=`tag ${job.status}`;tag.textContent=job.status==='duplicate'?'Needs a choice':job.status==='skipped'?'Kept existing':job.status;heading.append(copy,tag);card.append(heading);
    if(['queued','refreshing','downloading','processing','paused','interrupted'].includes(job.status)){const line=document.createElement('div');line.className='progress-label';const phase=document.createElement('strong');phase.textContent={queued:'Waiting to start',refreshing:'Checking source…',downloading:'Downloading',processing:'Finishing your file…',paused:'Paused',interrupted:'Ready to resume'}[job.status];const percent=document.createElement('span');percent.textContent=['downloading','paused','interrupted'].includes(job.status)?`${Math.round(job.progress||0)}%`:job.status==='processing'?'Almost ready':'';line.append(phase,percent);card.append(line);const progress=document.createElement('progress');progress.max=100;if(!['refreshing','processing','queued'].includes(job.status))progress.value=job.progress||0;progress.setAttribute('aria-label',`${job.title} download progress`);card.append(progress);}
    const metrics=document.createElement('dl');metrics.className='transfer-stats';
    const metric=(label,value,key)=>{const cell=document.createElement('div'),name=document.createElement('dt'),text=document.createElement('dd');name.textContent=label;text.textContent=value;text.dataset.metric=key;cell.append(name,text);metrics.append(cell);};
    const transferring=job.status==='downloading',done=['completed','skipped'].includes(job.status);
    metric('Speed',transferring?(Number.isFinite(job.speed)?mbps(job.speed):'Waiting for data…'):done?'Finished':job.status==='paused'?'Paused':'—','speed');
    metric('Time remaining',done?'Complete':job.status==='processing'?'Finishing…':transferring?timeText(job.eta):job.status==='refreshing'?'After source check':job.status==='paused'?'Paused':'After transfer starts','eta');
    metric('Elapsed',timeText(job.elapsedSeconds||0),'elapsed');
    metric('Transferred',job.downloadedBytes>0?`${sizes(job.downloadedBytes)}${job.totalBytes?` / ${job.transferSizeEstimate?'~ ':''}${sizes(job.totalBytes)}`:''}`:job.estimatedBytes?`~ ${sizes(job.estimatedBytes)} expected`:'Waiting for data…','bytes');
    if(!done)card.append(metrics);
    const foot=document.createElement('div');foot.className='job-footer';const detail=document.createElement('p');detail.classList.toggle('error-text',job.status==='failed');
    detail.textContent=job.status==='completed'?job.filePath:job.status==='skipped'?`${job.message} ${job.filePath}`:job.error||job.message||{queued:'Starts automatically when the current download finishes.',downloading:'Downloading locally. Estimates update as data arrives.',processing:'Combining tracks and checking the finished file.'}[job.status]||'';
    const b=document.createElement('button');b.className='quiet';
    if(['completed','skipped'].includes(job.status)){b.textContent='Show file ↗';b.addEventListener('click',()=>action(()=>window.turbo.reveal(job.id)));}
    else if(['queued','refreshing','downloading','processing','duplicate','paused','interrupted'].includes(job.status)){b.textContent=['paused','interrupted'].includes(job.status)?'Discard parts':'Cancel';b.addEventListener('click',()=>action(()=>window.turbo.cancel(job.id)));}
    else{b.textContent='Fetch again';b.addEventListener('click',()=>{$('#source-url').value=job.source;composers.download.invalidate();view('download');$('#source-url').focus();});}
    const controls=document.createElement('div');controls.className='job-controls';
    const control=(label,callback)=>{const button=document.createElement('button');button.className=['Pause','Resume','Retry'].includes(label)?'primary':'quiet';button.type='button';button.textContent=label;button.dataset.action=label;if(['Resume','Retry'].includes(label)&&job.id===state.activeId){button.disabled=true;button.title='Waiting for the previous operation to stop.';}if(['↑','↓','Next'].includes(label))button.setAttribute('aria-label',{'↑':'Move download earlier in the queue','↓':'Move download later in the queue',Next:'Download this item next'}[label]);button.addEventListener('click',()=>action(callback));controls.append(button);};
    if(['queued','refreshing','downloading'].includes(job.status))control('Pause',()=>window.turbo.pause(job.id));
    if(['paused','interrupted'].includes(job.status))control('Resume',()=>window.turbo.retry(job.id));
    if(['failed','cancelled'].includes(job.status))control('Retry',()=>window.turbo.retry(job.id));
    if(job.status==='queued'){control('↑',()=>window.turbo.move(job.id,'up'));control('↓',()=>window.turbo.move(job.id,'down'));control('Next',()=>window.turbo.move(job.id,'first'));}
    b.dataset.action='secondary';controls.append(b);foot.append(detail);
    if(['refreshing','downloading','processing','paused','interrupted'].includes(job.status)){
      const actions=document.createElement('div');actions.className='job-actions';actions.append(tag,controls);heading.append(actions);
    }else foot.append(controls);
    if(job.status==='duplicate'){
      detail.textContent=`${job.duplicate?.message||'A matching file was found.'} ${job.duplicate?.path||''}`;foot.classList.add('duplicate-footer');
      const choices=document.createElement('div');choices.className='duplicate-actions';
      for(const [label,choice]of [['Keep existing','keep-existing'],['Save another copy','save-copy']]){const button=document.createElement('button');button.type='button';button.className=choice==='keep-existing'?'primary':'quiet';button.textContent=label;button.addEventListener('click',()=>action(()=>window.turbo.resolveDuplicate({jobId:job.id,action:choice})));choices.append(button);}card.append(choices);
      if(!duplicateAlerts.has(job.id)){duplicateAlerts.add(job.id);notify('An existing copy was found. Open Downloads to choose whether to save another copy.');}
    }
    card.append(foot);if(job.scanNotice){const note=document.createElement('p');note.className='batch-limit';note.textContent=job.scanNotice;card.append(note);}if(job.cleanupWarning){const warning=document.createElement('p');warning.className='error-text';warning.textContent=job.cleanupWarning;card.append(warning);}target.append(card);
  }
  if(focusJob&&focusAction){const card=[...target.children].find(el=>el.dataset.jobId===focusJob);[...(card?.querySelectorAll('button')||[])].find(el=>el.dataset.action===focusAction&&!el.disabled)?.focus({preventScroll:true});}
}
let checkingEngines=false,updatingEngines=false,checkingApp=false,updatingApp=false;
let engineUpdateMessage='',appUpdateMessage='';
function updatesBusy(){
  return state.initializing||state.maintenance||state.updateBusy||state.activeId||state.visualChecking;
}
function renderUpdates(){
  if(!state)return;
  const results=state.engineUpdates?.results||[];
  const target=$('#tool-updates');target.replaceChildren();
  for(const kind of ['yt-dlp','ffmpeg','node']){
    const result=results.find(item=>item.kind===kind);
    const current=(state.versions?.[kind]||result?.current||'Not available').replace(/^ffmpeg version ([\d.]+).*$/,'$1');
    let version=current;
    if(result?.error)version+= ' · Check unavailable';
    else if(result?.available)version+=` → ${result.latest}`;
    else if(result?.latest)version+=' · Up to date';
    const row=element('div','engine-row');row.append(element('b',null,kind),element('span',null,version));target.append(row);
  }
  $('#check-all-tools').disabled=checkingEngines||updatingEngines||Boolean(state.maintenance);
  $('#install-all-tools').disabled=checkingEngines||updatingEngines||Boolean(updatesBusy())||
    !results.some(item=>item.available&&!item.error);
  $('#engine-update-status').textContent=state.toolStatus||engineUpdateMessage||state.engineUpdateWarning||'';
  const info=state.appUpdate;
  const available=Boolean(info?.available);
  $('#app-current-version').textContent=`Current version ${info?.current||state.version||$('#version').textContent}`;
  $('#app-update-banner').hidden=!available;
  $('#app-update-banner-message').textContent=available?`TurboSave ${info.latest} is available`:'';
  $('#app-update-now').hidden=!available;
  const appDisabled=checkingApp||updatingApp||(info?.verifiedInstaller&&Boolean(updatesBusy()));
  $('#app-update-now').disabled=$('#banner-update-now').disabled=Boolean(appDisabled);
  $('#check-app-update').disabled=checkingApp||updatingApp;
  $('#app-update-status').textContent=appUpdateMessage||(available?info.verificationMessage||'':info?.message||'');
}
const accountLabels={youtube:'YouTube',instagram:'Instagram'};
const accountMessages={};
let pendingAccount=null,accountBusy=false;
function renderAccounts(){
  const disabled=accountBusy||Boolean(state?.initializing||state?.updateBusy||state?.maintenance);
  for(const [provider,name] of Object.entries(accountLabels)){
    const connection=state?.[provider]||{},connect=$('#'+provider+'-connect'),disconnect=$('#'+provider+'-disconnect');
    $('#'+provider+'-status').textContent=accountMessages[provider]||connection.warning||(connection.needsReconnect?'Reconnect needed.':connection.connected?'Saved locally on this PC':'Not connected');
    connect.textContent=connection.connected?'Reconnect':'Connect';
    connect.setAttribute('aria-label',connect.textContent+' '+name);
    connect.setAttribute('aria-expanded',String(pendingAccount===provider));
    connect.disabled=disconnect.disabled=disabled;
    disconnect.hidden=!connection.connected&&!connection.warning;
  }
  $('#account-confirmation').hidden=!pendingAccount;
  $('#youtube-firefox').hidden=pendingAccount!=='youtube';
  $('#account-sign-in').disabled=$('#youtube-firefox').disabled=disabled;
  $('#youtube-open').disabled=$('#youtube-remember').disabled=disabled||!$('#youtube-profile').options.length;
}
function closeAccountNotice(focus=true){
  const provider=pendingAccount;
  pendingAccount=null;
  renderAccounts();
  if(focus&&provider)$('#'+provider+'-connect').focus();
}
async function accountAction(provider,work){
  if(accountBusy)return;
  accountMessages[provider]='';
  accountBusy=true;
  renderAccounts();
  try{await work();}
  catch(error){
    accountMessages[provider]=error.message;
    if(provider==='youtube')$('#youtube-dialog-status').textContent=error.message;
  }finally{accountBusy=false;renderAccounts();}
}
for(const [provider,name] of Object.entries(accountLabels)){
  $('#'+provider+'-connect').addEventListener('click',()=>{
    pendingAccount=provider;
    $('#account-confirmation-title').textContent='Before you connect '+name;
    $('#account-sign-in-help').textContent='Sign in on the official page, then choose Save session in the window menu.'+
      (provider==='youtube'?' If Google blocks the built-in window, use Firefox.':' TurboSave uses your session for Instagram requests and checks that the post is public before saving media.');
    renderAccounts();
    $('#account-confirmation-title').focus();
  });
  $('#'+provider+'-disconnect').addEventListener('click',()=>accountAction(provider,async()=>{
    state[provider]=await window.turbo.disconnectAccount(provider);
    notify(name+' session removed from TurboSave.');
  }));
}
$('#account-cancel').addEventListener('click',()=>closeAccountNotice());
$('#account-sign-in').addEventListener('click',async()=>{
  const provider=pendingAccount;
  if(!provider||accountBusy)return;
  closeAccountNotice(false);
  await accountAction(provider,async()=>{
    const result=await window.turbo.connectAccount(provider);
    if(result.cancelled)return;
    state[provider]=result;
    notify(accountLabels[provider]+' session saved on this PC.');
  });
  $('#'+provider+'-connect').focus();
});
$('#youtube-firefox').addEventListener('click',()=>{
  closeAccountNotice(false);
  return accountAction('youtube',async()=>{
    const dialog=$('#youtube-dialog');
    $('#youtube-dialog-status').textContent='Looking for Firefox profiles…';
    $('#youtube-profile').replaceChildren();
    dialog.showModal();
    $('#youtube-title').focus();
    const result=await window.turbo.youtubeProfiles();
    for(const profile of result.profiles){
      const option=element('option',null,profile.name);
      option.value=profile.id;
      $('#youtube-profile').append(option);
    }
    $('#youtube-dialog-status').textContent=result.profiles.length?'Sign in in Firefox, then return here.':'No Firefox profiles found. Visit YouTube in Firefox, then reopen this guide.';
  });
});
$('#youtube-close').addEventListener('click',()=>{if(!accountBusy)$('#youtube-dialog').close();});
$('#youtube-dialog').addEventListener('cancel',event=>{if(accountBusy)event.preventDefault();});
$('#youtube-dialog').addEventListener('close',()=>$('#youtube-connect').focus());
$('#youtube-open').addEventListener('click',()=>accountAction('youtube',async()=>{
  await window.turbo.openYouTube($('#youtube-profile').value);
  $('#youtube-dialog-status').textContent='Complete sign-in or verification in Firefox. Then return here.';
}));
$('#youtube-remember').addEventListener('click',()=>accountAction('youtube',async()=>{
  const result=await window.turbo.connectYouTube($('#youtube-profile').value);
  if(result.cancelled){$('#youtube-dialog-status').textContent='Permission cancelled.';return;}
  state.youtube=result;
  $('#youtube-dialog').close();
  notify('YouTube session saved on this PC.');
}));
function update(value){const wasSettingUp=state&&(state.initializing||state.maintenance||!state.ready),previousDefault=state?.downloadsDir;state={...state,...value};
  for(const c of Object.values(composers)){if(c.directory===previousDefault&&!c.media)c.directory=state.downloadsDir;c.sync();}
  $('#settings-folder').textContent=state.downloadsDir;$('#engine-status').textContent=state.maintenance?'UPDATING':state.ready?'READY':state.initializing?'CHECKING…':'NEEDS ATTENTION';$('#version').textContent=state.version?'· '+state.version:'';
  const p=state.settings||{};applyTheme(p.theme||'system');$('#download-profile').value=p.downloadProfile||'fast';$('#speed-limit').value=String(p.speedLimit||0);$('#daily-engine-checks').checked=p.dailyEngineChecks!==false;$('#minimize-tray').checked=p.minimizeToTray===true;$('#completion-notifications').checked=p.notifications===true;
  const settingUp=!state.initializing&&(!state.ready&&!state.maintenance||Boolean(state.bootError)||Boolean(state.toolStatus&&!state.onboardingComplete));
  $('#setup-status').textContent=state.toolStatus||state.bootError||state.engineUpdateWarning||'Download tools need attention. Choose Retry setup.';
  $('#setup-retry').hidden=!!(state.initializing||state.maintenance||state.bootError);
  setupPanel.hidden=!settingUp;
  if(state.initializing)message('');else if(state.maintenance)message(state.toolStatus||'Updating download tools…');else if(state.recoveryWarning)message(state.recoveryWarning,true);else if(!state.ready)message(state.bootError||state.engineUpdateWarning||'Open Settings to retry setup.',true);else if(wasSettingUp)message('');
  renderJobs();renderDrafts();renderWelcome();renderPlaylistGroups();renderUpdates();renderAccounts();playlistSelection();syncClipper();$('#playlist-folder').textContent=playlistState.directory||state.downloadsDir||'';$('#playlist-fetch').disabled=playlistState.busy||!state.ready||!state.onboardingComplete;
}
window.turbo.subscribe(update);window.turbo.state().then(update).catch(error=>message(error.message,true));
document.addEventListener('keydown',event=>{if($('#welcome').open||$('#guide-dialog').open)return;if(event.ctrlKey&&event.key.toLowerCase()==='l'){event.preventDefault();view(workflow);const input=workflow==='playlists'?$('#playlist-url'):composers[workflow].q('source-url');input.focus();input.select();}if(event.ctrlKey&&event.key.toLowerCase()==='j'){event.preventDefault();view('activity');}});
for(const id of ['history-search','history-status','history-kind'])$('#'+id).addEventListener(id==='history-search'?'input':'change',renderJobs);
for(const [id,key,type]of [['theme','theme','value'],['download-profile','downloadProfile','value'],['speed-limit','speedLimit','number'],['daily-engine-checks','dailyEngineChecks','checked'],['minimize-tray','minimizeToTray','checked'],['completion-notifications','notifications','checked']])$('#'+id).addEventListener('change',()=>action(()=>window.turbo.settings({[key]:type==='number'?Number($('#'+id).value):$('#'+id)[type]})));
async function updateAction(control,statusId,work){
  control.disabled=true;
  $('#'+statusId).textContent='Checking…';
  try{await work();}catch(error){$('#'+statusId).textContent=error.message;}finally{control.disabled=false;}
}
$('#check-app-update').addEventListener('click',async()=>{
  checkingApp=true;appUpdateMessage='Checking for an app update…';renderUpdates();
  try{
    const appUpdate=await window.turbo.checkUpdates('app');
    state={...state,appUpdate};appUpdateMessage='';
  }catch(error){appUpdateMessage=error.message;}
  finally{checkingApp=false;renderUpdates();}
});
async function installAppUpdate(){
  if(!state?.appUpdate?.available||updatingApp)return;
  updatingApp=true;
  appUpdateMessage=state.appUpdate.verifiedInstaller?'Downloading and verifying the installer…':'Opening the release page…';
  renderUpdates();
  try{
    if(state.appUpdate.verifiedInstaller){
      const result=await window.turbo.installAppUpdate();
      appUpdateMessage=result.cancelled?'Update cancelled.':'Installing update. TurboSave will reopen.';
    }else{
      await window.turbo.openAppRelease();
      appUpdateMessage='Release page opened.';
    }
  }catch(error){appUpdateMessage=error.message;notify(error.message);}
  finally{updatingApp=false;renderUpdates();}
}
for(const id of ['app-update-now','banner-update-now'])$('#'+id).addEventListener('click',installAppUpdate);
$('#export-diagnostics').addEventListener('click',event=>updateAction(event.currentTarget,'diagnostics-status',async()=>{const result=await window.turbo.exportDiagnostics();$('#diagnostics-status').textContent=result.saved?'Diagnostics saved on this PC.':'Export cancelled.';}));
$('#repair-tools').addEventListener('click',event=>updateAction(event.currentTarget,'engine-update-status',async()=>{await window.turbo.repairTools();$('#engine-update-status').textContent=state.ready?'Local engines are ready.':state.engineUpdateWarning||'Repair could not finish. Check your connection.';}));
for(const anchor of [$('#repair-tools'),$('#setup-retry')].filter(Boolean)){
  const offlineButton=element('button','quiet','Use offline tool files');
  offlineButton.type='button';anchor.after(offlineButton);
  offlineButton.addEventListener('click',()=>updateAction(offlineButton,anchor.id==='repair-tools'?'engine-update-status':'setup-status',async()=>{
    const result=await window.turbo.repairOffline();
    $('#'+(anchor.id==='repair-tools'?'engine-update-status':'setup-status')).textContent=result.cancelled?'Offline setup cancelled.':result.ready?'Local engines are ready.':result.message||'Wait for setup to finish and retry.';
  }));
}
$('#check-all-tools').addEventListener('click',async()=>{
  checkingEngines=true;engineUpdateMessage='Checking download engines…';renderUpdates();
  try{await window.turbo.checkAllTools();engineUpdateMessage='Engine check finished.';}
  catch(error){engineUpdateMessage=error.message;}
  finally{checkingEngines=false;renderUpdates();}
});
$('#install-all-tools').addEventListener('click',async()=>{
  updatingEngines=true;engineUpdateMessage='Checking for engine updates…';renderUpdates();
  try{const result=await window.turbo.installAllTools();engineUpdateMessage=result.message;}
  catch(error){engineUpdateMessage=error.message;}
  finally{updatingEngines=false;renderUpdates();}
});
document.querySelectorAll('[data-summary]').forEach(b=>b.addEventListener('click',()=>{$('#history-status').value=b.dataset.summary;renderJobs();}));
window.turbo.onNavigate?.(view);

